# Changelog

## 1.0.0

- Initial release of **Veyll for Visual Studio Code** (`veyll-lang.veyll`).
- Added `.vyl` and `veyl.toml` / `veyl.lock` TextMate grammars, snippets, schemas, and official **Veyll Icons** theme.
- Integrated `veyl lsp --stdio` Language Server with state tracking, restart-loop protection, `veyl check --verify` SMT options (`smtBackend`, `theory`, `cegar`), `emitSmt2`, `explainDiagnostic` Quick Fixes, comment/string-aware semantic token highlighting, document symbols/breadcrumbs, temporal inlay hints (`forall` / `exists` / `~>`), keyword hover docs, and `veyl.toml` Quick Fixes.
- Added `veylc` discovery, `veyl doctor --json` + `loom doctor --json` diagnostics, multi-root `veyll` TaskProvider (`run`, `check`, `test`, `fmt`, `build`, `bench`, `doctor`, `lock`, `install`, `verify`, `pack`), `veyl fmt` document formatting, and format-on-save (`veyll.editor.formatOnSave`).
- Integrated `veyl-trace dap --stdio` temporal debugger with session event tracking, reverse-step/jump/branch/record/verify/query/export/what-if/diff/index commands, `.vyltrace` / `.vyltrace.zst` custom read-only editor (`veyll.traceEditor`) with debug-session sync, `.vyltrace.idx` hash-verified checkpoint indexing (`--indexed --verify-hash`), and offline 1:2-slope (`63.43°`) Timeline DAG Webview with branch fork connectors, zoom, status filters, keyboard navigation, state deltas, and dismissible causality highlights.
- Integrated `loom` package manager Sidebar views (with diamond dependency indicators and context actions), CodeLens (`veyl.toml` & `.vyl` constraints), CLI commands (`init`, `add`, `remove`, `update`, `why`, `search`, `lock`, `install`, `check`, `compat`, `verify`, `publish --dry-run`), and offline Proof & Dependency Inspector Webview with search filtering, clipboard copy, and `META/proofs.json` summary.
- Enforced shared zero-CDN Content Security Policy (`default-src 'none'`), High-Contrast borders, keyboard `:focus-visible` outlines, and `aria-live` status regions across all Webviews.
- Hardened ANSI diagnostic/version sanitization, scoped `@org/pkg` & inline-table manifest parsing, `veyl.toml`/`veyl.lock` validation, debounced workspace watchers, and VSIX packaging hygiene.
