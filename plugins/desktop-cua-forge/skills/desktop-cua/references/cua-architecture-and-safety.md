# Full-Desktop CUA System Architecture & Safety Reference

Use this guide when engineering a standalone OS-level Computer Use Agent (desktop life assistant, cross-app RPA, or DCC GUI controller).

## 1. Layered CUA Architecture
```text
User Goal + Personal Context/Preferences
   │
   ▼
[1. Planner / Orchestrator (Gemini Neon/Carbon)]
   ├── Decomposes task into verifiable sub-goals & selects cheapest channel:
   │     CLI/API/MCP (Tier 0) -> Browser DOM/CDP (Tier 1) -> OS UIA (Tier 2) -> Pure Vision GUI (Tier 3)
   ├── Maintains state machine, retry budget, and rollback checkpoints
   └── Consults [Policy & HITL Risk Gate] before emitting any mutating action
   │
   ▼
[2. Hybrid Perception Layer]
   ├── OS Accessibility / UIA Tree (Windows UIAutomation / macOS AXUIElement / Linux AT-SPI)
   ├── Per-Monitor-V2 DPI-Aware Screenshot + Set-of-Mark (SoM) / OmniParser / VLM Grounding
   └── Window/Process Metadata (HWND, PID, elevation status, foreground focus, virtual screen rect)
   │
   ▼
[3. Action Executor & Verification Loop]
   ├── Atomic primitives: focus, click(x,y), double_click, right_click, drag, scroll, type_unicode, hotkey
   ├── Post-action perceptual diff / UIA state assertion (detects no-op clicks & popup intercepts)
   └── Audit log (timestamped screenshots + action trace for replay & debugging)
```

## 2. Grounding & Coordinate Precision (Windows)
1. **DPI Awareness**: Always enable `DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2` (`-4`) at process startup before reading window rectangles or sending `SendInput`.
2. **Virtual Desktop Normalization**: On multi-monitor setups, `SendInput` with `MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK` maps `[SM_XVIRTUALSCREEN .. SM_XVIRTUALSCREEN + SM_CXVIRTUALSCREEN - 1]` onto `[0 .. 65535]`.
3. **Unicode Text Entry**: Use `KEYEVENTF_UNICODE` in `SendInput` rather than virtual-key layout translation so Chinese/Japanese/symbols type reliably regardless of active IME state!
4. **UIPI & Elevation Detection**: Check if the target process is elevated while the agent is non-elevated; surface a clear blocker instead of silent failed clicks.

## 3. HITL Risk Taxonomy (Mandatory Policy Engine)
| Risk Tier | Examples | Required Policy |
| :--- | :--- | :--- |
| **Tier 0 (Read-Only)** | Window listing, UIA inspect, screenshot, scroll/read | Auto-allow |
| **Tier 1 (Local Reversible)** | Open app, switch tab, type draft text (unsent), filter/search | Auto-allow + post-verify |
| **Tier 2 (Local Mutating)** | Save/overwrite files, change app settings, install local packages | Confirm if destructive or outside user task scope |
| **Tier 3 (Irreversible / External)** | Checkout/payment, delete/empty trash, send email/WeChat/post, enter password/2FA, UAC/registry/admin changes | **Hard pause + explicit user confirmation with exact target summary** |

## 4. Evaluation & Anti-Loop Engineering
- Track **per-subgoal progress** using perceptual hash / UIA tree diff: if 2 consecutive actions produce identical screen & UIA hashes, classify as **Action No-Op** and trigger fallback (re-focus window -> check modal/elevation -> switch UIA/Vision channel -> escalate).
- Evaluate CUA agents on 4 metrics simultaneously: **Task Success Rate**, **Zero Safety Violations**, **Action Efficiency (steps / optimal steps)**, and **Recovery Rate** after unexpected popups or layout shifts.
