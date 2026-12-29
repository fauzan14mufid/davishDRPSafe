# Cortex DRP & Windows EDR Defensive Remediation Plan

| Field            | Value                                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Status**       | Approved Decisions — Ready for Implementation                                                                           |
| **Owner**        | Maintainer (`davishDRPSafe`)                                                                                            |
| **Last Updated** | 2026-12-29                                                                                                              |
| **Scope**        | `d:\sourceCodeGithub\davishDRPSafe` (Go backend, Wails frontend, Windows NSIS installer, CI/CD release workflows, docs) |

---

## 1. Objective

Harden `davishDRPSafe` against static, behavioral, and Digital Risk Protection (DRP) / EDR alerts on Windows by:

1. Establishing Authenticode code signing for all shipped Windows binaries and installers.
2. Removing credential/session-harvesting patterns (PuTTY registry reading, third-party SSH client config/export importers, and portable vault export/import).
3. Replacing per-user `%LOCALAPPDATA%` installation and `tasklist`/hidden-uninstall migration logic with standard machine-scoped (or MSI/MSIX) installation.
4. Eliminating high-risk self-updating, credential-injection, and obfuscated-command patterns.
5. Cleaning up upstream third-party org/brand/URL references and unused external-dispatch CI workflows.

### Facts vs. Assumptions & Confirmed Decisions

- **Verified facts:** Every file path, symbol, workflow step, and dependency listed below was inspected directly in `d:\sourceCodeGithub\davishDRPSafe` on 2026-12-29.
- **Confirmed decisions (2026-12-29):**
  - **D1 (Windows code signing in CI):** Configurable via CI workflow/environment settings (`WINDOWS_SIGNING_ENABLED` toggle + `WINDOWS_SIGNING_METHOD` selector). Default method: **Azure Trusted Signing** (most Windows/SmartScreen-compatible native Authenticode option on `windows-latest`), with `pfx` (`signtool.exe`) and `signpath` as configurable alternatives, and explicit `off` mode.
  - **D2 (`internal/sync/` + `internal/vault` / `internal/portable`):** **Keep `internal/sync/`**, gated behind a Settings toggle that is **always `false` (off) at app startup** (session-scoped / reset to off on every launch; never persists as enabled across restarts). Remove standalone desktop `.davish` export/import (`internal/app/portable.go`) while retaining only the `internal/vault`/`internal/portable` primitives required by `internal/sync/`.
  - **D3 (WP-6 optional Windows features):** **Keep** RDP Credential Manager injection (`internal/rdp/cred_windows.go`), remote Windows PowerShell helper (`internal/platform/platform.go`), and 1Password SSH-agent child proxy (`internal/conn/agent_windows.go`), each gated behind a Settings toggle that is **always `false` (off) at app startup**. _(Residual-risk note: runtime toggles eliminate behavioral triggers at startup, but static binary scanners still inspect compiled strings/imports—therefore WP-6 also removes the static `-ExecutionPolicy Bypass -EncodedCommand` literal in `platform.go`.)_

---

## 2. Finding Summary & Priority Matrix

