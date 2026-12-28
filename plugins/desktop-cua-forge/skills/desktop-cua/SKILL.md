---
name: desktop-cua
description: Dual-track OS-level Computer Use Agent (CUA) protocol: (1) safely operate Windows desktop applications beyond the browser using DPI-aware UIA inspection, screenshots, and gated mouse/keyboard control; and (2) architect, ground, and evaluate standalone full-desktop CUA assistant systems.
---

# Desktop CUA & OS-Level Automation Protocol

## Track A: Direct Windows Desktop Control (`scripts/win_cua_tool.py`)
Always resolve `<skill_dir>` to the directory containing this `SKILL.md` and run an explicit **Observe -> Plan -> Safety Gate -> Act -> Verify** loop:

1. **Check Native Path First**: If a CLI, local API, PowerShell cmdlet, or MCP server can perform the task directly, use it instead of GUI simulation.
2. **Observe (Read-Only)**:
   - List visible windows & DPI-aware bounding boxes:
     `python "<skill_dir>/scripts/win_cua_tool.py" windows`
   - Inspect foreground window & virtual screen bounds:
     `python "<skill_dir>/scripts/win_cua_tool.py" active`
   - Dump UI Automation (UIA) control tree of a window (names, control types, exact centers):
     `python "<skill_dir>/scripts/win_cua_tool.py" uia --title "<partial title>" --depth 4`
   - Capture screenshot (full screen or target window) and inspect via `read_file`:
     `python "<skill_dir>/scripts/win_cua_tool.py" screenshot --out "<artifact_dir>/scratch/cua_step1.png" [--title "<partial title>"]`
3. **Safety Gate (Non-Negotiable)**:
   - Classify the upcoming action as **Read-Only**, **Reversible Local Edit**, or **High-Risk/Irreversible** (payment, deletion, external message/email/publish, auth/credentials, UAC/admin, system config).
   - STOP and get explicit user confirmation before any High-Risk action. Never defeat CAPTCHAs or access controls.
4. **Act (Gated & Targeted)**:
   - Prefer UIA element center coordinates or keyboard shortcuts (`hotkey`) over fragile guessed pixels.
   - Supported actions (all support `--dry-run`): `focus`, `click`, `double_click`, `right_click`, `move`, `scroll`, `type`, `hotkey`.
5. **Verify & Anti-Loop**:
   - After any state-changing action, re-run `active` / `uia` / `screenshot` to confirm the UI actually transitioned.
   - If the same UI target fails to respond twice (e.g., UIPI elevation mismatch, blocked modal, DirectX viewport without UIA), STOP clicking blindly—diagnose focus/elevation/DPI or switch to screenshot vision grounding / native CLI.

## Track B: Architecting Standalone OS-Level CUA Products
When designing or building a general-purpose desktop life/work CUA product, load [cua-architecture-and-safety.md](./references/cua-architecture-and-safety.md) and enforce:
1. **Hybrid Perception**: Fuse OS Accessibility/UIA trees with visual Set-of-Mark (SoM) / VLM coordinate grounding (handles Electron/Qt/DirectX/custom UIs uniformly).
2. **Planner / Grounder Separation**: Run high-level task decomposition, state tracking, and risk assessment on a strong reasoning model (Gemini Neon/Carbon) and fast visual element localization on a low-latency model (Helium/Flash/UI-grounder).
3. **Per-Monitor DPI & Multi-Monitor Normalization**: Always call `SetProcessDpiAwarenessContext(PER_MONITOR_AWARE_V2)` and normalize coordinates against virtual screen bounds.
4. **Deterministic Guardrails & Evaluation**: Implement an explicit policy interceptor (allow / confirm / deny), undo/checkpoint strategy, and reproducible task-completion benchmarks (OSWorld-style success rate + step efficiency + safety violation = 0%).
