# Edit-Batching Playbook

## Why Piecemeal Edits Burn Quota
Every `edit_file` or `write_file` call is a separate tool turn:
1. The main model replays the active conversation context again on the next step.
2. Built-in safety pre-filters inspect non-readonly tool invocations (`unsupported_tool: edit_file` / `write_file`), which in `v2.36.0` triggers `sir_flash_lite` review requests.

Reducing 12 tiny edits down to 2 well-planned edits cuts both main-model turn overhead and pre-tool monitor volume simultaneously.

---

## Patterns to Avoid vs Prefer

### 1. Multiple Small Tweaks in the Same Function
- **Avoid**: Editing a function's signature in turn 1, fixing its return type in turn 2, adding error handling in turn 3, and fixing imports in turn 4.
- **Prefer**: Read the imports + full function range once -> update imports in one `edit_file` call and the complete function block in one `edit_file` call.

### 2. Heavy Refactoring of a Short/Medium File (< ~200 lines)
- **Avoid**: Issuing 8-15 small `edit_file` calls across a single helper module.
- **Prefer**: Read the file completely once, then apply a single clean `write_file` (`Overwrite: true`) that preserves unrelated docstrings/comments and formatting.

### 3. Debug-Tweak Loops
- **Avoid**: Changing 1 line blindly -> running tests -> changing 1 more line -> running tests again.
- **Prefer**: Inspect full stack trace and surrounding code first, identify the root cause, fix all related call sites together, then verify once.

### 4. Multi-File Feature Changes
- **Prefer**: After inspecting the relevant interfaces across files, batch independent file creations/edits in parallel in a single assistant turn whenever safe and non-overlapping.
