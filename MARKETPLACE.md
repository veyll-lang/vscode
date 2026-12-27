<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/readme/veyll-vscode-animated-banner-dark.gif" />
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/readme/veyll-vscode-animated-banner-light.gif" />
  <img alt="Veyll for Visual Studio Code — Temporal engineering in your editor." src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/readme/veyll-vscode-animated-banner-dark.gif" width="100%">
</picture>

<br><br>

[![CI](https://github.com/veyll-lang/vscode/actions/workflows/ci.yml/badge.svg)](https://github.com/veyll-lang/vscode/actions/workflows/ci.yml)
[![CodeQL](https://github.com/veyll-lang/vscode/actions/workflows/codeql.yml/badge.svg)](https://github.com/veyll-lang/vscode/actions/workflows/codeql.yml)

<br>

[Roadmap](https://github.com/veyll-lang/vscode/blob/main/ROADMAP.md) · [Patch Guide](https://github.com/veyll-lang/vscode/blob/main/PATCHES.md) · [Changelog](https://github.com/veyll-lang/vscode/blob/main/CHANGELOG.md) · [Veyll](https://github.com/veyll-lang/veyll) · [Trace](https://github.com/veyll-lang/trace) · [Loom](https://github.com/veyll-lang/loom)

</div>

---

**Veyll for Visual Studio Code** (`veyll-lang.veyll`) is the official editor integration for the [Veyll](https://github.com/veyll-lang/veyll) temporal constraint-based programming language, [Veyll Trace](https://github.com/veyll-lang/trace) (`veyl-trace`) temporal debugger, and [Veyll Loom](https://github.com/veyll-lang/loom) (`loom`) package manager. It is compatible with **Visual Studio Code (`>= 1.91.0`)**, **Cursor**, **Windsurf**, **VSCodium**, and **Antigravity**.

Conventional language extensions assume linear execution, mutable state, and purely syntactic package trees. **Veyll for VS Code** brings first-class temporal verification (`veyl lsp --stdio`), $O(1)$ backward DAP time-travel (`veyl-trace dap --stdio`), an interactive **1:2-slope (`63.43°`) Timeline DAG** Webview, and **constraint-aware Loom dependency & proof inspection** directly into your workspace—under a strict, zero-CDN, WCAG 2.1 AA accessible architecture.

---

## Core Capabilities

| Capability | Mechanism | Guarantee |
| :--- | :--- | :--- |
| **Language Intelligence & Verification** | `veyl lsp --stdio` + pure `analyzer.ts` + `veyl check --verify` | Real-time diagnostics, comment/string-aware semantic tokens, document symbols, temporal inlay hints (`forall` / `exists` / `~>`), SMT/CEGAR configuration, `veyl fmt`, and Quick Fixes. |
| **Temporal Debugging (`veyl-trace` DAP)** | `veyl-trace dap --stdio` + `VeyllDebugAdapterTrackerFactory` | Step backward (`stepBack` / `reverseContinue`), jump to tick `t`, switch timeline branches, slice causality, run `--what-if` counterfactuals, diff traces, and build `.vyltrace.idx` indexes. |
| **1:2-Slope Timeline DAG & Custom Editor** | `veyll.traceEditor` + offline `TimelineDagPanel` | Read-only viewer for `.vyltrace` / `.vyltrace.zst` bundles synced with active DAP sessions, with `63.43°` DAG geometry, zoom, status filters, keyboard navigation, state deltas, and BLAKE3 roots. |
| **Loom Package & Supply-Chain Explorer** | Multi-root TreeViews + CodeLens + `ProofInspectorPanel` | Inspect `knot` / `strand` / `weave` packages, detect diamond dependencies (`▲`), run `compat` / `verify` / `audit` / `sbom` / `tlog`, and inspect `META/proofs.json` receipts. |
| **Native Testing, Benchmarks & Audits** | `VeyllTestController` (`veyl test`) + `veyl bench` / `audit` / `doc` | Discover and run `test` blocks natively in the VS Code Test Explorer, benchmark solver passes, audit WCAG 2.1 AA & determinism invariants, and preview generated Markdown docs. |
| **Offline-First & Accessible UI** | Strict `default-src 'none'` CSP + High-Contrast tokens | Zero external CDN fetches, bundled local webview assets (`< 40 KB`), lazy activation, and WCAG 2.1 AA geometric markers (`●` / `▲` / `✕`) paired with colour everywhere. |

---

## Supported File Formats

The extension ships with the official **Veyll Icons** theme (`veyll-file-icons`) and Draft-07 JSON Schemas:

- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/vyl-32.png" width="16" align="absmiddle"> **`.vyl`** — Veyll temporal source module (TextMate grammar, semantic tokens, LSP, CodeLens, and `VeyllTestController`).
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/vylspec-32.png" width="16" align="absmiddle"> **`.vylspec`** — Formal temporal specification module.
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/vyltest-32.png" width="16" align="absmiddle"> **`.vyltest`** — Deterministic temporal test suite.
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/vylc-32.png" width="16" align="absmiddle"> **`.vylc`** — Compiled Veyll bytecode module.
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/vyltrace-32.png" width="16" align="absmiddle"> **`.vyltrace` / `.vyltrace.zst`** — Portable BLAKE3-verified execution & replay bundle (opens in `veyll.traceEditor`).
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/vylidx-32.png" width="16" align="absmiddle"> **`.vyltrace.idx`** — Binary $O(\log T)$ checkpoint seek index (`VYLIDX01`).
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/vylproof-32.png" width="16" align="absmiddle"> **`.vylproof`** — Standalone `MerkleProof` inclusion attestation.
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/vylpkg-32.png" width="16" align="absmiddle"> **`.vylpkg`** — Canonical zstd-compressed, BLAKE3-addressed Loom package archive.
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/manifest-32.png" width="16" align="absmiddle"> **`veyl.toml`** — Package and workspace manifest (`edition = "2026"`, validated via Draft-07 schema & CodeLens).
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/lock-32.png" width="16" align="absmiddle"> **`veyl.lock`** — Deterministic BLAKE3 dependency lockfile.
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/loomtoml-32.png" width="16" align="absmiddle"> **`loom.toml`** — Loom registry, mirror, and credential configuration.
- <img src="https://raw.githubusercontent.com/veyll-lang/vscode/main/assets/file-icons/png/vylfmt-32.png" width="16" align="absmiddle"> **`.vylfmt.toml`** — Lossless formatter configuration.

---

## Installation

### VS Code Marketplace & Open VSX

Install **Veyll** (`veyll-lang.veyll`) directly from the Extensions view (`Ctrl+Shift+X` / `Cmd+Shift+X`) or via CLI:

```sh
# Visual Studio Code
code --install-extension veyll-lang.veyll
```

For **Cursor**, **Windsurf**, **VSCodium**, and **Antigravity**, install `veyll-lang.veyll` from the Open VSX Registry.

### Prerequisite Toolchain

The extension auto-discovers `veyl`, `veylc`, `veyl-trace`, `veyl-trace-dap`, and `loom` from `PATH` or `~/.veyll/bin`. Install the Veyll toolchain with `veylup` (or configure custom binary paths under `veyll.toolchain.*`):

```sh
# Linux / macOS
curl -fsSL https://raw.githubusercontent.com/veyll-lang/veyll/main/scripts/veylup.sh | sh
```

```powershell
# Windows (PowerShell)
irm https://raw.githubusercontent.com/veyll-lang/veyll/main/scripts/veylup.ps1 | iex
```

---

## Quick Start

1. **Open a Veyll project** containing `veyl.toml` and `.vyl` modules. The **Veyll**, **Veyll Trace**, and **Veyll Loom** Activity Bar views provide **Exported Constraints**, **Toolchain Status**, and **Workspace & Dependencies**.
2. **Verify temporal constraints** on the active `.vyl` file using `Shift+Alt+V` (or **Veyll: Check & Verify Proofs**).
3. **Open the 1:2-Slope Timeline DAG** on any `.vyl` or `.vyltrace` file with `Shift+Alt+T`, or click any `.vyltrace` / `.vyltrace.zst` bundle in the Explorer to open the custom read-only Timeline Editor.
4. **Launch Temporal Debugging (`veyltrace`):** Add a launch configuration in `.vscode/launch.json`:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "veyltrace",
      "request": "launch",
      "name": "Debug Veyll Timeline",
      "program": "${file}"
    }
  ]
}
```

Use `Shift+Alt+B` during an active debug session to step backward (`stepBack`) across immutable `(timeline_id, t)` snapshots.

In compliance with **WCAG 2.1 AA**, every TreeView node, Webview status badge, CodeLens, and diagnostic pairs colour with geometric markers: `●` Verified / Preserving, `▲` Branched / Diamond / Strengthening / Warning, and `✕` Violated / Conflict / Breaking.

---

## Commands & Keyboard Shortcuts

### Default Keybindings

| Shortcut | Command | Context |
| :--- | :--- | :--- |
| `Shift+Alt+V` | `Veyll: Check & Verify Proofs` (`veyll.checkVerify`) | Active `.vyl` editor |
| `Shift+Alt+T` | `Veyll Trace: Open 1:2-Slope Timeline DAG` (`veyll.trace.openTimelineDag`) | Active `.vyl` or `.vyltrace` file |
| `Shift+Alt+B` | `Veyll Trace: Step Backward` (`veyll.trace.stepBackward`) | Active `veyltrace` debug session |

### Command Palette Reference

| Category | Commands |
| :--- | :--- |
| **Language & Verification** | `Veyll: Restart Language Server`, `Veyll: Stop Language Server`, `Veyll: Show Language Server Output`, `Veyll: Check & Verify Proofs`, `Veyll: Emit SMT-LIB2 Verification Script`, `Veyll: Explain Diagnostic Code...`, `Veyll: Format Document` (`veyl fmt`), `Veyll: Run Toolchain Doctor`, `Veyll: Show Toolchain Quick Menu` |
| **Temporal Debugging & Trace** | `Veyll Trace: Step Backward`, `Veyll Trace: Jump to Tick...`, `Veyll Trace: Switch Timeline Branch...`, `Veyll Trace: Open 1:2-Slope Timeline DAG`, `Veyll Trace: Slice Causality for Variable`, `Veyll Trace: Record & Open Timeline DAG`, `Veyll Trace: Verify Trace Integrity`, `Veyll Trace: Query Trace...`, `Veyll Trace: Export Trace...`, `Veyll Trace: What-If Counterfactual...`, `Veyll Trace: Diff Traces / Timelines...`, `Veyll Trace: Build Checkpoint Index (.vyltrace.idx)` |
| **Loom Package Manager** | `Loom: Init Package...`, `Loom: Add Dependency...`, `Loom: Remove Dependency...`, `Loom: Update Dependencies`, `Loom: Explain Dependency / Constraint (Why)...`, `Loom: Search Registry...`, `Loom: Lock Dependencies`, `Loom: Install Dependencies`, `Loom: Check Compatibility`, `Loom: Verify Proofs & Tlog`, `Loom: Dry-Run Publish`, `Loom: Open Proof & Dependency Inspector`, `Loom: Run Doctor`, `Loom: Refresh Workspace Explorer`, `Loom: Security Audit`, `Loom: Generate SBOM (CycloneDX / SPDX)`, `Loom: Inspect Transparency Log (tlog)`, `Loom: Lock Workspace`, `Loom: Verify Workspace` |
| **Testing, Benchmarks & Audits** | `Veyll: Benchmark Active File` (`veyl bench`), `Veyll: Run WCAG 2.1 AA & Determinism Audit` (`veyl audit --json`), `Veyll: Generate Documentation Preview` (`veyl doc --format md`) |

---

## Configuration Settings

| Setting | Default | Description |
| :--- | :--- | :--- |
| `veyll.toolchain.veylPath` | `""` | Custom path to the `veyl` executable (auto-discovered when empty). |
| `veyll.toolchain.veyltracePath` | `""` | Custom path to `veyl-trace` / `veyl-trace-dap` (auto-discovered when empty). |
| `veyll.toolchain.loomPath` | `""` | Custom path to the `loom` executable (auto-discovered when empty). |
| `veyll.lsp.enable` | `true` | Enable the `veyl lsp --stdio` Language Server. |
| `veyll.lsp.extraArgs` | `[]` | Extra CLI arguments forwarded to `veyl lsp`. |
| `veyll.lsp.trace.server` | `"off"` | LSP JSON-RPC trace verbosity (`"off"`, `"messages"`, `"verbose"`). |
| `veyll.check.smtBackend` | `"auto"` | SMT solver backend (`"auto"`, `"z3"`, `"cvc5"`, `"builtin"`). |
| `veyll.check.theory` | `"standard"` | SMT-LIB2 logic/theory (`"standard"`, `"bv64"`, `"nra"`). |
| `veyll.check.cegar` | `false` | Enable counterexample-guided abstraction refinement during `veyl check --verify`. |
| `veyll.editor.semanticTokens.enable` | `true` | Enable comment- and string-aware semantic token highlighting for `.vyl`. |
| `veyll.editor.inlayHints.enable` | `true` | Enable temporal inlay hints (`forall` / `exists` `: Tick`, `~>` `reversible`). |
| `veyll.editor.formatOnSave` | `false` | Format `.vyl` files on save using `veyl fmt`. |
| `veyll.loom.codeLens.enable` | `true` | Show inline Loom & verification CodeLens in `.vyl` and `veyl.toml`. |
| `veyll.loom.verifyOnSave` | `false` | Run `veyl check --verify` automatically when saving `.vyl` files. |
| `veyll.trace.defaultReplayMode` | `"timeline"` | Default replay mode for `.vyltrace` sessions (`"timeline"`, `"text"`). |

---

## Offline-First, Security, Accessibility & Troubleshooting

- **Strict Offline CSP:** Every Webview (`TimelineDagPanel`, `VeyllTraceEditorProvider`, `ProofInspectorPanel`) enforces `default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-...'` with zero external CDN requests and `< 40 KB` local webview assets.
- **Performance & Bundle Budgets:** Enforces lazy `activationEvents` (never `*`) and keeps the production `dist/extension.js` bundle under `600 KB`.
- **Toolchain Not Found:** Run `Veyll: Run Toolchain Doctor` from the Command Palette or Status Bar quick menu, or set `veyll.toolchain.veylPath`, `veyll.toolchain.veyltracePath`, and `veyll.toolchain.loomPath` explicitly.
- **LSP Stopped After Repeated Crashes:** Inspect the **Veyll Language Server** output channel, resolve the underlying toolchain error, and run `Veyll: Restart Language Server`.

---

## Veyll Ecosystem

| Repository | Role | Accent |
| :--- | :--- | :--- |
| [`veyll-lang/veyll`](https://github.com/veyll-lang/veyll) | Core language, `veylc` compiler, temporal solver, runtime, `veyl` CLI | `#5B6BF8` |
| [`veyll-lang/loom`](https://github.com/veyll-lang/loom) | Package registry, constraint-aware resolver, and module manager | `#34D399` |
| [`veyll-lang/trace`](https://github.com/veyll-lang/trace) | Temporal debugger and deterministic replay engine | `#E5A93C` |
| [`veyll-lang/vscode`](https://github.com/veyll-lang/vscode) | Official Visual Studio Code extension (`veyll-lang.veyll`) | `#60A5FA` |
| [`veyll-lang/prism`](https://github.com/veyll-lang/prism) | Official IDE for `.vyl` and branching timeline visualization | `#2CC7D0` |

---

## License

Dual-licensed under [MIT](https://github.com/veyll-lang/vscode/blob/main/LICENSE-MIT) or [Apache-2.0](https://github.com/veyll-lang/vscode/blob/main/LICENSE-APACHE), at your option.
