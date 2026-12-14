/**
 * Safe, zero-shell-interpolation Git inspection & unified diff hunk parser.
 */

import { execFile } from 'node:child_process';
import { isAbsolute, normalize, relative, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export async function runGit(cwd, args, maxBuffer = 4 * 1024 * 1024) {
  const { stdout, stderr } = await execFileAsync('git', args, {
    cwd,
    maxBuffer,
    windowsHide: true,
  });
  return { stdout, stderr };
}

export async function resolveRepoRoot(cwd) {
  const target = resolve(String(cwd || process.cwd()));
  const { stdout } = await runGit(target, ['rev-parse', '--show-toplevel']);
  return resolve(stdout.trim());
}

export function validateRepoRelativePath(repoRoot, filePath) {
  const raw = String(filePath || '').trim();
  if (!raw || raw.includes('\0') || raw.startsWith('-') || isAbsolute(raw)) {
    throw new Error('Invalid relative file path');
  }
  const abs = resolve(repoRoot, raw);
  const rel = relative(repoRoot, abs);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error('Path escapes repository root');
  }
  return normalize(rel).replaceAll('\\', '/');
}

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

export async function getRepoStatus(cwd) {
  const root = await resolveRepoRoot(cwd);
  const { stdout } = await runGit(root, ['status', '--porcelain=v1', '-b', '-uall']);
  const lines = stdout.split(/\r?\n/).filter(Boolean);
  let branch = 'HEAD';
  let ahead = 0;
  let behind = 0;
  const files = [];

  for (const line of lines) {
    if (line.startsWith('## ')) {
      const rest = line.slice(3);
      const bMatch = /^([^.\s]+)/.exec(rest);
      if (bMatch) branch = bMatch[1];
      const aMatch = /ahead (\d+)/.exec(rest);
      const bhMatch = /behind (\d+)/.exec(rest);
      if (aMatch) ahead = Number(aMatch[1]);
      if (bhMatch) behind = Number(bhMatch[1]);
      continue;
    }
    if (line.length < 4) continue;
    const x = line[0];
    const y = line[1];
    let file = line.slice(3).trim();
    if (file.includes(' -> ')) file = file.split(' -> ').at(-1);
    files.push({
      path: file,
      indexStatus: x,
      worktreeStatus: y,
      staged: x !== ' ' && x !== '?',
      unstaged: y !== ' ' && y !== '?',
      untracked: x === '?' && y === '?',
    });
  }

  return { ok: true, root, branch, ahead, behind, count: files.length, files };
}

export async function getFileDiff(cwd, filePath, { staged = false } = {}) {
  const root = await resolveRepoRoot(cwd);
  const safePath = validateRepoRelativePath(root, filePath);
  const args = ['diff', '--no-color', '-U3'];
  if (staged) args.push('--cached');
  args.push('--', safePath);
  const { stdout } = await runGit(root, args);
  const parsed = parseUnifiedDiff(stdout);
  return { ok: true, root, file: safePath, staged, raw: stdout, ...parsed };
}

export async function getCommitLog(cwd, limit = 15) {
  const root = await resolveRepoRoot(cwd);
  const cap = Math.max(1, Math.min(50, Number(limit) || 15));
  const sep = '\x1f';
  let stdout = '';
  try {
    const res = await runGit(root, ['log', `-n${cap}`, `--pretty=format:%h${sep}%an${sep}%ar${sep}%s`]);
    stdout = res.stdout;
  } catch {
    return { ok: true, root, commits: [] };
  }
  const commits = stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((ln) => {
      const [hash, author, relDate, subject] = ln.split(sep);
      return { hash, author, relDate, subject };
    });
  return { ok: true, root, commits };
}

export async function stageFile(cwd, filePath) {
  const root = await resolveRepoRoot(cwd);
  const safePath = validateRepoRelativePath(root, filePath);
  await runGit(root, ['add', '--', safePath]);
  return { ok: true, root, file: safePath, staged: true };
}

export async function unstageFile(cwd, filePath) {
  const root = await resolveRepoRoot(cwd);
  const safePath = validateRepoRelativePath(root, filePath);
  try {
    await runGit(root, ['restore', '--staged', '--', safePath]);
  } catch {
    await runGit(root, ['reset', 'HEAD', '--', safePath]);
  }
  return { ok: true, root, file: safePath, staged: false };
}
