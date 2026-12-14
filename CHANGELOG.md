# Changelog

## v0.2.0 (2026-12-14)
- **Side-by-Side (Split) vs Unified Diff Toggle**: Pure browser-safe diff alignment (`src/diff-parser.mjs`) pairs deletion/addition blocks cleanly side by side.
- **Interactive Commit Detail Inspector (`GET /diff-review-api/commit?hash=...`)**: Click any commit in the Commits tab to switch between changed files and review full commit hunks.
- **Branches Tab (`GET /diff-review-api/branches`)**: View all local branches sorted by latest commit with active `HEAD` indicator.
- **Live File Path Search Filter & Bilingual EN / 简体中文 UI**.
- **New Zero-Token Slash Commands**: `/git-branches` and `/git-show <hash>` (with strict hex commit-hash validation).

## v0.1.0 (2026-12-14)
- Initial release of `dsh-diff-review` for DeepSeek Harness `0.2.2-rc.5+`.
- Zero-shell-interpolation `execFile('git')` runner, unified hunk viewer, stage/unstage actions, hunk Markdown quote copy, `/diff`, and `/git-log`.
