#!/usr/bin/env python3
"""
win_cua_tool.py — Per-Monitor-V2 DPI-aware Windows Desktop Inspection & Gated CUA CLI.

Zero mandatory third-party packages for core window inspection, focus, screenshots, and Unicode SendInput.
Uses Windows .NET UIAutomationClient via PowerShell subprocess for UIA tree extraction when python `uiautomation` is absent.
"""

import argparse
import ctypes
from ctypes import wintypes
import json
import os
import subprocess
import sys
import time

if sys.platform != "win32":
    print(json.dumps({"ok": False, "error": "win_cua_tool.py requires Windows (win32)."}))
    sys.exit(2)

# --- 1. Enable Per-Monitor-V2 DPI Awareness immediately ---
user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32
gdi32 = ctypes.windll.gdi32

try:
    # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
    user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
except Exception:
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            user32.SetProcessDPIAware()
        except Exception:
            pass

# Constants
SM_XVIRTUALSCREEN = 76
SM_YVIRTUALSCREEN = 77
SM_CXVIRTUALSCREEN = 78
SM_CYVIRTUALSCREEN = 79

INPUT_MOUSE = 0
INPUT_KEYBOARD = 1
MOUSEEVENTF_MOVE = 0x0001
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_RIGHTDOWN = 0x0008
MOUSEEVENTF_RIGHTUP = 0x0010
MOUSEEVENTF_WHEEL = 0x0800
MOUSEEVENTF_VIRTUALDESK = 0x4000
MOUSEEVENTF_ABSOLUTE = 0x8000

KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_UNICODE = 0x0004

SW_RESTORE = 9

VK_MAP = {
    "ctrl": 0x11, "control": 0x11, "alt": 0x12, "shift": 0x10, "win": 0x5B, "lwin": 0x5B,
    "enter": 0x0D, "return": 0x0D, "tab": 0x09, "esc": 0x1B, "escape": 0x1B,
    "space": 0x20, "backspace": 0x08, "delete": 0x2E, "del": 0x2E,
    "up": 0x26, "down": 0x28, "left": 0x25, "right": 0x27,
    "home": 0x24, "end": 0x23, "pageup": 0x21, "pagedown": 0x22,
    "f1": 0x70, "f2": 0x71, "f3": 0x72, "f4": 0x73, "f5": 0x74, "f6": 0x75,
    "f7": 0x76, "f8": 0x77, "f9": 0x78, "f10": 0x79, "f11": 0x7A, "f12": 0x7B,
}

ULONG_PTR = ctypes.c_uint64 if ctypes.sizeof(ctypes.c_void_p) == 8 else ctypes.c_uint32


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG),
        ("dy", wintypes.LONG),
        ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ULONG_PTR),
    ]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ULONG_PTR),
    ]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [
        ("uMsg", wintypes.DWORD),
        ("wParamL", wintypes.WORD),
        ("wParamH", wintypes.WORD),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [("mi", MOUSEINPUT), ("ki", KEYBDINPUT), ("hi", HARDWAREINPUT)]


class INPUT(ctypes.Structure):
    _anonymous_ = ("u",)
    _fields_ = [("type", wintypes.DWORD), ("u", _INPUT_UNION)]


def get_virtual_screen():
    return {
        "x": user32.GetSystemMetrics(SM_XVIRTUALSCREEN),
        "y": user32.GetSystemMetrics(SM_YVIRTUALSCREEN),
        "width": user32.GetSystemMetrics(SM_CXVIRTUALSCREEN),
        "height": user32.GetSystemMetrics(SM_CYVIRTUALSCREEN),
    }


def get_window_info(hwnd):
    length = user32.GetWindowTextLengthW(hwnd)
    buf = ctypes.create_unicode_buffer(length + 1)
    user32.GetWindowTextW(hwnd, buf, length + 1)
    cls_buf = ctypes.create_unicode_buffer(256)
    user32.GetClassNameW(hwnd, cls_buf, 256)
    rect = wintypes.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(rect))
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return {
        "hwnd": int(hwnd),
        "pid": int(pid.value),
        "title": buf.value,
        "class": cls_buf.value,
        "rect": {
            "left": rect.left,
            "top": rect.top,
            "right": rect.right,
            "bottom": rect.bottom,
            "width": rect.right - rect.left,
            "height": rect.bottom - rect.top,
        },
        "minimized": bool(user32.IsIconic(hwnd)),
    }


def list_windows(title_filter=None):
    results = []
    WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def cb(hwnd, _lparam):
        if not user32.IsWindowVisible(hwnd):
            return True
        info = get_window_info(hwnd)
        if not info["title"].strip():
            return True
        if info["rect"]["width"] <= 0 or info["rect"]["height"] <= 0:
            return True
        if title_filter and title_filter.lower() not in info["title"].lower():
            return True
        results.append(info)
        return True

    user32.EnumWindows(WNDENUMPROC(cb), 0)
    return results


