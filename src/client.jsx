import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { buildSideBySideRows } from './diff-parser.mjs';

const PLUGIN_ID = 'dsh-diff-review';
const TAB_KIND = 'diff-review';
const LANG_KEY = 'dsh-diff-review:lang';
export const inject = ['slots'];

const I18N = {
  en: {
    title: 'Diff Review',
    refresh: 'Refresh',
    cwdPh: 'Repository path (blank = current cwd)',
    filterPh: 'Filter files by path...',
    tabChanges: 'Changes',
    tabCommits: 'Commits',
    tabBranches: 'Branches',
    unified: 'Unified',
    split: 'Side-by-Side',
    clean: 'Working tree clean.',
    notRepo: 'Not inside a Git repository.',
    stage: 'Stage',
    unstage: 'Unstage',
    copyQuote: 'Copy Quote',
    noHunks: 'No diff hunks (file may be untracked or binary).',
    noBranches: 'No local branches found.',
    clickCommit: 'Click any commit to inspect its files & diff.',
    current: 'HEAD',
  },
  zh: {
    title: 'Diff 审阅台',
    refresh: '刷新',
    cwdPh: '仓库路径（留空默认当前目录）',
    filterPh: '按路径关键字过滤文件...',
    tabChanges: '变更文件',
    tabCommits: '提交记录',
    tabBranches: '本地分支',
    unified: '单栏对比',
    split: '双栏并排',
    clean: '工作区干净，暂无改动。',
    notRepo: '当前目录不是 Git 仓库。',
    stage: '暂存',
    unstage: '取消暂存',
    copyQuote: '复制引用',
    noHunks: '暂无 diff 块（可能为未跟踪或二进制文件）。',
    noBranches: '未找到本地分支。',
    clickCommit: '点击任意提交即可展开查看完整文件与变更 Diff。',
    current: '当前分支',
  },
};

function detectLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {}
  return typeof navigator !== 'undefined' && /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
}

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

