<#
.SYNOPSIS
  Credentia Local Engine — Zero-Config Windows Bootstrapper
  Usage: irm https://credentia-hq.vercel.app/engine.ps1 | iex

.DESCRIPTION
  Downloads the self-contained Credentia Local Engine binary into
  %LOCALAPPDATA%\Credentia\Engine (standard user — NO administrator privileges),
  verifies its SHA-256 checksum against the official release manifest before
  execution, launches it in the foreground bound strictly to 127.0.0.1 with an
  ephemeral 256-bit Bearer token, and stops cleanly when you press Ctrl+C or
  close this PowerShell window.

  Security guarantees:
  - Never requests Administrator/UAC elevation.
  - Never silently installs Node.js, Python, Docker, WSL, or other software.
  - Refuses to execute any binary missing a valid SHA-256 checksum or failing
    verification (tampered files are deleted immediately).
  - Enforces HTTPS + TLS 1.2+ and an explicit download host allowlist.
#>

param(
  [int]$Port = 47821,
  [string]$ManifestUrl = "https://credentia-hq.vercel.app/engine-manifest.json",
  [string]$Workspace = (Get-Location).Path,
  [switch]$RequireSignature,
  [switch]$ForceRedownload
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
} catch {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
}

$AllowedHosts = @(
  "credentia-hq.vercel.app",
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com"
)

function Assert-TrustedHttpsUrl([string]$Url) {
  $uri = [System.Uri]$Url
  if ($uri.Scheme -ne "https") {
    throw "Blocked non-HTTPS URL: $Url"
  }
  if ($AllowedHosts -notcontains $uri.Host.ToLowerInvariant()) {
    throw "Blocked untrusted download host: $($uri.Host)"
  }
}

Write-Host ""
Write-Host "==============================================================" -ForegroundColor DarkGray
Write-Host "  Credentia Local Engine — Zero-Config Windows Launcher" -ForegroundColor White
Write-Host "==============================================================" -ForegroundColor DarkGray

# Check if running elevated (warn — elevation is NOT required)
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host "  [Note] Running as Administrator. Standard user mode is recommended." -ForegroundColor Yellow
}

# Detect Windows architecture
$rawArch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
switch ($rawArch) {
  "x64"   { $platformKey = "windows-x64" }
  "arm64" { $platformKey = "windows-arm64" }
  default { throw "Unsupported Windows architecture: $rawArch (supported: x64, arm64)." }
}
Write-Host "  Detected platform : $platformKey" -ForegroundColor Gray

# Fetch official manifest
Assert-TrustedHttpsUrl $ManifestUrl
Write-Host "  Checking manifest : $ManifestUrl" -ForegroundColor Gray
$manifest = Invoke-RestMethod -Uri $ManifestUrl -Method Get -TimeoutSec 20

if (-not $manifest -or -not $manifest.platforms -or -not ($manifest.platforms.PSObject.Properties.Name -contains $platformKey)) {
  throw "Manifest does not contain an entry for $platformKey."
}

$entry = $manifest.platforms.$platformKey
if (-not $entry.published -or [string]::IsNullOrWhiteSpace($entry.url) -or [string]::IsNullOrWhiteSpace($entry.sha256)) {
  Write-Host ""
  Write-Host "  [Info] No prebuilt $platformKey executable is published in the manifest yet." -ForegroundColor Yellow
  Write-Host "  Status: $($manifest.status)" -ForegroundColor Yellow
  Write-Host ""
  Write-Host "  Credentia refuses to download unverified binaries or silently install runtimes." -ForegroundColor Gray
  Write-Host "  To publish official self-contained binaries, run the release workflow:" -ForegroundColor Gray
  Write-Host "    .github/workflows/release-engine.yml" -ForegroundColor Cyan
  Write-Host ""
  Write-Host "  If you already have the Credentia repository locally with Node.js 22+:" -ForegroundColor Gray
  Write-Host "    node engine/server.ts --ephemeral-token" -ForegroundColor Cyan
  Write-Host ""
  return
}

$expectedHash = $entry.sha256.Trim().ToLowerInvariant()
if ($expectedHash -notmatch '^[a-f0-9]{64}$') {
  throw "Manifest SHA-256 value is invalid for $platformKey. Aborting."
}

Assert-TrustedHttpsUrl $entry.url

# Install strictly into user-writable %LOCALAPPDATA%\Credentia\Engine (no admin needed)
$installDir = Join-Path $env:LOCALAPPDATA "Credentia\Engine"
New-Item -ItemType Directory -Force -Path $installDir | Out-Null
$binaryPath = Join-Path $installDir $entry.filename
$needsDownload = $true

if ((Test-Path $binaryPath) -and (-not $ForceRedownload)) {
  $existingHash = (Get-FileHash -Path $binaryPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($existingHash -eq $expectedHash) {
    Write-Host "  Verified cached binary (SHA-256 match)." -ForegroundColor Green
    $needsDownload = $false
  } else {
    Write-Host "  Cached binary hash differs from manifest; re-downloading..." -ForegroundColor Yellow
    Remove-Item -Path $binaryPath -Force
  }
}

if ($needsDownload) {
  $tmpPath = "$binaryPath.download"
  if (Test-Path $tmpPath) { Remove-Item -Path $tmpPath -Force }
  Write-Host "  Downloading $($entry.filename) (v$($manifest.version))..." -ForegroundColor Cyan
  Invoke-WebRequest -Uri $entry.url -OutFile $tmpPath -TimeoutSec 120 -UseBasicParsing

  Write-Host "  Verifying SHA-256 checksum..." -ForegroundColor Gray
  $actualHash = (Get-FileHash -Path $tmpPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actualHash -ne $expectedHash) {
    Remove-Item -Path $tmpPath -Force
    throw "SHA-256 VERIFICATION FAILED! Expected $expectedHash, got $actualHash. File deleted."
  }
  Move-Item -Path $tmpPath -Destination $binaryPath -Force
  Write-Host "  SHA-256 verified OK." -ForegroundColor Green
}

# Transparently inspect Authenticode signature (never silently bypasses policy)
$sig = Get-AuthenticodeSignature -FilePath $binaryPath
if ($sig.Status -eq "Valid") {
  Write-Host "  Authenticode signature: Valid ($($sig.SignerCertificate.Subject))" -ForegroundColor Green
} else {
  if ($RequireSignature) {
    throw "Authenticode signature required but status is '$($sig.Status)'. Aborting."
  }
  Write-Host "  Authenticode signature: $($sig.Status) (verified by SHA-256 manifest only)." -ForegroundColor Yellow
}

Write-Host "  Starting Credentia Local Engine in foreground..." -ForegroundColor Cyan
Write-Host "  Close this window or press Ctrl+C to stop the engine cleanly." -ForegroundColor Gray
Write-Host ""

# Keep engine attached to foreground console so closing/Ctrl+C terminates it cleanly
& $binaryPath --port $Port --workspace $Workspace --ephemeral-token
