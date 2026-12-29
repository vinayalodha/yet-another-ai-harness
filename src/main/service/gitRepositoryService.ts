'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { resolveSafe } = require('./codingToolExecutor');

const MAX_STATUS_FILES = 500;
const MAX_DIFF_CHARS = 200_000;
const MAX_SYNTHETIC_FILE_BYTES = 512 * 1024;
const MAX_SYNTHETIC_LINES = 2000;

function runGitCommand(cwd: string, args: string[], { timeout = 15_000, maxBuffer = 16 * 1024 * 1024 }: any = {}): Promise<any> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-c', 'core.quotepath=false', ...args],
      { cwd, timeout, maxBuffer, windowsHide: true, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) {
          resolve({
            ok: false,
            code: typeof error.code === 'number' ? error.code : null,
            killed: Boolean(error.killed),
            stdout: typeof stdout === 'string' ? stdout : '',
            stderr: typeof stderr === 'string' ? stderr : '',
            message: error.message,
          });
          return;
        }
        resolve({ ok: true, code: 0, stdout: stdout || '', stderr: stderr || '' });
      },
    );
  });
}

function classifyGitFileStatus(x, y) {
  const xy = `${x}${y}`;
  if (xy === '??') return { status: 'untracked', badge: 'U', label: 'Untracked' };
  if (xy === '!!') return { status: 'ignored', badge: 'I', label: 'Ignored' };
  if (x === 'U' || y === 'U' || xy === 'AA' || xy === 'DD') {
    return { status: 'conflicted', badge: '!', label: 'Conflicted' };
  }
  if (x === 'R' || y === 'R') return { status: 'renamed', badge: 'R', label: 'Renamed' };
  if (x === 'C' || y === 'C') return { status: 'copied', badge: 'C', label: 'Copied' };
  if (x === 'A' || y === 'A') return { status: 'added', badge: 'A', label: 'Added' };
  if (x === 'D' || y === 'D') return { status: 'deleted', badge: 'D', label: 'Deleted' };
  if (x === 'T' || y === 'T') return { status: 'typechange', badge: 'T', label: 'Type changed' };
  if (x === 'M' || y === 'M') return { status: 'modified', badge: 'M', label: 'Modified' };
  return { status: 'modified', badge: 'M', label: 'Modified' };
}

function parseGitPorcelainStatus(output, limit = MAX_STATUS_FILES) {
  const parts = String(output || '').split('\0');
  const files = [];
  let truncated = false;
  let i = 0;
  while (i < parts.length) {
    const entry = parts[i];
    i += 1;
    if (!entry) continue;
    if (entry.length < 4) continue;
    if (files.length >= limit) {
      truncated = true;
      break;
    }
    const x = entry[0];
    const y = entry[1];
    const filePath = entry.slice(3);
    let origPath = null;
    if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
      origPath = parts[i] || null;
      i += 1;
    }
    const info = classifyGitFileStatus(x, y);
    files.push({
      path: filePath,
      origPath,
      index: x,
      worktree: y,
      code: `${x}${y}`.trim() || '??',
      ...info,
    });
  }
  return { files, truncated };
}

async function getRepositoryInfo(workspace) {
  if (typeof workspace !== 'string' || !workspace.trim()) {
    return { isRepo: false, reason: 'No workspace folder is selected.' };
  }
  try {
    const stat = await fs.stat(workspace);
    if (!stat.isDirectory()) return { isRepo: false, reason: 'Workspace path is not a folder.' };
  } catch {
    return { isRepo: false, reason: `Workspace folder does not exist: ${workspace}` };
  }

  const check = await runGitCommand(workspace, ['rev-parse', '--is-inside-work-tree']);
  if (!check.ok || check.stdout.trim() !== 'true') {
    const detail = (check.stderr || '').trim();
    const reason = /not a git repository/i.test(detail) || !detail
      ? 'This folder is not inside a git repository.'
      : detail.split('\n')[0];
    return { isRepo: false, reason };
  }

  const top = await runGitCommand(workspace, ['rev-parse', '--show-toplevel']);
  if (!top.ok || !top.stdout.trim()) {
    return { isRepo: false, reason: 'Could not locate the git repository root.' };
  }
  const root = path.resolve(top.stdout.trim());

  const head = await runGitCommand(root, ['rev-parse', '--verify', 'HEAD']);
  const hasHead = head.ok;

  const branch = await resolveBranchName(root, hasHead);
  const realRoot = await fs.realpath(root).catch(() => root);
  const realWorkspace = await fs.realpath(workspace).catch(() => workspace);
  const relativeWorkspace = path.relative(realRoot, realWorkspace);
  const workspacePrefix =
    relativeWorkspace && !relativeWorkspace.startsWith('..') && !path.isAbsolute(relativeWorkspace)
      ? relativeWorkspace.split(path.sep).join('/')
      : '';
  return { isRepo: true, root, branch, hasHead, workspacePrefix };
}

