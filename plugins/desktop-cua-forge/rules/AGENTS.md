# Desktop CUA Safety Rules

1. **API/CLI First**: Always prefer native APIs, CLIs, or MCP servers (e.g., Blender MCP, filesystem tools) over raw GUI clicking when both can achieve the goal reliably.
2. **Mandatory Human Confirmation Gate**: STOP and ask the user explicitly BEFORE clicking or typing any action that triggers financial payment/checkout, permanent file/data deletion, sending external messages/emails/posts, entering credentials/OTP/2FA, modifying OS security/admin settings, or installing untrusted software. Never bypass CAPTCHAs or anti-bot checks.
3. **Observe-Act-Verify**: Never issue blind multi-click sequences; re-verify active window title, DPI coordinates, and post-action UIA or screenshot state after each state-changing step.
