# Changelog

All notable changes to **Veyll for Visual Studio Code** (`veyll-lang.veyll`) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.6] - 2026-12-30

### Fixed
- Registered dedicated `contributes.languages` entries with `icon` paths for all 12 Veyll file types (`.vyl`, `.vyltest` / `*.test.vyl`, `.vylspec`, `.vyltrace` / `.vyltrace.zst`, `.vylc` / `.vylir`, `.vylpkg`, `.vylidx` / `.vyltrace.idx` / `.loom-idx`, `.vylproof`, `veyl.toml`, `veyl.lock`, `loom.toml`, and `.vylfmt` / `.vylfmt.toml` / `.vylignore`) so icons load under all VS Code file icon themes.
- Completed `assets/file-icons-theme.json` with `vyltrace.zst`, `vyltrace.idx`, `.vylfmt.toml`, and `languageIds` mappings, plus manifest unit tests verifying every language icon and theme entry.

## [1.0.5] - 2026-12-28

### Added
- Moved **Tick & BLAKE3 Inspector** into its own full-width `[5] Inspector` tab (keyboard shortcut `5`) and widened the workbench to a 2-column layout (`230px minmax(0, 1fr)`).

### Changed
- Replaced the diagonal DAG renderer in `TimelineDagPanel` / `VeyllTraceEditorProvider` with the `trace-web` horizontal Bifurcation & Convergence DAG (vertical tick playhead, swimlane labels, cubic Bézier fork curves, branch arm labels, cyan convergence arcs, and clickable pruned trajectories).
- Removed raw source path and `● BLAKE3 Verified` header clutter from the Trace Webview header and improved Timelines rail, scrubber, and DAG container spacing.

### Fixed
- Fixed PowerShell `Unexpected token 'run'` error when clicking **Run** by executing `veyl run` via `vscode.tasks.executeTask` (`vscode.ShellExecution`).
- Hardened `runExplain` with `try/catch` and non-empty error fallback so the Explain view never hangs.

## [1.0.4] - 2026-12-27

### Added
- Upgraded the Trace Webview (`TimelineDagPanel` and `VeyllTraceEditorProvider`) to match the official **Veyll Trace Web UI** with a 5-card telemetry strip, filterable Timelines rail, tick scrubber with play/pause, and 4 switchable tabs (`[1] Graph`, `[2] Mutations`, `[3] Diff`, `[4] Explain`) using zero-`innerHTML` safe DOM construction.
- Wired `◈ Trace` (`veyll.trace.openTimelineDag`) on `.vyl` files to automatically record an execution trace via `veyl run --save-trace` and open it in the Trace Inspector.

### Changed
- Enabled production CSS minification for `webview.css` in `esbuild.config.mjs` and adjusted the webview asset budget to `40 KB`.
- Removed unused `assets/icon-256.png` and excluded `.env` files in `.vscodeignore`.

## [1.0.3] - 2026-12-27

### Fixed
- Fixed duplicate `--stdio` argument passed to `veyl lsp` when `vscode-languageclient` uses `TransportKind.stdio` (which already appends `--stdio` automatically).

## [1.0.2] - 2026-12-27

### Changed
- Updated the extension Marketplace icon (`assets/icon.png` and `assets/icon.svg`).

## [1.0.1] - 2026-12-27

### Added
- Added Marketplace `galleryBanner`, split Activity Bar containers (`veyll-explorer`, `veyll-trace`, `veyll-loom`), and branded Webview tab icons for `TimelineDagPanel` and `ProofInspectorPanel`.
- Added Marketplace-compliant `MARKETPLACE.md` and incorporated README brand banners, architecture diagrams, badges, and footers.

### Changed
- Enabled OIDC Trusted Publishing (`--oidc`) for VS Code Marketplace in `release.yml`.
- Updated GitHub Actions (`actions/checkout` v7, `actions/setup-node` v7) and npm dependencies (`vscode-languageclient` 12.0.0, `esbuild` 0.28.2, `@vscode/test-electron` 4.0.0, `@vscode/vsce` 4.1.1).

### Fixed
- Replaced `innerHTML` sinks in the Timeline DAG Webview (`src/views/webviewAssets/timelineDag.ts`) with safe DOM construction (`createElementNS`, `createElement`, `textContent`, `replaceChildren`) to resolve CodeQL client-side XSS alerts.

## [1.0.0] - 2026-12-27

### Added
- Added bundle and activation budget tests (`< 500 KB` extension bundle, `< 30 KB` webviews, zero external CDNs, and lazy activation).
- Added default keyboard shortcuts (`Shift+Alt+V`, `Shift+Alt+T`, `Shift+Alt+B`).
- Completed publication-grade Marketplace `README.md` with settings, keyboard shortcuts, and troubleshooting guides.
- Added repository `.github/` automation (`CODEOWNERS`, `dependabot.yml`, `release.yml` release-notes configuration, `labeler.yml`, `codeql.yml`, and `vsix-preview.yml`).

### Changed
- Rewrote CI (`ci.yml`) and Release (`release.yml`) workflows as multi-stage branched DAG pipelines with checksum verification and dual-registry (VS Code Marketplace and Open VSX) publishing.

