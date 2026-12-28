<#
.SYNOPSIS
    One-command installer & updater for the complete 7-plugin Antigravity Forge Suite on Windows.

.DESCRIPTION
    Installs or updates:
      - Core Repo 1: codex-gemini-forge (via git clone / git pull)
      - Core Repo 2: doc-sniffer-guard  (via git clone / git pull)
      - Core Suite : quota-guard        (synced from ./plugins/quota-guard)
      - 4 Vertical Plugins (default disabled=true, 0 always-on tokens until toggled on):
          desktop-cua-forge, authorized-re-lab, genai-multimodal-forge, ai-edu-forge

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
    powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -DryRun
    powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -SkipVerticals
#>
[CmdletBinding()]
param(
    [string]$TargetDir = (Join-Path $env:USERPROFILE '.gemini\config\plugins'),
    [switch]$SkipVerticals,
    [switch]$DryRun,
    [switch]$Audit
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SuitePluginsRoot = Join-Path $ScriptDir 'plugins'

if (-not (Test-Path -LiteralPath $SuitePluginsRoot)) {
    throw "Expected 'plugins' directory next to install.ps1: $SuitePluginsRoot"
}

$CoreGitRepos = @(
    @{ Name = 'codex-gemini-forge'; Url = 'https://github.com/2wm4/codex-gemini-forge.git' },
    @{ Name = 'doc-sniffer-guard';  Url = 'https://github.com/2wm4/doc-sniffer-guard.git' }
)

$SuiteCore = @('quota-guard')
$SuiteVerticals = @('desktop-cua-forge', 'authorized-re-lab', 'genai-multimodal-forge', 'ai-edu-forge')

Write-Host "=== Antigravity Forge Suite Installer ===" -ForegroundColor Cyan
Write-Host "Target Plugins Dir : $TargetDir"
Write-Host "Include Verticals  : $(-not $SkipVerticals)"
Write-Host "DryRun             : $DryRun"
Write-Host ""

if (-not $DryRun -and -not (Test-Path -LiteralPath $TargetDir)) {
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
}

# 1. Install / update standalone core Git repos
$gitCmd = Get-Command git -ErrorAction SilentlyContinue
if (-not $gitCmd) {
    throw "Git is required on PATH to clone/update codex-gemini-forge and doc-sniffer-guard."
}

foreach ($repo in $CoreGitRepos) {
    $dest = Join-Path $TargetDir $repo.Name
    if (Test-Path -LiteralPath (Join-Path $dest '.git')) {
        Write-Host "[GIT PULL ] $($repo.Name) -> $dest" -ForegroundColor Green
        if (-not $DryRun) {
            git -C $dest pull --ff-only
            if ($LASTEXITCODE -ne 0) {
                throw "git pull failed for $($repo.Name). Check local modifications in $dest."
            }
        }
    } elseif (Test-Path -LiteralPath $dest) {
        Write-Warning "[SKIP     ] $($repo.Name) exists at $dest without .git (backup/remove manually to convert to git)."
    } else {
        Write-Host "[GIT CLONE] $($repo.Name) <- $($repo.Url)" -ForegroundColor Green
        if (-not $DryRun) {
            git clone $repo.Url $dest
            if ($LASTEXITCODE -ne 0) {
                throw "git clone failed for $($repo.Name)."
            }
        }
    }
}

# 2. Sync suite-bundled plugins (quota-guard + optional 4 vertical plugins)
$toSync = @($SuiteCore)
if (-not $SkipVerticals) {
    $toSync += $SuiteVerticals
}

foreach ($pname in $toSync) {
    $src = Join-Path $SuitePluginsRoot $pname
    $dest = Join-Path $TargetDir $pname
    if (-not (Test-Path -LiteralPath $src)) {
        throw "Missing bundled plugin folder: $src"
    }
    $tag = if ($SuiteVerticals -contains $pname) { 'SYNC VRT ' } else { 'SYNC CORE' }
    Write-Host "[$tag] $pname -> $dest" -ForegroundColor Yellow
    if (-not $DryRun) {
        if (Test-Path -LiteralPath $dest) {
            Remove-Item -LiteralPath $dest -Recurse -Force
        }
        Copy-Item -LiteralPath $src -Destination $dest -Recurse -Force
    }
}

Write-Host ""
if ($DryRun) {
    Write-Host "DryRun complete — no files were modified." -ForegroundColor Cyan
} else {
    Write-Host "Installation complete! Antigravity hot-loads plugins automatically on your next turn." -ForegroundColor Green
    Write-Host "  - Core active (3): codex-gemini-forge, doc-sniffer-guard, quota-guard"
    if (-not $SkipVerticals) {
        Write-Host "  - Vertical standby (4, disabled=true / 0 tokens until toggled in Customizations -> Plugins):"
        Write-Host "    desktop-cua-forge, authorized-re-lab, genai-multimodal-forge, ai-edu-forge"
    }
    if ($Audit) {
        $auditScript = Join-Path $TargetDir 'quota-guard\skills\quota-guard\scripts\audit-quota.ps1'
        if (Test-Path -LiteralPath $auditScript) {
            Write-Host "`nRunning quota-guard profile audit..." -ForegroundColor Cyan
            & powershell -NoProfile -ExecutionPolicy Bypass -File $auditScript
        }
    }
}
