// src/git-core.mjs
import { execFile } from "node:child_process";
import { isAbsolute, normalize, relative, resolve } from "node:path";
import { promisify } from "node:util";

// src/diff-parser.mjs
function parseUnifiedDiff(diffText) {
  const lines = String(diffText || "").split(/\r?\n/);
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
        lines: []
      };
      hunks.push(current);
      continue;
    }
    if (!current) continue;
    if (line.startsWith("+") && !line.startsWith("+++")) {
      additions += 1;
      current.lines.push({ type: "add", text: line.slice(1), oldLine: null, newLine: newLine++ });
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      deletions += 1;
      current.lines.push({ type: "del", text: line.slice(1), oldLine: oldLine++, newLine: null });
    } else if (line.startsWith(" ")) {
      current.lines.push({ type: "ctx", text: line.slice(1), oldLine: oldLine++, newLine: newLine++ });
    }
  }
  return { additions, deletions, hunks };
}
function parseMultiFileDiff(diffText) {
  const text = String(diffText || "");
  const parts = text.split(/^diff --git /m).slice(1);
  const files = [];
  for (const part of parts) {
    const firstNl = part.indexOf("\n");
    const headerLine = firstNl >= 0 ? part.slice(0, firstNl) : part;
    const match = /^a\/(.+?)\s+b\/(.+)$/.exec(headerLine.trim());
    const file = match ? match[2] : headerLine.trim();
    const parsed = parseUnifiedDiff(part);
    files.push({
      file,
      additions: parsed.additions,
      deletions: parsed.deletions,
      hunks: parsed.hunks
    });
  }
  return files;
}

