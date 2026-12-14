# dsh-diff-review

[English](README.md) · [简体中文](README.zh-CN.md)

**Interactive Git Diff, Hunk Review & Staging Workbench for DeepSeek Harness (`0.2.2-rc.5+`).**

Review every edit your coding agent makes directly inside DSH's right sidebar—with color-coded unified diff hunks, one-click stage/unstage, hunk review quote copying, commit history, and zero-token `/diff` & `/git-log` slash commands.

## Features

- **Right-Sidebar Diff Review Tab & 28px Toolbar Modal**: Inspect staged, unstaged, and untracked files across any local Git repository.
- **Structured Unified Hunk Viewer**: Line-numbered `+add / -del` rendering plus one-click **Copy Quote** per hunk to drop structured Markdown review comments back into your DSH conversation.
- **Safe Zero-Shell-Interpolation Git Runner**: Uses `execFile('git', ...)` with repository-root containment and flag-injection guards.
- **Zero-Token Native Slash Commands**:
  - `/diff [file]` — compact working-tree status or focused file diff
  - `/git-log [n]` — recent N commits

## Install

Download `dsh-diff-review-0.1.0.tgz` from [Releases](https://github.com/kiive357q/dsh-diff-review/releases) and install via DSH Plugin Manager or CLI:

```bash
dsh plugin --profile desktop add ./dsh-diff-review-0.1.0.tgz
```

## License

MIT © 2026 kiive357q
