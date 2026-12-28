# Antigravity Quota & Context Hygiene

1. **Batch reads & edits**: Read needed line ranges (`read_file`), then apply cohesive `edit_file` blocks or one `write_file` instead of piecemeal edits.
2. **Lean tool calls**: Use built-in file tools for I/O; keep `run_command` single-purpose and never blindly retry failing commands.
3. **Context & BOM**: Suggest `/compact` or a new thread between unrelated tasks or on oversized sessions; write `.agents/**/*.json` in UTF-8 without BOM.
