# LLM + Diffusion / Flow-Matching Deep Coupling Reference

## 1. Structured Scene Plan Schema (LLM -> Diffusion Bridge)
Have the LLM emit structured JSON before touching any sampler:
```json
{
  "global_prompt": "studio photograph, ...",
  "camera": { "lens_mm": 85, "angle": "three-quarter low", "dof": "shallow" },
  "lighting": { "key_dir": "top-left 45deg", "color_temp_k": 5600, "rim": "subtle cool" },
  "regions": [
    { "id": "subject", "bbox_norm": [0.25, 0.10, 0.75, 0.95], "prompt": "...", "control": ["openpose", "depth"] },
    { "id": "prop", "bbox_norm": [0.60, 0.55, 0.85, 0.85], "prompt": "..." }
  ],
  "invariants": ["5 fingers per visible hand", "exact logo text 'KATE'", "no floating shadows"]
}
```

## 2. ComfyUI Production & Custom Node Discipline
- Treat ComfyUI graphs as versioned **API-format JSON** templates with explicit parameter injection points (never hand-edit brittle UI node coordinates).
- Custom nodes (`comfy_api` / PyTorch):
  - Validate tensor shapes `(B, H, W, C)` in `[0.0, 1.0]` float32 for ComfyUI `IMAGE` and `(B, H, W)` for `MASK` (note ComfyUI is channels-last `BHWC`, whereas Diffusers/torchvision are `BCHW`!).
  - Explicitly move temporary tensors off GPU and call `torch.cuda.empty_cache()` only at stage boundaries to avoid VRAM fragmentation without stalling streams.
- Support deterministic replay: persist workflow JSON + model hashes + LoRA strengths + seed + sampler alongside every generated artifact.

## 3. VLM Critic & Defect-Localization Loop
- Score every generated candidate on a deterministic rubric (`0–2` per criterion): **Layout Adherence**, **Anatomy/Geometry**, **Lighting/Material Realism**, **Text/Detail Accuracy**, **Artifact-Free**.
- If a defect is localized (`< 25%` image area), generate a feathered mask around the defect bbox and run masked Inpaint at `denoise = 0.45–0.70` with cropped high-res context; only regenerate globally if composition/pose itself failed.
- Cap automated critic-repair loops to `<= 3` iterations per image to prevent quality degradation ("deep-frying") and wasted GPU budget.
