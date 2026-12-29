---
name: llm-diffusion-studio
description: Engineering and research protocol for deeply integrating LLMs/VLMs with Diffusion and Flow-Matching image generation models (DiT, Flux, SD3.5, Qwen-Image, ComfyUI API & custom nodes, ControlNet/IP-Adapter/LoRA routing, and closed-loop VLM critic + targeted inpainting). Load when designing LLM-driven visual generation systems, ComfyUI pipelines, or multimodal diffusion architectures.
---

# LLM + Diffusion / Flow-Matching Visual Studio Protocol

Go beyond naive prompt rewriting: pair MLLM spatial/semantic planning with versioned ComfyUI/Diffusers pipelines, explicit geometric conditioning, and closed-loop VLM critic + targeted repair.

## 1. Ground the Stack & Boundaries First
- Run `doc-sniffer` (`references/dcc-and-comfyui.md` & `references/ml-research-and-genai.md`) to check installed PyTorch/CUDA/Diffusers/ComfyUI (`comfy_api`) versions before building.
- **Boundary**: For underlying unified-backbone math (Transfusion/MoT grad-balancing, Rectified Flow ODE→SDE **Flow-GRPO**, TeaCache/STA/USP/SVDQuant kernel speedups), load `algo-architecture-lab/references/multimodal-diffusion-flow.md`. Load [llm-diffusion-coupling.md](./references/llm-diffusion-coupling.md) here for **application-level orchestration**: Scene Plan JSON, Regional/ControlNet/LoRA routing, ComfyUI API/custom-node tensor contracts, and VLM critic-inpaint loops.

## 2. Production Closed-Loop Orchestration
1. **Plan (LLM)**: Emit deterministic **Scene Plan JSON** (camera, lighting, normalized entity bboxes, control locks, visual invariants) before invoking any sampler.
2. **Route & Generate (ComfyUI / Diffusers)**:
   - Use versioned **API-format ComfyUI JSON** templates or Diffusers Flow-Matching pipelines with explicit parameter injection (never fragile UI coordinates).
   - Prevent >2-entity attribute bleeding via **Regional Prompting / Masked Cross-Attention** or explicit **OpenPose / Depth / Canny ControlNet + IP-Adapter** locks.
   - Verify checkpoint contracts: `shift_factor` + `scaling_factor` on 16-ch VAEs, resolution-shifted timesteps, and `1× NFE` embedded guidance vs `2× NFE` CFG (see `algo-architecture-lab/references/multimodal-diffusion-flow.md`).
3. **Critique (VLM via `read_file`)**: Inspect candidates in `2×2` contact sheets (`medium` during iteration; `high` for final material/OCR sign-off) on a fixed 5-axis `0–2` rubric, localizing defects `< 25%` area by bbox.
4. **Targeted Repair (`<= 3` Loops)**: Fix localized defects via feathered-mask Inpaint (`denoise 0.45–0.70`) instead of blind seed re-rolling; cap loops at `<= 3` to prevent VAE deep-fry degradation.

## 3. Quantitative Evaluation & Circuit Breaker
- Evaluate every change on a fixed **Seed × Prompt Grid** (`>= 4` seeds/prompt); track VLM rubric, GenEval/DPG-Bench/SigLIP, OCR exact-match, ArcFace/ID cosine, peak VRAM, and latency—gate with `algo-architecture-lab/scripts/ablation_stats.py --paired`.
- **4-Iteration Hard Stop**: If `>= 4` prompt/seed tweaks fail to fix a spatial or anatomy defect, STOP prompt-tweaking—add explicit geometric conditioning (Pose/Depth/Layout mask) or switch backbone/LoRA.