async function resolveBranchName(root, hasHead) {
  const abbrev = await runGitCommand(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (abbrev.ok && abbrev.stdout.trim() && abbrev.stdout.trim() !== 'HEAD') return abbrev.stdout.trim();
  const symbolic = await runGitCommand(root, ['symbolic-ref', '--short', 'HEAD']);
  if (symbolic.ok && symbolic.stdout.trim()) return symbolic.stdout.trim();
  if (!hasHead) return 'HEAD';
  const short = await runGitCommand(root, ['rev-parse', '--short', 'HEAD']);
  return short.ok && short.stdout.trim() ? `HEAD (${short.stdout.trim()})` : 'HEAD';
}

async function getRepositoryStatus(workspace) {
  const info = await getRepositoryInfo(workspace);
  if (!info.isRepo) {
    return { isRepo: false, reason: info.reason, files: [], branch: null, root: null, truncated: false };
  }
  const res = await runGitCommand(info.root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  if (!res.ok) {
    return {
      isRepo: false,
      reason: (res.stderr || res.message || 'Could not read git status.').trim().split('\n')[0],
      files: [],
      branch: info.branch,
      root: info.root,
      truncated: false,
    };
  }
  const parsed = parseGitPorcelainStatus(res.stdout, MAX_STATUS_FILES);
  const files = info.workspacePrefix
    ? parsed.files.filter(
        (file: any) => file.path === info.workspacePrefix || file.path.startsWith(`${info.workspacePrefix}/`),
      )
    : parsed.files;
  return {
    isRepo: true,
    root: info.root,
    branch: info.branch,
    hasHead: info.hasHead,
    files,
    truncated: parsed.truncated,
  };
}

function capDiff(diff) {
  const text = String(diff || '');
  if (text.length <= MAX_DIFF_CHARS) return { diff: text, truncated: false };
  return {
    diff: `${text.slice(0, MAX_DIFF_CHARS)}\n... [diff truncated at ${MAX_DIFF_CHARS.toLocaleString()} characters]`,
    truncated: true,
  };
}

async function buildSyntheticNewFileDiff(root, filePath, abs = path.resolve(root, filePath)) {
  let stat;
  try {
    stat = await fs.lstat(abs);
  } catch (err) {
    if (err.code === 'ENOENT') return { diff: '', note: 'This file no longer exists on disk.' };
    throw err;
  }
  if (stat.isSymbolicLink()) {
    const target = await fs.readlink(abs);
    return { diff: '', note: `Symbolic link → ${target}` };
  }
  if (stat.isDirectory()) {
    return { diff: '', note: 'This is a directory; individual files are listed separately when available.' };
  }
  if (!stat.isFile()) return { diff: '', note: 'Not a regular file.' };
  if (stat.size > MAX_SYNTHETIC_FILE_BYTES) {
    return { diff: '', note: `File is too large to display (${stat.size.toLocaleString()} bytes).` };
  }

  const buffer = await fs.readFile(abs);
  const preview = buffer.subarray(0, Math.min(buffer.length, 8192));
  if (preview.includes(0)) return { diff: '', note: 'Binary file (diff not shown).', binary: true };

  const text = buffer.toString('utf8');
  const lines = text.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  const truncated = lines.length > MAX_SYNTHETIC_LINES || text.length > MAX_DIFF_CHARS;
  const shown = lines.slice(0, MAX_SYNTHETIC_LINES);
  const header = [
    `diff --git a/${filePath} b/${filePath}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${filePath}`,
  ];
  if (shown.length > 0) {
    header.push(`@@ -0,0 +1,${shown.length} @@`);
    for (const line of shown) header.push(`+${line}`);
  }
  if (truncated) header.push('... [file truncated for display]');
  return { ...capDiff(`${header.join('\n')}\n`), untracked: true };
}

async function resolveRepositoryFilePath(root, filePath) {
  try {
    return (await resolveSafe(root, filePath)).abs;
  } catch {
    throw new Error('Requested path is outside the repository.');
  }
}

async function lstatOrNull(targetPath) {
  try {
    return await fs.lstat(targetPath);
  } catch {
    return null;
  }
}

async function diffForTrackedFile({ root, filePath, hasHead, abs, lstat }) {
  if (!hasHead) return diffForUnbornHead({ root, filePath, abs, lstat });
  const result = await runGitCommand(root, ['diff', 'HEAD', '--no-ext-diff', '--no-color', '--', filePath]);
  if (!result.ok) {
    return {
      isRepo: true,
      path: filePath,
      tracked: true,
      diff: '',
      error: (result.stderr || result.message || 'Could not read diff.').trim().split('\n')[0],
    };
  }
  if (result.stdout) return { isRepo: true, path: filePath, tracked: true, ...capDiff(result.stdout) };
  return {
    isRepo: true,
    path: filePath,
    tracked: true,
    diff: '',
    note: 'No textual diff is available for this change (it may be a binary or mode-only change).',
  };
}

async function diffForUnbornHead({ root, filePath, abs, lstat }) {
  if (lstat && (lstat.isFile() || lstat.isSymbolicLink())) {
    const synthetic = await buildSyntheticNewFileDiff(root, filePath, abs);
    return { isRepo: true, path: filePath, tracked: true, ...synthetic };
  }
  const cached = await runGitCommand(root, ['diff', '--cached', '--no-ext-diff', '--no-color', '--', filePath]);
  if (cached.ok && cached.stdout) {
    return { isRepo: true, path: filePath, tracked: true, ...capDiff(cached.stdout) };
  }
  return {
    isRepo: true,
    path: filePath,
    tracked: true,
    diff: '',
    note: 'No textual diff is available for this file yet.',
  };
}

async function getFileDiff(workspace, filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('A file path is required.');
  }
  const info = await getRepositoryInfo(workspace);
  if (!info.isRepo) return { isRepo: false, reason: info.reason, path: filePath, diff: '' };

  const root = info.root;
  const abs = await resolveRepositoryFilePath(root, filePath);
  const lstat = await lstatOrNull(abs);
  const tracked = (await runGitCommand(root, ['ls-files', '--error-unmatch', '--', filePath])).ok;

  if (!tracked) {
    const synthetic = await buildSyntheticNewFileDiff(root, filePath, abs);
    return { isRepo: true, path: filePath, tracked: false, ...synthetic };
  }
  return diffForTrackedFile({ root, filePath, hasHead: info.hasHead, abs, lstat });
}

async function requireRepository(workspace: any, filePath: any) {
  const info = await getRepositoryInfo(workspace);
  if (!info.isRepo) throw new Error(info.reason || 'Not a git repository.');
  const safe = await resolveSafe(info.root, filePath);
  return { info, safe };
}

function firstLine(value: any): string {
  return String(value || '').trim().split('\n')[0] || 'Git command failed.';
}

async function stageFile(workspace: any, filePath: any) {
  const { info } = await requireRepository(workspace, filePath);
  const result = await runGitCommand(info.root, ['add', '--', filePath]);
  if (!result.ok) throw new Error(firstLine(result.stderr || result.message));
  return getRepositoryStatus(workspace);
}

async function unstageFile(workspace: any, filePath: any) {
  const { info } = await requireRepository(workspace, filePath);
  const args = info.hasHead ? ['reset', '-q', 'HEAD', '--', filePath] : ['rm', '--cached', '-q', '--', filePath];
  const result = await runGitCommand(info.root, args);
  if (!result.ok) throw new Error(firstLine(result.stderr || result.message));
  return getRepositoryStatus(workspace);
}

async function revertFile(workspace: any, filePath: any) {
  const { info, safe } = await requireRepository(workspace, filePath);
  const tracked = (await runGitCommand(info.root, ['ls-files', '--error-unmatch', '--', filePath])).ok;
  if (!tracked) {
    await fs.rm(safe.abs, { recursive: true, force: true });
  } else if (info.hasHead) {
    const result = await runGitCommand(info.root, ['restore', '--source=HEAD', '--staged', '--worktree', '--', filePath]);
    if (!result.ok) throw new Error(firstLine(result.stderr || result.message));
  } else {
    await runGitCommand(info.root, ['rm', '--cached', '-q', '--', filePath]);
    await fs.rm(safe.abs, { recursive: true, force: true });
  }
  return getRepositoryStatus(workspace);
}

async function commitChanges(workspace: any, message: any) {
  if (typeof message !== 'string' || !message.trim()) throw new Error('Commit message must not be empty.');
  const info = await getRepositoryInfo(workspace);
  if (!info.isRepo) throw new Error(info.reason || 'Not a git repository.');
  const add = await runGitCommand(info.root, ['add', '-A']);
  if (!add.ok) throw new Error(firstLine(add.stderr || add.message));
  const commit = await runGitCommand(info.root, ['commit', '-m', message.trim()]);
  if (!commit.ok) throw new Error(firstLine(commit.stderr || commit.message));
  return { status: await getRepositoryStatus(workspace), output: (commit.stdout || '').trim() };
}

async function createBranch(workspace: any, branchName: any) {
  if (typeof branchName !== 'string' || !/^[A-Za-z0-9._/-]+$/.test(branchName.trim()) || branchName.trim().startsWith('-')) {
    throw new Error('Invalid branch name.');
  }
  const info = await getRepositoryInfo(workspace);
  if (!info.isRepo) throw new Error(info.reason || 'Not a git repository.');
  const result = await runGitCommand(info.root, ['checkout', '-b', branchName.trim()]);
  if (!result.ok) throw new Error(firstLine(result.stderr || result.message));
  return getRepositoryStatus(workspace);
}

module.exports = {
  getRepositoryInfo,
  getRepositoryStatus,
  getFileDiff,
  stageFile,
  unstageFile,
  revertFile,
  commitChanges,
  createBranch,
  parseGitPorcelainStatus,
  classifyGitFileStatus,
  runGitCommand,
  MAX_STATUS_FILES,
  MAX_DIFF_CHARS,
};
