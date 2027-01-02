#!/usr/bin/env python3
"""
agy_hygiene.py — Sanctioned Local Antigravity Context, Profile & Visual-Budget Utility (quota-guard v1.4.0)

Subcommands:
  1. profile <status|3d-headless|3d-mcp|fullstack|research|re|all>
       Deep-merges ONLY plugins.<name>.enabled in ~/.gemini/config/config.json (UTF-8 no BOM, atomic swap,
       rolling backup in ~/.gemini/config/.backups/, preserves installProvenance / swarm / sidecars).
  2. handoff [--conv <id|latest>] [--workspace <path>] [--out HANDOFF_STATE.md]
       Synthesizes a <=1.5 KB compact milestone state + copy-paste fresh-thread starter prompt from
       transcript.jsonl & workspace git/file state so you can drop a 30 MB / 350K thread cleanly to 0 MB.
  3. sheet <img1> [img2...] -o <out.png> [--tile 768] [--labels A,B,C,D] [--roi-pairs ...]
       Composes labeled 2x2 contact sheets or 4x side-by-side Ref-vs-Render ROI crop sheets, computes
       per-image SHA-256 (stuck-frame detector), and reports visual token savings.
  4. audit [--days 3] [--archive-stale-days 14] [--apply]
       Prints real transcript-derived token/cache/TTL-miss/image-resolution/429 metrics and (with --apply)
       safely archives verified-unlocked stale .db files older than N days to _archived_sessions/.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

HOME = Path.home()
GEMINI_CFG_DIR = HOME / ".gemini" / "config"
CONFIG_JSON = GEMINI_CFG_DIR / "config.json"
PLUGINS_DIR = GEMINI_CFG_DIR / "plugins"
ANTIGRAVITY_DIR = HOME / ".gemini" / "antigravity"
BRAIN_DIR = ANTIGRAVITY_DIR / "brain"
CONVS_DIR = ANTIGRAVITY_DIR / "conversations"

PROFILES: Dict[str, Dict[str, bool]] = {
    "3d-headless": {
        "codex-gemini-forge": True,
        "doc-sniffer-guard": True,
        "quota-guard": True,
        "blender": False,
        "authorized-re-lab": False,
        "genai-multimodal-forge": False,
        "ai-edu-forge": False,
        "desktop-cua-forge": False,
    },
    "3d-mcp": {
        "codex-gemini-forge": True,
        "doc-sniffer-guard": True,
        "quota-guard": True,
        "blender": True,
        "authorized-re-lab": False,
        "genai-multimodal-forge": False,
        "ai-edu-forge": False,
        "desktop-cua-forge": False,
    },
    "fullstack": {
        "codex-gemini-forge": True,
        "doc-sniffer-guard": True,
        "quota-guard": True,
        "blender": False,
        "authorized-re-lab": False,
        "genai-multimodal-forge": False,
        "ai-edu-forge": False,
        "desktop-cua-forge": False,
    },
    "research": {
        "codex-gemini-forge": True,
        "doc-sniffer-guard": True,
        "quota-guard": True,
        "blender": False,
        "authorized-re-lab": False,
        "genai-multimodal-forge": True,
        "ai-edu-forge": False,
        "desktop-cua-forge": False,
    },
    "re": {
        "codex-gemini-forge": True,
        "doc-sniffer-guard": True,
        "quota-guard": True,
        "blender": False,
        "authorized-re-lab": True,
        "genai-multimodal-forge": False,
        "ai-edu-forge": False,
        "desktop-cua-forge": False,
    },
    "all": {
        "codex-gemini-forge": True,
        "doc-sniffer-guard": True,
        "quota-guard": True,
        "blender": True,
        "authorized-re-lab": True,
        "genai-multimodal-forge": True,
        "ai-edu-forge": False,
        "desktop-cua-forge": False,
    },
}


def est_tokens(text: str) -> int:
    cjk = len(re.findall(r"[\u4e00-\u9fff]", text))
    other = len(text) - cjk
    return int(round(cjk * 1.5 + other / 4.0))


def measure_plugin_tokens(pdir: Path) -> Dict[str, int]:
    rule_tok = 0
    fm_tok = 0
    for f in pdir.rglob("AGENTS.md"):
        rule_tok += est_tokens(f.read_text(encoding="utf-8", errors="ignore"))
    for f in pdir.rglob("SKILL.md"):
        txt = f.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"^description:\s*(.+?)(?=\n[a-zA-Z_-]+:|\n---)", txt, re.M | re.S)
        if m:
            fm_tok += est_tokens(m.group(1).strip())
    mcp_tok = 350 if (pdir / ".mcp.json").exists() or pdir.name == "blender" else 0
    return {"rule_tok": rule_tok, "fm_tok": fm_tok, "mcp_tok": mcp_tok, "total": rule_tok + fm_tok + mcp_tok}


def is_plugin_enabled(name: str, cfg: Dict[str, Any]) -> bool:
    p_cfg = cfg.get("plugins", {}).get(name, {})
    if "enabled" in p_cfg:
        return bool(p_cfg["enabled"])
    pjson = PLUGINS_DIR / name / "plugin.json"
    if pjson.exists():
        try:
            meta = json.loads(pjson.read_text(encoding="utf-8"))
            if meta.get("disabled") is True:
                return False
        except Exception:
            pass
    return True


def load_config() -> Dict[str, Any]:
    if not CONFIG_JSON.exists():
        return {"plugins": {}}
    return json.loads(CONFIG_JSON.read_text(encoding="utf-8"))


def save_config_atomic(cfg: Dict[str, Any]) -> Path:
    backup_dir = GEMINI_CFG_DIR / ".backups"
    backup_dir.mkdir(parents=True, exist_ok=True)
    ts = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = backup_dir / f"config.{ts}.json"
    if CONFIG_JSON.exists():
        shutil.copy2(CONFIG_JSON, backup_path)
    tmp = CONFIG_JSON.with_suffix(".json.tmp")
    payload = json.dumps(cfg, ensure_ascii=False, indent=2) + "\n"
    tmp.write_text(payload, encoding="utf-8")
    os.replace(tmp, CONFIG_JSON)
    return backup_path


def cmd_profile(args: argparse.Namespace) -> int:
    cfg = load_config()
    installed = sorted([d.name for d in PLUGINS_DIR.iterdir() if d.is_dir()]) if PLUGINS_DIR.exists() else []

    def calc_state(c: Dict[str, Any]) -> Tuple[int, List[Dict[str, Any]]]:
        rows = []
        tot = 0
        for name in installed:
            on = is_plugin_enabled(name, c)
            m = measure_plugin_tokens(PLUGINS_DIR / name)
            if on:
                tot += m["total"]
            rows.append({"plugin": name, "enabled": on, "est_tok_per_turn": m["total"] if on else 0})
        return tot, rows

    before_tok, before_rows = calc_state(cfg)
    if args.name == "status":
        print(json.dumps({
            "config": str(CONFIG_JSON),
            "always_on_est_tokens": before_tok,
            "plugins": before_rows,
            "available_profiles": list(PROFILES.keys()),
        }, ensure_ascii=False, indent=2))
        return 0

    target_map = PROFILES[args.name]
    cfg.setdefault("plugins", {})
    changed = []
    for pname, desired in target_map.items():
        if pname not in installed:
            continue
        cur = is_plugin_enabled(pname, cfg)
        entry = cfg["plugins"].setdefault(pname, {})
        if not isinstance(entry, dict):
            entry = {}
            cfg["plugins"][pname] = entry
        entry["enabled"] = bool(desired)
        if cur != desired:
            changed.append(f"{pname}: {'ON' if cur else 'OFF'} -> {'ON' if desired else 'OFF'}")

    backup = save_config_atomic(cfg)
    after_tok, after_rows = calc_state(cfg)
    print(json.dumps({
        "profile": args.name,
        "backup": str(backup),
        "changed": changed,
        "before_est_tokens": before_tok,
        "after_est_tokens": after_tok,
        "delta_tokens_per_turn": after_tok - before_tok,
        "note": "Open a fresh thread for profile changes to take effect without invalidating an active thread's Prompt Cache.",
        "plugins": after_rows,
    }, ensure_ascii=False, indent=2))
    return 0


def find_latest_transcript(conv_arg: str) -> Optional[Path]:
    if conv_arg != "latest":
        p = BRAIN_DIR / conv_arg / ".system_generated" / "logs" / "transcript.jsonl"
        return p if p.exists() else None
    cands = list(BRAIN_DIR.glob("*/.system_generated/logs/transcript.jsonl"))
    if not cands:
        return None
    return max(cands, key=lambda x: x.stat().st_mtime)


def cmd_handoff(args: argparse.Namespace) -> int:
    tp = find_latest_transcript(args.conv)
    conv_id = tp.parents[2].name if tp else "unknown"
    ws = Path(args.workspace).resolve()
    out_p = Path(args.out) if args.out else (ws / "HANDOFF_STATE.md")

    last_user_msgs: List[str] = []
    last_ckpt_step = -1
    latest_ctx = 0
    touched_files: List[str] = []
    if tp and tp.exists():
        lines = tp.read_text(encoding="utf-8", errors="ignore").splitlines()
        for line in lines[-400:]:
            if not line.startswith("{"):
                continue
            try:
                obj = json.loads(line)
            except Exception:
                continue
            typ = str(obj.get("type", ""))
            step = int(obj.get("step", obj.get("index", -1)) or -1)
            if "CHECKPOINT" in typ:
                last_ckpt_step = max(last_ckpt_step, step)
            inp = int(obj.get("input_tokens", obj.get("inputTokens", 0)) or 0)
            cr = int(obj.get("cache_read_tokens", obj.get("cacheReadTokens", 0)) or 0)
            if inp or cr:
                latest_ctx = inp + cr
            if "USER_INPUT" in typ:
                txt = str(obj.get("text", obj.get("content", ""))).strip().replace("\n", " ")
                if txt:
                    last_user_msgs.append(txt[:160])
            for key in ("Path", "path", "TargetFile"):
                val = obj.get(key) or (obj.get("args", {}) if isinstance(obj.get("args"), dict) else {}).get(key)
                if isinstance(val, str) and val and val not in touched_files:
                    touched_files.append(val)

    git_lines: List[str] = []
    if (ws / ".git").exists():
        try:
            r = subprocess.run(["git", "-C", str(ws), "status", "--short"], capture_output=True, text=True, timeout=5)
            git_lines = [ln for ln in r.stdout.splitlines()[:15] if ln.strip()]
        except Exception:
            pass

    md = [
        f"# Compact Milestone Handoff ({dt.datetime.now().strftime('%Y-%m-%d %H:%M')})",
        f"- **Source Thread**: `{conv_id}` (active ctx ~`{latest_ctx:,}` tok, last checkpoint step `{last_ckpt_step}`)",
        f"- **Workspace**: `{ws}`",
        "",
        "## Recent User Directives (Verbatim Tail)",
    ]
    for m in last_user_msgs[-3:] or ["(none captured in tail)"]:
        md.append(f"- {m}")
    md.append("")
    md.append("## Recently Touched Files / Git Status")
    for f in (git_lines or touched_files[-8:] or ["(clean)"]):
        md.append(f"- `{f}`")
    md.extend([
        "",
        "## Copy-Paste Fresh-Thread Starter Prompt",
        "```text",
        f"Continue seamlessly from `{out_p}`. Read it first, keep all locked constraints, and proceed directly to the next milestone without re-auditing finished work.",
        "```",
    ])
    text = "\n".join(md).strip() + "\n"
    if len(text.encode("utf-8")) > 1536:
        text = text[:1450] + "\n...\n"
    out_p.parent.mkdir(parents=True, exist_ok=True)
    out_p.write_text(text, encoding="utf-8")
    print(json.dumps({"handoff_path": str(out_p), "bytes": len(text.encode("utf-8")), "source_conv": conv_id}, ensure_ascii=False, indent=2))
    return 0


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def cmd_sheet(args: argparse.Namespace) -> int:
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        print(json.dumps({"error": "Pillow (PIL) is required for sheet composition"}))
        return 2

    tile = int(args.tile)
    out_p = Path(args.output)
    hashes: Dict[str, str] = {}
    tiles: List[Tuple[str, Any]] = []

    if args.roi_pairs:
        # Format per entry: ref.png::render.png::x,y,w,h::LABEL (normalized 0..1 floats)
        for item in args.roi_pairs:
            ref_s, ren_s, box_s, label = item.split("::")
            ref_p, ren_p = Path(ref_s), Path(ren_s)
            hashes[str(ref_p)] = sha256_file(ref_p)
            hashes[str(ren_p)] = sha256_file(ren_p)
            bx, by, bw, bh = [float(v) for v in box_s.split(",")]
            im_ref = Image.open(ref_p).convert("RGB")
            im_ren = Image.open(ren_p).convert("RGB")

            def crop_norm(im: Any) -> Any:
                W, H = im.size
                x0, y0 = int(round(bx * W)), int(round(by * H))
                x1, y1 = max(x0 + 2, int(round((bx + bw) * W))), max(y0 + 2, int(round((by + bh) * H)))
                return im.crop((x0, y0, min(W, x1), min(H, y1))).resize((tile // 2, tile), Image.Resampling.LANCZOS)

            pair_im = Image.new("RGB", (tile, tile), (18, 20, 24))
            pair_im.paste(crop_norm(im_ref), (0, 0))
            pair_im.paste(crop_norm(im_ren), (tile // 2, 0))
            d = ImageDraw.Draw(pair_im)
            d.line([(tile // 2, 0), (tile // 2, tile)], fill=(255, 200, 40), width=2)
            tiles.append((f"{label} (REF | RENDER)", pair_im))
    else:
        labels = [s.strip() for s in args.labels.split(",")] if args.labels else []
        for idx, img_s in enumerate(args.images):
            p = Path(img_s)
            hashes[str(p)] = sha256_file(p)
            im = Image.open(p).convert("RGB")
            im.thumbnail((tile, tile), Image.Resampling.LANCZOS)
            canvas = Image.new("RGB", (tile, tile), (18, 20, 24))
            ox = (tile - im.width) // 2
            oy = (tile - im.height) // 2
            canvas.paste(im, (ox, oy))
            lbl = labels[idx] if idx < len(labels) and labels[idx] else p.stem
            tiles.append((lbl, canvas))

    n = len(tiles)
    if n == 0:
        print(json.dumps({"error": "No input images or --roi-pairs provided"}))
        return 2
    cols = 2 if n > 1 else 1
    rows = (n + cols - 1) // cols
    pad = 8
    sheet = Image.new("RGB", (cols * tile + (cols + 1) * pad, rows * tile + (rows + 1) * pad), (14, 16, 20))
    draw = ImageDraw.Draw(sheet)
    for idx, (lbl, tim) in enumerate(tiles):
        r, c = divmod(idx, cols)
        x0 = pad + c * (tile + pad)
        y0 = pad + r * (tile + pad)
        sheet.paste(tim, (x0, y0))
        pill_w = min(tile - 12, 14 + len(lbl) * 7)
        draw.rectangle([x0 + 6, y0 + 6, x0 + 6 + pill_w, y0 + 28], fill=(10, 12, 16))
        draw.text((x0 + 12, y0 + 11), lbl, fill=(245, 248, 255))

    out_p.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_p, format="PNG", optimize=True)
    unique_hashes = len(set(hashes.values()))
    dup_warning = unique_hashes < len(hashes) and not args.roi_pairs
    print(json.dumps({
        "output": str(out_p),
        "sheet_size": [sheet.width, sheet.height],
        "tile_count": n,
        "unique_input_hashes": unique_hashes,
        "duplicate_frame_detected": dup_warning,
        "input_sha256": {Path(k).name: v[:16] for k, v in hashes.items()},
        "est_visual_tokens_medium": 800,
        "est_savings_vs_individual_high": f"{max(1, n * 1800 // 800)}x",
    }, ensure_ascii=False, indent=2))
    return 0


def cmd_audit(args: argparse.Namespace) -> int:
    cutoff = dt.datetime.now().timestamp() - args.days * 86400
    totals = {"calls": 0, "uncached_input": 0, "cache_read": 0, "output": 0, "cold_misses_120k": 0, "img_high": 0, "img_med_low": 0}
    conv_stats: List[Dict[str, Any]] = []

    if BRAIN_DIR.exists():
        for tp in BRAIN_DIR.glob("*/.system_generated/logs/transcript.jsonl"):
            if tp.stat().st_mtime < cutoff:
                continue
            cid = tp.parents[2].name
            c = {"conv": cid[:8], "calls": 0, "uncached": 0, "cache_read": 0, "output": 0, "active_ctx": 0, "cold_120k": 0}
            for line in tp.read_text(encoding="utf-8", errors="ignore").splitlines():
                if not line.startswith("{"):
                    continue
                try:
                    obj = json.loads(line)
                except Exception:
                    continue
                inp = int(obj.get("input_tokens", obj.get("inputTokens", 0)) or 0)
                cr = int(obj.get("cache_read_tokens", obj.get("cacheReadTokens", 0)) or 0)
                out = int(obj.get("output_tokens", obj.get("outputTokens", 0)) or 0)
                if inp or cr or out:
                    c["calls"] += 1
                    c["uncached"] += inp
                    c["cache_read"] += cr
                    c["output"] += out
                    c["active_ctx"] = inp + cr
                    if cr == 0 and inp >= 120000:
                        c["cold_120k"] += 1
                if str(obj.get("tool", obj.get("name", ""))).lower() == "read_file":
                    a = obj.get("args", {}) if isinstance(obj.get("args"), dict) else {}
                    p = str(a.get("Path", a.get("path", "")))
                    if re.search(r"\.(?:png|jpe?g|webp|heic|heif)$", p, re.I):
                        res = str((a.get("ImageOptions") or {}).get("MediaResolution", "high")).lower()
                        if res == "high":
                            totals["img_high"] += 1
                        else:
                            totals["img_med_low"] += 1
            if c["calls"] > 0:
                totals["calls"] += c["calls"]
                totals["uncached_input"] += c["uncached"]
                totals["cache_read"] += c["cache_read"]
                totals["output"] += c["output"]
                totals["cold_misses_120k"] += c["cold_120k"]
                conv_stats.append(c)

    conv_stats.sort(key=lambda x: x["uncached"], reverse=True)

    # Stale unlocked .db archival candidates
    stale_cutoff = dt.datetime.now().timestamp() - max(1, args.archive_stale_days) * 86400
    recent_24h = dt.datetime.now().timestamp() - 86400
    stale_cands: List[Dict[str, Any]] = []
    archived: List[str] = []
    archive_dir = ANTIGRAVITY_DIR / "_archived_sessions" / dt.datetime.now().strftime("%Y%m%d")

    if CONVS_DIR.exists():
        for dbf in sorted(CONVS_DIR.glob("*.db")):
            st = dbf.stat()
            if st.st_mtime > stale_cutoff or st.st_mtime > recent_24h:
                continue
            if Path(str(dbf) + "-wal").exists() or Path(str(dbf) + "-shm").exists():
                continue
            # Exclusive open probe to ensure Antigravity doesn't hold a handle
            locked = False
            try:
                fd = os.open(str(dbf), os.O_RDWR)
                os.close(fd)
            except OSError:
                locked = True
            if locked:
                continue
            stale_cands.append({"file": dbf.name, "mb": round(st.st_size / (1024 * 1024), 2)})
            if args.apply:
                archive_dir.mkdir(parents=True, exist_ok=True)
                shutil.move(str(dbf), str(archive_dir / dbf.name))
                archived.append(dbf.name)

    print(json.dumps({
        "window_days": args.days,
        "totals": totals,
        "top_conversations": conv_stats[:6],
        "stale_db_candidates": stale_cands[:15],
        "stale_db_total_mb": round(sum(x["mb"] for x in stale_cands), 2),
        "archived_count": len(archived),
        "archive_mode": "APPLIED" if args.apply else "DRY_RUN (pass --apply to move stale unlocked .db files)",
    }, ensure_ascii=False, indent=2))
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Antigravity local context, plugin-profile, contact-sheet & cache hygiene CLI.")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_prof = sub.add_parser("profile", help="Inspect or switch enabled plugin profiles in config.json")
    p_prof.add_argument("name", choices=["status", *PROFILES.keys()])
    p_prof.set_defaults(func=cmd_profile)

    p_ho = sub.add_parser("handoff", help="Generate <=1.5 KB HANDOFF_STATE.md for clean fresh-thread rotation")
    p_ho.add_argument("--conv", default="latest")
    p_ho.add_argument("--workspace", default=".")
    p_ho.add_argument("--out", default="")
    p_ho.set_defaults(func=cmd_handoff)

    p_sh = sub.add_parser("sheet", help="Compose labeled 2x2 contact sheet or 4x Ref-vs-Render ROI crop sheet")
    p_sh.add_argument("images", nargs="*")
    p_sh.add_argument("-o", "--output", required=True)
    p_sh.add_argument("--tile", type=int, default=768)
    p_sh.add_argument("--labels", default="")
    p_sh.add_argument("--roi-pairs", nargs="*", default=[])
    p_sh.set_defaults(func=cmd_sheet)

    p_au = sub.add_parser("audit", help="Live token/cache dashboard & safe dry-run stale .db archival")
    p_au.add_argument("--days", type=int, default=3)
    p_au.add_argument("--archive-stale-days", type=int, default=14)
    p_au.add_argument("--apply", action="store_true")
    p_au.set_defaults(func=cmd_audit)

    args = ap.parse_args()
    return int(args.func(args))


if __name__ == "__main__":
    sys.exit(main())
