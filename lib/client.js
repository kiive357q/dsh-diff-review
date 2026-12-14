window.__ModuleLoader__.load({id:"dsh-diff-review",factory:(require)=>{var module={exports:{}};var exports=module.exports;
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client.jsx
var client_exports = {};
__export(client_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(client_exports);
var import_react = __toESM(require("react"), 1);
var import_react_dom = require("react-dom");
var import_jsx_runtime = require("react/jsx-runtime");
var PLUGIN_ID = "dsh-diff-review";
var TAB_KIND = "diff-review";
var inject = ["slots"];
function makeStore() {
  let open = false;
  const ls = /* @__PURE__ */ new Set();
  return {
    getSnapshot: () => open,
    subscribe: (fn) => {
      ls.add(fn);
      return () => ls.delete(fn);
    },
    toggle: () => {
      open = !open;
      ls.forEach((fn) => fn());
    },
    close: () => {
      open = false;
      ls.forEach((fn) => fn());
    }
  };
}
function DiffIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", { width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "18", cy: "18", r: "3" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "6", cy: "6", r: "3" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M13 6h3a2 2 0 0 1 2 2v7" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("line", { x1: "6", y1: "9", x2: "6", y2: "21" })
  ] });
}
function DiffPanel({ onClose }) {
  const [cwd, setCwd] = (0, import_react.useState)("");
  const [tab, setTab] = (0, import_react.useState)("changes");
  const [status, setStatus] = (0, import_react.useState)(null);
  const [commits, setCommits] = (0, import_react.useState)([]);
  const [selected, setSelected] = (0, import_react.useState)(null);
  const [diff, setDiff] = (0, import_react.useState)(null);
  const [notice, setNotice] = (0, import_react.useState)("");
  const qs = (extra = {}) => {
    const p = new URLSearchParams();
    if (cwd.trim()) p.set("cwd", cwd.trim());
    for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
    return p.toString();
  };
  const loadStatus = (0, import_react.useCallback)(async () => {
    try {
      const [st, lg] = await Promise.all([
        fetch(`/diff-review-api/status?${qs()}`).then((r) => r.json()),
        fetch(`/diff-review-api/log?${qs({ limit: 15 })}`).then((r) => r.json())
      ]);
      setStatus(st);
      if (lg.ok) setCommits(lg.commits || []);
    } catch (e) {
      setNotice(`Load failed: ${e.message}`);
    }
  }, [cwd]);
  (0, import_react.useEffect)(() => {
    loadStatus();
  }, [loadStatus]);
  const openDiff = async (file, staged) => {
    setSelected({ file, staged });
    const r = await fetch(`/diff-review-api/diff?${qs({ file, staged: staged ? 1 : 0 })}`).then((x) => x.json());
    setDiff(r);
  };
  const toggleStage = async (file, staged) => {
    const endpoint = staged ? "/diff-review-api/unstage" : "/diff-review-api/stage";
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cwd: cwd.trim() || void 0, file })
    }).then((x) => x.json());
    setNotice(r.ok ? `${staged ? "Unstaged" : "Staged"} ${file}` : `Error: ${r.error}`);
    await loadStatus();
  };
  const copyHunk = async (hunk) => {
    const snippet = [
      `Review note on \`${selected?.file}\` (${hunk.header}):`,
      "```diff",
      ...hunk.lines.map((l) => `${l.type === "add" ? "+" : l.type === "del" ? "-" : " "}${l.text}`),
      "```"
    ].join("\n");
    try {
      await navigator.clipboard.writeText(snippet);
      setNotice(`Copied hunk (${selected?.file}:${hunk.newStart}) to clipboard.`);
    } catch {
      setNotice("Clipboard unavailable; select text manually.");
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "drw-panel", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "drw-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", { children: [
        "Diff Review ",
        status?.ok ? `\xB7 ${status.branch}` : ""
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "drw-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", onClick: loadStatus, children: "Refresh" }),
        onClose && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", onClick: onClose, children: "\xD7" })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "drw-row", style: { marginBottom: 8 }, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { className: "drw-input", placeholder: "Repository path (blank = current cwd)", value: cwd, onChange: (e) => setCwd(e.target.value) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "drw-tabs", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", { type: "button", "aria-pressed": tab === "changes", onClick: () => setTab("changes"), children: [
        "Changes (",
        status?.count ?? 0,
        ")"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", { type: "button", "aria-pressed": tab === "log", onClick: () => setTab("log"), children: [
        "Commits (",
        commits.length,
        ")"
      ] })
    ] }),
    !status?.ok ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "drw-muted", children: status?.error || "Not inside a Git repository." }) : tab === "changes" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "drw-files", children: [
        !status.files?.length && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "drw-muted", children: "Working tree clean." }),
        (status.files || []).map((f) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: `drw-file ${selected?.file === f.path ? "active" : ""}`, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", { type: "button", className: "drw-file-btn", onClick: () => openDiff(f.path, f.staged && !f.unstaged), children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "drw-badge", children: [
              f.indexStatus,
              f.worktreeStatus
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "drw-path", children: f.path })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "drw-mini", onClick: () => toggleStage(f.path, f.staged && !f.unstaged), children: f.staged && !f.unstaged ? "Unstage" : "Stage" })
        ] }, f.path))
      ] }),
      diff?.ok && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "drw-diff", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "drw-diff-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
            diff.file,
            " (",
            diff.staged ? "staged" : "unstaged",
            ")"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("b", { className: "drw-add", children: [
              "+",
              diff.additions
            ] }),
            " ",
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("b", { className: "drw-del", children: [
              "-",
              diff.deletions
            ] })
          ] })
        ] }),
        !diff.hunks?.length && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "drw-muted", children: "No diff hunks (file may be untracked or binary)." }),
        (diff.hunks || []).map((h, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "drw-hunk", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "drw-hunk-head", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: h.header }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "drw-mini", onClick: () => copyHunk(h), children: "Copy Quote" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "drw-lines", children: h.lines.map((l, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: `drw-line drw-${l.type}`, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "drw-ln", children: l.oldLine ?? "" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "drw-ln", children: l.newLine ?? "" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("code", { children: [
              l.type === "add" ? "+" : l.type === "del" ? "-" : " ",
              l.text
            ] })
          ] }, i)) })
        ] }, idx))
      ] })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "drw-files", children: commits.map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "drw-commit", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: c.hash }),
        " ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: c.subject })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("small", { children: [
        c.author,
        " \xB7 ",
        c.relDate
      ] })
    ] }, c.hash)) }),
    notice && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "drw-notice", children: notice })
  ] });
}
function ModalHost({ store }) {
  const open = (0, import_react.useSyncExternalStore)(store.subscribe, store.getSnapshot, store.getSnapshot);
  if (!open) return null;
  return (0, import_react_dom.createPortal)(
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "drw-mask", onPointerDown: (e) => {
      if (e.target === e.currentTarget) store.close();
    }, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "drw-modal", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DiffPanel, { onClose: store.close }) }) }),
    document.body
  );
}
function ToolbarBtn({ onOpen }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "drw-tbtn", title: "Git Diff Review", "aria-label": "Git Diff Review", onClick: onOpen, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DiffIcon, {}) });
}
function apply(ctx) {
  const store = makeStore();
  ctx.effect(() => {
    const style = document.createElement("style");
    style.dataset.plugin = PLUGIN_ID;
    style.textContent = '.drw-panel { padding:12px; color:#e6edf8; font:12px/1.5 system-ui,-apple-system,sans-serif; }\n.drw-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; }\n.drw-row { display:flex; align-items:center; gap:6px; }\n.drw-input { flex:1; background:#0e1524; color:#e6edf8; border:1px solid #ffffff28; border-radius:6px; padding:5px 8px; font:inherit; }\n.drw-panel button { padding:4px 9px; border-radius:6px; border:1px solid #ffffff24; background:#192338; color:#e6edf8; cursor:pointer; font-size:11px; }\n.drw-tabs { display:flex; gap:6px; margin-bottom:8px; }\n.drw-tabs button[aria-pressed="true"] { background:#60a5fa26; border-color:#60a5fa; color:#bfdbfe; }\n.drw-files { display:flex; flex-direction:column; gap:4px; max-height:180px; overflow-y:auto; margin-bottom:10px; }\n.drw-file { display:flex; align-items:center; gap:6px; padding:4px 6px; border-radius:6px; border:1px solid #ffffff16; background:#121928; }\n.drw-file.active { border-color:#60a5fa88; background:#182640; }\n.drw-file-btn { flex:1; display:flex; align-items:center; gap:6px; text-align:left; border:0!important; background:transparent!important; padding:2px!important; min-width:0; }\n.drw-badge { font-family:monospace; color:#fbbf24; flex:none; }\n.drw-path { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }\n.drw-mini { padding:2px 7px!important; font-size:10px!important; }\n.drw-diff { border:1px solid #ffffff1e; border-radius:8px; overflow:hidden; background:#0c1220; }\n.drw-diff-meta { display:flex; justify-content:space-between; padding:6px 9px; background:#131d30; border-bottom:1px solid #ffffff1a; }\n.drw-add { color:#4ade80; }\n.drw-del { color:#f87171; }\n.drw-hunk { border-bottom:1px solid #ffffff14; }\n.drw-hunk-head { display:flex; justify-content:space-between; align-items:center; padding:4px 8px; background:#162033; color:#93c5fd; font-size:11px; }\n.drw-lines { max-height:240px; overflow:auto; font-family:ui-monospace,Consolas,monospace; font-size:11px; }\n.drw-line { display:grid; grid-template-columns:34px 34px 1fr; padding:1px 6px; white-space:pre; }\n.drw-line.drw-add { background:#143824; color:#bbf7d0; }\n.drw-line.drw-del { background:#3a161c; color:#fecaca; }\n.drw-ln { color:#64748b; user-select:none; }\n.drw-commit { padding:6px 8px; border:1px solid #ffffff14; border-radius:6px; background:#121928; }\n.drw-commit small { color:#93a6c8; }\n.drw-muted { color:#93a6c8; }\n.drw-notice { margin-top:8px; padding:6px 8px; border-radius:6px; background:#1c2940; color:#93c5fd; font-size:11px; }\n.drw-mask { position:fixed; inset:0; z-index:9998; background:#00000070; display:grid; place-items:center; padding:16px; }\n.drw-modal { width:min(720px,100%); background:#0f1624; border:1px solid #2b3a59; border-radius:12px; box-shadow:0 16px 48px #000a; }\n.drw-tbtn { width:28px; height:28px; display:inline-grid; place-items:center; border:0; border-radius:6px; background:transparent; color:inherit; cursor:pointer; }\n.drw-tbtn:hover { background:#ffffff14; }\n';
    document.head.appendChild(style);
    return () => style.remove();
  }, "diff-review: styles");
  ctx.effect(() => {
    const tabs = ctx.get("sidebarRightTabs");
    if (!tabs || typeof tabs.register !== "function") return () => {
    };
    return tabs.register({
      id: PLUGIN_ID,
      kind: TAB_KIND,
      priority: "extension",
      title: () => "Diff Review",
      guide: [{ id: "diff-review", order: 15, title: () => "Diff Review", description: () => "Git status, unified hunk diff viewer & one-click staging", icon: DiffIcon }]
    });
  }, "diff-review: right tab");
  ctx.effect(() => ctx.slots.inject("sidebar.right.pane.tab", () => ctx.slots.register(
    { name: "sidebar.right.pane.tab", key: PLUGIN_ID },
    () => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DiffPanel, {})
  )), "diff-review: tab body");
  ctx.effect(() => ctx.slots.inject("shell.overlay", () => ctx.slots.register(
    { name: "shell.overlay", id: "diff-review-modal", order: 37, inject: () => ({ store }) },
    ModalHost
  )), "diff-review: modal");
  ctx.effect(() => ctx.slots.inject("conversation.input.right", () => ctx.slots.register(
    { name: "conversation.input.right", id: "diff-review-trigger", order: 86, inject: () => ({ onOpen: store.toggle }) },
    ToolbarBtn
  )), "diff-review: trigger");
}
return module.exports;}});
//# sourceMappingURL=client.js.map
