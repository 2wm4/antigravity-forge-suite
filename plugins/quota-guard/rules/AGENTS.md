# Antigravity Quota & Context Hygiene

1. **Batch & Module Cap**: Read targeted line ranges; batch cohesive edits; split scripts to `<=300` lines/module (prevents `5m0s` SSE idle timeouts) and consolidate multi-step checks into one script emitting concise JSON.
2. **Visual & Cache Hygiene**: Iterate via `2x2` contact sheets at `MediaResolution: "medium"` (`"high"` strictly for final sign-off); keep draft renders `<=90s` and avoid mid-thread model/plugin switches; rotate to a fresh thread via `agy_hygiene.py handoff` or `/compact` at `>=150K` active tokens; write `.agents/**/*.json` in UTF-8 without BOM.