| ID       | Priority | Category                                | Current Risk / Trigger                                                                                                                                                                                 | Primary Files                                                                                                                                                       |
| -------- | -------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **WP-1** | P0       | Code Signing                            | `Davish.exe` and `Davish-*-setup.exe` are unsigned on Windows; `CODE_SIGNING.md` states builds are unsigned                                                                                            | `.github/workflows/release.yml`, `build/windows/installer/project.nsi`, `CODE_SIGNING.md`                                                                           |
| **WP-2** | P0       | Registry Harvesting                     | Reads `HKCU\Software\SimonTatham\PuTTY\Sessions` via `golang.org/x/sys/windows/registry`                                                                                                               | `internal/puttyimport/*`, `internal/app/putty.go`, `frontend/src/lib/shell/ImportDialog.svelte`                                                                     |
| **WP-3** | P0       | Third-Party Importers & Portable Crypto | Scans `%LOCALAPPDATA%\finalshell`, `%APPDATA%\tabby\config.yaml`, decrypts Voltius exports (PBKDF2+XChaCha20-Poly1305) & extracts passwords; compiles `.davish` encrypted export/import                | `internal/appimport/*`, `internal/app/appimport.go`, `internal/app/portable.go`, `frontend/src/lib/api/portable.ts`, `frontend/src/lib/shell/PortableDialog.svelte` |
| **WP-4** | P0       | Installer Behavior                      | Per-user `%LOCALAPPDATA%\Programs\Davish` NSIS install, `nsExec::ExecToStack 'tasklist ...'`, and `ExecShell "runas" '"$OldDir\uninstall.exe"' "/S" SW_HIDE`                                           | `build/windows/installer/project.nsi`, `.github/workflows/installer.yml`                                                                                            |
| **WP-5** | P1       | Self-Updating Binary                    | Downloads exe/zip from GitHub, renames running `Davish.exe` to `.old` (`swap`), spawns `%TEMP%\davish-setup-* /S /UPDATE`, writes `HKCU\...\Uninstall`                                                 | `internal/update/update.go`, `internal/update/install.go`, `internal/update/regversion_windows.go`, `internal/app/update.go`                                        |
| **WP-6** | P1       | Windows Behavioral / Static Signatures  | `CredWriteW`/`CredReadW`/`CredDeleteW` (`advapi32.dll`), static `-ExecutionPolicy Bypass -EncodedCommand` string, hidden child process spawning (`HideWindow: true`, `OpenProcess`/`OpenProcessToken`) | `internal/rdp/cred_windows.go`, `internal/platform/platform.go`, `internal/conn/agent_windows.go`, `internal/assistant/hide_windows.go`                             |
| **WP-7** | P2       | Brand / Org / External Repo Hygiene     | Upstream org handles (`2hjaito`, `daeviz`, `davish.app`, `Tran Huu Dang`), external `repository_dispatch` workflows, funding/CLA metadata                                                              | `wails.json`, `.github/FUNDING.yml`, `.github/workflows/{release,site-rebuild,winget-new,cla,repo-stats}.yml`                                                       |

---

## 3. Detailed Work Packages

### WP-1 (P0): Add Configurable Windows Authenticode Code Signing

**Current state:**

- `.github/workflows/release.yml` only signs the Android APK (`scripts/sign-apk.sh`) and `SHA256SUMS.txt` (`cmd/updatesign`). `Davish.exe` and `Davish-*-setup.exe` are unsigned.
- `build/windows/installer/project.nsi` lines 82-84 have `#!uninstfinalize` and `#!finalize` commented out.
- `CODE_SIGNING.md` states Windows and macOS builds are not code-signed.

**Remediation steps:**

1. Add configurable CI signing controls via GitHub Actions repository/environment variables (and `workflow_dispatch` inputs if needed):
   - `WINDOWS_SIGNING_ENABLED`: `true` / `false` (allows toggling signing on or off per environment/fork).
   - `WINDOWS_SIGNING_METHOD`: `trusted-signing` (default — best native Windows & SmartScreen compatibility via Microsoft Azure Trusted Signing / `azure/trusted-signing-action`), `pfx` (`signtool.exe` + base64 PFX secret + RFC 3161 timestamp `http://timestamp.digicert.com`), or `signpath`.
2. In `.github/workflows/release.yml` (Windows matrix jobs, after `wails build` and before packaging):
   - When `WINDOWS_SIGNING_ENABLED == 'true'`:
     - Sign `build/bin/Davish.exe` with SHA-256 Authenticode + RFC 3161 timestamp using the configured method.
     - Rebuild/finalize the NSIS installer so both the embedded `uninstall.exe` (`!uninstfinalize`) and the outer `Davish-<arch>-installer.exe` (`!finalize`) are signed.
     - Verify signatures in CI (`signtool verify /pa /v build/bin/Davish.exe` and installer) and fail the build if verification fails.
   - When `WINDOWS_SIGNING_ENABLED != 'true'`:
     - Emit an explicit `::warning::` that Windows binaries are unsigned and skip signing steps cleanly without breaking local/fork builds.
3. Update `CODE_SIGNING.md` to document the configurable signing pipeline, default Azure Trusted Signing publisher identity, and `Get-AuthenticodeSignature` verification steps.

---

### WP-2 (P0): Remove PuTTY Registry Importer

**Current state:**

