import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { getCommitLog, getFileDiff, getRepoStatus, parseUnifiedDiff, runGit, stageFile, unstageFile, validateRepoRelativePath } from '../src/git-core.mjs';
import { apply } from '../src/index.mjs';

test('parseUnifiedDiff & path safety validation work accurately', () => {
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

  assert.throws(() => validateRepoRelativePath('/repo', '../outside.txt'));
  assert.throws(() => validateRepoRelativePath('/repo', '-flag'));
  assert.equal(validateRepoRelativePath('/repo', 'src/index.js'), 'src/index.js');
});

test('real temporary git repository end-to-end status, hunk diff, staging, HTTP API, and slash commands', async () => {
  await mkdir('.cache', { recursive: true });
  const repo = await mkdtemp(resolve('.cache/diff-test-'));
  await runGit(repo, ['init', '-b', 'main']);
  await runGit(repo, ['config', 'user.email', 'test@example.com']);
  await runGit(repo, ['config', 'user.name', 'Test User']);
  await writeFile(join(repo, 'hello.js'), 'const x = 1;\nconsole.log(x);\n', 'utf8');
  await runGit(repo, ['add', 'hello.js']);
  await runGit(repo, ['commit', '-m', 'init commit']);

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
  assert.equal(log.commits.length, 1);
  assert.equal(log.commits[0].subject, 'init commit');

  // Host plugin API & slash commands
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

    const slashLog = await cmds.get('git-log').handler({ rawInput: '5' });
    assert.equal(slashLog.kind, 'success');
    assert.ok(slashLog.text.includes('init commit'));

    let code, body;
    const req = Readable.from([Buffer.from(JSON.stringify({ cwd: repo, file: 'hello.js' }))]);
    req.method = 'POST';
    req.url = '/diff-review-api/stage';
    await route.handler(req, { writeHead: (c) => { code = c; }, end: (v) => { body = JSON.parse(v); } });
    assert.equal(code, 200);
    assert.equal(body.staged, true);
  } finally {
    if (prevCwd === undefined) delete process.env.DSH_DIFF_REVIEW_CWD;
    else process.env.DSH_DIFF_REVIEW_CWD = prevCwd;
  }
});
