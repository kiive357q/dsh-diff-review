/**
 * Safe, zero-shell-interpolation Git inspection, commit review, branch listing & diff parser.
 */

import { execFile } from 'node:child_process';
import { isAbsolute, normalize, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { parseMultiFileDiff, parseUnifiedDiff } from './diff-parser.mjs';

export { parseMultiFileDiff, parseUnifiedDiff };

const execFileAsync = promisify(execFile);

export async function runGit(cwd, args, maxBuffer = 6 * 1024 * 1024) {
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

export function validateCommitHash(hash) {
  const raw = String(hash || '').trim();
  if (!/^[0-9a-f]{4,40}$/i.test(raw)) {
    throw new Error('Invalid commit hash (expected 4-40 hex chars)');
  }
  return raw;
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

export async function getBranches(cwd) {
  const root = await resolveRepoRoot(cwd);
  const sep = '\x1f';
  let stdout = '';
  try {
    const res = await runGit(root, [
      'for-each-ref',
      '--sort=-committerdate',
      `--format=%(HEAD)${sep}%(refname:short)${sep}%(objectname:short)${sep}%(committerdate:relative)${sep}%(subject)`,
      'refs/heads',
    ]);
    stdout = res.stdout;
  } catch {
    return { ok: true, root, branches: [] };
  }
  const branches = stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((ln) => {
      const [head, name, hash, relDate, subject] = ln.split(sep);
      return {
        current: head === '*',
        name,
        hash,
        relDate,
        subject,
      };
    });
  return { ok: true, root, branches };
}

export async function getCommitDetail(cwd, hash) {
  const root = await resolveRepoRoot(cwd);
  const safeHash = validateCommitHash(hash);
  const sep = '\x1f';
  const { stdout: metaRaw } = await runGit(root, [
    'show',
    '-s',
    `--format=%H${sep}%h${sep}%an${sep}%ad${sep}%ar${sep}%s`,
    '--date=iso-strict',
    safeHash,
  ]);
  const [fullHash, shortHash, author, isoDate, relDate, subject] = metaRaw.trim().split(sep);
  const { stdout: patchRaw } = await runGit(root, [
    'show',
    '--no-color',
    '--format=',
    '-U3',
    safeHash,
  ]);
  const files = parseMultiFileDiff(patchRaw);
  const additions = files.reduce((acc, f) => acc + f.additions, 0);
  const deletions = files.reduce((acc, f) => acc + f.deletions, 0);
  return {
    ok: true,
    root,
    hash: shortHash || safeHash,
    fullHash: fullHash || safeHash,
    author: author || '',
    isoDate: isoDate || '',
    relDate: relDate || '',
    subject: subject || '',
    additions,
    deletions,
    fileCount: files.length,
    files,
  };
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
