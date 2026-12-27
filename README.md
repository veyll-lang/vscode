# Veyll for Visual Studio Code

Official language support, **Veyll Trace** (`veyl-trace`) temporal debugging, and **Loom** (`loom`) package manager integration for the [Veyll](https://veyll.org) temporal constraint-based programming language.

## Features

- **Language Support (`.vyl`, `veyl.toml`, `veyl.lock`):**
  - Full TextMate syntax highlighting for Veyll temporal primitives (`state`, `constraint`, `invariant`, `branch`, `forall`, `exists`, `~>`, `<-`, `@t`, `t-1`, `t+1`).
  - Bracket matching, auto-closing pairs, folding, and idiomatic snippets (`state`, `transition`, `constraint`, `invariant`, `branch`, `knot`, `strand`, `weave`).
  - JSON Schema validation and built-in diagnostics for `veyl.toml` and `veyl.lock`.
  - Dedicated **Veyll File Icons** theme for `.vyl`, `.vylpkg`, `.vyltrace`, `veyl.toml`, and `veyl.lock`.
- **Language Server (`veyl lsp --stdio`):**
  - Real-time diagnostics, hover, completions, and `Veyll: Check & Verify Proofs` (`veyl check --verify`).
- **Temporal Debugging (`veyl-trace` DAP) & 1:2-Slope Timeline DAG:**
  - Launch `.vyl` files or replay `.vyltrace` bundles.
  - Step backward, jump to tick `t`, switch timeline branches, and slice variable causality.
  - Offline-first **1:2-Slope Timeline DAG** Webview synced with the active debug session, showing orthogonal constraint planes and BLAKE3 state hashes.
- **Loom Package Manager (`loom`):**
  - Activity Bar Explorer with **Workspace & Dependencies**, **Exported Constraints**, and **Toolchain Status** views.
  - CodeLens actions in `.vyl` and `veyl.toml`.
  - Offline-first **Proof & Dependency Inspector** Webview.
- **Tasks & Problem Matcher:**
  - Built-in `veyll` task provider (`run`, `check`, `test`, `lock`, `install`, `verify`, `pack`) with `$veyll` problem matcher.

## Requirements

Install the Veyll toolchain (`veyl`, `veyl-trace`, `loom`) on `PATH` or in `~/.veyll/bin`, or configure custom paths in Settings (`veyll.toolchain.*`).

## License

Dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE).
