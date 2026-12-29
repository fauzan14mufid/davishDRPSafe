# Code signing and privacy

## Code signing

Windows Authenticode code signing is configurable in [.github/workflows/release.yml](.github/workflows/release.yml) via repository/environment variables:

- **`WINDOWS_SIGNING_ENABLED`**: Set to `true` to sign `Davish.exe` and `Davish-<arch>-setup.exe` with SHA-256 Authenticode + RFC 3161 timestamping and verify with `signtool verify /pa /v`. When not `true`, CI emits a warning and produces unsigned builds.
- **`WINDOWS_SIGNING_METHOD`**: Defaults to `trusted-signing` (Microsoft Azure Trusted Signing, the most Windows/SmartScreen-compatible native option). Set to `pfx` to sign via `signtool.exe` with `WINDOWS_CERT_PFX_B64` and `WINDOWS_CERT_PASSWORD` secrets.

To verify a signed Windows binary locally:

```powershell
Get-AuthenticodeSignature .\Davish.exe | Format-List Status, SignerCertificate, TimeStamperCertificate
```

Additional release integrity protections:

- Every release file is built by the [release workflow](.github/workflows/release.yml) from a tag in this repository on GitHub runners.
- Each release publishes `SHA256SUMS.txt` and `SHA256SUMS.txt.sig`.
- On Windows, the in-app self-updater is disabled; updates are delivered via the machine-scoped installer (`Program Files`) or your organization's package manager.

## Privacy & Startup Defaults

Davish connects only to the servers you add over SSH. It does not collect usage telemetry or crash reports.

Security-sensitive optional features (Account Sync, Windows RDP Credential Manager injection, remote Windows PowerShell monitoring, Windows SSH-agent child proxy, and local CLI assistant) always start **off** on every launch and must be explicitly enabled per session in **Settings → Security**.

## Reporting

Report a release file that looks wrong, or anything above that does not hold, as described in [SECURITY.md](SECURITY.md).