### Fixed
- Fixed live `veyl doc` CLI test to write output to a temporary directory instead of leaving untracked files in test fixtures.

## [0.9.0] - 2026-12-27

### Added
- Added pure test block discovery, test output, and audit parsers (`src/testing/testParser.ts`).
- Added native VS Code `VeyllTestController` (`Veyll Tests`) for discovering and running `test` blocks via `veyl test`.
- Added `veyll.bench`, `veyll.audit` (WCAG 2.1 AA and determinism checks), and `veyll.docPreview` (`veyl doc --format md`).
- Expanded GitHub Actions CI matrix across `ubuntu-latest`, `macos-latest`, and `windows-latest`, along with unit and live CLI tests for test discovery, `bench`, `audit`, and `doc`.

## [0.8.3] - 2026-12-27

### Changed
- Completed changelog and VSIX packaging verification pass.

## [0.8.2] - 2026-12-27

### Fixed
- Fixed `parseVeylTomlMetadata` to support multi-line `[workspace] members = [ ... ]` arrays.

## [0.8.1] - 2026-12-27

### Fixed
- Fixed `ExportedConstraintsProvider` to scan constraints across all workspace roots and added `[workspace]` CodeLens actions.

## [0.8.0] - 2026-12-27

### Added
- Added pure audit, compat (`●`/`▲`/`✕`), SBOM, and `[workspace] members` parsers.
- Added multi-root `WorkspacePackagesProvider` support and `loom-tlog` checkpoint display in the Proof Inspector.
- Added `veyll.loom.audit` (with Problems panel diagnostics), `veyll.loom.sbom` (CycloneDX/SPDX export), `veyll.loom.tlog`, `veyll.loom.lockWorkspace`, `veyll.loom.verifyWorkspace`, and unit plus live CLI tests.

## [0.7.3] - 2026-12-27

### Changed
- Completed changelog and VSIX packaging verification pass.

## [0.7.2] - 2026-12-27

### Added
- Added live `veyl-trace explain --what-if` smoke check and stabilized CLI test timeouts.

## [0.7.1] - 2026-12-27

### Changed
- Enabled `--verify-hash` alongside `--indexed` inspection.
- Shared `handleTimelineWebviewMessage` so custom editor node clicks synchronize with active debug sessions.
- Added `.vyltrace` explorer context menu entries.

## [0.7.0] - 2026-12-27

### Added
- Added trace diff, checkpoint index, and indexed inspect helpers (`buildDiffArgs`, `buildIndexArgs`, `buildInspectArgs`, `parseTraceDiffJson`).
- Added custom read-only editor (`veyll.traceEditor`) for `*.vyltrace` and `*.vyltrace.zst` bundles.
- Added `veyll.trace.whatIf`, `veyll.trace.diff`, `veyll.trace.buildIndex`, automatic `--indexed` inspection, and unit plus live CLI tests.

## [0.6.3] - 2026-12-27

### Changed
- Completed changelog and VSIX packaging verification pass.

## [0.6.2] - 2026-12-27

### Changed
- Removed superseded `VeyllDiagnosticCodeActionProvider` from `src/lsp/client.ts` and added a line-bounds guard.

## [0.6.1] - 2026-12-27

### Fixed
- Fixed language analyzer (`maskCommentsAndStrings`) to ignore comments and string literals in semantic tokens and inlay hints.
- Added `exists` `: Tick` inlay hints and stabilized the live `loom` test timeout.

## [0.6.0] - 2026-12-27

### Added
- Added pure `src/language/analyzer.ts` and wired `VeyllSemanticTokensProvider`, `VeyllDocumentSymbolProvider`, `VeyllInlayHintsProvider`, `VeyllHoverProvider` (with keyword documentation and clickable `explainDiagnostic` links), and `VeyllEnhancedCodeActionProvider` (`.vyl` and `veyl.toml` Quick Fixes).
- Added `veyll.formatDocument`, `veyll.editor.*` settings (including `formatOnSave`), and language analyzer unit tests.

## [0.5.3] - 2026-12-27

### Changed
- Completed changelog and VSIX packaging verification pass.

## [0.5.2] - 2026-12-27

### Fixed
- Improved High-Contrast `--vscode-contrastBorder` styling and added a dismissible `Clear` button to the Timeline DAG causality banner.

## [0.5.1] - 2026-12-27

### Fixed
- Rendered Phase Cyan dashed branch fork connectors (`isFork`) and mapped explicit `pruned`/`converged` node statuses in the Timeline DAG.

## [0.5.0] - 2026-12-27

### Added
- Added pure 1:2-slope (`63.43°`) DAG geometry and layout engine (`src/views/dagLayout.ts`).
- Enhanced Timeline DAG Webview with zoom (`−`/`100%`/`+`), prev/next tick stepping, status filter, keyboard navigation, state deltas table, and causality highlights.
- Enhanced Proof Inspector Webview with search filtering, BLAKE3 clipboard copy, and `META/proofs.json` summary, plus DAG geometry and strict zero-CDN CSP unit tests.

## [0.4.3] - 2026-12-27