- `internal/puttyimport/load_windows.go` opens `HKCU\Software\SimonTatham\PuTTY\Sessions` via `golang.org/x/sys/windows/registry` and enumerates subkeys/values.
- `internal/app/putty.go` exposes `PuttySessions` and `ImportPuttySessions` to Wails.

**Remediation steps:**

1. Delete directory `internal/puttyimport/` (`load_windows.go`, `load_unix.go`, `puttyimport.go`, and all `*_test.go`).
2. Delete `internal/app/putty.go`.
3. Remove PuTTY API wrappers, store methods, and UI tabs/buttons in:
   - `frontend/src/lib/api/servers.ts`
   - `frontend/src/lib/stores/servers.svelte.ts`
   - `frontend/src/lib/shell/ImportDialog.svelte`
   - i18n/locale strings referencing PuTTY import.
4. Regenerate Wails JS/TS bindings (`frontend/wailsjs/go/app/App.*`, `models.ts`) so no dead bindings remain.
5. Run `go mod tidy` to confirm whether `golang.org/x/sys/windows/registry` is still required (it will be removable once WP-5 also removes `internal/update/regversion_windows.go`).

---

### WP-3 (P0): Remove Third-Party SSH Importers (`appimport`) & Portable Export/Import

**Current state:**

- `internal/appimport/` scans `%LOCALAPPDATA%\finalshell` (`finalshell.go`), `%APPDATA%\tabby\config.yaml` (`tabby.go`), and decrypts Voltius exports using PBKDF2-SHA256 + XChaCha20-Poly1305 (`voltius.go`) with password extraction (`password.go`, `memo.go`).
- `internal/app/appimport.go` exposes `Tabby*`, `Voltius*`, and `FinalShell*` methods to Wails.
- `internal/app/portable.go` exposes `ExportEncrypted`, `ImportPickFile`, `ImportPreview`, `ImportApply` using `internal/portable` and `internal/vault` (Argon2id + XChaCha20-Poly1305).

**Remediation steps:**

1. Delete directory `internal/appimport/` and `internal/app/appimport.go` + `internal/app/appimport_test.go`.
2. Delete `internal/app/portable.go` and its frontend callers:
   - `frontend/src/lib/api/portable.ts`
   - `frontend/src/lib/shell/PortableDialog.svelte`
   - References in `frontend/src/lib/shell/menuModel.svelte.ts`, `frontend/src/lib/shell/ImportDialog.svelte`, `frontend/src/lib/api/servers.ts`, `frontend/src/lib/stores/servers.svelte.ts`, and `frontend/src/mobile/MobileShell.svelte`.
3. Clean up unused error codes in `internal/apperr/apperr.go` (e.g., Voltius/import/export-only codes).
4. **Keep `internal/sync/` with default-off startup gate (D2):**
   - Retain only the `internal/vault` and `internal/portable` types required by `internal/sync/` (not exposed as standalone desktop export/import).
   - Add a session-scoped runtime toggle in Settings (`internal/app/settings.go` + Settings UI) for Sync that **always initializes to `false` (off) on every app start** (never auto-starts sync timers, network calls, or vault decryption at startup).
   - Guard all `internal/app/sync*.go` entry points so they return a clear disabled error / no-op unless the user explicitly enables Sync in Settings for the current session.
5. Regenerate Wails bindings and run `go mod tidy`.

---

### WP-4 (P0): Harden Windows Installer (Machine Scope, Remove `tasklist` & Hidden Silent Uninstall)

**Current state:**

- `build/windows/installer/project.nsi` defaults to `WAILS_INSTALL_SCOPE "user"` (`$LOCALAPPDATA\Programs\Davish`), runs `nsExec::ExecToStack 'tasklist /FI "IMAGENAME eq Davish.exe" /NH'` in a polling loop (`WaitForDavish`), and invokes `ExecShell "runas" '"$OldDir\uninstall.exe"' "/S" SW_HIDE`.
- Running unsigned binaries from `%LOCALAPPDATA%` + spawning `tasklist` + hidden elevated silent uninstallers closely mirrors dropper/persistence heuristics.

**Remediation steps:**

