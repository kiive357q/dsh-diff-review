# dsh-diff-review · DeepSeek Harness 交互式 Git 差异审阅与暂存工作台

[English](README.md) · [简体中文](README.zh-CN.md)

在 **DeepSeek Harness (`0.2.2-rc.5+`)** 右侧栏直接审阅 Agent 的每一处代码改动：支持行号着色 Unified Diff、单文件一键暂存/取消暂存、按 Hunk 一键复制 Markdown 审阅引用、提交历史查看，以及零 Token 原生命令 `/diff` 与 `/git-log`。

## 安全边界

全部 Git 操作均通过 `execFile('git', ...)` 无 Shell 拼接执行，严格校验相对路径归属仓库根目录，杜绝路径穿越与参数注入。

## 安装

从 [Releases](https://github.com/kiive357q/dsh-diff-review/releases) 下载 `.tgz` 安装包后执行：

```bash
dsh plugin --profile desktop add ./dsh-diff-review-0.1.0.tgz
```

## 开源协议

MIT © 2026 kiive357q