function HunkViewer({ fileLabel, hunks, viewMode, onCopy, copyLabel, emptyLabel }) {
  if (!hunks?.length) return <p className="drw-muted" style={{ padding: '6px 9px' }}>{emptyLabel}</p>;
  return hunks.map((h, idx) => (
    <div key={idx} className="drw-hunk">
      <div className="drw-hunk-head">
        <code>{h.header}</code>
        <button type="button" className="drw-mini" onClick={() => onCopy(fileLabel, h)}>{copyLabel}</button>
      </div>
      {viewMode === 'split' ? (
        <div className="drw-lines">
          {buildSideBySideRows(h).map((row, i) => (
            <div key={i} className="drw-sbs-row">
              <div className={`drw-sbs-cell drw-${row.left.type}`}>
                <span className="drw-ln">{row.left.ln ?? ''}</span>
                <code>{row.left.type === 'del' ? '-' : row.left.type === 'ctx' ? ' ' : ''}{row.left.text}</code>
              </div>
              <div className={`drw-sbs-cell drw-${row.right.type}`}>
                <span className="drw-ln">{row.right.ln ?? ''}</span>
                <code>{row.right.type === 'add' ? '+' : row.right.type === 'ctx' ? ' ' : ''}{row.right.text}</code>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="drw-lines">
          {h.lines.map((l, i) => (
            <div key={i} className={`drw-line drw-${l.type}`}>
              <span className="drw-ln">{l.oldLine ?? ''}</span>
              <span className="drw-ln">{l.newLine ?? ''}</span>
              <code>{l.type === 'add' ? '+' : l.type === 'del' ? '-' : ' '}{l.text}</code>
            </div>
          ))}
        </div>
      )}
    </div>
  ));
}

function DiffPanel({ onClose }) {
  const [lang, setLang] = useState(detectLang);
  const [cwd, setCwd] = useState('');
  const [filter, setFilter] = useState('');
  const [viewMode, setViewMode] = useState('unified');
  const [tab, setTab] = useState('changes');
  const [status, setStatus] = useState(null);
  const [commits, setCommits] = useState([]);
  const [branches, setBranches] = useState([]);
  const [selected, setSelected] = useState(null);
  const [diff, setDiff] = useState(null);
  const [commitDetail, setCommitDetail] = useState(null);
  const [commitFileIdx, setCommitFileIdx] = useState(0);
  const [notice, setNotice] = useState('');

  const t = I18N[lang] || I18N.en;

  const toggleLang = () => {
    const next = lang === 'zh' ? 'en' : 'zh';
    setLang(next);
    try { localStorage.setItem(LANG_KEY, next); } catch {}
  };

  const qs = useCallback((extra = {}) => {
    const p = new URLSearchParams();
    if (cwd.trim()) p.set('cwd', cwd.trim());
    for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
    return p.toString();
  }, [cwd]);

  const loadStatus = useCallback(async () => {
    try {
      const [st, lg, br] = await Promise.all([
        fetch(`/diff-review-api/status?${qs()}`).then((r) => r.json()),
        fetch(`/diff-review-api/log?${qs({ limit: 20 })}`).then((r) => r.json()),
        fetch(`/diff-review-api/branches?${qs()}`).then((r) => r.json()),
      ]);
      setStatus(st);
      if (lg.ok) setCommits(lg.commits || []);
      if (br.ok) setBranches(br.branches || []);
    } catch (e) {
      setNotice(`Load failed: ${e.message}`);
    }
  }, [qs]);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  const openDiff = async (file, staged) => {
    setSelected({ file, staged });
    const r = await fetch(`/diff-review-api/diff?${qs({ file, staged: staged ? 1 : 0 })}`).then((x) => x.json());
    setDiff(r);
  };

  const openCommit = async (hash) => {
    const r = await fetch(`/diff-review-api/commit?${qs({ hash })}`).then((x) => x.json());
    if (r.ok) {
      setCommitDetail(r);
      setCommitFileIdx(0);
    } else {
      setNotice(`Commit error: ${r.error}`);
    }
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

  const copyHunk = async (fileLabel, hunk) => {
    const snippet = [
      `Review note on \`${fileLabel}\` (${hunk.header}):`,
      '```diff',
      ...hunk.lines.map((l) => `${l.type === 'add' ? '+' : l.type === 'del' ? '-' : ' '}${l.text}`),
      '```',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(snippet);
      setNotice(`Copied hunk (${fileLabel}:${hunk.newStart})`);
    } catch {
      setNotice('Clipboard unavailable; select text manually.');
    }
  };

  const filteredFiles = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = status?.files || [];
    if (!q) return list;
    return list.filter((f) => f.path.toLowerCase().includes(q));
  }, [status, filter]);

  const activeCommitFile = commitDetail?.files?.[commitFileIdx] || null;

  return (
    <div className="drw-panel">
      <div className="drw-head">
        <strong>{t.title} {status?.ok ? `· ${status.branch}` : ''}</strong>
        <div className="drw-row">
          <button type="button" onClick={toggleLang}>{lang === 'zh' ? 'EN' : '中文'}</button>
          <button type="button" onClick={() => setViewMode((v) => (v === 'unified' ? 'split' : 'unified'))}>
            {viewMode === 'unified' ? t.split : t.unified}
          </button>
          <button type="button" onClick={loadStatus}>{t.refresh}</button>
          {onClose && <button type="button" onClick={onClose}>×</button>}
        </div>
      </div>

      <div className="drw-row" style={{ marginBottom: 8 }}>
        <input className="drw-input" placeholder={t.cwdPh} value={cwd} onChange={(e) => setCwd(e.target.value)} />
      </div>

      <div className="drw-tabs">
        <button type="button" aria-pressed={tab === 'changes'} onClick={() => setTab('changes')}>{t.tabChanges} ({status?.count ?? 0})</button>
        <button type="button" aria-pressed={tab === 'log'} onClick={() => setTab('log')}>{t.tabCommits} ({commits.length})</button>
        <button type="button" aria-pressed={tab === 'branches'} onClick={() => setTab('branches')}>{t.tabBranches} ({branches.length})</button>
      </div>

      {!status?.ok ? (
        <p className="drw-muted">{status?.error || t.notRepo}</p>
      ) : tab === 'changes' ? (
        <>
          {(status.files?.length ?? 0) > 0 && (
            <div className="drw-row" style={{ marginBottom: 6 }}>
              <input className="drw-input" placeholder={t.filterPh} value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>
          )}
          <div className="drw-files">
            {!filteredFiles.length && <p className="drw-muted">{t.clean}</p>}
            {filteredFiles.map((f) => (
              <div key={f.path} className={`drw-file ${selected?.file === f.path ? 'active' : ''}`}>
                <button type="button" className="drw-file-btn" onClick={() => openDiff(f.path, f.staged && !f.unstaged)}>
                  <span className="drw-badge">{f.indexStatus}{f.worktreeStatus}</span>
                  <span className="drw-path">{f.path}</span>
                </button>
                <button type="button" className="drw-mini" onClick={() => toggleStage(f.path, f.staged && !f.unstaged)}>
                  {f.staged && !f.unstaged ? t.unstage : t.stage}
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
              <HunkViewer
                fileLabel={diff.file}
                hunks={diff.hunks}
                viewMode={viewMode}
                onCopy={copyHunk}
                copyLabel={t.copyQuote}
                emptyLabel={t.noHunks}
              />
            </div>
          )}
        </>
      ) : tab === 'log' ? (
        <div>
          <p className="drw-muted" style={{ margin: '0 0 6px' }}>{t.clickCommit}</p>
          <div className="drw-files">
            {commits.map((c) => (
              <button
                type="button"
                key={c.hash}
                className={`drw-commit drw-commit-btn ${commitDetail?.hash === c.hash ? 'active' : ''}`}
                onClick={() => openCommit(c.hash)}
              >
                <div><code>{c.hash}</code> <strong>{c.subject}</strong></div>
                <small>{c.author} · {c.relDate}</small>
              </button>
            ))}
          </div>
          {commitDetail?.ok && (
            <div className="drw-diff">
              <div className="drw-diff-meta">
                <span><code>{commitDetail.hash}</code> · {commitDetail.fileCount} file(s)</span>
                <span><b className="drw-add">+{commitDetail.additions}</b> <b className="drw-del">-{commitDetail.deletions}</b></span>
              </div>
              <div className="drw-commit-files">
                {commitDetail.files.map((cf, i) => (
                  <button
                    type="button"
                    key={cf.file}
                    aria-pressed={i === commitFileIdx}
                    onClick={() => setCommitFileIdx(i)}
                  >
                    {cf.file} (+{cf.additions}/-{cf.deletions})
                  </button>
                ))}
              </div>
              {activeCommitFile && (
                <HunkViewer
                  fileLabel={`${commitDetail.hash}:${activeCommitFile.file}`}
                  hunks={activeCommitFile.hunks}
                  viewMode={viewMode}
                  onCopy={copyHunk}
                  copyLabel={t.copyQuote}
                  emptyLabel={t.noHunks}
                />
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="drw-files" style={{ maxHeight: 340 }}>
          {!branches.length && <p className="drw-muted">{t.noBranches}</p>}
          {branches.map((b) => (
            <div key={b.name} className={`drw-commit ${b.current ? 'active' : ''}`}>
              <div>
                <strong>{b.name}</strong> {b.current && <span className="drw-head-tag">{t.current}</span>}{' '}
                <code>{b.hash}</code>
              </div>
              <small>{b.relDate} · {b.subject}</small>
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
      guide: [{ id: 'diff-review', order: 15, title: () => 'Diff Review', description: () => 'Git status, unified/side-by-side hunk diff, commit & branch inspector', icon: DiffIcon }],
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
