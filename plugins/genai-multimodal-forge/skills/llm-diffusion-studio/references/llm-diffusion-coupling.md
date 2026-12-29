# LLM + Diffusion Production Orchestration, ComfyUI & VLM Critic Reference

Application-level engineering manual for `llm-diffusion-studio` (strictly deduplicated against `algo-architecture-lab/references/multimodal-diffusion-flow.md`—load that module when training/modifying Transfusion/MoT backbones, running Flow-GRPO ODE→SDE RLVR, or optimizing DiT TeaCache/STA/USP/SVDQuant kernels).

---

## 1. Application-Layer Coupling & Conditioning Selection
| Product Scenario | Recommended Pattern | Primary Controls & Guardrails |
| :--- | :--- | :--- |
| **Multi-Entity Layout / Zero-Bleed** | Scene Plan JSON -> Regional Prompting / Attention Couple + Depth/Pose ControlNet | Assign explicit `bbox_norm` masks per entity; eliminates "red hat on blue dog" swaps |
| **Character / Brand Identity Lock** | Frozen MLLM planner + IP-Adapter / PuLID / Flux Kontext / LoRA routing | Log LoRA SHA-256 + strength (`0.55–0.85`); verify ArcFace/DINOv2 cosine on held-out prompts |
| **Typography / UI / Product Packaging** | Text-capable Flow-DiT (Flux / Qwen-Image) + masked inpaint + OCR verifier | Enforce exact quoted strings in Scene Plan; run programmatic OCR exact-match gate |
| **High-Res Couture / Macro Detail** | Base `1K` generation -> tiled ControlNet-Tile / latent upscaler (`denoise 0.25–0.40`) | Enable VAE tiling/slicing for `>= 2K` to prevent VRAM OOM spikes; never double-CFG guidance-distilled checkpoints |

---

## 2. Structured Scene Plan Schema (LLM → Pipeline Contract)
Have the LLM emit schema-validated JSON (Pydantic v2 / Zod) before touching any sampler:
```json
{
  "global_prompt": "studio portrait, 85mm prime lens, crisp fabric weave...",
  "camera": { "lens_mm": 85, "angle": "three-quarter low", "dof": "shallow" },
  "lighting": { "key_dir": "top-left 45deg", "color_temp_k": 5600, "rim": "subtle cool" },
  "regions": [
    { "id": "subject", "bbox_norm": [0.25, 0.10, 0.75, 0.95], "prompt": "...", "control": ["openpose", "depth"] },
    { "id": "prop", "bbox_norm": [0.60, 0.55, 0.85, 0.85], "prompt": "..." }
  ],
  "invariants": ["5 fingers per visible hand", "exact sign text 'KATE'", "grounded contact shadow"]
}
```
Validate port types, normalized bbox bounds (`0 <= x1 < x2 <= 1`), LoRA existence, and estimated VRAM before submitting a graph to the GPU.

---

## 3. ComfyUI API Workflows & Custom Node Contracts
- **API-Format JSON Only**: Treat workflows as versioned **API-format JSON** templates with explicit parameter-injection helpers—never mutate fragile UI-layout coordinates by hand.
- **Classic vs V3 (`comfy_api.latest`) Nodes**: Probe `<ComfyUI>/comfy_api/` first (`doc-sniffer/references/dcc-and-comfyui.md`) before scaffolding nodes; never mix classic `NODE_CLASS_MAPPINGS` and V3 `io.ComfyNode` without matching target commit.
- **Tensor Layout & Dtype Invariants (P0 Bug Source)**:
  - ComfyUI `IMAGE` is channels-last **`(B, H, W, C)` `float32` in `[0.0, 1.0]`**; `MASK` is `(B, H, W)` in `[0.0, 1.0]`.
  - Diffusers / torchvision expect **`(B, C, H, W)`** (frequently `[-1.0, 1.0]`). Always assert shapes, channel order, and value range at node boundaries.
  - Verify 16-ch VAE `shift_factor` + `scaling_factor` (`z = (z_raw - shift) * scale`) and free temporary GPU tensors at stage boundaries (not inside tight step loops).
- **Deterministic Replay Manifest**: Save alongside every output artifact:
  `{ "workflow_sha256", "checkpoint_sha256", "loras": [...], "seed", "steps", "sampler", "scheduler", "shift", "guidance", "resolution", "peak_vram_gb", "latency_s" }`.

---

## 4. Closed-Loop VLM Critic & Targeted Inpaint Protocol
1. **Contact-Sheet Triage**: Pack candidate batch into one `2×2` PNG; inspect via `read_file` at `MediaResolution: "medium"` during iteration, reserving `"high"` strictly for final material/text/anatomy sign-off.
2. **Deterministic 5-Axis Rubric (`0–2` per axis, max `10`)**:
   - **Layout Adherence** (entity positions match `bbox_norm`)
   - **Anatomy / Geometry** (hands, limbs, symmetry, perspective)
   - **Lighting / Material Coherence** (consistent key direction, zero plastic washout)
   - **Text / Logo OCR Accuracy** (exact character match)
   - **Artifact-Free** (zero seams, floaters, haloing, or VAE deep-fry)
3. **Repair Routing**:
   - **Localized defect (`< 25%` area)**: Generate feathered mask around defect bbox -> cropped high-res Inpaint (`denoise = 0.45–0.70`, matching lighting/prompt context) -> feather-composite back.
   - **Global composition / pose failure**: Regenerate with stronger geometric conditioning (OpenPose/Depth/Layout mask)—do NOT blind-reroll seeds.
4. **Anti-Deep-Fry Cap**: Hard-cap automated critic-inpaint loops at **`<= 3` iterations** per image (repeated VAE encode/decode accumulates high-frequency chroma/texture loss).
5. **Statistical Regression Gate**: Benchmark pipeline changes on a locked **Seed × Prompt Grid** (`>= 4` seeds × stratified prompts covering GenEval/DPG spatial tests, OCR exact-match, and ArcFace/SigLIP cosine) and gate with `algo-architecture-lab/scripts/ablation_stats.py --paired`.
