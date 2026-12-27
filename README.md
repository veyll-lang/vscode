# Veyll for Visual Studio Code

Official language support, **Veyll Trace** (`veyl-trace`) temporal debugging, and **Loom** (`loom`) package manager integration for the [Veyll](https://veyll.org) temporal constraint-based programming language.

Compatible with **Visual Studio Code**, **Cursor**, **Windsurf**, **VSCodium**, and **Antigravity**.

## Features

### Language Support (`.vyl`, `veyl.toml`, `veyl.lock`)
- TextMate syntax highlighting for Veyll temporal primitives (`state`, `constraint`, `invariant`, `branch`, `forall`, `exists`, `rewind`, `commit`, `~>`, `<-`, `@t`, `t-1`, `t+1`) and manifest/lockfile sections.
- Comment- and string-aware semantic tokens, document symbols/breadcrumbs, temporal inlay hints (`forall` / `exists` `: Tick`, `~>` `reversible`), hover documentation, and Quick Fixes.
- Draft-07 JSON Schemas + built-in diagnostics for `veyl.toml` and `veyl.lock`.
- Official **Veyll Icons** theme (`veyll-file-icons`) for `.vyl`, `.vylpkg`, `.vyltrace`, `.vylidx`, `.vylproof`, `veyl.toml`, and `veyl.lock`.

### Language Server (`veyl lsp --stdio`) & Verification
- Real-time LSP diagnostics, restart-loop protection, and `Veyll: Check & Verify Proofs` (`veyl check --verify`) with configurable SMT backend (`auto`, `z3`, `cvc5`, `builtin`), theory (`standard`, `bv64`, `nra`), and CEGAR.
- `Veyll: Emit SMT-LIB2 Verification Script` (`veyl check --emit-smt2`), `Veyll: Explain Diagnostic Code...` (`veyl explain`), and `veyl fmt` document formatting.
- Multi-root `veyll` `TaskProvider` and `$veyll` problem matcher.

### Temporal Debugging (`veyl-trace` DAP) & 1:2-Slope Timeline DAG
- Launch `.vyl` files or replay `.vyltrace` / `.vyltrace.zst` bundles via `veyl-trace dap --stdio`.
- Step backward (`stepBack`), jump to tick `t`, switch branches, slice causality, run what-if counterfactuals (`--what-if`), diff traces/timelines (`veyl-trace diff`), and build `.vyltrace.idx` checkpoint indexes.
- Custom read-only editor (`veyll.traceEditor`) and offline-first **1:2-Slope (`63.43°`) Timeline DAG** Webview with zoom, status filters, keyboard navigation, state deltas, and BLAKE3 root inspection.

### Loom Package Manager (`loom`)
- Multi-root Activity Bar Explorer (**Workspace & Dependencies**, **Exported Constraints**, **Toolchain Status**) with `●` / `▲` / `✕` WCAG 2.1 AA markers and diamond dependency indicators.
- CodeLens actions in `.vyl` and `veyl.toml` (`[package]`, `[dependencies]`, `[workspace]`).
- Commands for `init`, `add`, `remove`, `update`, `why`, `search`, `lock`, `install`, `check`, `compat`, `verify`, `audit` (Problems panel advisories), `sbom` (CycloneDX / SPDX), `tlog`, `publish --dry-run`, and **Proof & Dependency Inspector** Webview.

### Testing, Benchmarks & Audits
- Native VS Code `TestController` (`Veyll Tests`) discovering and running `test` blocks via `veyl test`.
- `Veyll: Benchmark Active File` (`veyl bench`), `Veyll: Run WCAG 2.1 AA & Determinism Audit` (`veyl audit --json`), and `Veyll: Generate Documentation Preview` (`veyl doc --format md`).

## Requirements

Install `veyl`, `veyl-trace`, and `loom` on `PATH` or in `~/.veyll/bin`, or set explicit paths under `veyll.toolchain.*` in Settings.

## Keyboard Shortcuts

| Shortcut | Command | Context |
| :--- | :--- | :--- |
| `Shift+Alt+V` | `Veyll: Check & Verify Proofs` | `.vyl` editor |
| `Shift+Alt+T` | `Veyll Trace: Open 1:2-Slope Timeline DAG` | `.vyl` or `.vyltrace` |
| `Shift+Alt+B` | `Veyll Trace: Step Backward` | Active `veyltrace` debug session |

## Configuration Settings

| Setting | Default | Description |
| :--- | :--- | :--- |
| `veyll.toolchain.veylPath` | `""` | Custom path to `veyl` |
| `veyll.toolchain.veyltracePath` | `""` | Custom path to `veyl-trace` / `veyl-trace-dap` |
| `veyll.toolchain.loomPath` | `""` | Custom path to `loom` |
| `veyll.lsp.enable` | `true` | Enable `veyl lsp --stdio` |
| `veyll.lsp.extraArgs` | `[]` | Extra arguments passed to `veyl lsp` |
| `veyll.lsp.trace.server` | `"off"` | LSP trace verbosity (`off`, `messages`, `verbose`) |
| `veyll.check.smtBackend` | `"auto"` | SMT backend (`auto`, `z3`, `cvc5`, `builtin`) |
| `veyll.check.theory` | `"standard"` | SMT-LIB2 theory (`standard`, `bv64`, `nra`) |
| `veyll.check.cegar` | `false` | Enable CEGAR during `veyl check --verify` |
| `veyll.editor.semanticTokens.enable` | `true` | Enable semantic token highlighting |
| `veyll.editor.inlayHints.enable` | `true` | Enable temporal inlay hints |
| `veyll.editor.formatOnSave` | `false` | Format `.vyl` files on save via `veyl fmt` |
| `veyll.loom.codeLens.enable` | `true` | Show CodeLens in `.vyl` and `veyl.toml` |
| `veyll.loom.verifyOnSave` | `false` | Run `veyl check --verify` on save |
| `veyll.trace.defaultReplayMode` | `"timeline"` | Default replay mode (`timeline`, `text`) |

## Troubleshooting

- **Toolchain not found:** Run `Veyll: Run Toolchain Doctor` from the Command Palette or Status Bar menu, or set `veyll.toolchain.*` paths explicitly.
- **LSP stopped after repeated crashes:** Inspect the **Veyll Language Server** output channel, then run `Veyll: Restart Language Server`.
- **Offline-first guarantee:** All Webview panels bundle assets locally under strict CSP (`default-src 'none'`) with zero external CDN requests.

## License

Dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE).