def find_target_window(title=None, hwnd=None):
    if hwnd is not None:
        return get_window_info(hwnd)
    if title:
        matches = list_windows(title)
        if matches:
            return matches[0]
    return None


def to_abs_coords(x, y):
    vs = get_virtual_screen()
    w = max(1, vs["width"] - 1)
    h = max(1, vs["height"] - 1)
    ax = int(round((x - vs["x"]) * 65535.0 / w))
    ay = int(round((y - vs["y"]) * 65535.0 / h))
    return max(0, min(65535, ax)), max(0, min(65535, ay))


def send_inputs(inputs):
    arr = (INPUT * len(inputs))(*inputs)
    sent = user32.SendInput(len(inputs), arr, ctypes.sizeof(INPUT))
    return int(sent)


def cmd_windows(args):
    wins = list_windows(args.title)
    return {"ok": True, "virtual_screen": get_virtual_screen(), "count": len(wins), "windows": wins}


def cmd_active(_args):
    hwnd = user32.GetForegroundWindow()
    return {
        "ok": True,
        "virtual_screen": get_virtual_screen(),
        "foreground": get_window_info(hwnd) if hwnd else None,
    }


def cmd_focus(args):
    win = find_target_window(title=args.title, hwnd=args.hwnd)
    if not win:
        return {"ok": False, "error": f"No visible window matched title={args.title!r} hwnd={args.hwnd!r}"}
    if args.dry_run:
        return {"ok": True, "dry_run": True, "action": "focus", "target": win}
    hwnd = win["hwnd"]
    if win["minimized"]:
        user32.ShowWindow(hwnd, SW_RESTORE)
    user32.SetForegroundWindow(hwnd)
    time.sleep(0.1)
    fg = user32.GetForegroundWindow()
    return {"ok": True, "target": win, "foreground_after": get_window_info(fg) if fg else None}


def cmd_screenshot(args):
    out_path = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bbox = None
    if args.title or args.hwnd:
        win = find_target_window(title=args.title, hwnd=args.hwnd)
        if not win:
            return {"ok": False, "error": f"Window not found: title={args.title!r} hwnd={args.hwnd!r}"}
        r = win["rect"]
        bbox = (r["left"], r["top"], r["right"], r["bottom"])

    # Prefer PIL.ImageGrab (supports all_screens=True on Windows), fallback to mss, fallback to PowerShell .NET Drawing
    try:
        from PIL import ImageGrab
        img = ImageGrab.grab(bbox=bbox, all_screens=True)
        img.save(out_path)
        return {"ok": True, "backend": "PIL.ImageGrab", "path": out_path, "size": list(img.size), "bbox": bbox}
    except Exception:
        pass

    try:
        import mss
        import mss.tools
        with mss.mss() as sct:
            if bbox:
                mon = {"left": bbox[0], "top": bbox[1], "width": bbox[2] - bbox[0], "height": bbox[3] - bbox[1]}
            else:
                mon = sct.monitors[0]
            shot = sct.grab(mon)
            mss.tools.to_png(shot.rgb, shot.size, output=out_path)
            return {"ok": True, "backend": "mss", "path": out_path, "size": [shot.width, shot.height], "bbox": bbox}
    except Exception:
        pass

    # Zero-dependency PowerShell System.Drawing fallback
    vs = get_virtual_screen()
    x, y, w, h = (bbox[0], bbox[1], bbox[2] - bbox[0], bbox[3] - bbox[1]) if bbox else (vs["x"], vs["y"], vs["width"], vs["height"])
    ps = (
        "Add-Type -AssemblyName System.Drawing; "
        f"$bmp = New-Object System.Drawing.Bitmap({w}, {h}); "
        "$g = [System.Drawing.Graphics]::FromImage($bmp); "
        f"$g.CopyFromScreen({x}, {y}, 0, 0, $bmp.Size); "
        f"$bmp.Save('{out_path.replace(chr(39), chr(39)*2)}', [System.Drawing.Imaging.ImageFormat]::Png); "
        "$g.Dispose(); $bmp.Dispose();"
    )
    proc = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True)
    if proc.returncode != 0:
        return {"ok": False, "error": proc.stderr.strip() or "PowerShell screenshot failed"}
    return {"ok": True, "backend": "dotnet_drawing", "path": out_path, "size": [w, h], "bbox": [x, y, x + w, y + h]}


