# Veyll for Visual Studio Code — Roadmap (`v0.1.0` → `v1.0.0`)

This roadmap defines the milestone progression for **Veyll for Visual Studio Code** (`veyll-lang.veyll`), from foundational language support in `v0.1.0` to general-availability stability in `v1.0.0`. Each minor version represents a cohesive, user-shippable capability expansion. Patch releases (`vX.Y.1`..`vX.Y.N`) between minor versions follow the flexible batching guidelines in [PATCHES.md](./PATCHES.md).

---

## `v0.1.0` — Language Foundation & Manifest Intelligence
**Theme:** Make `.vyl`, `veyl.toml`, and `veyl.lock` first-class citizens in VS Code.
- **Deliverables:**
  - Extension scaffold (`package.json`, `tsconfig.json`, `esbuild.config.mjs`, `.vscodeignore`).
  - Full `.vyl` TextMate grammar (`source.veyll`) covering temporal keywords (`state`, `constraint`, `invariant`, `branch`, `forall`, `exists`, `fork`, `rewind`, `commit`), temporal operators (`~>`, `<-`, `@t`, `t-1`, `t+1`), built-in types, attributes (`#![...]`, `@intrinsic`), doc comments (`///`), and numeric/string literals.
  - `veyl.toml` / `veyl.lock` TextMate grammar (`source.veyl-toml`) with `source.toml` injection.
  - `language-configuration.json` (comment toggling, bracket/quote auto-closing, indentation, folding).
  - Idiomatic `.vyl` snippets (`state`, `transition`, `constraint`, `invariant`, `branch`, `knot`, `strand`, `weave`).
  - Draft-07 JSON Schemas for `veyl.toml` and `veyl.lock` + built-in `veyl.toml` diagnostic validator.
  - Official **Veyll Icons** file icon theme (`assets/file-icons-theme.json`) and Activity Bar SVGs.
- **Exit Criteria:** Tokenization unit tests (`vscode-textmate`), schema validation tests (`ajv`), and manifest asset checks pass; clean VSIX builds.

## `v0.2.0` — Toolchain Discovery, Tasks & Language Server (`veyl lsp`)
**Theme:** Connect the editor to the local `veyl` compiler and LSP server.
- **Deliverables:**
  - Cross-platform toolchain auto-discovery (`src/toolchain.ts`) checking user settings, `~/.veyll/bin`, `~/.veyl/bin`, `~/.loom/bin`, `~/.cargo/bin`, and `PATH`.
  - `vscode-languageclient` integration for `veyl lsp --stdio` with configurable `veyll.lsp.extraArgs` and `veyll.lsp.trace.server`.
  - Graceful missing-binary degradation (actionable notification with **Configure Path** / **Install Instructions** — never crashes activation).
  - Commands: `Veyll: Restart Language Server`, `Veyll: Show Language Server Output`, `Veyll: Check & Verify Proofs` (`veyl check --verify`), `Veyll: Run File`.
  - `VeyllTaskProvider` (`type: "veyll"`) and `$veyll` multi-line problem matcher parsing `veyl` compiler/solver errors and warnings.
  - Compact status bar indicator (`● Veyll <ver> · Loom <ver>` / `▲ Veyll Toolchain`) with QuickPick menu.
- **Exit Criteria:** Toolchain discovery and `$veyll` problem-matcher unit tests pass against real `veyl` CLI output; LSP starts cleanly when `veyl` is present.

