param(
  [Parameter(Mandatory=$true)][string]$Client,
  [string]$Workspace = (Get-Location).Path,
  [switch]$AllowWrites,
  [switch]$NoNetwork,
  [switch]$DryRun,
  [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js 22+ is required. Install Node.js from https://nodejs.org and retry."
  exit 1
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SetupScript = Join-Path $ScriptDir "setup.mjs"

$ArgsList = @($SetupScript, "--client", $Client, "--workspace", $Workspace, "--verify")
if ($AllowWrites) { $ArgsList += "--allow-writes" }
if ($NoNetwork) { $ArgsList += "--no-network" }
if ($DryRun) { $ArgsList += "--dry-run" }
if ($Uninstall) { $ArgsList += "--uninstall" }

& node @ArgsList