// src/git-core.mjs
var execFileAsync = promisify(execFile);
async function runGit(cwd, args, maxBuffer = 6 * 1024 * 1024) {
  const { stdout, stderr } = await execFileAsync("git", args, {
    cwd,
    maxBuffer,
    windowsHide: true
  });
  return { stdout, stderr };
}
async function resolveRepoRoot(cwd) {
  const target = resolve(String(cwd || process.cwd()));
  const { stdout } = await runGit(target, ["rev-parse", "--show-toplevel"]);
  return resolve(stdout.trim());
}
function validateRepoRelativePath(repoRoot, filePath) {
  const raw = String(filePath || "").trim();
  if (!raw || raw.includes("\0") || raw.startsWith("-") || isAbsolute(raw)) {
    throw new Error("Invalid relative file path");
  }
  const abs = resolve(repoRoot, raw);
  const rel = relative(repoRoot, abs);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error("Path escapes repository root");
  }
  return normalize(rel).replaceAll("\\", "/");
}
function validateCommitHash(hash) {
  const raw = String(hash || "").trim();
  if (!/^[0-9a-f]{4,40}$/i.test(raw)) {
    throw new Error("Invalid commit hash (expected 4-40 hex chars)");
  }
  return raw;
}
async function getRepoStatus(cwd) {
  const root = await resolveRepoRoot(cwd);
  const { stdout } = await runGit(root, ["status", "--porcelain=v1", "-b", "-uall"]);
  const lines = stdout.split(/\r?\n/).filter(Boolean);
  let branch = "HEAD";
  let ahead = 0;
  let behind = 0;
  const files = [];
  for (const line of lines) {
    if (line.startsWith("## ")) {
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
    if (file.includes(" -> ")) file = file.split(" -> ").at(-1);
    files.push({
      path: file,
      indexStatus: x,
      worktreeStatus: y,
      staged: x !== " " && x !== "?",
      unstaged: y !== " " && y !== "?",
      untracked: x === "?" && y === "?"
    });
  }
  return { ok: true, root, branch, ahead, behind, count: files.length, files };
}
async function getFileDiff(cwd, filePath, { staged = false } = {}) {
  const root = await resolveRepoRoot(cwd);
  const safePath = validateRepoRelativePath(root, filePath);
  const args = ["diff", "--no-color", "-U3"];
  if (staged) args.push("--cached");
  args.push("--", safePath);
  const { stdout } = await runGit(root, args);
  const parsed = parseUnifiedDiff(stdout);
  return { ok: true, root, file: safePath, staged, raw: stdout, ...parsed };
}
async function getCommitLog(cwd, limit = 15) {
  const root = await resolveRepoRoot(cwd);
  const cap = Math.max(1, Math.min(50, Number(limit) || 15));
  const sep = "";
  let stdout = "";
  try {
    const res = await runGit(root, ["log", `-n${cap}`, `--pretty=format:%h${sep}%an${sep}%ar${sep}%s`]);
    stdout = res.stdout;
  } catch {
    return { ok: true, root, commits: [] };
  }
  const commits = stdout.split(/\r?\n/).filter(Boolean).map((ln) => {
    const [hash, author, relDate, subject] = ln.split(sep);
    return { hash, author, relDate, subject };
  });
  return { ok: true, root, commits };
}
async function getBranches(cwd) {
  const root = await resolveRepoRoot(cwd);
  const sep = "";
  let stdout = "";
  try {
    const res = await runGit(root, [
      "for-each-ref",
      "--sort=-committerdate",
      `--format=%(HEAD)${sep}%(refname:short)${sep}%(objectname:short)${sep}%(committerdate:relative)${sep}%(subject)`,
      "refs/heads"
    ]);
    stdout = res.stdout;
  } catch {
    return { ok: true, root, branches: [] };
  }
  const branches = stdout.split(/\r?\n/).filter(Boolean).map((ln) => {
    const [head, name2, hash, relDate, subject] = ln.split(sep);
    return {
      current: head === "*",
      name: name2,
      hash,
      relDate,
      subject
    };
  });
  return { ok: true, root, branches };
}
async function getCommitDetail(cwd, hash) {
  const root = await resolveRepoRoot(cwd);
  const safeHash = validateCommitHash(hash);
  const sep = "";
  const { stdout: metaRaw } = await runGit(root, [
    "show",
    "-s",
    `--format=%H${sep}%h${sep}%an${sep}%ad${sep}%ar${sep}%s`,
    "--date=iso-strict",
    safeHash
  ]);
  const [fullHash, shortHash, author, isoDate, relDate, subject] = metaRaw.trim().split(sep);
  const { stdout: patchRaw } = await runGit(root, [
    "show",
    "--no-color",
    "--format=",
    "-U3",
    safeHash
  ]);
  const files = parseMultiFileDiff(patchRaw);
  const additions = files.reduce((acc, f) => acc + f.additions, 0);
  const deletions = files.reduce((acc, f) => acc + f.deletions, 0);
  return {
    ok: true,
    root,
    hash: shortHash || safeHash,
    fullHash: fullHash || safeHash,
    author: author || "",
    isoDate: isoDate || "",
    relDate: relDate || "",
    subject: subject || "",
    additions,
    deletions,
    fileCount: files.length,
    files
  };
}
async function stageFile(cwd, filePath) {
  const root = await resolveRepoRoot(cwd);
  const safePath = validateRepoRelativePath(root, filePath);
  await runGit(root, ["add", "--", safePath]);
  return { ok: true, root, file: safePath, staged: true };
}
async function unstageFile(cwd, filePath) {
  const root = await resolveRepoRoot(cwd);
  const safePath = validateRepoRelativePath(root, filePath);
  try {
    await runGit(root, ["restore", "--staged", "--", safePath]);
  } catch {
    await runGit(root, ["reset", "HEAD", "--", safePath]);
  }
  return { ok: true, root, file: safePath, staged: false };
}

// src/index.mjs
var name = "diff-review";
var inject = ["webServer"];
function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  res.end(body);
}
async function readJsonBody(req, maxBytes = 64 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const err = new Error("Payload too large");
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const err = new Error("Invalid JSON");
    err.status = 400;
    throw err;
  }
}
async function apply(ctx) {
  const defaultCwd = () => process.env.DSH_DIFF_REVIEW_CWD || process.cwd();
  ctx.effect(() => ctx.webServer.register({
    kind: "prefix",
    path: "/diff-review-api",
    handler: async (req, res) => {
      try {
        const url = new URL(req.url, "http://127.0.0.1");
        const sub = url.pathname.slice("/diff-review-api".length) || "/";
        const qCwd = url.searchParams.get("cwd") || defaultCwd();
        if (req.method === "GET" && sub === "/status") {
          sendJson(res, 200, await getRepoStatus(qCwd));
          return;
        }
        if (req.method === "GET" && sub === "/diff") {
          const file = url.searchParams.get("file") || "";
          const staged = url.searchParams.get("staged") === "1" || url.searchParams.get("staged") === "true";
          sendJson(res, 200, await getFileDiff(qCwd, file, { staged }));
          return;
        }
        if (req.method === "GET" && sub === "/log") {
          const limit = Number(url.searchParams.get("limit") || "20");
          sendJson(res, 200, await getCommitLog(qCwd, limit));
          return;
        }
        if (req.method === "GET" && sub === "/branches") {
          sendJson(res, 200, await getBranches(qCwd));
          return;
        }
        if (req.method === "GET" && sub === "/commit") {
          const hash = url.searchParams.get("hash") || "";
          sendJson(res, 200, await getCommitDetail(qCwd, hash));
          return;
        }
        if (req.method === "POST" && (sub === "/stage" || sub === "/unstage")) {
          const body = await readJsonBody(req);
          const targetCwd = body.cwd || defaultCwd();
          const out = sub === "/stage" ? await stageFile(targetCwd, body.file) : await unstageFile(targetCwd, body.file);
          sendJson(res, 200, out);
          return;
        }
        sendJson(res, 404, { ok: false, error: `Unknown endpoint: ${sub}` });
      } catch (error) {
        const msg = String(error?.stderr || error?.message || error);
        sendJson(res, error?.status ?? 400, { ok: false, error: msg });
      }
    }
  }), "diff-review: http api");
  ctx.inject(["commands"], (cmdCtx) => {
    const commands = cmdCtx.commands;
    if (!commands || typeof commands.register !== "function") return;
    cmdCtx.effect(() => commands.register({
      name: "diff",
      description: "Inspect current Git status or a file diff without consuming LLM tokens",
      input: "[relative-file-path]",
      handler: async (inv) => {
        const arg = String(inv?.rawInput ?? "").trim();
        try {
          if (!arg) {
            const st = await getRepoStatus(defaultCwd());
            if (!st.count) return { kind: "success", text: `Branch ${st.branch} is clean.` };
            const rows = st.files.slice(0, 30).map((f) => `${f.indexStatus}${f.worktreeStatus} ${f.path}`);
            return { kind: "success", text: `Branch ${st.branch} (${st.count} changed):
${rows.join("\n")}` };
          }
          const d = await getFileDiff(defaultCwd(), arg);
          if (!d.raw.trim()) return { kind: "success", text: `No unstaged diff for ${d.file}.` };
          return {
            kind: "success",
            text: `${d.file} (+${d.additions} / -${d.deletions}, ${d.hunks.length} hunk(s)):
${d.raw.slice(0, 2800)}`
          };
        } catch (err) {
          return { kind: "error", text: `Git diff error: ${err.message}` };
        }
      }
    }), "diff-review: /diff");
    cmdCtx.effect(() => commands.register({
      name: "git-log",
      description: "Show recent Git commits (zero LLM tokens)",
      input: "[count]",
      handler: async (inv) => {
        const n = Number(String(inv?.rawInput ?? "").trim()) || 10;
        try {
          const out = await getCommitLog(defaultCwd(), n);
          if (!out.commits.length) return { kind: "success", text: "No commits in repository yet." };
          const text = out.commits.map((c) => `\u2022 ${c.hash} (${c.relDate}) ${c.subject} \u2014 ${c.author}`).join("\n");
          return { kind: "success", text };
        } catch (err) {
          return { kind: "error", text: `Git log error: ${err.message}` };
        }
      }
    }), "diff-review: /git-log");
    cmdCtx.effect(() => commands.register({
      name: "git-branches",
      description: "List local Git branches sorted by latest commit (zero LLM tokens)",
      handler: async () => {
        try {
          const out = await getBranches(defaultCwd());
          if (!out.branches.length) return { kind: "success", text: "No local branches found." };
          const text = out.branches.map((b) => `${b.current ? "* " : "  "}${b.name} (${b.hash}, ${b.relDate}) \u2014 ${b.subject}`).join("\n");
          return { kind: "success", text };
        } catch (err) {
          return { kind: "error", text: `Git branches error: ${err.message}` };
        }
      }
    }), "diff-review: /git-branches");
    cmdCtx.effect(() => commands.register({
      name: "git-show",
      description: "Inspect changed files and line counts of a Git commit hash (zero LLM tokens)",
      input: "<commit-hash>",
      handler: async (inv) => {
        const hash = String(inv?.rawInput ?? "").trim();
        if (!hash) return { kind: "error", text: "Usage: /git-show <commit-hash>" };
        try {
          const c = await getCommitDetail(defaultCwd(), hash);
          const fileRows = c.files.slice(0, 25).map((f) => `  \u2022 ${f.file} (+${f.additions} / -${f.deletions})`);
          const text = [
            `Commit ${c.hash} \xB7 ${c.subject}`,
            `Author: ${c.author} (${c.relDate}) \xB7 +${c.additions} / -${c.deletions} across ${c.fileCount} file(s)`,
            ...fileRows
          ].join("\n");
          return { kind: "success", text };
        } catch (err) {
          return { kind: "error", text: `Git show error: ${err.message}` };
        }
      }
    }), "diff-review: /git-show");
  });
}
export {
  apply,
  inject,
  name
};
//# sourceMappingURL=index.js.map