### Changed
- Completed changelog and CSP verification pass.

## [0.4.2] - 2026-12-27

### Fixed
- Enforced shared zero-CDN `buildWebviewCsp` across webviews, removed inline `style=` attributes, and added `:focus-visible` outlines plus `role="main"` and `aria-live="polite"` accessibility landmarks.

## [0.4.1] - 2026-12-27

### Fixed
- Parsed trace state `deltas`, `converged`, and `pruned` arrays and added `.vyltrace.zst` compressed bundle support (`isTraceFile`).

## [0.4.0] - 2026-12-27

### Added
- Added pure `src/debug/traceParser.ts` (inspect, verify, explain, and export parsers) and `VeyllDebugAdapterTrackerFactory` with live Timeline DAG sync and `provideDebugConfigurations`.
- Added `veyll.trace.recordAndOpen`, `verifyBundle`, `query`, `export`, `reverseContinue` fallback, shared `Veyll Trace` output channel, and unit plus live `veyl-trace` CLI smoke tests.

## [0.3.4] - 2026-12-27

### Fixed
- Deduplicated overlapping `.vyl` CodeLens entries.

## [0.3.3] - 2026-12-27

### Fixed
- Added `validateInput` guards to `veyll.loom.init` and `veyll.loom.add`, and debounced `FileSystemWatcher` tree refreshes.

## [0.3.2] - 2026-12-27

### Changed
- Refactored `ProofInspectorPanel` to reuse pure Loom parsers and surface required constraints and diamond indicators.

## [0.3.1] - 2026-12-27

### Fixed
- Fixed Loom parsers for scoped `@org/pkg` package names, inline TOML dependency tables, trailing comments, and ANSI JSON output.

## [0.3.0] - 2026-12-27

### Added
- Added pure `src/loom/parser.ts` (tree, manifest, constraint, verify parsers, and diamond detector).
- Added `veyll.loom.add`, `remove`, `update`, `why`, and `search` commands with progress notifications, `view/item/context` inline actions, `▲` diamond indicators in TreeViews, `[dependencies]` and constraint-level CodeLens, and unit plus live `loom` CLI smoke tests.

## [0.2.5] - 2026-12-27

### Changed
- Completed changelog and VSIX packaging hygiene pass.

## [0.2.4] - 2026-12-27

### Fixed
- Sanitized ANSI escape codes in `parseVersionString` and `parseVeylDoctorReport` and hardened `VeyllDocumentFormattingProvider` temporary file cleanup.

## [0.2.3] - 2026-12-27

### Fixed
- Stripped ANSI escape codes in diagnostics and extracted pure unit-tested `validateVeylTomlText` and `validateVeylLockText` validators.

## [0.2.2] - 2026-12-27

### Fixed
- Added stdlib types (`IntSet`, `IntDeque`, `RingBuffer`, `Decimal`) to the `.vyl` TextMate grammar, fixed the `weave` snippet (`State(0)`), and expanded grammar regression tests.

## [0.2.1] - 2026-12-27

### Fixed
- Excluded `.veyll-cache/`, `.loom/`, and `*.vyltrace` from `.vsix` packages via `.vscodeignore` and added root `LICENSE` (resolving `vsce` missing-license warning).

## [0.2.0] - 2026-12-27

### Added
- Added `veylc` discovery, binary source tracking (`setting`/`veyll_home`/`path`), `veyl doctor --json` parsing, and SMT flag builders.
- Added LSP `LspState` tracking, restart-loop protection, `veyll.lsp.stop`, `veyll.check.*` SMT options (`smtBackend`, `theory`, `cegar`), `veyll.emitSmt2`, `veyll.explainDiagnostic`, and `veyl.lock` validation.
- Added multi-root `VeyllTaskProvider` (`fmt`, `build`, `bench`, `doctor`), `VeyllDocumentFormattingProvider` (`veyl fmt`), live LSP status bar, and unit plus live `veyl` CLI smoke tests.

## [0.1.1] - 2026-12-27

### Added
- Added `.gitmessage`, `.gitattributes` (LF/CRLF rules), `ROADMAP.md`, and `PATCHES.md`.

### Changed
- Updated `.vscodeignore` and aligned webview colour and motion tokens with `CLAUDE.md` (`#60A5FA` Editor Cobalt, `#E5A93C` Constraint Amber, `#F45B69` Violation Coral, `180ms cubic-bezier(0.2, 0, 0, 1)`).

## [0.1.0] - 2026-12-27

### Added
- Initial scaffold of **Veyll for Visual Studio Code** (`veyll-lang.veyll`).
- Added `.vyl` and `veyl.toml`/`veyl.lock` TextMate grammars, language configuration, idiomatic snippets, Draft-07 JSON Schemas, and official **Veyll Icons** file icon theme (`assets/`).
- Added initial `esbuild` bundling pipeline, `veyl lsp --stdio` client, `veyl-trace dap --stdio` adapter, Loom TreeViews/CodeLens/commands, offline Timeline DAG and Proof Inspector Webviews, `veyll` TaskProvider with `$veyll` problem matcher, and unit/integration test harness.
