<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/veyll-vscode-animated-banner-dark.gif" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/readme/veyll-vscode-animated-banner-light.gif" />
  <img alt="Veyll for Visual Studio Code — Temporal engineering in your editor." src="./assets/readme/veyll-vscode-animated-banner-dark.gif" width="100%">
</picture>

<br><br>

[![CI](https://github.com/veyll-lang/vscode/actions/workflows/ci.yml/badge.svg)](https://github.com/veyll-lang/vscode/actions/workflows/ci.yml)
[![CodeQL](https://github.com/veyll-lang/vscode/actions/workflows/codeql.yml/badge.svg)](https://github.com/veyll-lang/vscode/actions/workflows/codeql.yml)
<img alt="VS Code >= 1.90.0" src="assets/readme/badges/badge-vscode.svg" height="20">
<img alt="LSP + DAP" src="assets/readme/badges/badge-lsp-dap.svg" height="20">
<img alt="Offline-First Zero CDN" src="assets/readme/badges/badge-offline.svg" height="20">
<img alt="WCAG 2.1 AA" src="assets/readme/badges/badge-wcag.svg" height="20">
<img alt="MIT / Apache-2.0" src="assets/readme/badges/badge-license.svg" height="20">

<br><br>

[Roadmap](ROADMAP.md) · [Patch Guide](PATCHES.md) · [Changelog](CHANGELOG.md) · [Veyll](https://github.com/veyll-lang/veyll) · [Trace](https://github.com/veyll-lang/trace) · [Loom](https://github.com/veyll-lang/loom)

</div>

---

**Veyll for Visual Studio Code** (`veyll-lang.veyll`) is the official editor integration for the [Veyll](https://github.com/veyll-lang/veyll) temporal constraint-based programming language, [Veyll Trace](https://github.com/veyll-lang/trace) (`veyl-trace`) temporal debugger, and [Veyll Loom](https://github.com/veyll-lang/loom) (`loom`) package manager. It is compatible with **Visual Studio Code (`>= 1.90.0`)**, **Cursor**, **Windsurf**, **VSCodium**, and **Antigravity**.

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
| **Offline-First & Accessible UI** | Strict `default-src 'none'` CSP + High-Contrast tokens | Zero external CDN fetches, bundled local webview assets (`< 30 KB`), lazy activation, and WCAG 2.1 AA geometric markers (`●` / `▲` / `✕`) paired with colour everywhere. |

<div align="center">
  <br>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/vscode-architecture-diagram.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme/vscode-architecture-diagram-light.svg" />
    <img alt="Veyll for Visual Studio Code Extension Architecture" src="./assets/readme/vscode-architecture-diagram.svg" width="760">
  </picture>
</div>

---

## Supported File Formats

The extension ships with the official **Veyll Icons** theme (`veyll-file-icons`) and Draft-07 JSON Schemas:

- <img src="./assets/file-icons/vyl.svg" width="16" align="absmiddle"> **`.vyl`** — Veyll temporal source module (TextMate grammar, semantic tokens, LSP, CodeLens, and `VeyllTestController`).
- <img src="./assets/file-icons/vylspec.svg" width="16" align="absmiddle"> **`.vylspec`** — Formal temporal specification module.
- <img src="./assets/file-icons/vyltest.svg" width="16" align="absmiddle"> **`.vyltest`** — Deterministic temporal test suite.
- <img src="./assets/file-icons/vylc.svg" width="16" align="absmiddle"> **`.vylc`** — Compiled Veyll bytecode module.
- <img src="./assets/file-icons/vyltrace.svg" width="16" align="absmiddle"> **`.vyltrace` / `.vyltrace.zst`** — Portable BLAKE3-verified execution & replay bundle (opens in `veyll.traceEditor`).
- <img src="./assets/file-icons/vylidx.svg" width="16" align="absmiddle"> **`.vyltrace.idx`** — Binary $O(\log T)$ checkpoint seek index (`VYLIDX01`).
- <img src="./assets/file-icons/vylproof.svg" width="16" align="absmiddle"> **`.vylproof`** — Standalone `MerkleProof` inclusion attestation.
- <img src="./assets/file-icons/vylpkg.svg" width="16" align="absmiddle"> **`.vylpkg`** — Canonical zstd-compressed, BLAKE3-addressed Loom package archive.
- <img src="./assets/file-icons/manifest.svg" width="16" align="absmiddle"> **`veyl.toml`** — Package and workspace manifest (`edition = "2026"`, validated via Draft-07 schema & CodeLens).
- <img src="./assets/file-icons/lock.svg" width="16" align="absmiddle"> **`veyl.lock`** — Deterministic BLAKE3 dependency lockfile.
- <img src="./assets/file-icons/loomtoml.svg" width="16" align="absmiddle"> **`loom.toml`** — Loom registry, mirror, and credential configuration.
- <img src="./assets/file-icons/vylfmt.svg" width="16" align="absmiddle"> **`.vylfmt.toml`** — Lossless formatter configuration.

---

## Installation

### VS Code Marketplace & Open VSX

Install **Veyll** (`veyll-lang.veyll`) directly from the Extensions view (`Ctrl+Shift+X` / `Cmd+Shift+X`) or via CLI:

```sh
# Visual Studio Code
code --install-extension veyll-lang.veyll
```

For **Cursor**, **Windsurf**, **VSCodium**, and **Antigravity**, install `veyll-lang.veyll` from the Open VSX Registry.

### Signed VSIX from GitHub Releases

Download `veyll-<version>.vsix` and `SHA256SUMS` from [GitHub Releases](https://github.com/veyll-lang/vscode/releases):

```sh
sha256sum -c SHA256SUMS --ignore-missing
code --install-extension veyll-1.0.0.vsix
```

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

### Build from Source (Node.js 20+)

```sh
git clone https://github.com/veyll-lang/vscode.git
cd vscode
npm ci
npm test        # typecheck + eslint + esbuild production bundle + 46 unit tests
npm run package # packages veyll-1.0.0.vsix
```

---

## Quick Start

1. **Open a Veyll project** containing `veyl.toml` and `.vyl` modules. The **Veyll** Activity Bar view opens with **Workspace & Dependencies**, **Exported Constraints**, and **Toolchain Status**.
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

## Visual Tour

<div align="center">
  <img alt="Veyll for VS Code — LSP Verification, Temporal Stepping & Timeline DAG" src="./assets/readme/demos/vscode-temporal-workflow.gif" width="100%">
  <p><em>Verifying constraints in <code>.vyl</code>, stepping backward with <code>veyl-trace</code> DAP, and inspecting branching trajectories in the offline 1:2-slope Timeline DAG.</em></p>
</div>

| 1:2-Slope Timeline DAG Webview | Loom Proof & Dependency Inspector |
| :---: | :---: |
| <img alt="1:2-Slope Timeline DAG Webview" src="./assets/readme/screenshots/timeline-dag-webview.png" width="100%"> | <img alt="Loom Proof & Dependency Inspector" src="./assets/readme/screenshots/loom-proof-inspector.png" width="100%"> |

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

## Extension Architecture

```text
vscode/
├── assets/
│   ├── icon.png / icon.svg          # Extension marketplace icon & vector source
│   ├── file-icons-theme.json        # Official Veyll Icons theme manifest
│   ├── activity-bar/                # Sidebar SVGs & PNGs (Veyll, Trace, Loom)
│   └── file-icons/                  # File-type SVGs & PNGs (.vyl, .vyltrace, veyl.toml, etc.)
├── schemas/
│   ├── veyl.toml.schema.json        # Draft-07 schema for veyl.toml manifests
│   └── veyl.lock.schema.json        # Draft-07 schema for veyl.lock lockfiles
├── snippets/
│   └── veyll.code-snippets          # Idiomatic temporal state, constraint, and branch snippets
├── syntaxes/
│   ├── veyll.tmLanguage.json        # TextMate grammar for .vyl
│   └── veyl-toml.tmLanguage.json    # TextMate injection grammar for veyl.toml & veyl.lock
├── src/
│   ├── extension.ts                 # Activation lifecycle, status bar, providers & commands
│   ├── toolchain.ts                 # Auto-discovery, veylc/veyl/loom doctor, SMT flag builder
│   ├── lsp/client.ts                # veyl lsp --stdio client, restart guard, veyl.toml/lock diagnostics
│   ├── language/                    # Pure analyzer, semantic tokens, symbols, inlay hints, hover, Quick Fixes
│   ├── debug/                       # veyl-trace DAP descriptor, session tracker, trace parser & commands
│   ├── loom/                        # Pure manifest/tree/audit parsers, TreeViews, CodeLens & CLI commands
│   ├── tasks/                       # Multi-root VeyllTaskProvider & pure $veyll diagnostic parsers
│   ├── testing/                     # Pure test block parser & native VS Code VeyllTestController
│   └── views/                       # Strict CSP helper, 1:2-slope DAG layout, Timeline DAG, Trace Editor, Proof Inspector
└── test/
    ├── unit/                        # 46 unit & live toolchain CLI tests (Mocha + tsx)
    └── integration/                 # @vscode/test-electron activation smoke tests
```

---

## Offline-First, Security, Accessibility & Troubleshooting

- **Strict Offline CSP:** Every Webview (`TimelineDagPanel`, `VeyllTraceEditorProvider`, `ProofInspectorPanel`) enforces `default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-...'` with zero external CDN requests and `< 30 KB` local webview assets.
- **Performance & Bundle Budgets:** Enforces lazy `activationEvents` (never `*`) and keeps the production `dist/extension.js` bundle under `500 KB`.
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

Dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/footer-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme/footer-light.svg" />
    <img alt="Veyll for Visual Studio Code — Temporal engineering in your editor." src="./assets/readme/footer-dark.svg" width="100%" />
  </picture>
</p>
