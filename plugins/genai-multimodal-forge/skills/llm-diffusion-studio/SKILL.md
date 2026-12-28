---
name: llm-diffusion-studio
description: Engineering and research protocol for deeply integrating LLMs/VLMs with Diffusion and Flow-Matching image generation models (DiT, Flux, SD3.5, Qwen-Image, ComfyUI API & custom nodes, ControlNet/IP-Adapter/LoRA routing, and closed-loop VLM critic + targeted inpainting). Load when designing LLM-driven visual generation systems, ComfyUI pipelines, or multimodal diffusion architectures.
---

# LLM + Diffusion / Flow-Matching Visual Studio Protocol

Go beyond naive prompt rewriting: combine LLM reasoning/spatial planning with Diffusion/Flow-Matching precision and closed-loop VLM verification.

## 1. Ground the Stack First
- Run `doc-sniffer` (`references/dcc-and-comfyui.md` & `references/ml-research-and-genai.md`) to check installed PyTorch/CUDA/Diffusers/ComfyUI (`comfy_api`) versions and current SOTA unified/hybrid multimodal architectures (`sniff.js` on `arxiv`/`hf`).

## 2. Choose the Coupling Paradigm
Load [llm-diffusion-coupling.md](./references/llm-diffusion-coupling.md) for concrete schemas and implementation patterns across two layers:
1. **Architectural Coupling (Model/Research Level)**:
   - MLLM hidden-state / cross-attention conditioning into DiT / Flow-Matching backbones.
   - Regional / Layout-Grounded Attention (LLM predicts structured entity bboxes/masks + per-region attributes injected via attention masks or ControlNet/GLIGEN/InstanceDiffusion conditioning).
   - Dynamic Router: LLM selects optimal LoRA stack, ControlNet preprocessors (Depth/Canny/OpenPose/Normal), and IP-Adapter weights based on task constraints.
2. **Closed-Loop Agentic Visual Generation (System/ComfyUI Level)**:
   - **Step 1 — Scene & Layout Plan (LLM)**: Output deterministic JSON specifying subject, pose, camera lens/angle, lighting direction, normalized spatial bboxes, style tokens, and explicit visual invariants.
   - **Step 2 — Deterministic Generation**: Execute via ComfyUI API workflow JSON or PyTorch Diffusers with logged seed, sampler, scheduler, CFG/guidance, and VRAM profile (`bf16`/`fp8`/VAE tiling).
   - **Step 3 — Visual Critic (VLM via `read_file`)**: Inspect actual rendered output against the scene plan (anatomy/hands/eyes, spatial alignment, text rendering, lighting coherence, prompt faithfulness) and localize defects with bounding regions.
   - **Step 4 — Targeted Repair (Not Blind Re-Rolling)**: Fix localized defects via mask-based Inpaint / ControlNet-guided Img2Img / Upscale-Refine instead of blindly re-rolling seeds.

## 3. Quantitative & Reproducible Evaluation
- Always compare model/workflow changes on a fixed **Seed × Prompt Grid** (`>= 4` diverse seeds per prompt).
- Track alignment/quality metrics (VLM structured rubric score, CLIP/SigLIP/PickScore/ImageReward, OCR accuracy for text-in-image, identity cosine similarity for character consistency) alongside VRAM peak and wall-clock latency.
- Circuit breaker: if `>= 4` prompt/seed tweaks fail to resolve a structural spatial or anatomy error, STOP prompt-tweaking—add explicit geometric conditioning (Pose/Depth/Layout mask) or switch backbone/LoRA.
