const fs = require('node:fs/promises');
const fssync = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { resolveSafe } = require('./codingToolExecutor');

const MAX_CHECKPOINTS = 30;
const MAX_SNAPSHOT_FILES = 1200;
const MAX_SNAPSHOT_BYTES = 20 * 1024 * 1024;
const IGNORED_DIRS = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.cache',
  '.venv',
  'venv',
  '__pycache__',
  'target',
]);

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

class CheckpointService {
  dir: string;

  constructor(userDataDir: string) {
    this.dir = path.join(userDataDir, 'checkpoints');
  }

  _checkpointDir(id: string): string {
    return path.join(this.dir, id);
  }

  async _writeMeta(id: string, meta: any): Promise<void> {
    const dir = this._checkpointDir(id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
  }

  async _prune(): Promise<void> {
    let entries: string[] = [];
    try {
      entries = await fs.readdir(this.dir);
    } catch {
      return;
    }
    const metas: any[] = [];
    for (const name of entries) {
      try {
        const raw = await fs.readFile(path.join(this.dir, name, 'meta.json'), 'utf8');
        metas.push(JSON.parse(raw));
      } catch {}
    }
    metas.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    for (const meta of metas.slice(MAX_CHECKPOINTS)) {
      await fs.rm(this._checkpointDir(meta.id), { recursive: true, force: true }).catch(() => {});
    }
  }

  async _captureFileCheckpoint({ chatId, runId, tool, args, workspace }: any): Promise<any> {
    const safe = await resolveSafe(workspace, args && args.path);
    const id = `cp-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const dir = this._checkpointDir(id);
    await fs.mkdir(dir, { recursive: true });
    const existed = await pathExists(safe.abs);
    if (existed) await fs.copyFile(safe.abs, path.join(dir, 'backup.bin'));
    const meta = {
      id,
      chatId,
      runId,
      tool,
      label: `Before ${tool}: ${safe.display}`,
      mode: 'file',
      workspace: safe.root,
      relativePath: safe.display,
      existed,
      restorable: true,
      createdAt: new Date().toISOString(),
    };
    await this._writeMeta(id, meta);
    return meta;
  }

  async _copyTree(sourceRoot: string, destRoot: string): Promise<{ files: number; bytes: number; truncated: boolean }> {
    let files = 0;
    let bytes = 0;
    let truncated = false;
    const walk = async (relativeDir: string) => {
      if (truncated) return;
      const sourceDir = path.join(sourceRoot, relativeDir);
      let entries: any[] = [];
      try {
        entries = await fs.readdir(sourceDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (truncated) return;
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;
        if (!entry.isDirectory() && !entry.isFile()) continue;
        const relativePath = relativeDir ? path.join(relativeDir, entry.name) : entry.name;
        if (entry.isDirectory()) {
          await walk(relativePath);
          continue;
        }
        let stat;
        try {
          stat = await fs.stat(path.join(sourceRoot, relativePath));
        } catch {
          continue;
        }
        if (files >= MAX_SNAPSHOT_FILES || bytes + stat.size > MAX_SNAPSHOT_BYTES) {
          truncated = true;
          return;
        }
        const destination = path.join(destRoot, relativePath);
        await fs.mkdir(path.dirname(destination), { recursive: true });
        await fs.copyFile(path.join(sourceRoot, relativePath), destination);
        files += 1;
        bytes += stat.size;
      }
    };
    await walk('');
    return { files, bytes, truncated };
  }

  async _captureWorkspaceCheckpoint({ chatId, runId, tool, workspace, command }: any): Promise<any> {
    const safe = await resolveSafe(workspace, '.');
    const id = `cp-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const dir = this._checkpointDir(id);
    const snapshotDir = path.join(dir, 'snapshot');
    await fs.mkdir(snapshotDir, { recursive: true });
    const result = await this._copyTree(safe.root, snapshotDir);
    if (result.truncated) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      return {
        id: null,
        tool,
        label: `Before ${tool}: workspace snapshot skipped (too large)`,
        mode: 'workspace',
        restorable: false,
        createdAt: new Date().toISOString(),
      };
    }
    const meta = {
      id,
      chatId,
      runId,
      tool,
      label: `Before ${tool}: ${String(command || 'workspace').replace(/\s+/g, ' ').slice(0, 56)}`,
      mode: 'workspace',
      workspace: safe.root,
      files: result.files,
      bytes: result.bytes,
      restorable: true,
      createdAt: new Date().toISOString(),
    };
    await this._writeMeta(id, meta);
    return meta;
  }