def cmd_uia(args):
    win = find_target_window(title=args.title, hwnd=args.hwnd)
    if not win:
        hwnd = user32.GetForegroundWindow()
        win = get_window_info(hwnd) if hwnd else None
    if not win:
        return {"ok": False, "error": "No target or foreground window found"}

    max_depth = max(1, min(8, int(args.depth)))
    max_nodes = max(10, min(500, int(args.max_nodes)))
    ps_script = f"""
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]{win['hwnd']})
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$nodes = New-Object System.Collections.ArrayList
function Walk($el, $depth) {{
  if ($null -eq $el -or $nodes.Count -ge {max_nodes}) {{ return }}
  try {{
    $c = $el.Current
    $r = $c.BoundingRectangle
    $rectObj = $null
    if (-not [double]::IsInfinity($r.Left) -and $r.Width -gt 0 -and $r.Height -gt 0) {{
      $rectObj = @{{
        left=[int][math]::Round($r.Left); top=[int][math]::Round($r.Top);
        width=[int][math]::Round($r.Width); height=[int][math]::Round($r.Height);
        cx=[int][math]::Round($r.Left + $r.Width / 2); cy=[int][math]::Round($r.Top + $r.Height / 2)
      }}
    }}
    [void]$nodes.Add(@{{
      depth=$depth; name=$c.Name; controlType=($c.ControlType.ProgrammaticName -replace '^ControlType\\.','');
      automationId=$c.AutomationId; enabled=$c.IsEnabled; offscreen=$c.IsOffscreen; rect=$rectObj
    }})
    if ($depth -lt {max_depth}) {{
      $child = $walker.GetFirstChild($el)
      while ($null -ne $child -and $nodes.Count -lt {max_nodes}) {{
        Walk $child ($depth + 1)
        $child = $walker.GetNextSibling($child)
      }}
    }}
  }} catch {{}}
}}
Walk $root 0
$nodes | ConvertTo-Json -Depth 4 -Compress
"""
    proc = subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps_script],
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20
    )
    if proc.returncode != 0:
        return {"ok": False, "error": proc.stderr.strip() or "UIA query failed"}
    raw = proc.stdout.strip()
    try:
        parsed = json.loads(raw) if raw else []
        if isinstance(parsed, dict):
            parsed = [parsed]
    except Exception as exc:
        return {"ok": False, "error": f"Failed to parse UIA JSON: {exc}", "raw_head": raw[:300]}
    return {"ok": True, "window": win, "count": len(parsed), "nodes": parsed}


def cmd_mouse(args, kind):
    ax, ay = to_abs_coords(args.x, args.y)
    if args.dry_run:
        return {"ok": True, "dry_run": True, "action": kind, "x": args.x, "y": args.y, "abs": [ax, ay]}

    base_flags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK
    inps = [INPUT(type=INPUT_MOUSE, mi=MOUSEINPUT(dx=ax, dy=ay, dwFlags=base_flags))]
    if kind == "click":
        inps.append(INPUT(type=INPUT_MOUSE, mi=MOUSEINPUT(dx=ax, dy=ay, dwFlags=MOUSEEVENTF_LEFTDOWN | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK)))
        inps.append(INPUT(type=INPUT_MOUSE, mi=MOUSEINPUT(dx=ax, dy=ay, dwFlags=MOUSEEVENTF_LEFTUP | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK)))
    elif kind == "double_click":
        for _ in range(2):
            inps.append(INPUT(type=INPUT_MOUSE, mi=MOUSEINPUT(dx=ax, dy=ay, dwFlags=MOUSEEVENTF_LEFTDOWN | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK)))
            inps.append(INPUT(type=INPUT_MOUSE, mi=MOUSEINPUT(dx=ax, dy=ay, dwFlags=MOUSEEVENTF_LEFTUP | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK)))
    elif kind == "right_click":
        inps.append(INPUT(type=INPUT_MOUSE, mi=MOUSEINPUT(dx=ax, dy=ay, dwFlags=MOUSEEVENTF_RIGHTDOWN | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK)))
        inps.append(INPUT(type=INPUT_MOUSE, mi=MOUSEINPUT(dx=ax, dy=ay, dwFlags=MOUSEEVENTF_RIGHTUP | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK)))
    elif kind == "scroll":
        delta = int(args.delta) * 120
        inps.append(INPUT(type=INPUT_MOUSE, mi=MOUSEINPUT(dx=ax, dy=ay, mouseData=ctypes.c_uint32(delta).value, dwFlags=MOUSEEVENTF_WHEEL)))

    sent = send_inputs(inps)
    return {"ok": sent == len(inps), "action": kind, "x": args.x, "y": args.y, "sent": sent, "expected": len(inps)}


