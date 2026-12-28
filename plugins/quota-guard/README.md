# Quota & Tool-Safety Hygiene Guard (`quota-guard` v1.2.0)

Lightweight Antigravity plugin containing:
- **Ultra-slim hygiene rules** (`rules/AGENTS.md`): 3-point concise discipline for batched edits, lean single-purpose commands, and context control without bloating every turn.
- **Deterministic zero-token quota & loop circuit-breaker hook** (`hooks.json` + `hooks/quota-check.js`):
  - `PreInvocation` (`invocationNum == 0`): renders a **0-model-token UI-only warning card** (`metadata.user_markdown`, `systemMessage: ""`, 30-minute cooldown) only on critical events (active `.db >= 20 MB` or recent `HTTP 429` within 15 minutes).
  - `PostToolUse` (`edit_file|write_file|run_command`) + mid-turn `PreInvocation`: stays completely silent (`0` tokens) during normal work; injects a **one-time soft circuit-breaker `systemMessage`** only when the same file is edited `>= 4` times consecutively or the same heavy external DCC/engine binary is cold-launched `>= 5` times in a single turn.
- **On-demand skill & single-profile audit script** (`skills/quota-guard/scripts/audit-quota.ps1`): inspects your own `language_server.log`, 5-minute LLM burst windows (including `sir_flash_lite`/`severe`), oversized `.db` conversations, always-on rule + `SKILL.md` frontmatter + plugin MCP bloat, recursive `.agents/**/*.json` UTF-8 BOM hygiene, and duplicate plugin copies.

> Policy note: This plugin never modifies Antigravity binaries, disables safety checks, or bypasses monitors, and keeps each Windows user profile isolated by default.
