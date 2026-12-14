import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildSideBySideRows, parseMultiFileDiff, parseUnifiedDiff } from '../src/diff-parser.mjs';
import {
  getBranches,
  getCommitDetail,
  getCommitLog,
  getFileDiff,
  getRepoStatus,
  runGit,
  stageFile,
  unstageFile,
  validateCommitHash,
  validateRepoRelativePath,
} from '../src/git-core.mjs';
import { apply } from '../src/index.mjs';

test('parseUnifiedDiff, buildSideBySideRows, path & commit hash validation work accurately', () => {
  const sample = [
    'diff --git a/app.js b/app.js',
    '--- a/app.js',
    '+++ b/app.js',
    '@@ -1,3 +1,4 @@ function demo()',
    ' const a = 1;',
    '-const b = 2;',
    '+const b = 20;',
    '+const c = 30;',
    ' export { a, b };',
  ].join('\n');
  const parsed = parseUnifiedDiff(sample);
  assert.equal(parsed.additions, 2);
  assert.equal(parsed.deletions, 1);
  assert.equal(parsed.hunks.length, 1);
  assert.equal(parsed.hunks[0].lines.length, 5);

  const sbs = buildSideBySideRows(parsed.hunks[0]);
  assert.equal(sbs.length, 4);
  assert.equal(sbs[1].left.type, 'del');
  assert.equal(sbs[1].right.type, 'add');
  assert.equal(sbs[2].left.type, 'empty');
  assert.equal(sbs[2].right.text, 'const c = 30;');

  const multi = parseMultiFileDiff(sample + '\ndiff --git a/b.txt b/b.txt\n@@ -1,1 +1,1 @@\n-old\n+new\n');
  assert.equal(multi.length, 2);
  assert.equal(multi[1].file, 'b.txt');

  assert.throws(() => validateRepoRelativePath('/repo', '../outside.txt'));
  assert.throws(() => validateRepoRelativePath('/repo', '-flag'));
  assert.equal(validateRepoRelativePath('/repo', 'src/index.js'), 'src/index.js');

  assert.equal(validateCommitHash('a1b2c3d'), 'a1b2c3d');
  assert.throws(() => validateCommitHash('--exec=bad'));
  assert.throws(() => validateCommitHash('abc'));
});

test('real temporary git repository E2E: status, diff, staging, branches, commit detail, API & slash commands', async () => {
  await mkdir('.cache', { recursive: true });
  const repo = await mkdtemp(resolve('.cache/diff-test-'));
  await runGit(repo, ['init', '-b', 'main']);
  await runGit(repo, ['config', 'user.email', 'test@example.com']);
  await runGit(repo, ['config', 'user.name', 'Test User']);
  await writeFile(join(repo, 'hello.js'), 'const x = 1;\nconsole.log(x);\n', 'utf8');
  await runGit(repo, ['add', 'hello.js']);
  await runGit(repo, ['commit', '-m', 'init commit']);

  // Create a second branch and a second commit on main
  await runGit(repo, ['branch', 'feat/demo']);
  await writeFile(join(repo, 'extra.txt'), 'line1\nline2\n', 'utf8');
  await runGit(repo, ['add', 'extra.txt']);
  await runGit(repo, ['commit', '-m', 'add extra file']);

  // Modify file in working tree
  await writeFile(join(repo, 'hello.js'), 'const x = 42;\nconsole.log(x);\nconst y = 7;\n', 'utf8');

  const st = await getRepoStatus(repo);
  assert.equal(st.ok, true);
  assert.equal(st.branch, 'main');
  assert.equal(st.files.length, 1);
  assert.equal(st.files[0].path, 'hello.js');

  const d1 = await getFileDiff(repo, 'hello.js');
  assert.equal(d1.additions, 2);
  assert.equal(d1.deletions, 1);

  await stageFile(repo, 'hello.js');
  const dStaged = await getFileDiff(repo, 'hello.js', { staged: true });
  assert.equal(dStaged.additions, 2);
  await unstageFile(repo, 'hello.js');

  const log = await getCommitLog(repo, 5);
  assert.equal(log.commits.length, 2);
  const latestHash = log.commits[0].hash;

  const branches = await getBranches(repo);
  assert.equal(branches.branches.length, 2);
  assert.ok(branches.branches.some((b) => b.name === 'main' && b.current));
  assert.ok(branches.branches.some((b) => b.name === 'feat/demo' && !b.current));

  const detail = await getCommitDetail(repo, latestHash);
  assert.equal(detail.ok, true);
  assert.equal(detail.subject, 'add extra file');
  assert.equal(detail.fileCount, 1);
  assert.equal(detail.files[0].file, 'extra.txt');
  assert.equal(detail.files[0].additions, 2);

  const prevCwd = process.env.DSH_DIFF_REVIEW_CWD;
  process.env.DSH_DIFF_REVIEW_CWD = repo;
  try {
    let route;
    const cmds = new Map();
    const ctx = {
      webServer: { register: (r) => { route = r; return () => {}; } },
      effect: (fn) => fn(),
      inject: (_deps, fn) => fn({
        commands: { register: (c) => { cmds.set(c.name, c); return () => {}; } },
        effect: (f) => f(),
      }),
    };
    await apply(ctx);

    const slashDiff = await cmds.get('diff').handler({ rawInput: 'hello.js' });
    assert.equal(slashDiff.kind, 'success');
    assert.ok(slashDiff.text.includes('+2 / -1'));

    const slashBranches = await cmds.get('git-branches').handler({ rawInput: '' });
    assert.equal(slashBranches.kind, 'success');
    assert.ok(slashBranches.text.includes('* main'));
    assert.ok(slashBranches.text.includes('feat/demo'));

    const slashShow = await cmds.get('git-show').handler({ rawInput: latestHash });
    assert.equal(slashShow.kind, 'success');
    assert.ok(slashShow.text.includes('extra.txt'));

    // HTTP /branches & /commit
    let code, body;
    const reqBr = Readable.from([]);
    reqBr.method = 'GET';
    reqBr.url = `/diff-review-api/branches?cwd=${encodeURIComponent(repo)}`;
    await route.handler(reqBr, { writeHead: (c) => { code = c; }, end: (v) => { body = JSON.parse(v); } });
    assert.equal(code, 200);
    assert.equal(body.branches.length, 2);

    const reqCommit = Readable.from([]);
    reqCommit.method = 'GET';
    reqCommit.url = `/diff-review-api/commit?cwd=${encodeURIComponent(repo)}&hash=${latestHash}`;
    await route.handler(reqCommit, { writeHead: (c) => { code = c; }, end: (v) => { body = JSON.parse(v); } });
    assert.equal(code, 200);
    assert.equal(body.subject, 'add extra file');

    // Reject malicious commit hash
    const reqBad = Readable.from([]);
    reqBad.method = 'GET';
    reqBad.url = `/diff-review-api/commit?cwd=${encodeURIComponent(repo)}&hash=--help`;
    await route.handler(reqBad, { writeHead: (c) => { code = c; }, end: (v) => { body = JSON.parse(v); } });
    assert.equal(code, 400);
    assert.equal(body.ok, false);
  } finally {
    if (prevCwd === undefined) delete process.env.DSH_DIFF_REVIEW_CWD;
    else process.env.DSH_DIFF_REVIEW_CWD = prevCwd;
  }
});
