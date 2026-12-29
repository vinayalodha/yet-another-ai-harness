const META_PREFIXES = [
  'diff --git ',
  'index ',
  'new file mode ',
  'deleted file mode ',
  'old mode ',
  'new mode ',
  'similarity index ',
  'dissimilarity index ',
  'rename from ',
  'rename to ',
  'copy from ',
  'copy to ',
];

export function parseUnifiedDiff(diff) {
  const text = String(diff || '').replace(/\r\n?/g, '\n');
  if (!text) return [];
  const lines = text.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();

  const rows = [];
  let oldLine = 0;
  let newLine = 0;
  let inHunk = false;

  for (const line of lines) {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      inHunk = true;
      rows.push({ type: 'hunk', text: line, oldNo: null, newNo: null });
      continue;
    }

    if (META_PREFIXES.some((prefix) => line.startsWith(prefix))) {
      inHunk = false;
      rows.push({ type: 'meta', text: line, oldNo: null, newNo: null });
      continue;
    }

    if (line.startsWith('--- ') || line.startsWith('+++ ')) {
      inHunk = false;
      rows.push({ type: 'file', text: line, oldNo: null, newNo: null });
      continue;
    }

    if (!inHunk) {
      rows.push({ type: 'meta', text: line, oldNo: null, newNo: null });
      continue;
    }

    if (line.startsWith('+')) {
      rows.push({ type: 'add', text: line.slice(1), oldNo: null, newNo: newLine });
      newLine += 1;
    } else if (line.startsWith('-')) {
      rows.push({ type: 'del', text: line.slice(1), oldNo: oldLine, newNo: null });
      oldLine += 1;
    } else if (line.startsWith(' ')) {
      rows.push({ type: 'ctx', text: line.slice(1), oldNo: oldLine, newNo: newLine });
      oldLine += 1;
      newLine += 1;
    } else if (line.startsWith('\\')) {
      rows.push({ type: 'meta', text: line, oldNo: null, newNo: null });
    } else {
      rows.push({ type: 'meta', text: line, oldNo: null, newNo: null });
    }
  }

  return rows;
}
