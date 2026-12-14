# dsh-diff-review · DeepSeek Harness 交互式 Git Diff 与提交审阅台

[English](README.md) · [简体中文](README.zh-CN.md)

为 **DeepSeek Harness (`0.2.2-rc.5+`)** 打造的原生 Git 代码审阅工作台：支持单栏 / 双栏并排（Side-by-Side）Hunk 对比、一键暂存/取消暂存、点击提交查看完整历史 Diff、本地分支浏览与零 Token 斜杠命令。

## 核心功能

- **单栏 / 双栏并排 Diff 切换（v0.2.0）**：支持 Unified 与 Side-by-Side 两种代码视图，一键复制 Markdown Diff 引用发给智能体审阅。
- **提交详情 Diff 审阅器（v0.2.0）**：在「提交记录」页点击任意 Commit，即可切换查看该次提交的所有变更文件与行级 Hunk。
- **本地分支面板（v0.2.0）**：按最新提交排序列出所有本地分支及当前 `HEAD` 标记。
- **文件过滤搜索 + 一键暂存 + 中英双语切换**：底层全部使用无 Shell 插值的 `execFile('git')` 与严格路径/Hash 校验。
- **零 Token 原生斜杠命令**：`/diff [文件]`、`/git-log [条数]`、`/git-branches`、`/git-show <hash>`。

## 安装

从 [Releases](https://github.com/kiive357q/dsh-diff-review/releases) 下载 `dsh-diff-review-0.2.0.tgz`：

```bash
dsh plugin --profile desktop add ./dsh-diff-review-0.2.0.tgz
```

## 开源协议

MIT © 2026 kiive357q