## `v0.3.0` — Loom Package Manager Integration (`loom`)
**Theme:** Full package, dependency, and constraint lifecycle inside the Veyll Activity Bar.
- **Deliverables:**
  - Three Activity Bar TreeViews:
    1. **Workspace & Dependencies** (`loom tree --format json` + `veyl.toml` fallback, showing `knot` / `strand` / `weave` classes and `●`/`▲`/`✕` markers).
    2. **Exported Constraints** (scans workspace `.vyl` for `pub constraint` / `constraint` / `invariant` with click-to-navigate).
    3. **Toolchain Status** (backed by `loom doctor --json`).
  - Command Palette & context actions: `Loom: Init Package...`, `Lock Dependencies`, `Install Dependencies`, `Check Constraints`, `Check Compatibility`, `Verify Proofs & Tlog`, `Dry-Run Publish`, `Run Doctor`, `Show Dependency Tree`.
  - Configurable CodeLens (`veyll.loom.codeLens.enable`) in `.vyl` (`▶ Run` | `● Verify` | `◈ Trace`) and `veyl.toml` (`Lock` | `● Verify Proofs` | `Dependency Tree` | `Publish (Dry Run)`).
  - Optional `veyll.loom.verifyOnSave` hook.
- **Exit Criteria:** TreeViews, CodeLens, and Loom commands operate against real `loom` projects with zero unhandled rejections.

## `v0.4.0` — Temporal Debugging (`veyl-trace` DAP)
**Theme:** Step forward and backward through deterministic Veyll timelines.
- **Deliverables:**
  - `DebugAdapterDescriptorFactory` and `DebugConfigurationProvider` for debug type `"veyltrace"` (`veyl-trace dap --stdio`, `veyl-trace-dap --stdio`, and TCP `attach` mode).
  - Launch configurations for `.vyl` source files and `.vyltrace` replay bundles (`stopOnEntry`, `breakTick`, `replayMode`).
  - Temporal debug toolbar and Command Palette actions:
    - `Veyll Trace: Step Backward` (`stepBack`)
    - `Veyll Trace: Jump to Tick...`
    - `Veyll Trace: Switch Timeline Branch...`
    - `Veyll Trace: Slice Causality for Variable` (backed by DAP or `veyl-trace explain --json`).
- **Exit Criteria:** Debug sessions launch and attach cleanly; reverse-step, tick jump, and branch switch dispatch valid DAP requests.

## `v0.5.0` — Offline 1:2-Slope Timeline DAG & Proof Inspector Webviews
**Theme:** Rich visual inspection with zero external CDN dependencies and WCAG 2.1 AA compliance.
- **Deliverables:**
  - **1:2-Slope Timeline DAG Webview** (`Veyll Trace`):
    - Renders branching timelines strictly on 1:2 slopes (`63.43°`) with orthogonal Amber (`#F59E0B`) constraint planes, tick ruler, and `●`/`▲`/`✕` status markers.
    - Interactive node click inspects state snapshots and BLAKE3 hashes, and jumps active `veyltrace` debug sessions to that tick/branch.
    - Loads `.vyltrace` bundles via `veyl-trace inspect --json`.
  - **Proof & Dependency Inspector Webview** (`Veyll Loom`):
    - Displays package class, exported vs. required constraints, `loom verify --proofs --json` status, and locked dependency BLAKE3 checksums.
  - Strict CSP (`default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-...'`), `--vscode-*` theme tokens (Dark, Light, High Contrast), and `prefers-reduced-motion` support.
- **Exit Criteria:** Both Webviews bundle locally via `esbuild`, pass strict CSP checks, and render without network calls.

## `v0.6.0` — Rich Language Intelligence & Editor Ergonomics
**Theme:** Deep semantic editing beyond TextMate grammars.
- **Deliverables:**
  - Semantic token legend and highlighting refinements aligned with `veyl lsp` semantic tokens (distinguishing temporal state variables, tick parameters, invariants, and pure functions).
  - Document formatting integration (`veyl fmt`) and format-on-save support.
  - Code Actions / Quick Fixes for common diagnostics (missing `pub` modifier, uninitialized state, constraint strengthening hints, `veyl explain <CODE>` hover/link).
  - Inlay hints for inferred temporal types, tick offsets, and solver verification badges.
  - Breadcrumbs & Document Symbol outline enhancements for `state`, `constraint`, `invariant`, `branch`, and `test` blocks.
