---
name: authorized-re
description: Authorized reverse engineering and format interoperability protocol for open-source, user-owned, or creator-permitted targets—covering 3D character/rig/animation binary formats, software structure & custom protocols, and Web/WebGL frontend architecture. Load only for legitimate authorized analysis.
---

# Authorized Reverse Engineering & Format Interoperability Protocol

## 0. Compliance Gate (Verify First)
Confirm the target is open-source, user-owned, or explicitly permitted by the creator for interoperability/modding/research. Never bypass DRM, encryption/anti-cheat protections, authentication, paywalls, or CAPTCHAs.

## 1. Domain Router (Load Matching Reference)
| Domain | Reference Guide | First Step |
| :--- | :--- | :--- |
| **3D Models, Rigs & Animations** | [3d-asset-and-anim-formats.md](./references/3d-asset-and-anim-formats.md) | `bin_probe.py header` + check endianness, vertex stride, bone hierarchy, quat order |
| **Software Structure & Protocols** | [software-and-protocol-re.md](./references/software-and-protocol-re.md) | `bin_probe.py header`/`entropy`/`strings` + declarative schema (`kaitai`/`construct`) |
| **Web Frontend & WebGL** | [web-and-webgl-analysis.md](./references/web-and-webgl-analysis.md) | Inspect open source / source maps / schema contracts / RenderDoc or Spector.js captures |

## 2. Scientific Format Recovery Workflow (`scripts/bin_probe.py`)
Always resolve `<skill_dir>` to the directory containing this `SKILL.md`:
1. **Fingerprint & Entropy**:
   `python "<skill_dir>/scripts/bin_probe.py" header "<file>"`
   `python "<skill_dir>/scripts/bin_probe.py" entropy "<file>" --chunk 4096`
   - Entropy `< 6.0` bits/byte: structured structs, uncompressed meshes, tables, or text.
   - Entropy `~7.5–8.0` bits/byte: compressed container (zlib/zstd/lz4/oodle) or packed/quantized streams—locate container headers before scanning floats.
2. **Anchor Landmarks**:
   `python "<skill_dir>/scripts/bin_probe.py" strings "<file>" --min-len 4 --limit 80`
   `python "<skill_dir>/scripts/bin_probe.py" scan-floats "<file>" --offset 0 --count 64`
   Look for chunk FourCC tags, bone names, material/texture names, counts, and byte offsets whose sum matches exact `file_size`.
3. **Declarative Schema & Hypothesis Testing**:
   Express recovered layouts cleanly using Python `struct`/`dataclasses`, `construct`, or Kaitai Struct (`.ksy`)—never tangle bit-parsing with importer business logic.
4. **Mandatory Invariant Verification**:
   - **Coverage**: `parsed_end_offset == file_size` (or every remaining byte accounted for as alignment padding).
   - **3D Geometry/Rig**: zero `NaN`/`Inf` positions, valid index bounds (`0 <= idx < num_verts`), unit-length normals/quaternions (`|q| ≈ 1.0`), bone weights summing to `1.0 ± 1e-3`, non-degenerate bounding box.
   - **Round-Trip / Cross-Sample Check**: Validate the parser on `>= 2` distinct samples (or re-serialize and diff) before claiming the format spec complete.
