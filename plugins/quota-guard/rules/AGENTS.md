# Antigravity Quota & Context Hygiene

1. **Batch & Summarize**: Read needed line ranges (`read_file`), apply cohesive `edit_file`/`write_file` passes, and consolidate multi-step diagnostics into one script emitting a concise JSON summary (avoid dumping raw multi-hundred-line logs or splitting 1 workflow into 8 serial `run_command` loops).
2. **Tiered Image Reads**: During visual iteration, compose `2x2` contact sheets and read at `MediaResolution: "medium"` (`"low"` for smoke checks); reserve `"high"` for material parity & final sign-off.
3. **Cache & Session Hygiene**: Avoid switching models/thinking tiers mid-thread; start a fresh thread or `/compact` between milestones (`.db >= 10 MB` or `>= 60` tool steps); write `.agents/**/*.json` in UTF-8 without BOM.
