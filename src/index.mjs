import {
  getBranches,
  getCommitDetail,
  getCommitLog,
  getFileDiff,
  getRepoStatus,
  stageFile,
  unstageFile,
} from './git-core.mjs';

export const name = 'diff-review';
export const inject = ['webServer'];

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const err = new Error('Payload too large');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const err = new Error('Invalid JSON');
    err.status = 400;
    throw err;
  }
}

export async function apply(ctx) {
  const defaultCwd = () => process.env.DSH_DIFF_REVIEW_CWD || process.cwd();

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/diff-review-api',
    handler: async (req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        const sub = url.pathname.slice('/diff-review-api'.length) || '/';
        const qCwd = url.searchParams.get('cwd') || defaultCwd();

        if (req.method === 'GET' && sub === '/status') {
          sendJson(res, 200, await getRepoStatus(qCwd));
          return;
        }
        if (req.method === 'GET' && sub === '/diff') {
          const file = url.searchParams.get('file') || '';
          const staged = url.searchParams.get('staged') === '1' || url.searchParams.get('staged') === 'true';
          sendJson(res, 200, await getFileDiff(qCwd, file, { staged }));
          return;
        }
        if (req.method === 'GET' && sub === '/log') {
          const limit = Number(url.searchParams.get('limit') || '20');
          sendJson(res, 200, await getCommitLog(qCwd, limit));
          return;
        }
        if (req.method === 'GET' && sub === '/branches') {
          sendJson(res, 200, await getBranches(qCwd));
          return;
        }
        if (req.method === 'GET' && sub === '/commit') {
          const hash = url.searchParams.get('hash') || '';
          sendJson(res, 200, await getCommitDetail(qCwd, hash));
          return;
        }
        if (req.method === 'POST' && (sub === '/stage' || sub === '/unstage')) {
          const body = await readJsonBody(req);
          const targetCwd = body.cwd || defaultCwd();
          const out = sub === '/stage'
            ? await stageFile(targetCwd, body.file)
            : await unstageFile(targetCwd, body.file);
          sendJson(res, 200, out);
          return;
        }
        sendJson(res, 404, { ok: false, error: `Unknown endpoint: ${sub}` });
      } catch (error) {
        const msg = String(error?.stderr || error?.message || error);
        sendJson(res, error?.status ?? 400, { ok: false, error: msg });
      }
    },
  }), 'diff-review: http api');

  ctx.inject(['commands'], (cmdCtx) => {
    const commands = cmdCtx.commands;
    if (!commands || typeof commands.register !== 'function') return;

    cmdCtx.effect(() => commands.register({
      name: 'diff',
      description: 'Inspect current Git status or a file diff without consuming LLM tokens',
      input: '[relative-file-path]',
      handler: async (inv) => {
        const arg = String(inv?.rawInput ?? '').trim();
        try {
          if (!arg) {
            const st = await getRepoStatus(defaultCwd());
            if (!st.count) return { kind: 'success', text: `Branch ${st.branch} is clean.` };
            const rows = st.files.slice(0, 30).map((f) => `${f.indexStatus}${f.worktreeStatus} ${f.path}`);
            return { kind: 'success', text: `Branch ${st.branch} (${st.count} changed):\n${rows.join('\n')}` };
          }
          const d = await getFileDiff(defaultCwd(), arg);
          if (!d.raw.trim()) return { kind: 'success', text: `No unstaged diff for ${d.file}.` };
          return {
            kind: 'success',
            text: `${d.file} (+${d.additions} / -${d.deletions}, ${d.hunks.length} hunk(s)):\n${d.raw.slice(0, 2800)}`,
          };
        } catch (err) {
          return { kind: 'error', text: `Git diff error: ${err.message}` };
        }
      },
    }), 'diff-review: /diff');

    cmdCtx.effect(() => commands.register({
      name: 'git-log',
      description: 'Show recent Git commits (zero LLM tokens)',
      input: '[count]',
      handler: async (inv) => {
        const n = Number(String(inv?.rawInput ?? '').trim()) || 10;
        try {
          const out = await getCommitLog(defaultCwd(), n);
          if (!out.commits.length) return { kind: 'success', text: 'No commits in repository yet.' };
          const text = out.commits.map((c) => `• ${c.hash} (${c.relDate}) ${c.subject} — ${c.author}`).join('\n');
          return { kind: 'success', text };
        } catch (err) {
          return { kind: 'error', text: `Git log error: ${err.message}` };
        }
      },
    }), 'diff-review: /git-log');

    cmdCtx.effect(() => commands.register({
      name: 'git-branches',
      description: 'List local Git branches sorted by latest commit (zero LLM tokens)',
      handler: async () => {
        try {
          const out = await getBranches(defaultCwd());
          if (!out.branches.length) return { kind: 'success', text: 'No local branches found.' };
          const text = out.branches
            .map((b) => `${b.current ? '* ' : '  '}${b.name} (${b.hash}, ${b.relDate}) — ${b.subject}`)
            .join('\n');
          return { kind: 'success', text };
        } catch (err) {
          return { kind: 'error', text: `Git branches error: ${err.message}` };
        }
      },
    }), 'diff-review: /git-branches');

    cmdCtx.effect(() => commands.register({
      name: 'git-show',
      description: 'Inspect changed files and line counts of a Git commit hash (zero LLM tokens)',
      input: '<commit-hash>',
      handler: async (inv) => {
        const hash = String(inv?.rawInput ?? '').trim();
        if (!hash) return { kind: 'error', text: 'Usage: /git-show <commit-hash>' };
        try {
          const c = await getCommitDetail(defaultCwd(), hash);
          const fileRows = c.files.slice(0, 25).map((f) => `  • ${f.file} (+${f.additions} / -${f.deletions})`);
          const text = [
            `Commit ${c.hash} · ${c.subject}`,
            `Author: ${c.author} (${c.relDate}) · +${c.additions} / -${c.deletions} across ${c.fileCount} file(s)`,
            ...fileRows,
          ].join('\n');
          return { kind: 'success', text };
        } catch (err) {
          return { kind: 'error', text: `Git show error: ${err.message}` };
        }
      },
    }), 'diff-review: /git-show');
  });
}
