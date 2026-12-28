#!/usr/bin/env python3
"""
bin_probe.py — Zero-dependency binary structure, magic, entropy, string & float-array probe
for authorized/open-source format analysis (3D assets, savefiles, protocols).
"""

import argparse
import json
import math
import os
import re
import struct
import sys

MAGIC_SIGNATURES = [
    (b"Kaydara FBX Binary  \x00", "FBX Binary"),
    (b"glTF", "glTF Binary (GLB)"),
    (b"PXR-USDC", "OpenUSD Crate (USDC)"),
    (b"#usda ", "OpenUSD ASCII (USDA)"),
    (b"DDS ", "DirectDraw Surface (DDS)"),
    (b"\x89PNG\r\n\x1a\n", "PNG Image"),
    (b"\xff\xd8\xff", "JPEG Image"),
    (b"PK\x03\x04", "ZIP Archive"),
    (b"\x28\xb5\x2f\xfd", "Zstandard (zstd)"),
    (b"\x04\x22\x4d\x18", "LZ4 Frame"),
    (b"\x1f\x8b\x08", "Gzip"),
    (b"\x78\x9c", "Zlib (default)"),
    (b"\x78\xda", "Zlib (best)"),
    (b"SQLite format 3\x00", "SQLite3 DB"),
    (b"MZ", "Windows PE/COFF"),
    (b"\x7fELF", "ELF Binary"),
    (b"\x00asm", "WebAssembly (WASM)"),
    (b"\xc1\x83\x2a\x9e", "Unreal Engine Package (.uasset/.umap)"),
    (b"UnityFS\x00", "UnityFS AssetBundle"),
]


def shannon_entropy(data):
    if not data:
        return 0.0
    counts = [0] * 256
    for b in data:
        counts[b] += 1
    n = float(len(data))
    ent = 0.0
    for c in counts:
        if c:
            p = c / n
            ent -= p * math.log2(p)
    return round(ent, 4)


def detect_magic(head):
    hits = []
    for sig, label in MAGIC_SIGNATURES:
        if head.startswith(sig):
            hits.append(label)
    return hits


