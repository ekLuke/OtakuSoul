# Fork component updates

The Windows fork uses Tauri 2.13.1 (Cargo.lock). Its compiled application embeds the Vite `dist` directory (`frontendDist: ../dist`). A frontend change therefore still requires one signed installer to reach existing clients. A GitHub Actions frontend artifact is **not** an in-app update.

## What is separated now

| Component | Branch CI | In-app distribution today |
| --- | --- | --- |
| Rust/native, IPC, dependency or build changes | full Windows NSIS + Rust checks | existing signed core installer |
| React/TypeScript UI, rendering and public frontend assets | Node-only tests, Vite build and SHA-256 preview inventory | embedded in core installer |
| Motion tuning (two version-1 JSON snapshots) | Node-only schema and bounds checks | existing separately signed Motion Patch stable/beta channel |
| Bundled translations, models, presets, other unknown files | conservative full build | existing installer or existing local import where supported |
| Markdown documentation | no installer | not applicable |

Any installer release tag runs the full core build, frontend tests/build, and motion-data validation even if only frontend files changed. No partial core installer is published. Mixed changes involving the core or uncertain changes default to the full build; dependency caches are still used, segregated by branch and release tag. The existing separately signed motion patch release workflow remains the only fork component updater. Its assets are bounded data; do not extend that mechanism to JavaScript or native binaries.

The unsigned frontend CI artifact includes complete Vite output (including the OBS overlay entry point) and a deterministic file inventory tied to the source commit and version. The inventory detects accidental changes, mismatches and unsuitable file names, but it does not authenticate the publisher. It is not accepted by the application, not published as a GitHub Release and must never be treated as trusted executable content.

## Future runtime module contract

Bootstrap with a new signed core installer first. Keep automatic or explicit updates restricted to the configured fork and selected channel. No changes to the existing trust key, Tauri capabilities or remote origin permissions are appropriate for the component upgrade.

- Separate immutable release artifacts for core, Three.js frontend, and bounded data. Build each only for changes to its own contract/dependencies. Changes crossing a native boundary require coordinated updates.
- The frontend package must initially target an exact compatible core version and explicit schema; maintain an ABI contract only after native and web integration tests define it. The verified manifest must bind component, platform, channel, target core version, monotonic component revision, exact artifact size and file inventory. Use the existing fork release signature trust root; verify signed manifest bytes before processing their contents and authenticate the complete artifact before activation. A checksum alone is insufficient.
- Native code must choose the trusted fork source, expected release/asset identities, component destination and allowed types; none of those authorities may come from downloaded metadata. Use bounded staging, validated canonical asset names and regular files only, exact inventory, a versioned immutable slot, and atomic activation after verification. Retain the previous verified slot or the embedded frontend for recovery. Never mix files from different builds. Keep core installer and user profile data separate from component storage.
- On startup, reverify the selected component and all content before making it available; if missing, corrupt, incompatible or failed, choose the complete embedded frontend. A health marker and rollback must cover interrupted startup. Channel switching must honor the selected channel and never silently downgrade core or mix beta/stable content.
- Tauri exposes a documented `Context::set_assets` API and `Assets` trait. A possible future implementation supplies the verified local asset package at native startup, before the existing webviews are created, using the existing application protocol/origin/capabilities and matching built-in CSP protections. Do not serve privileged UI from an HTTPS update URL or widen assetProtocol scope. The native implementation must preserve Tauri's CSP hash/nonce handling for every module and both main and auxiliary windows, and prevent any access outside the verified package. The Context API is version-specific; inspect the locked dependency and run Windows integration tests before implementation is enabled.

Required acceptance gates before independent executable component updates can ship: native unit and integration tests for signature and compatibility rejection, invalid or incomplete artifacts, interrupted activation, fallback to embedded frontend, channel/trust-key behavior, CSP and IPC availability without broadening permissions across main/desktop/overlay webviews, full core update compatibility, and data retention/rollback on Windows. The current CI preview does not implement these runtime gates.

Official references: [Tauri Context](https://docs.rs/tauri/latest/tauri/struct.Context.html), [Assets trait](https://docs.rs/tauri/latest/tauri/trait.Assets.html), [Content Security Policy](https://v2.tauri.app/security/csp/), [Capabilities](https://v2.tauri.app/security/capabilities/).
