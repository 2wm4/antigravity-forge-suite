# 3D Character, Rig & Animation Binary Format Analysis

Use this guide when building lossless importers/converters for open-source or creator-permitted 3D model, skeleton, morph, and animation formats.

## 1. Vertex & Index Buffer Anatomy
- **Interleaved vs Planar Streams**: Check stride (common strides: `12, 24, 32, 36, 40, 48, 64` bytes).
- **Packed Attributes**:
  - Positions: `float32x3`, or `uint16x3` normalized inside an explicit AABB `[min, max]`.
  - Normals/Tangents: `float32x3/4`, `int8x4 SNORM`, `10_10_10_2`, or **octahedral 2×int16 encoding** (`w` stores tangent sign `±1`).
  - UVs: `float32x2` or IEEE `float16x2` (watch for DirectX `V_top=0` vs OpenGL/Blender `V_bottom=0` flip: `v' = 1.0 - v`).
  - Skinning: `uint8x4` or `uint16x4` bone indices paired with `uint8x4 UNORM` (`/ 255.0`), `uint16x4 UNORM` (`/ 65535.0`), or `float32x4` weights. Verify `sum(weights) ≈ 1.0`.
- **Index Buffers**: `uint16` (if `vertex_count <= 65535`) vs `uint32`; check triangle list vs triangle strip (restart index `0xFFFF`/`0xFFFFFFFF`).

## 2. Skeleton, Bind Pose & Coordinate System Alignment
- **Hierarchy**: Array of bones with `parent_index` (`-1` or `0xFFFF` for root), local TRS (`translation`, `rotation_quat`, `scale`), and/or `4x4` **Inverse Bind Matrix (IBM)**.
- **Matrix Majorness Check**: Inspect translation column (`[12, 13, 14]` row-major vs `[3, 7, 11]` column-major) and verify `det(R) ≈ +1` (proper rotation, no unintended negative-scale mirror).
- **Coordinate Conversion Matrix ($S$)**:
  - Converting from Engine A (e.g. Left-Handed Y-up, meters) to Blender (Right-Handed Z-up, meters) or UE5 (Left-Handed Z-up, cm):
    - Apply similarity transform $M_{\text{dst}} = S \, M_{\text{src}} \, S^{-1}$ consistently to BOTH bind matrices AND animation transforms—never negate individual Euler angles ad hoc!
  - Check triangle winding order: handedness-flipping transforms reverse face winding (`(i0, i1, i2) -> (i0, i2, i1)`).

## 3. Animation Tracks & Morph/Blendshape Decoding
- **Quaternion Packing**:
  - Raw `float32x4`: test `XYZW` vs `WXYZ` by checking which component stays near `±1.0` on rest-pose bones!
  - **Smallest-Three (48-bit / 32-bit)**: 2 bits encode omitted largest component index `k ∈ {0,1,2,3}`, remaining 3 signed components scaled into `[-1/√2, +1/√2]`, reconstruct `q[k] = sqrt(max(0, 1 - sum(other^2)))`.
- **Track Compression**: Constant track vs linear keyframes vs Hermite/Catmull-Rom splines; check `additive` vs `override` track flags and Root Motion extraction bone.
- **Blendshapes / ARKit Morphs**: Sparse index + `delta_pos` (`float16x3`/`float32x3`) + optional `delta_normal`. Verify non-zero delta magnitudes and zero `NaN`.

## 4. Verification Before Delivery
1. Import into Blender / target engine and check T-pose / A-pose symmetry, rest-pose bone roll, and zero collapsed faces.
2. Play `>= 3` distinct animation frames (start, mid, extreme bend) and verify joint continuity (no quaternion double-cover flip `-q` popping: enforce `dot(q_{t-1}, q_t) >= 0`!).
