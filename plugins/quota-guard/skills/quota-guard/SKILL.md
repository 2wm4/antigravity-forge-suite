---
name: quota-guard
description: >-
  Keep Antigravity sessions quota-efficient (batched edits, <=300-line modules,
  2x2 medium contact sheets, fresh-thread handoff at >=150K active tokens) and
  manage plugin profiles, active-context hooks, and token/cache telemetry via
  agy_hygiene.py and audit-quota.ps1.
---

# Quota, Cache & Tool-Safety Hygiene (`quota-guard v1.4.0`)

Reduces avoidable token replay, >5m cache-TTL misses, and request bursts without disabling any built-in security check.

## Workflow 1: Automated Profile, Handoff, Sheet & Audit CLI (`scripts/agy_hygiene.py`)

Use `python "<plugin_dir>/scripts/agy_hygiene.py"`:
- **`profile <status|3d-headless|3d-mcp|fullstack|research|re|all>`**: Atomically updates ONLY `plugins.<name>.enabled` in `~/.gemini/config/config.json` (UTF-8 no BOM, rolling backup in `.backups/`, preserves `installProvenance`/`swarm`/`sidecars`). Switch profiles ONLY between threads so an active thread's Prompt Cache is never invalidated.
- **`handoff [--conv latest] [--workspace <path>] [--out HANDOFF_STATE.md]`**: Emits a `<=1.5 KB` milestone handoff + fresh-thread starter prompt so you can rotate out of a bloated `>=150K` thread cleanly to `0 MB`.
- **`sheet <img1..4> -o <out.png> [--tile 768] [--labels ...] [--roi-pairs ...]`**: Stitches labeled `2x2` contact sheets or `4x` Ref-vs-Render ROI crop sheets with per-image SHA-256 deduplication (`8-12x` visual token reduction at `MediaResolution: "medium"`).
- **`audit [--days 3] [--archive-stale-days 14] [--apply]`**: Live `transcript.jsonl` token/cache/TTL-miss dashboard + dry-run-by-default safe archival of unlocked stale `.db` files (`>14d`) to `_archived_sessions/`.

## Workflow 2: Active-Context & Circuit-Breaker Hook (`hooks/quota-check.js`)
- **Cache-Safe Zero-Token UI Card (`invNum === 0`, max 1 merged card/turn, `systemMessage: ""`)**: Reads `transcript.jsonl` tail (`<5 ms`) to reset counters on `/compact` (`CHECKPOINT`), alerts once per monotonic tier at **`>=150K` / `>=250K` active tokens**, detects cold cache TTL drops (`cache_read=0 && input>=120K`), deduplicates HTTP 429 clusters (`3s` window), and caps raw `.db >= 30 MB` to a single informational notice.
- **Stage-Aware Breakers (`invNum >= 1`)**: Strong stop on same code region `>=3x`, same DCC error `>=3x`, identical DCC stage `>=4x` with zero edits, or CUA `>=8x`; gentle split reminder on `>400`-line script writes (prevents `5m0s` SSE idle timeouts).

## References & Utilities
- Automated hygiene CLI: [agy_hygiene.py](../../scripts/agy_hygiene.py)
- Legacy single-profile PowerShell auditor: [audit-quota.ps1](./scripts/audit-quota.ps1)
- Edit & shell hygiene playbooks: [edit-batching-playbook.md](./references/edit-batching-playbook.md), [command-hygiene.md](./references/command-hygiene.md)
