/**
 * Pure, zero-dependency unified diff & side-by-side alignment parser (browser + Node safe).
 */

export function parseUnifiedDiff(diffText) {
  const lines = String(diffText || '').split(/\r?\n/);
  const hunks = [];
  let current = null;
  let oldLine = 0;
  let newLine = 0;
  let additions = 0;
  let deletions = 0;

  for (const line of lines) {
    const hdr = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(line);
    if (hdr) {
      oldLine = Number(hdr[1]);
      newLine = Number(hdr[3]);
      current = {
        header: line,
        oldStart: oldLine,
        oldCount: Number(hdr[2] ?? 1),
        newStart: newLine,
        newCount: Number(hdr[4] ?? 1),
        context: hdr[5].trim(),
        lines: [],
      };
      hunks.push(current);
      continue;
    }
    if (!current) continue;
    if (line.startsWith('+') && !line.startsWith('+++')) {
      additions += 1;
      current.lines.push({ type: 'add', text: line.slice(1), oldLine: null, newLine: newLine++ });
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      deletions += 1;
      current.lines.push({ type: 'del', text: line.slice(1), oldLine: oldLine++, newLine: null });
    } else if (line.startsWith(' ')) {
      current.lines.push({ type: 'ctx', text: line.slice(1), oldLine: oldLine++, newLine: newLine++ });
    }
  }
  return { additions, deletions, hunks };
}

export function parseMultiFileDiff(diffText) {
  const text = String(diffText || '');
  const parts = text.split(/^diff --git /m).slice(1);
  const files = [];
  for (const part of parts) {
    const firstNl = part.indexOf('\n');
    const headerLine = firstNl >= 0 ? part.slice(0, firstNl) : part;
    const match = /^a\/(.+?)\s+b\/(.+)$/.exec(headerLine.trim());
    const file = match ? match[2] : headerLine.trim();
    const parsed = parseUnifiedDiff(part);
    files.push({
      file,
      additions: parsed.additions,
      deletions: parsed.deletions,
      hunks: parsed.hunks,
    });
  }
  return files;
}

export function buildSideBySideRows(hunk) {
  const lines = hunk?.lines || [];
  const rows = [];
  let i = 0;
  while (i < lines.length) {
    const ln = lines[i];
    if (ln.type === 'ctx') {
      rows.push({
        left: { ln: ln.oldLine, text: ln.text, type: 'ctx' },
        right: { ln: ln.newLine, text: ln.text, type: 'ctx' },
      });
      i += 1;
      continue;
    }
    // Pair consecutive deletions and additions side by side
    const dels = [];
    const adds = [];
    while (i < lines.length && lines[i].type === 'del') {
      dels.push(lines[i]);
      i += 1;
    }
    while (i < lines.length && lines[i].type === 'add') {
      adds.push(lines[i]);
      i += 1;
    }
    const maxLen = Math.max(dels.length, adds.length);
    for (let k = 0; k < maxLen; k += 1) {
      const d = dels[k];
      const a = adds[k];
      rows.push({
        left: d ? { ln: d.oldLine, text: d.text, type: 'del' } : { ln: null, text: '', type: 'empty' },
        right: a ? { ln: a.newLine, text: a.text, type: 'add' } : { ln: null, text: '', type: 'empty' },
      });
    }
  }
  return rows;
}
