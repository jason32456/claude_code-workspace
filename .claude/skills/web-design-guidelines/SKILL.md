---
name: web-design-guidelines
description: Review UI code for web interface guidelines compliance. Use when asked to review UI, check accessibility, audit design or UX, and as the final check on every new project in this repo before it is committed.
metadata:
  author: repo-adapted from vercel-labs/web-interface-guidelines
  version: "1.1.0-repo"
  argument-hint: <file-or-pattern>
---

# Web Interface Guidelines

1. Read [references/checklist.md](references/checklist.md).
2. Read the files under review (default: the project's HTML, CSS and UI JS).
3. Check every rule. Output findings as `file:line — rule — fix`, grouped by
   severity, then fix them.

The upstream rules file is pinned at
https://github.com/vercel-labs/web-interface-guidelines (command.md). It is not
vendored here; `references/checklist.md` is a repo-written checklist covering
the same ground. To refresh from upstream, download command.md into
`references/` and review it.
