import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

const PLUGIN_ID = 'dsh-diff-review';
const TAB_KIND = 'diff-review';
export const inject = ['slots'];

function makeStore() {
  let open = false;
  const ls = new Set();
  return {
    getSnapshot: () => open,
    subscribe: (fn) => { ls.add(fn); return () => ls.delete(fn); },
    toggle: () => { open = !open; ls.forEach((fn) => fn()); },
    close: () => { open = false; ls.forEach((fn) => fn()); },
  };
}

function DiffIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="18" cy="18" r="3" />
      <circle cx="6" cy="6" r="3" />
      <path d="M13 6h3a2 2 0 0 1 2 2v7" />
      <line x1="6" y1="9" x2="6" y2="21" />
    </svg>
  );
}

function DiffPanel({ onClose }) {
  const [cwd, setCwd] = useState('');
  const [tab, setTab] = useState('changes');
  const [status, setStatus] = useState(null);
  const [commits, setCommits] = useState([]);
  const [selected, setSelected] = useState(null);
  const [diff, setDiff] = useState(null);
  const [notice, setNotice] = useState('');

  const qs = (extra = {}) => {
    const p = new URLSearchParams();
    if (cwd.trim()) p.set('cwd', cwd.trim());
    for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
    return p.toString();
  };

  const loadStatus = useCallback(async () => {
    try {
      const [st, lg] = await Promise.all([
        fetch(`/diff-review-api/status?${qs()}`).then((r) => r.json()),
        fetch(`/diff-review-api/log?${qs({ limit: 15 })}`).then((r) => r.json()),
      ]);
      setStatus(st);
      if (lg.ok) setCommits(lg.commits || []);
    } catch (e) {
      setNotice(`Load failed: ${e.message}`);
    }
  }, [cwd]);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  const openDiff = async (file, staged) => {
    setSelected({ file, staged });
    const r = await fetch(`/diff-review-api/diff?${qs({ file, staged: staged ? 1 : 0 })}`).then((x) => x.json());
    setDiff(r);
  };

  const toggleStage = async (file, staged) => {
    const endpoint = staged ? '/diff-review-api/unstage' : '/diff-review-api/stage';
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cwd: cwd.trim() || undefined, file }),
    }).then((x) => x.json());
    setNotice(r.ok ? `${staged ? 'Unstaged' : 'Staged'} ${file}` : `Error: ${r.error}`);
    await loadStatus();
  };

  const copyHunk = async (hunk) => {
    const snippet = [
      `Review note on \`${selected?.file}\` (${hunk.header}):`,
      '```diff',
      ...hunk.lines.map((l) => `${l.type === 'add' ? '+' : l.type === 'del' ? '-' : ' '}${l.text}`),
      '```',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(snippet);
      setNotice(`Copied hunk (${selected?.file}:${hunk.newStart}) to clipboard.`);
    } catch {
      setNotice('Clipboard unavailable; select text manually.');
    }
  };

  return (
    <div className="drw-panel">
      <div className="drw-head">
        <strong>Diff Review {status?.ok ? `· ${status.branch}` : ''}</strong>
        <div className="drw-row">
          <button type="button" onClick={loadStatus}>Refresh</button>
          {onClose && <button type="button" onClick={onClose}>×</button>}
        </div>
      </div>

      <div className="drw-row" style={{ marginBottom: 8 }}>
        <input className="drw-input" placeholder="Repository path (blank = current cwd)" value={cwd} onChange={(e) => setCwd(e.target.value)} />
      </div>

      <div className="drw-tabs">
        <button type="button" aria-pressed={tab === 'changes'} onClick={() => setTab('changes')}>Changes ({status?.count ?? 0})</button>
        <button type="button" aria-pressed={tab === 'log'} onClick={() => setTab('log')}>Commits ({commits.length})</button>
      </div>

      {!status?.ok ? (
        <p className="drw-muted">{status?.error || 'Not inside a Git repository.'}</p>
      ) : tab === 'changes' ? (
        <>
          <div className="drw-files">
            {!status.files?.length && <p className="drw-muted">Working tree clean.</p>}
            {(status.files || []).map((f) => (
              <div key={f.path} className={`drw-file ${selected?.file === f.path ? 'active' : ''}`}>
                <button type="button" className="drw-file-btn" onClick={() => openDiff(f.path, f.staged && !f.unstaged)}>
                  <span className="drw-badge">{f.indexStatus}{f.worktreeStatus}</span>
                  <span className="drw-path">{f.path}</span>
                </button>
                <button type="button" className="drw-mini" onClick={() => toggleStage(f.path, f.staged && !f.unstaged)}>
                  {f.staged && !f.unstaged ? 'Unstage' : 'Stage'}
                </button>
              </div>
            ))}
          </div>
          {diff?.ok && (
            <div className="drw-diff">
              <div className="drw-diff-meta">
                <span>{diff.file} ({diff.staged ? 'staged' : 'unstaged'})</span>
                <span><b className="drw-add">+{diff.additions}</b> <b className="drw-del">-{diff.deletions}</b></span>
              </div>
              {!diff.hunks?.length && <p className="drw-muted">No diff hunks (file may be untracked or binary).</p>}
              {(diff.hunks || []).map((h, idx) => (
                <div key={idx} className="drw-hunk">
                  <div className="drw-hunk-head">
                    <code>{h.header}</code>
                    <button type="button" className="drw-mini" onClick={() => copyHunk(h)}>Copy Quote</button>
                  </div>
                  <div className="drw-lines">
                    {h.lines.map((l, i) => (
                      <div key={i} className={`drw-line drw-${l.type}`}>
                        <span className="drw-ln">{l.oldLine ?? ''}</span>
                        <span className="drw-ln">{l.newLine ?? ''}</span>
                        <code>{l.type === 'add' ? '+' : l.type === 'del' ? '-' : ' '}{l.text}</code>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="drw-files">
          {commits.map((c) => (
            <div key={c.hash} className="drw-commit">
              <div><code>{c.hash}</code> <strong>{c.subject}</strong></div>
              <small>{c.author} · {c.relDate}</small>
            </div>
          ))}
        </div>
      )}
      {notice && <div className="drw-notice">{notice}</div>}
    </div>
  );
}

function ModalHost({ store }) {
  const open = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  if (!open) return null;
  return createPortal(
    <div className="drw-mask" onPointerDown={(e) => { if (e.target === e.currentTarget) store.close(); }}>
      <div className="drw-modal"><DiffPanel onClose={store.close} /></div>
    </div>,
    document.body,
  );
}

function ToolbarBtn({ onOpen }) {
  return (
    <button type="button" className="drw-tbtn" title="Git Diff Review" aria-label="Git Diff Review" onClick={onOpen}>
      <DiffIcon />
    </button>
  );
}

export function apply(ctx) {
  const store = makeStore();
  ctx.effect(() => {
    const style = document.createElement('style');
    style.dataset.plugin = PLUGIN_ID;
    style.textContent = __DRW_CSS__;
    document.head.appendChild(style);
    return () => style.remove();
  }, 'diff-review: styles');

  ctx.effect(() => {
    const tabs = ctx.get('sidebarRightTabs');
    if (!tabs || typeof tabs.register !== 'function') return () => {};
    return tabs.register({
      id: PLUGIN_ID,
      kind: TAB_KIND,
      priority: 'extension',
      title: () => 'Diff Review',
      guide: [{ id: 'diff-review', order: 15, title: () => 'Diff Review', description: () => 'Git status, unified hunk diff viewer & one-click staging', icon: DiffIcon }],
    });
  }, 'diff-review: right tab');

  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab', key: PLUGIN_ID },
    () => <DiffPanel />,
  )), 'diff-review: tab body');

  ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register(
    { name: 'shell.overlay', id: 'diff-review-modal', order: 37, inject: () => ({ store }) },
    ModalHost,
  )), 'diff-review: modal');

  ctx.effect(() => ctx.slots.inject('conversation.input.right', () => ctx.slots.register(
    { name: 'conversation.input.right', id: 'diff-review-trigger', order: 86, inject: () => ({ onOpen: store.toggle }) },
    ToolbarBtn,
  )), 'diff-review: trigger');
}