- **Exit Criteria:** Formatting, inlay hints, and quick fixes work seamlessly alongside `veyl lsp` with graceful fallback when offline.

## `v0.7.0` — Counterfactual Debugging & Trace Diffing
**Theme:** Compare timelines, inspect pruned branches, and run what-if experiments.
- **Deliverables:**
  - Custom Read-Only Editor (`CustomReadonlyEditorProvider`) for `.vyltrace` and `.vyltrace.zst` files, opening directly into the 1:2-slope Timeline DAG.
  - **What-If Counterfactual Panel** integrated with `veyl-trace explain --what-if <KEY>=<VAL>@<TICK> --constraint <EXPR> --json`.
  - **Timeline Diff View** powered by `veyl-trace diff` comparing two `.vyltrace` bundles or two branches in the same trace with highlighted state divergences.
  - Support for `.vyltrace.idx` checkpoint indexing (`veyl-trace index`) for O(log T) inspection of large traces.
- **Exit Criteria:** Opening `.vyltrace` files renders the custom editor; counterfactual mutations and trace diffs display deterministic deltas.

## `v0.8.0` — Multi-Root Workspaces, Security Audits & Provenance
**Theme:** Enterprise & monorepo readiness for Loom workspaces.
- **Deliverables:**
  - Full multi-root workspace support: per-folder `veyl.toml` resolution, workspace member switching in the Loom TreeView, and workspace-scoped `loom lock --workspace` / `loom verify --workspace`.
  - **Security & Provenance Integration:**
    - `loom audit --json` advisory diagnostics surfaced in the Problems panel and Loom TreeView.
    - `loom sbom` (CycloneDX 1.5 / SPDX 2.3) export command.
    - `loom tlog` BLAKE3 Merkle transparency log verification viewer inside Proof Inspector.
    - `loom compat` visual contract diff summary (`●` Preserving, `▲` Strengthening, `✕` Breaking).
- **Exit Criteria:** Multi-root workspaces isolate manifests cleanly; audit/compat statuses surface with accessible geometric markers.

## `v0.9.0` — Native Test Runner, Benchmarks & Accessibility Hardening
**Theme:** First-class VS Code Testing API integration and pre-GA quality gates.
- **Deliverables:**
  - VS Code `TestController` discovering and running `test` blocks via `veyl test` with inline pass/fail gutters and coverage/timing annotations.
  - Benchmark runner command (`veyl bench`) surfacing MIR lowering and constraint-solving timings.
  - Full **WCAG 2.1 AA** audit across Dark, Light, and High-Contrast themes (`veyl audit` + manual keyboard-navigation & screen-reader aria-label pass on all Webviews and TreeViews).
  - Cross-IDE compatibility & `@vscode/test-electron` E2E test suite running in CI (Linux, macOS, Windows) covering activation, LSP, DAP, Loom TreeViews, and Webview messaging.
- **Exit Criteria:** Zero P0/P1 bugs; full E2E suite green across Windows, macOS, and Linux in GitHub Actions.

## `v1.0.0` — General Availability (GA)
**Theme:** Production-grade reliability, performance budgets, and dual-registry publishing.
- **Deliverables:**
  - Strict activation & bundle budgets verified (lazy activation, minimal `dist/extension.js`, zero external runtime fetches).
  - Complete user documentation (`README.md`, `CHANGELOG.md`, keyboard shortcuts reference, troubleshooting guide).
  - Automated tag-triggered release pipeline (`.github/workflows/release.yml`) publishing signed `.vsix` artifacts to GitHub Releases, **Visual Studio Marketplace**, and **Open VSX Registry** (Cursor, Windsurf, VSCodium, Antigravity).
  - Long-term SemVer compatibility commitment aligned with `veyl 1.x`, `veyl-trace 1.x`, and `loom 1.x`.
- **Exit Criteria:** `npm test` + `npm run test:integration` + `vsce package` pass on all release targets; `v1.0.0` published to both registries.
