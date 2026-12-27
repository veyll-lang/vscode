# Changelog

## 1.0.0

- Initial release of **Veyll for Visual Studio Code** (`veyll-lang.veyll`).
- Added `.vyl` and `veyl.toml` / `veyl.lock` TextMate grammars, snippets, schemas, and official **Veyll Icons** theme.
- Integrated `veyl lsp --stdio` Language Server with state tracking, restart-loop protection, `veyl check --verify` SMT options (`smtBackend`, `theory`, `cegar`), `emitSmt2`, and `explainDiagnostic` Quick Fixes.
- Added `veylc` discovery, `veyl doctor --json` + `loom doctor --json` diagnostics, multi-root `veyll` TaskProvider (`run`, `check`, `test`, `fmt`, `build`, `bench`, `doctor`, `lock`, `install`, `verify`, `pack`), and `veyl fmt` document formatting.
- Integrated `veyl-trace dap --stdio` temporal debugger, reverse-step/jump/branch commands, and offline 1:2-slope Timeline DAG Webview.
- Integrated `loom` package manager Sidebar views, CodeLens, CLI commands, and offline Proof & Dependency Inspector Webview.
- Hardened ANSI diagnostic/version sanitization, `veyl.toml`/`veyl.lock` validation, and VSIX packaging hygiene.
