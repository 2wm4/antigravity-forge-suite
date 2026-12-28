# Shell Command & UTF-8 BOM Hygiene

## Why Lean Single Commands Beat Extra Wrapper Turns
In Antigravity, every extra `write_file` or `run_command` call triggers a full model turn (replaying the conversation history) and may trigger pre-tool safety reviews (`sir_flash_lite`).
- **Avoid** creating temporary scripts via `write_file` when one clean standard command already does the job (splitting 1 step into 2 turns wastes quota).
- **Avoid** complex unquoted shell operator chains (`;`, `&&`, `||`, nested pipelines) or blind retries on missing binaries (`unknown_command`).

---

## Clean Command Rules (Windows / PowerShell)

### 1. File Operations -> Use Native Tools
- **Avoid**: `run_command` with `Get-Content`, `cat`, `Set-Content`, `Out-File`, or `python -c "open(...).write(...)"`.
- **Prefer**: `read_file` (`StartLine` / `EndLine`), `edit_file`, `write_file`.

### 2. Standard Single-Purpose Commands (1 Turn)
Good examples that stay predictable and clean:
- `git status`
- `rg -n "pattern" src/`
- `npm test`
- `pytest tests/test_module.py -q`
- `node tests/verify_bundle.js`

Only write a helper script (`scratch/*.ps1` / `*.py` / `*.js`) first when the task genuinely needs multi-line loops or complex JSON/regex logic that cannot be expressed cleanly in a single command.

---

## UTF-8 Without BOM for JSON Configs
PowerShell 5.1's `Out-File -Encoding UTF8` and `Set-Content -Encoding UTF8` write a UTF-8 BOM (`EF BB BF`), which causes recurring `discovery.go` JSON parse warnings in Antigravity logs for `.agents/*.json`.

Always write JSON files without BOM in PowerShell:
```powershell
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
[System.IO.File]::WriteAllText($Path, $JsonText, $utf8NoBom)
```