  async captureBeforeTool({ chatId, runId, tool, args, workspace }: any): Promise<any> {
    let meta = null;
    if (tool === 'write_file' || tool === 'edit_file') {
      meta = await this._captureFileCheckpoint({ chatId, runId, tool, args, workspace });
    } else if (tool === 'run_command') {
      meta = await this._captureWorkspaceCheckpoint({ chatId, runId, tool, workspace, command: args && args.command });
    }
    if (meta && meta.id) await this._prune();
    return meta;
  }

  async list(chatId?: string): Promise<any[]> {
    let entries: string[] = [];
    try {
      entries = await fs.readdir(this.dir);
    } catch {
      return [];
    }
    const metas: any[] = [];
    for (const name of entries) {
      try {
        const meta = JSON.parse(await fs.readFile(path.join(this.dir, name, 'meta.json'), 'utf8'));
        if (!chatId || meta.chatId === chatId) metas.push(meta);
      } catch {}
    }
    return metas.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  async _restoreFile(meta: any): Promise<void> {
    const safe = await resolveSafe(meta.workspace, meta.relativePath);
    if (meta.existed) {
      const backup = path.join(this._checkpointDir(meta.id), 'backup.bin');
      if (!(await pathExists(backup))) throw new Error('Checkpoint backup file is missing.');
      await fs.mkdir(path.dirname(safe.abs), { recursive: true });
      await fs.copyFile(backup, safe.abs);
    } else if (await pathExists(safe.abs)) {
      const stat = await fs.stat(safe.abs);
      if (stat.isDirectory()) await fs.rm(safe.abs, { recursive: true, force: true });
      else await fs.unlink(safe.abs);
    }
  }

  async _restoreWorkspace(meta: any): Promise<void> {
    const safe = await resolveSafe(meta.workspace, '.');
    const snapshotDir = path.join(this._checkpointDir(meta.id), 'snapshot');
    const snapshotFiles = new Set<string>();
    const restoreTree = async (relativeDir: string) => {
      const sourceDir = path.join(snapshotDir, relativeDir);
      let entries: any[] = [];
      try {
        entries = await fs.readdir(sourceDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const relativePath = relativeDir ? path.join(relativeDir, entry.name) : entry.name;
        if (entry.isDirectory()) {
          await restoreTree(relativePath);
        } else if (entry.isFile()) {
          snapshotFiles.add(relativePath.split(path.sep).join('/'));
          const destination = path.join(safe.root, relativePath);
          await fs.mkdir(path.dirname(destination), { recursive: true });
          await fs.copyFile(path.join(sourceDir, entry.name), destination);
        }
      }
    };
    await restoreTree('');
    const removeExtra = async (relativeDir: string) => {
      const dir = path.join(safe.root, relativeDir);
      let entries: any[] = [];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;
        const relativePath = relativeDir ? path.join(relativeDir, entry.name) : entry.name;
        if (entry.isDirectory()) {
          await removeExtra(relativePath);
          try {
            const remaining = await fs.readdir(path.join(safe.root, relativePath));
            if (remaining.length === 0) await fs.rmdir(path.join(safe.root, relativePath));
          } catch {}
        } else if (entry.isFile()) {
          const key = relativePath.split(path.sep).join('/');
          if (!snapshotFiles.has(key)) await fs.unlink(path.join(safe.root, relativePath)).catch(() => {});
        }
      }
    };
    await removeExtra('');
  }

  async restore(id: string): Promise<any> {
    const metaPath = path.join(this._checkpointDir(id), 'meta.json');
    let meta;
    try {
      meta = JSON.parse(await fs.readFile(metaPath, 'utf8'));
    } catch {
      throw new Error('Checkpoint not found.');
    }
    if (!meta.restorable) throw new Error('This checkpoint is not restorable.');
    if (meta.mode === 'file') await this._restoreFile(meta);
    else if (meta.mode === 'workspace') await this._restoreWorkspace(meta);
    meta.restoredAt = new Date().toISOString();
    await this._writeMeta(id, meta);
    return meta;
  }
}

module.exports = { CheckpointService };