def cmd_header(args):
    fp = os.path.abspath(args.file)
    size = os.path.getsize(fp)
    with open(fp, "rb") as f:
        head = f.read(min(size, args.bytes))
    u32_le = list(struct.unpack(f"<{len(head)//4}I", head[: (len(head) // 4) * 4]))[:16]
    u32_be = list(struct.unpack(f">{len(head)//4}I", head[: (len(head) // 4) * 4]))[:16]
    ascii_preview = "".join(chr(b) if 32 <= b <= 126 else "." for b in head[:64])
    return {
        "ok": True,
        "file": fp,
        "size_bytes": size,
        "magic_matches": detect_magic(head),
        "head_entropy": shannon_entropy(head),
        "hex_head_64": head[:64].hex(),
        "ascii_head_64": ascii_preview,
        "u32_le_first16": u32_le,
        "u32_be_first16": u32_be,
    }


def cmd_entropy(args):
    fp = os.path.abspath(args.file)
    size = os.path.getsize(fp)
    chunk_sz = max(256, int(args.chunk))
    chunks = []
    with open(fp, "rb") as f:
        off = 0
        while len(chunks) < args.max_chunks:
            buf = f.read(chunk_sz)
            if not buf:
                break
            e = shannon_entropy(buf)
            kind = "high(compressed/packed)" if e >= 7.3 else ("medium(binary)" if e >= 4.0 else "low(text/sparse/padding)")
            chunks.append({"offset": off, "len": len(buf), "entropy": e, "class": kind})
            off += len(buf)
    ent_vals = [c["entropy"] for c in chunks] or [0.0]
    return {
        "ok": True,
        "file": fp,
        "size_bytes": size,
        "chunk_size": chunk_sz,
        "chunks_sampled": len(chunks),
        "entropy_min": min(ent_vals),
        "entropy_max": max(ent_vals),
        "entropy_mean": round(sum(ent_vals) / len(ent_vals), 4),
        "chunks": chunks,
    }


def cmd_strings(args):
    fp = os.path.abspath(args.file)
    with open(fp, "rb") as f:
        data = f.read(args.max_read)
    pat = re.compile(rb"[\x20-\x7e]{" + str(max(2, args.min_len)).encode() + rb",}")
    found = []
    for m in pat.finditer(data):
        found.append({"offset": m.start(), "text": m.group(0).decode("ascii", errors="replace")[:160]})
        if len(found) >= args.limit:
            break
    return {"ok": True, "file": fp, "scanned_bytes": len(data), "count": len(found), "strings": found}


def cmd_scan_floats(args):
    fp = os.path.abspath(args.file)
    endian = ">" if args.big_endian else "<"
    n = max(1, min(1024, int(args.count)))
    with open(fp, "rb") as f:
        f.seek(args.offset)
        raw = f.read(n * 4)
    actual = len(raw) // 4
    vals = list(struct.unpack(f"{endian}{actual}f", raw[: actual * 4]))
    finite = [v for v in vals if math.isfinite(v) and abs(v) < 1e7]
    unit_like = [v for v in finite if -1.001 <= v <= 1.001]
    return {
        "ok": True,
        "file": fp,
        "offset": args.offset,
        "endian": "big" if args.big_endian else "little",
        "count": actual,
        "finite_reasonable_pct": round(100.0 * len(finite) / max(1, actual), 2),
        "unit_range_pct": round(100.0 * len(unit_like) / max(1, actual), 2),
        "values": [round(v, 6) if math.isfinite(v) else str(v) for v in vals],
    }


def cmd_struct_check(args):
    fp = os.path.abspath(args.file)
    st = struct.Struct(args.fmt)
    with open(fp, "rb") as f:
        f.seek(args.offset)
        raw = f.read(st.size * args.count)
    actual = len(raw) // st.size
    rows = []
    for i in range(actual):
        vals = st.unpack_from(raw, i * st.size)
        rows.append([round(v, 6) if isinstance(v, float) and math.isfinite(v) else (v.hex() if isinstance(v, (bytes, bytearray)) else v) for v in vals])
    return {
        "ok": True,
        "file": fp,
        "offset": args.offset,
        "format": args.fmt,
        "stride_bytes": st.size,
        "rows_read": actual,
        "rows": rows,
    }


def main():
    p = argparse.ArgumentParser(description="Zero-dependency binary format probe for authorized RE")
    sub = p.add_subparsers(dest="cmd", required=True)

    ph = sub.add_parser("header", help="Inspect file size, magic bytes, hex/ASCII head, and first uint32s")
    ph.add_argument("file")
    ph.add_argument("--bytes", type=int, default=256)

    pe = sub.add_parser("entropy", help="Compute chunked Shannon entropy profile")
    pe.add_argument("file")
    pe.add_argument("--chunk", type=int, default=4096)
    pe.add_argument("--max-chunks", type=int, default=64)

    ps = sub.add_parser("strings", help="Extract printable ASCII strings with byte offsets")
    ps.add_argument("file")
    ps.add_argument("--min-len", type=int, default=4)
    ps.add_argument("--limit", type=int, default=80)
    ps.add_argument("--max-read", type=int, default=2 * 1024 * 1024)

    pf = sub.add_parser("scan-floats", help="Inspect float32 sequence at an offset")
    pf.add_argument("file")
    pf.add_argument("--offset", type=int, default=0)
    pf.add_argument("--count", type=int, default=32)
    pf.add_argument("--big-endian", action="store_true")

    pc = sub.add_parser("struct-check", help="Validate a Python struct format hypothesis across N records")
    pc.add_argument("file")
    pc.add_argument("--fmt", required=True, help="Python struct format, e.g. '<3f3f2f'")
    pc.add_argument("--offset", type=int, default=0)
    pc.add_argument("--count", type=int, default=8)

    args = p.parse_args()
    try:
        fn = {
            "header": cmd_header,
            "entropy": cmd_entropy,
            "strings": cmd_strings,
            "scan-floats": cmd_scan_floats,
            "struct-check": cmd_struct_check,
        }[args.cmd]
        res = fn(args)
    except Exception as exc:
        res = {"ok": False, "error": str(exc)}

    print(json.dumps(res, ensure_ascii=False))
    sys.exit(0 if res.get("ok") else 1)


if __name__ == "__main__":
    main()
