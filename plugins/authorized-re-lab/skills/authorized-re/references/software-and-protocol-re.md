# Authorized Software Structure & Custom Protocol Analysis

Use this guide for open-source, self-owned, or creator-permitted binary format, ABI, savefile, and local protocol analysis.

## 1. Layered Static Analysis Methodology
1. **Container & Build Identification**: Check PE/ELF/Mach-O headers, architecture (x64/ARM64), compiler/runtime signature (MSVC/GCC/Clang/Rust/Go/.NET/PyInstaller), and exported symbols/RTTI/PDB/DWARF debug info if legally distributed.
2. **Data-First Recovery**: Locate string tables, enum tables, schema descriptors, version fields, and fixed magic headers before tracing functions.
3. **ABI & Struct Alignment**:
   - Account for natural alignment (`4`/`8` bytes) and compiler padding (`#pragma pack(1)` vs default C/C++ struct alignment).
   - Distinguish little-endian (`<`) vs big-endian (`>`) and variable-length integers (LEB128 / Varint / ZigZag).
4. **Declarative Spec Authoring**:
   - Write a human-readable Kaitai Struct (`.ksy`) or Python `construct`/`struct` specification so every field offset, conditional branch, and array count is self-documenting and unit-testable.

## 2. Custom Local Protocol & Serialization Recovery
- Identify framing: length-prefixed (`uint32` body size), delimiter-framed, TLV (`Type-Length-Value`), Protobuf wire types, MessagePack, CBOR, or FlatBuffers vtables.
- Verify checksums/CRCs (`CRC32`, `Adler32`, `xxHash`, `FNV-1a`) on sample frames to confirm exact payload boundaries.
- Produce a **clean-room documentation spec** (field table, state transitions, sample decode tests) decoupled from proprietary binaries.
