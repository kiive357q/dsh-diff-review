# dsh-diff-review

[English](README.md) · [简体中文](README.zh-CN.md)

**Interactive Git Diff, Unified & Side-by-Side Hunk Review, Commit Inspector & Branch Workbench for DeepSeek Harness (`0.2.2-rc.5+`).**

## Features

- **Unified & Side-by-Side (Split) Diff Viewer (`v0.2.0`)**: Toggle seamlessly between compact unified diff and paired left/right split hunks, with one-click Markdown hunk quote copy.
- **Click-to-Inspect Commit Diffs (`v0.2.0`)**: Open any commit from the Commits tab to inspect every modified file, line totals, and hunks (`GET /diff-review-api/commit?hash=...`).
- **Local Branches Tab (`v0.2.0`)**: Browse local branches sorted by latest commit (`GET /diff-review-api/branches`).
- **Live File Path Filter & One-Click Stage/Unstage**: Filter changed files instantaneously and stage/unstage directly in the right sidebar or modal.
- **Bilingual EN / 简体中文 UI** + zero-shell-interpolation `execFile('git')` security (strict relative path & hex commit hash validation).
- **Zero-Token Native Slash Commands**:
  - `/diff [file]` — inspect working-tree status or unstaged diff
  - `/git-log [count]` — list recent commits
  - `/git-branches` — list local branches
  - `/git-show <hash>` — inspect changed files & line stats for a commit

## Install

Download `dsh-diff-review-0.2.0.tgz` from [Releases](https://github.com/kiive357q/dsh-diff-review/releases):

```bash
dsh plugin --profile desktop add ./dsh-diff-review-0.2.0.tgz
```

## License

MIT © 2026 kiive357q