def cmd_type(args):
    text = args.text
    if args.dry_run:
        return {"ok": True, "dry_run": True, "action": "type", "length": len(text)}
    inps = []
    for ch in text:
        code = ord(ch)
        inps.append(INPUT(type=INPUT_KEYBOARD, ki=KEYBDINPUT(wVk=0, wScan=code, dwFlags=KEYEVENTF_UNICODE)))
        inps.append(INPUT(type=INPUT_KEYBOARD, ki=KEYBDINPUT(wVk=0, wScan=code, dwFlags=KEYEVENTF_UNICODE | KEYEVENTF_KEYUP)))
    sent = send_inputs(inps) if inps else 0
    return {"ok": sent == len(inps), "action": "type", "length": len(text), "sent": sent}


def parse_vk(token):
    t = token.strip().lower()
    if t in VK_MAP:
        return VK_MAP[t]
    if len(t) == 1 and ("a" <= t <= "z" or "0" <= t <= "9"):
        return ord(t.upper())
    raise ValueError(f"Unsupported key token: {token!r}")


def cmd_hotkey(args):
    keys = [k for k in args.keys.split("+") if k.strip()]
    vks = [parse_vk(k) for k in keys]
    if args.dry_run:
        return {"ok": True, "dry_run": True, "action": "hotkey", "keys": keys, "vks": vks}
    inps = [INPUT(type=INPUT_KEYBOARD, ki=KEYBDINPUT(wVk=vk, dwFlags=0)) for vk in vks]
    inps += [INPUT(type=INPUT_KEYBOARD, ki=KEYBDINPUT(wVk=vk, dwFlags=KEYEVENTF_KEYUP)) for vk in reversed(vks)]
    sent = send_inputs(inps)
    return {"ok": sent == len(inps), "action": "hotkey", "keys": keys, "sent": sent}


def main():
    p = argparse.ArgumentParser(description="DPI-aware Windows Desktop CUA CLI")
    sub = p.add_subparsers(dest="cmd", required=True)

    p_win = sub.add_parser("windows", help="List visible top-level windows")
    p_win.add_argument("--title", default=None)

    sub.add_parser("active", help="Inspect foreground window and virtual screen")

    p_foc = sub.add_parser("focus", help="Bring a window to foreground")
    p_foc.add_argument("--title", default=None)
    p_foc.add_argument("--hwnd", type=int, default=None)
    p_foc.add_argument("--dry-run", action="store_true")

    p_ss = sub.add_parser("screenshot", help="Capture full screen or window PNG")
    p_ss.add_argument("--out", required=True)
    p_ss.add_argument("--title", default=None)
    p_ss.add_argument("--hwnd", type=int, default=None)

    p_uia = sub.add_parser("uia", help="Dump Windows UIAutomation tree for a window")
    p_uia.add_argument("--title", default=None)
    p_uia.add_argument("--hwnd", type=int, default=None)
    p_uia.add_argument("--depth", type=int, default=3)
    p_uia.add_argument("--max-nodes", type=int, default=150)

    for mcmd in ("move", "click", "double_click", "right_click"):
        pm = sub.add_parser(mcmd, help=f"Mouse {mcmd} at screen (x, y)")
        pm.add_argument("--x", type=int, required=True)
        pm.add_argument("--y", type=int, required=True)
        pm.add_argument("--dry-run", action="store_true")

    p_scr = sub.add_parser("scroll", help="Scroll mouse wheel at (x, y)")
    p_scr.add_argument("--x", type=int, required=True)
    p_scr.add_argument("--y", type=int, required=True)
    p_scr.add_argument("--delta", type=int, required=True, help="Notches (+up / -down)")
    p_scr.add_argument("--dry-run", action="store_true")

    p_typ = sub.add_parser("type", help="Type Unicode text via SendInput")
    p_typ.add_argument("--text", required=True)
    p_typ.add_argument("--dry-run", action="store_true")

    p_hk = sub.add_parser("hotkey", help="Press key combo, e.g. ctrl+s or alt+f4")
    p_hk.add_argument("--keys", required=True)
    p_hk.add_argument("--dry-run", action="store_true")

    args = p.parse_args()
    try:
        if args.cmd == "windows":
            res = cmd_windows(args)
        elif args.cmd == "active":
            res = cmd_active(args)
        elif args.cmd == "focus":
            res = cmd_focus(args)
        elif args.cmd == "screenshot":
            res = cmd_screenshot(args)
        elif args.cmd == "uia":
            res = cmd_uia(args)
        elif args.cmd in ("move", "click", "double_click", "right_click", "scroll"):
            res = cmd_mouse(args, args.cmd)
        elif args.cmd == "type":
            res = cmd_type(args)
        elif args.cmd == "hotkey":
            res = cmd_hotkey(args)
        else:
            res = {"ok": False, "error": f"Unknown command: {args.cmd}"}
    except Exception as exc:
        res = {"ok": False, "error": str(exc)}

    print(json.dumps(res, ensure_ascii=False))
    sys.exit(0 if res.get("ok") else 1)


if __name__ == "__main__":
    main()
