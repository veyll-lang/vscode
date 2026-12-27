# Patch Planning & Batching Guide (`vX.Y.1` → `vX.Y.N`)

This document defines how **patch releases** are planned, grouped, and executed **between any two minor versions** on the [ROADMAP.md](./ROADMAP.md).

> **Core Rule — Unpinned & Necessity-Driven:**
> Nothing in this file is pinned to a specific version number. The number of patches between any two minor versions is **not fixed** — one cycle may need 3 patches, another 5, another 9 or more, depending on real-world bug reports, toolchain updates, and UX polish discovered during that cycle.

---

## 1. When to Ship a Patch vs. Promote to a Minor Version

| Ship as a **Patch (`vX.Y.Z`)** | Promote to the **Next Minor (`vX.(Y+1).0`)** |
| :--- | :--- |
| Bug fixes in activation, LSP, DAP, Loom, or Webviews | New major extension feature or new Webview panel |
| Grammar edge-case fixes, missing keywords/escapes, snippet tweaks | New VS Code API surface (e.g., `TestController`, `CustomEditor`) |
| Schema updates matching minor `veyl.toml` / `veyl.lock` additions | Breaking changes to settings, commands, or launch configs |
| Accessibility contrast, keyboard-nav, or `aria-label` fixes | Large multi-component architectural refactors |
| Toolchain flag/JSON-parser alignment with `veyl` / `veyl-trace` / `loom` | New workflow integrations (e.g., SBOM, Tlog, Multi-root) |
| Bundle size reductions, activation-time wins, memory leak fixes | |
| CI, packaging, icon, or documentation corrections | |

---

## 2. Standard Patch Work Categories

When planning a patch batch between two minor releases, pull items from these reusable categories based on current priority and necessity:

### A. Grammar, Snippets & Language Configuration
- Fix tokenization edge cases (nested block comments, raw/escaped strings, generic angle brackets, temporal tick expressions like `t - 1` or `@t`).
- Add or refine snippets for idiomatic `.vyl` patterns without breaking existing tab-stops.
- Tune `indentationRules`, `wordPattern`, or folding markers in `language-configuration.json`.
- Keep `syntaxes/veyl-toml.tmLanguage.json` aligned with new manifest/lockfile sections.

### B. Toolchain Discovery & Cross-Platform Reliability
- Handle platform-specific path quirks (Windows `.exe`/`.cmd`, macOS `/opt/homebrew/bin`, Linux `~/.local/bin`, WSL paths, spaces in paths).
- Improve binary probing fallback order and error messages when a binary is missing, outdated, or returns non-JSON output.
- Add defensive timeouts and cancellation-token support to CLI invocations (`veyl`, `veyl-trace`, `loom`).

### C. Language Server (`veyl lsp`) & Manifest Diagnostics
- Fix `vscode-languageclient` lifecycle edge cases (rapid restarts, config-change debouncing, clean shutdown on deactivate).
- Refine `$veyll` problem matcher regexes and `parseVeyllDiagnostics` as compiler error formatting evolves.
- Improve built-in `veyl.toml` / `veyl.lock` validation messages and range precision.

### D. Temporal Debugging (`veyl-trace` DAP)
- Fix launch/attach configuration resolution (`${file}`, `${workspaceFolder}`, `.vyltrace` paths).
- Harden custom DAP request error handling (`stepBack`, `veyll/jumpToTick`, `veyll/switchBranch`, `veyll/sliceCausality`).
- Handle debug-session teardown and multi-session switching cleanly.

### E. Offline Webviews (Timeline DAG & Proof Inspector)
- Fix SVG layout edge cases (many parallel timelines, long tick spans, deep branch forks, zero-node empty states).
- Refine 1:2-slope (`63.43°`) geometry, tick ruler legibility, and Amber constraint-plane labels.
- Audit strict CSP (`default-src 'none'`), nonce generation, and local asset loading.
- Improve keyboard navigation, focus rings, High-Contrast theme tokens, and `prefers-reduced-motion` behavior.

### F. Loom Explorer, CodeLens & Commands
- Fix TreeView refresh races on file save/create/delete.
- Handle large workspaces or slow `loom tree` / `loom verify` runs with progress indicators and cancellation.
- Keep CodeLens positions accurate when files have leading doc comments or attributes.
- Ensure `●` / `▲` / `✕` geometric status markers are consistent across TreeViews, Webviews, Status Bar, and Output channels.

### G. Packaging, Icons & Documentation
- Keep `.vscodeignore` tight so `.vsix` size stays minimal and free of test/dev artifacts.
- Verify every icon path in `package.json` and `assets/file-icons-theme.json` resolves cleanly.
- Update `README.md`, `CHANGELOG.md`, and setting descriptions when behavior is clarified.

### H. Tests & CI Hardening
- Add regression unit tests for every bug fixed in a patch (grammar, schema, diagnostic regex, toolchain parser).
- Keep `@vscode/test-electron` integration tests and GitHub Actions workflows green across OS targets.

---

## 3. How to Structure a Patch Batch

1. **Triage & Group:** Collect open issues, toolchain changes, and polish items; group closely related fixes into cohesive patches (a batch may be 2–3 small fixes or 8–10 targeted patches).
2. **Scope Each Patch:** Each patch release should have a clear theme (e.g., *DAP & Timeline sync stability*, *Windows path & schema fixes*, *Webview High-Contrast & keyboard polish*).
3. **Regression Test First:** Where possible, add a failing unit test reproducing the bug before applying the fix.
4. **Keep Commits Clean:** Use `.gitmessage` Conventional Commits (`fix(dap): ...`, `perf(webview): ...`, `test(grammar): ...`) so `CHANGELOG.md` entries stay traceable.

---

## 4. Patch Release Checklist

Before tagging any patch release:
- [ ] `npm run typecheck` passes with zero errors.
- [ ] `npm run lint` passes with zero warnings/errors.
- [ ] `npm run build` produces clean `dist/extension.js` and `dist/webview/*` bundles.
- [ ] `npm run test:unit` passes (including new regression tests for the patch).
- [ ] `npm run package` produces a valid `.vsix` with zero missing assets.
- [ ] `CHANGELOG.md` is updated with user-facing patch notes.
- [ ] Offline-first CSP and WCAG 2.1 AA geometric markers (`●` / `▲` / `✕`) are intact.