1. In `build/windows/installer/project.nsi`:
   - Change default `WAILS_INSTALL_SCOPE` to `"machine"` (`$PROGRAMFILES64\${INFO_COMPANYNAME}\${INFO_PRODUCTNAME}`) and `REQUEST_EXECUTION_LEVEL` to `"admin"`.
   - Remove `OldExe`, `OldDir`, `Updating`, the HKLM migration check in `.onInit`, `WaitForDavish`, `StrContains`, the `ExecShell "runas" ... SW_HIDE` block in `Section`, and the auto-launch in `.onInstSuccess`.
   - Enable `!uninstfinalize` and `!finalize` signing hooks (paired with WP-1).
2. _(Optional, stronger enterprise posture)_ Migrate from NSIS to a signed **WiX MSI** (or **MSIX**) installer, which avoids NSIS stub heuristics entirely and supports GPO/Intune deployment.
3. Update `.github/workflows/installer.yml` to test clean machine-scoped install, launch, and uninstall instead of the per-user migration flow.

---

### WP-5 (P1): Disable/Remove Windows In-App Self-Updater

**Current state:**

- `internal/update/update.go` and `internal/update/install.go` download `.zip` or `-setup.exe` from GitHub Releases, rename the running `Davish.exe` to `Davish.exe.old` (`swap()`), or launch `%TEMP%\davish-setup-*\Davish-*-setup.exe /S /UPDATE`.
- `internal/update/regversion_windows.go` writes `DisplayVersion` to `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Tran Huu DangDavish`.

**Remediation steps:**

