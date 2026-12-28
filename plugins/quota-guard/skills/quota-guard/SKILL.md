---
name: quota-guard
description: >-
  Use this skill to keep Antigravity sessions quota-efficient (batched edits,
  lean commands, context compaction) and to audit the current user profile for
  oversized .db conversations, enabled plugin/rule bloat, duplicate
  installations, sir_flash_lite triggers, 5-minute bursts, and HTTP 429 limits.
---

# Quota & Tool-Safety Hygiene (`quota-guard`)

This skill helps reduce avoidable token replay and request multiplication without disabling or bypassing any built-in security check.

Top practical causes of rapid quota consumption observed in local telemetry:
1. **Oversized conversation `.db` files (`>= 20 MB`)**: long threads replay tens of thousands of tokens on every turn.
2. **Always-on rule/plugin/MCP accumulation**: multiple enabled plugins with large `AGENTS.md` files and loose skills inject extra tokens on every turn.
3. **Piecemeal `edit_file` loops & unnecessary extra `write_file` turns**: splitting a 1-step command into `write_file` + `run_command` adds an extra full-context turn plus pre-tool safety checks.

---

## Workflow 1: Pre-Edit Batching Discipline

Before making multi-line code changes across one or more files:
1. Read only the relevant line ranges with `read_file`.
2. Design the complete intended patch, then apply contiguous blocks with one cohesive `edit_file` per region, or `write_file` (`Overwrite: true`) for wholesale rewrites.
3. Run verification tests once after completing the cohesive edit group.

For detailed Before/After patterns, see [edit-batching-playbook.md](./references/edit-batching-playbook.md).

---

## Workflow 2: Lean Command Discipline

When running terminal commands via `run_command`:
1. Use built-in file tools (`read_file`, `edit_file`, `write_file`) for reading/editing files instead of shell commands.
2. Run clean single-purpose commands (`git status`, `rg -n`, `node`, `python`, `pytest`) directly—do **not** create an extra temporary script via `write_file` when a single clean command suffices.
3. Write a script file first only when logic genuinely requires multi-line loops or complex parsing that would otherwise fail quoting or require multiple retries.
4. Always write `.json` customization files as **UTF-8 without BOM** (`[System.Text.UTF8Encoding]::new($false)`).

For concrete examples, see [command-hygiene.md](./references/command-hygiene.md).

---

## Workflow 3: Critical Alert & Loop Circuit-Breaker Hook (`hooks.json`)

The bundled `PreInvocation` + `PostToolUse` hook (`hooks/quota-check.js`) stays completely silent (`{}`) during normal usage and activates only on concrete critical thresholds:
- **Zero-token UI warning cards** (`metadata.user_markdown`, `systemMessage: ""`, 30-min cooldown) when the active conversation `.db` reaches **>= 10 MB**, `language_server.log` recorded an **HTTP 429 / ResourceExhausted** within the last 15 minutes, the session loads **>= 6 high-resolution images**, or cumulative tool steps reach **>= 60** ($O(T^2)$ replay warning).
- **Region & Error-Aware Circuit Breaker `systemMessage`** (separates real loops from legitimate forward fixes):
  - **Strong Breaker**: Same numeric-stripped code block edited **>= 3 times** (constant-tweaking loop), same external DCC/engine error repeated **>= 3 times** (or opaque cold launches **>= 5 times**), or desktop CUA GUI actions **>= 8 times** in one turn.
  - **Gentle Checkpoint**: Progressive edits across distinct regions of one file (**>= 6 times**) or distinct error/stage launches of one engine (**>= 8 times**) emit a mild batching checkpoint instead of a false-positive hard stop.

---

## Workflow 4: Single-Profile Self-Audit (`audit-quota.ps1`)

When the user asks why quota is draining fast, wants to inspect oversized `.db` sessions, check plugin/rule bloat, or verify there are no duplicate `quota-guard` installs:

1. Run the bundled read-only audit script (defaults strictly to the current Windows user profile):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File ".\scripts\audit-quota.ps1"
   ```
   *(Use the absolute path to `scripts/audit-quota.ps1` from your installed plugin location.)*

2. Optional flags:
   - `-WorkspacePath "C:\path\to\project"`: also checks `<WorkspacePath>\.agents\*.json` for UTF-8 BOM and checks for project-level duplicate `quota-guard` installs.
   - `-TopBursts 5`: prints top 5-minute LLM burst windows.
   - `-DbWarnMB 20`: threshold for highlighting oversized conversation `.db` files (default `20` MB).

3. Interpret output carefully:
   - **Oversized `.db` files (`>= 20 MB`)**: suggest `/compact` or starting a new conversation.
   - **Always-on rule/plugin count**: disabling unused heavy plugins/skills reduces per-turn baseline input tokens.
   - **Duplicate check**: verifies only a single `quota-guard` copy is active for the current user.
   - **`loadCodeAssist` + `fetchAvailableModels` (~10/hr)**: normal IDE quota cache metadata polls, not LLM inference.

---

## References & Utilities
- Edit batching patterns: [edit-batching-playbook.md](./references/edit-batching-playbook.md)
- Shell command & BOM hygiene: [command-hygiene.md](./references/command-hygiene.md)
- Single-profile telemetry & bloat auditor: [audit-quota.ps1](./scripts/audit-quota.ps1)
