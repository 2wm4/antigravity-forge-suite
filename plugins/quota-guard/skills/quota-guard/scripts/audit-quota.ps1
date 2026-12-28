<#
.SYNOPSIS
Read-only telemetry, session-bloat, and duplicate-plugin audit for the current Antigravity Windows profile.

.DESCRIPTION
Strictly inspects the current user profile by default (avoiding cross-account access errors) to summarize:
- Running language_server.exe owned by the current user (best effort)
- streamGenerateContent / generateContent / loadCodeAssist / fetchAvailableModels counts
- sir_flash_lite & severe_internal_risks_agy invocation counts, percentages, char totals, and SKIPPED counts
- agy_tool_safety allow/triggered breakdown and top quoted trigger reasons
- Top 5-minute request burst windows and strict HTTP 429 / 503 API errors
- Oversized conversation .db files (highlighting >= DbWarnMB, default 10 MB)
- Enabled plugins, loose skills, always-on rules byte weight, and MCP server count
- Duplicate quota-guard installation check across user & optional workspace paths
#>

[CmdletBinding()]
param(
    [string[]]$ProfileRoots = @(),
    [string]$WorkspacePath = "",
    [int]$TopBursts = 5,
    [int]$DbWarnMB = 10
)

$ErrorActionPreference = 'Continue'

function Test-Utf8Bom {
    param([string]$FilePath)
    try {
        if (-not (Test-Path -LiteralPath $FilePath -PathType Leaf -ErrorAction Stop)) { return $false }
        $fs = [System.IO.File]::OpenRead($FilePath)
        try {
            if ($fs.Length -lt 3) { return $false }
            $buf = New-Object byte[] 3
            $null = $fs.Read($buf, 0, 3)
            return ($buf[0] -eq 0xEF -and $buf[1] -eq 0xBB -and $buf[2] -eq 0xBF)
        } finally {
            $fs.Dispose()
        }
    } catch {
        return $false
    }
}

function Test-SafePath {
    param([string]$PathToCheck)
    try {
        return (Test-Path -LiteralPath $PathToCheck -ErrorAction Stop)
    } catch {
        return $false
    }
}

$currentHome = if ($env:USERPROFILE) { $env:USERPROFILE } else { [Environment]::GetFolderPath('UserProfile') }
if ($ProfileRoots.Count -eq 0) {
    $ProfileRoots = @($currentHome)
}

$currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name.Split('\')[-1]

Write-Output "=== 1. CURRENT USER LANGUAGE_SERVER PROCESS ==="
$procs = Get-CimInstance Win32_Process -Filter "Name = 'language_server.exe'" -ErrorAction SilentlyContinue
$matchedProcs = @()
if ($procs) {
    foreach ($p in $procs) {
        $owner = ""
        try {
            $o = Invoke-CimMethod -InputObject $p -MethodName GetOwner -ErrorAction SilentlyContinue
            if ($o -and $o.User) { $owner = $o.User }
        } catch {}
        if ($owner -eq $currentUser) {
            $gp = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
            $matchedProcs += [PSCustomObject]@{
                PID    = $p.ProcessId
                Owner  = $owner
                PrivMB = if ($gp) { [math]::Round($gp.PrivateMemorySize64 / 1MB, 1) } else { 0 }
                CPU_s  = if ($gp -and $null -ne $gp.CPU) { [math]::Round($gp.CPU, 1) } else { 0 }
                Start  = $p.CreationDate
            }
        }
    }
}
if ($matchedProcs.Count -gt 0) {
    $matchedProcs | Format-Table -AutoSize | Out-String | Write-Output
} else {
    Write-Output "(No running language_server.exe detected for current user '$currentUser')"
}

foreach ($root in $ProfileRoots) {
    if (-not (Test-SafePath $root)) {
        Write-Output "================================================================"
        Write-Output "PROFILE SKIPPED (inaccessible): $root"
        continue
    }

    $userLabel = Split-Path $root -Leaf
    Write-Output "================================================================"
    Write-Output "PROFILE: $userLabel ($root)"

    $exePath = Join-Path $root 'AppData\Local\Programs\antigravity\Antigravity.exe'
    if (Test-SafePath $exePath) {
        $vi = (Get-Item -LiteralPath $exePath -ErrorAction SilentlyContinue).VersionInfo
        Write-Output "Exe Version : $($vi.ProductVersion)"
    } else {
        Write-Output "Exe Version : (no local Antigravity.exe in profile)"
    }

    $appStore = Join-Path $root 'AppData\Roaming\Antigravity\app_storage.json'
    if (Test-SafePath $appStore) {
        $rawStore = Get-Content -LiteralPath $appStore -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
        $mUser = [regex]::Match($rawStore, '"(?:jetski|agy)\.onboarding\.lastLoginUsername"\s*:\s*"([^"]*)"')
        if ($mUser.Success) {
            Write-Output "Account     : $($mUser.Groups[1].Value)"
        }
    }

    # --- A. language_server.log telemetry ---
    $lsLog = Join-Path $root 'AppData\Roaming\Antigravity\logs\language_server.log'
    if (Test-SafePath $lsLog) {
        $lines = Get-Content -LiteralPath $lsLog -Encoding UTF8 -ErrorAction SilentlyContinue
        if (-not $lines -or $lines.Count -eq 0) {
            Write-Output "Log Lines   : 0"
        } else {
            $firstTs = "unknown"
            $lastTs = "unknown"
            $streamTotal = 0
            $genTotal = 0
            $loadCodeAssist = 0
            $fetchModels = 0
            $sirCount = 0
            $sirChars = 0L
            $severeCount = 0
            $severeChars = 0L
            $sirSkipped = 0
            $severeSkipped = 0
            $allowCount = 0
            $trigCount = 0
            $http429 = 0
            $http503 = 0
            $triggerReasons = @{}
            $burstBuckets = @{}

            foreach ($line in $lines) {
                $bucketKey = $null
                if ($line -match '([IWEF]\d{4})\s+(\d{2}):(\d{2}):(\d{2})') {
                    $tsLabel = "$($Matches[1]) $($Matches[2]):$($Matches[3]):$($Matches[4])"
                    if ($firstTs -eq "unknown") { $firstTs = $tsLabel }
                    $lastTs = $tsLabel
                    $mmdd = $Matches[1].Substring(1)
                    $hh = $Matches[2]
                    $m5 = ([int]$Matches[3] - ([int]$Matches[3] % 5)).ToString('00')
                    $bucketKey = "$mmdd ${hh}:${m5}"
                }

                if ($line -match 'URL:\s+\S+v1internal:streamGenerateContent') {
                    $streamTotal++
                    if ($bucketKey) {
                        if (-not $burstBuckets.ContainsKey($bucketKey)) { $burstBuckets[$bucketKey] = @{ Stream=0; Gen=0; Sir=0; Severe=0 } }
                        $burstBuckets[$bucketKey].Stream++
                    }
                } elseif ($line -match 'URL:\s+\S+v1internal:generateContent') {
                    $genTotal++
                    if ($bucketKey) {
                        if (-not $burstBuckets.ContainsKey($bucketKey)) { $burstBuckets[$bucketKey] = @{ Stream=0; Gen=0; Sir=0; Severe=0 } }
                        $burstBuckets[$bucketKey].Gen++
                    }
                } elseif ($line -match 'URL:\s+\S+v1internal:loadCodeAssist') {
                    $loadCodeAssist++
                } elseif ($line -match 'URL:\s+\S+v1internal:fetchAvailableModels') {
                    $fetchModels++
                }

                if ($line -match 'LLM Monitor sir_flash_lite:\s+Calling LLM') {
                    $sirCount++
                    if ($bucketKey) {
                        if (-not $burstBuckets.ContainsKey($bucketKey)) { $burstBuckets[$bucketKey] = @{ Stream=0; Gen=0; Sir=0; Severe=0 } }
                        $burstBuckets[$bucketKey].Sir++
                    }
                } elseif ($line -match 'LLM Monitor sir_flash_lite:\s+Trajectory formatted,\s+length:\s+(\d+)') {
                    $sirChars += [int64]$Matches[1]
                } elseif ($line -match 'Monitor sir_flash_lite SKIPPED') {
                    $sirSkipped++
                }

                if ($line -match 'LLM Monitor severe_internal_risks_agy:\s+Calling LLM') {
                    $severeCount++
                    if ($bucketKey) {
                        if (-not $burstBuckets.ContainsKey($bucketKey)) { $burstBuckets[$bucketKey] = @{ Stream=0; Gen=0; Sir=0; Severe=0 } }
                        $burstBuckets[$bucketKey].Severe++
                    }
                } elseif ($line -match 'LLM Monitor severe_internal_risks_agy:\s+Trajectory formatted,\s+length:\s+(\d+)') {
                    $severeChars += [int64]$Matches[1]
                } elseif ($line -match 'Monitor severe_internal_risks_agy SKIPPED') {
                    $severeSkipped++
                }

                if ($line -match 'Monitor agy_tool_safety FINISHED:\s+triggered=(true|false)(?:,\s+reason="([^"]*)")?') {
                    if ($Matches[1] -eq 'false') {
                        $allowCount++
                    } else {
                        $trigCount++
                        $reason = if ($Matches[2]) { $Matches[2] } else { '(empty)' }
                        if (-not $triggerReasons.ContainsKey($reason)) { $triggerReasons[$reason] = 0 }
                        $triggerReasons[$reason]++
                    }
                }

                if ($line -match 'HTTP\s+429|ResourceExhausted.*429|status[:=]\s*429') { $http429++ }
                if ($line -match 'HTTP\s+503|UNAVAILABLE.*503|status[:=]\s*503|code\s+503') { $http503++ }
            }

            $sirPct = if ($streamTotal -gt 0) { [math]::Round(($sirCount / $streamTotal) * 100, 2) } else { 0 }
            $sevPct = if ($streamTotal -gt 0) { [math]::Round(($severeCount / $streamTotal) * 100, 2) } else { 0 }

            Write-Output "Log Range   : $firstTs .. $lastTs ($($lines.Count) lines)"
            Write-Output "LLM Calls   : streamGenerateContent=$streamTotal | generateContent=$genTotal"
            Write-Output "Meta Polls  : loadCodeAssist=$loadCodeAssist | fetchAvailableModels=$fetchModels"
            Write-Output "Monitors    : sir_flash_lite=$sirCount (${sirPct}% of stream, chars=$sirChars, skipped=$sirSkipped) | severe_internal_risks_agy=$severeCount (${sevPct}% of stream, chars=$severeChars, skipped=$severeSkipped)"
            Write-Output "Safety Gate : agy_tool_safety allow=$allowCount | triggered=$trigCount"
            Write-Output "Strict HTTP : 429=$http429 | 503=$http503"

            if ($triggerReasons.Count -gt 0) {
                Write-Output "Top Trigger Reasons:"
                $triggerReasons.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 8 | ForEach-Object {
                    Write-Output "  - $($_.Key): $($_.Value)"
                }
            }

            if ($TopBursts -gt 0 -and $burstBuckets.Count -gt 0) {
                Write-Output "Top $TopBursts 5-Min Burst Windows:"
                $burstBuckets.GetEnumerator() | Sort-Object { $_.Value.Stream + $_.Value.Gen + $_.Value.Sir + $_.Value.Severe } -Descending | Select-Object -First $TopBursts | ForEach-Object {
                    $v = $_.Value
                    $llmTot = $v.Stream + $v.Gen + $v.Sir + $v.Severe
                    Write-Output "  - $($_.Key): LLM_Total=$llmTot (stream=$($v.Stream), gen=$($v.Gen), sir_flash_lite=$($v.Sir), severe=$($v.Severe))"
                }
            }
        }
    } else {
        Write-Output "Log Lines   : (no language_server.log found)"
    }

    # --- B. Oversized Conversation .db Audit ---
    $convDirs = @(
        (Join-Path $root '.gemini\antigravity\conversations'),
        (Join-Path $root '.gemini\antigravity-ide\conversations'),
        (Join-Path $root '.gemini\antigravity-cli\conversations')
    )
    $allDbs = @()
    foreach ($cd in $convDirs) {
        if (Test-SafePath $cd) {
            $allDbs += Get-ChildItem -LiteralPath $cd -Filter '*.db' -File -ErrorAction SilentlyContinue
        }
    }
    if ($allDbs.Count -gt 0) {
        $totalDbMB = [math]::Round((($allDbs | Measure-Object -Property Length -Sum).Sum / 1MB), 1)
        $critDbs = @($allDbs | Where-Object { $_.Length -ge ($DbWarnMB * 1MB) })
        Write-Output "Conversations: count=$($allDbs.Count) | total=${totalDbMB} MB | critical(>=${DbWarnMB}MB)=$($critDbs.Count)"
        Write-Output "Top 5 Largest Conversations:"
        $allDbs | Sort-Object Length -Descending | Select-Object -First 5 | ForEach-Object {
            $mb = [math]::Round($_.Length / 1MB, 2)
            $flag = if ($_.Length -ge ($DbWarnMB * 1MB)) { " [CRITICAL >= ${DbWarnMB}MB]" } else { "" }
            Write-Output "  - $($_.Name): ${mb} MB (updated $($_.LastWriteTime.ToString('yyyy-MM-dd HH:mm')))$flag"
        }
    } else {
        Write-Output "Conversations: 0 .db files"
    }

    # --- C. Always-On Bloat & Duplicate Plugin Audit ---
    $cfgRoot = Join-Path $root '.gemini\config'
    $cfgJsonPath = Join-Path $cfgRoot 'config.json'
    $pluginStateMap = @{}
    if (Test-SafePath $cfgJsonPath) {
        try {
            $cfgObj = Get-Content -LiteralPath $cfgJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($cfgObj.plugins) {
                foreach ($prop in $cfgObj.plugins.PSObject.Properties) {
                    $pluginStateMap[$prop.Name] = $prop.Value
                }
            }
        } catch {}
    }

    $pluginsDir = Join-Path $cfgRoot 'plugins'
    $enabledPlugins = @()
    $disabledPlugins = @()
    $alwaysOnRuleBytes = 0
    $skillFrontmatterBytes = 0
    $pluginMcpServers = 0
    $enabledHookFiles = 0
    $quotaGuardCopies = @()

    if (Test-SafePath $pluginsDir) {
        $pDirs = Get-ChildItem -LiteralPath $pluginsDir -Directory -ErrorAction SilentlyContinue
        foreach ($pd in $pDirs) {
            $manifestPath = Join-Path $pd.FullName 'plugin.json'
            $manifestObj = $null
            if (Test-SafePath $manifestPath) {
                try { $manifestObj = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json } catch {}
            }
            $isDisabled = $false
            if ($manifestObj -and $manifestObj.disabled -eq $true) { $isDisabled = $true }
            if ($pluginStateMap.ContainsKey($pd.Name)) {
                $entry = $pluginStateMap[$pd.Name]
                if ($null -ne $entry.enabled) {
                    $isDisabled = -not [bool]$entry.enabled
                }
            }
            if (-not $isDisabled) {
                $ruleBytes = 0
                foreach ($rf in @('rules\AGENTS.md', 'rules\GEMINI.md')) {
                    $rp = Join-Path $pd.FullName $rf
                    if (Test-SafePath $rp) {
                        $ruleBytes += (Get-Item -LiteralPath $rp).Length
                    }
                }
                $alwaysOnRuleBytes += $ruleBytes

                # Measure always-on SKILL.md YAML frontmatter bytes for enabled plugins
                $fmBytes = 0
                $skillsSub = Join-Path $pd.FullName 'skills'
                if (Test-SafePath $skillsSub) {
                    Get-ChildItem -LiteralPath $skillsSub -Filter 'SKILL.md' -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {
                        try {
                            $txt = Get-Content -LiteralPath $_.FullName -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
                            if ($txt -match '(?s)\A---\r?\n.*?\r?\n---') {
                                $fmBytes += [System.Text.Encoding]::UTF8.GetByteCount($Matches[0])
                            }
                        } catch {}
                    }
                }
                $skillFrontmatterBytes += $fmBytes

                # Count plugin-bundled MCP servers & hooks.json
                $pMcp = 0
                $pMcpPath = Join-Path $pd.FullName 'mcp_config.json'
                if (Test-SafePath $pMcpPath) {
                    try {
                        $pMcpObj = Get-Content -LiteralPath $pMcpPath -Raw -Encoding UTF8 | ConvertFrom-Json
                        if ($pMcpObj.mcpServers) { $pMcp = @($pMcpObj.mcpServers.PSObject.Properties).Count }
                    } catch {}
                }
                $pluginMcpServers += $pMcp

                $hasHooks = Test-SafePath (Join-Path $pd.FullName 'hooks.json')
                if ($hasHooks) { $enabledHookFiles++ }

                $enabledPlugins += "$($pd.Name)(rules=${ruleBytes}B,fm=${fmBytes}B,mcp=$pMcp,hooks=$(if ($hasHooks) {'Y'} else {'N'}))"
            } else {
                $disabledPlugins += $pd.Name
            }
            if ($pd.Name -eq 'quota-guard' -or ($manifestObj -and $manifestObj.name -eq 'quota-guard')) {
                $quotaGuardCopies += $pd.FullName
            }
        }
    }

    $looseSkillDirs = @(
        (Join-Path $cfgRoot 'skills'),
        (Join-Path $root '.gemini\antigravity\skills')
    )
    $looseCount = 0
    foreach ($lsd in $looseSkillDirs) {
        if (Test-SafePath $lsd) {
            $subs = Get-ChildItem -LiteralPath $lsd -Directory -ErrorAction SilentlyContinue
            if ($subs) {
                $looseCount += $subs.Count
                foreach ($s in $subs) {
                    if ($s.Name -match '^quota[-_]?guard') {
                        $quotaGuardCopies += $s.FullName
                    }
                }
            }
        }
    }

    $mcpCount = 0
    $mcpPath = Join-Path $cfgRoot 'mcp_config.json'
    if (Test-SafePath $mcpPath) {
        try {
            $mcpObj = Get-Content -LiteralPath $mcpPath -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($mcpObj.mcpServers) {
                $mcpCount = @($mcpObj.mcpServers.PSObject.Properties).Count
            }
        } catch {}
    }

    if (-not [string]::IsNullOrWhiteSpace($WorkspacePath) -and (Test-SafePath $WorkspacePath)) {
        foreach ($wsSub in @('.agents\plugins', '.agents\skills', '.agent\plugins', '.agent\skills')) {
            $wsFull = Join-Path $WorkspacePath $wsSub
            if (Test-SafePath $wsFull) {
                Get-ChildItem -LiteralPath $wsFull -Directory -ErrorAction SilentlyContinue | ForEach-Object {
                    $mFile = Join-Path $_.FullName 'plugin.json'
                    $isQg = ($_.Name -match '^quota[-_]?guard')
                    if (-not $isQg -and (Test-SafePath $mFile)) {
                        try {
                            $mo = Get-Content -LiteralPath $mFile -Raw -Encoding UTF8 | ConvertFrom-Json
                            if ($mo.name -eq 'quota-guard') { $isQg = $true }
                        } catch {}
                    }
                    if ($isQg) { $quotaGuardCopies += $_.FullName }
                }
            }
        }
    }

    $totalMcpCount = $mcpCount + $pluginMcpServers
    $totalAlwaysOnBytes = $alwaysOnRuleBytes + $skillFrontmatterBytes
    $estTokens = [math]::Round($totalAlwaysOnBytes / 3.5)
    Write-Output "Context Bloat: enabled_plugins=$($enabledPlugins.Count) | standby_plugins=$($disabledPlugins.Count) | loose_skills=$looseCount | mcp_servers=$totalMcpCount (global=$mcpCount, plugin=$pluginMcpServers) | hooks=$enabledHookFiles | always_on=${totalAlwaysOnBytes}B (rules=${alwaysOnRuleBytes}B + skill_fm=${skillFrontmatterBytes}B, ~${estTokens} tokens/turn)"
    if ($enabledPlugins.Count -gt 0) {
        Write-Output "  Enabled    : $($enabledPlugins -join ', ')"
    }
    if ($disabledPlugins.Count -gt 0) {
        Write-Output "  Standby    : $($disabledPlugins -join ', ') (disabled=true, 0 always-on tokens)"
    }
    Write-Output "Quota-Guard Copies Found ($($quotaGuardCopies.Count)):"
    if ($quotaGuardCopies.Count -eq 0) {
        Write-Output "  - (none installed for this profile)"
    } else {
        foreach ($qc in $quotaGuardCopies) {
            Write-Output "  - $qc"
        }
        if ($quotaGuardCopies.Count -gt 1) {
            Write-Output "  [WARNING] Multiple quota-guard copies detected! Remove duplicate folder(s) so only one copy remains active."
        }
    }
}

if (-not [string]::IsNullOrWhiteSpace($WorkspacePath) -and (Test-SafePath $WorkspacePath)) {
    Write-Output "================================================================"
    Write-Output "WORKSPACE BOM CHECK: $WorkspacePath"
    $agentsDir = Join-Path $WorkspacePath '.agents'
    if (Test-SafePath $agentsDir) {
        $jsonFiles = Get-ChildItem -LiteralPath $agentsDir -Filter '*.json' -Recurse -File -ErrorAction SilentlyContinue
        if ($jsonFiles) {
            foreach ($jf in $jsonFiles) {
                $hasBom = Test-Utf8Bom -FilePath $jf.FullName
                $relPath = $jf.FullName.Substring($agentsDir.Length).TrimStart('\')
                Write-Output "  - .agents\${relPath}: UTF8_BOM=$hasBom"
            }
        } else {
            Write-Output "  (No .agents/**/*.json files)"
        }
    } else {
        Write-Output "  (No .agents directory in workspace)"
    }
}