1. On Windows (`runtime.GOOS == "windows"`), disable self-installation (`update.Options{Off: true}` or notify-only mode that opens the release URL in the user's browser without downloading/executing binaries).
2. Remove `installSetup`, `move`, `viaSetup`, `swap`-on-Windows, and `internal/update/regversion_windows.go` (replacing with a no-op or removing the registry write completely).
3. Update `internal/app/update.go` and frontend update dialog to show a manual download / Winget / IT-managed update link on Windows.
4. Confirm `golang.org/x/sys/windows/registry` is no longer imported anywhere in `internal/` and remove it if unused.

---

### WP-6 (P1): Gate & Harden Optional Windows Behavioral / Static Triggers (Default Off at Startup)

Per **D3**, keep these optional Windows features behind explicit Settings toggles that **always start as `false` (off) on every app launch** (stored in-memory / reset to `false` during `App` startup in `internal/app/app.go` & `internal/app/settings.go`, exposed in the Settings UI):

1. **Remote Windows PowerShell helper** (`internal/platform/platform.go:139-143`):
   - **Runtime gate:** Add Settings toggle `windowsRemotePowerShell` (default `false` at every app start); refuse PowerShell command generation when off.
   - **Static-signature hardening (required even when toggled off):** Replace the literal `powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand` string with `powershell.exe -NoLogo -NoProfile -NonInteractive -Command -` reading plain UTF-8 script over stdin so static YARA/EDR scanners do not flag `-ExecutionPolicy Bypass -EncodedCommand` inside `Davish.exe`.
2. **Windows Credential Manager RDP injection** (`internal/rdp/cred_windows.go`):
   - **Runtime gate:** Add Settings toggle `windowsRdpCredManager` (default `false` at every app start). When off, skip `CredWriteW`/`CredReadW`/`CredDeleteW` (`advapi32.dll`) completely and let `mstsc.exe` prompt the user natively.
   - **Residual risk:** Because `advapi32.dll` `CredWriteW`/`CredReadW` remain compiled into the binary, verify with Cortex XDR after WP-1 signing; if static import heuristics still flag it, move `cred_windows.go` behind an opt-in Go build tag (e.g., `-tags rdpcred`).
3. **1Password SSH-agent child proxy** (`internal/conn/agent_windows.go`):
   - **Runtime gate:** Add Settings toggle `windowsSshAgentProxy` (default `false` at every app start). When off, connect directly to `\\.\pipe\openssh-ssh-agent` without spawning the hidden child `Davish.exe --ssh-agent-proxy` (`HideWindow: true`).
4. **Hidden console execution in assistant** (`internal/assistant/hide_windows.go`):
   - **Runtime gate:** Ensure local assistant CLI execution is off at startup unless explicitly enabled by the user in Settings.

---

### WP-7 (P2): Brand, Org, External URL & CI/CD Hygiene (DRP Surface)

**Current state:**

- Upstream personal/org identifiers (`2hjaito`, `daeviz`, `davish.app`, `Tran Huu Dang`) appear in `wails.json`, `internal/update/update.go` (`Repo: "2hjaito/davish"`), `internal/update/regversion_windows.go`, `.github/FUNDING.yml`, `.github/workflows/release.yml`, `.github/workflows/site-rebuild.yml`, `.github/workflows/winget-new.yml`, and `.github/workflows/cla.yml`.

**Remediation steps:**

1. Update `wails.json` (`author`, `info.companyName`, `info.copyright`, `info.productName`) to your organization's publisher metadata (must match your Authenticode certificate subject where applicable).
2. Remove or disable upstream-only workflows that push/dispatch to external repos (`daeviz/davish-web`, `daeviz/homebrew-davish`, `daeviz/scoop-davish`, `daeviz/fdroid-davish`, `microsoft/winget-pkgs`):
   - `.github/workflows/site-rebuild.yml`
   - `.github/workflows/winget-new.yml`
   - `.github/workflows/cla.yml`
   - `.github/workflows/repo-stats.yml`
   - `.github/FUNDING.yml`
   - `manifests` job in `.github/workflows/release.yml`
3. Run a secret/PII scan across working tree and git history (e.g., `gitleaks` or `trufflehog`) to confirm zero exposed tokens, private keys, or internal URLs.

---

## 4. Recommended Execution Order

1. **Phase 1 (Remove High-Risk Features):** WP-2 (PuTTY) → WP-3 (`appimport` + `portable.go`) → WP-5 (Windows self-updater).
2. **Phase 2 (Behavioral/Static Hardening):** WP-6 (`platform.go` PowerShell string, `rdp/cred_windows.go`, `agent_windows.go` review).
3. **Phase 3 (Installer & Metadata):** WP-4 (machine-scope NSIS or MSI, remove `tasklist`/silent-uninstall) → WP-7 (metadata & CI cleanup).
4. **Phase 4 (Signing & Release):** WP-1 (Authenticode signing in CI + `CODE_SIGNING.md` update).

---

## 5. Verification & Acceptance Criteria

Before marking remediation complete, verify all of the following on a clean build:

- [ ] **Go build & tests:** `go test ./...` and `go vet ./...` pass on Windows (`amd64`/`arm64`).
- [ ] **Frontend build & tests:** `cd frontend && npm ci && npm run build` passes with regenerated Wails bindings and zero broken references.
- [ ] **Negative static checks on source & compiled `Davish.exe`:**
  - Zero occurrences of `SimonTatham\PuTTY`, `puttyimport`, `appimport`, `finalshell`, `voltius`, `tabby`, `ExportEncrypted`, `tasklist`, `ExecutionPolicy Bypass`, `EncodedCommand`.
  - `go list -deps .` does **not** include `golang.org/x/sys/windows/registry` (after WP-2 + WP-5).
- [ ] **Startup default-off checks:** On fresh start (and after enabling + restarting), verify Sync (`internal/sync`), RDP Credential Manager injection, remote Windows PowerShell helper, and SSH-agent child proxy all initialize to `false` (off) and trigger zero background sync/registry/credential/hidden-child activity until explicitly enabled in Settings.
- [ ] **Authenticode signature check (when `WINDOWS_SIGNING_ENABLED=true`):**
  - `signtool verify /pa /v build/bin/Davish.exe` returns PASS.
  - `signtool verify /pa /v build/bin/Davish-amd64-installer.exe` returns PASS.
  - Uninstaller extracted by installer is also Authenticode-signed.
  - When `WINDOWS_SIGNING_ENABLED=false`, CI emits a warning and completes without signing errors.
- [ ] **Installer check:** Installs into `C:\Program Files\<Company>\Davish`, does not write to `%LOCALAPPDATA%\Programs\Davish`, does not invoke `tasklist` or `ExecShell "runas" ... SW_HIDE`.
- [ ] **DRP / EDR re-scan:** Upload signed `Davish.exe` and installer to your Cortex XDR / DRP test environment (and/or VirusTotal private scan) and confirm zero alerts.
