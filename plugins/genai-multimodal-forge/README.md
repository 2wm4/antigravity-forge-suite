# GenAI Multimodal, LLM+Diffusion & Agent Forge (`genai-multimodal-forge` v1.1.0)

生成式多模态与大模型应用垂直插件（默认 `disabled: true`，日常零常驻 Token；做图像生成编排、ComfyUI API/自定义节点、VLM 审稿重绘闭环或生产级 LLM Agent/RAG 评测时在 **Customizations / Plugins** 一键开启）。

## 包含内容（v1.1.0 — 与 `codex-gemini-forge` 严格分层去重）
- `skills/llm-diffusion-studio/SKILL.md` + `references/llm-diffusion-coupling.md`：专攻应用编排层的 LLM + 扩散/Flow-Matching 系统（Scene Plan JSON、Regional Prompting/ControlNet/IP-Adapter/LoRA 路由、ComfyUI API-JSON 与 `comfy_api` `(B,H,W,C)` 张量契约、复现清单与 `<= 3` 轮防过烤 VLM Critic 局部重绘闭环；底层 Transfusion/MoT 梯度平衡、Flow-GRPO ODE→SDE 与 DiT 内核加速交叉引用 `algo-architecture-lab/references/multimodal-diffusion-flow.md`）。
- `skills/llm-agent-rag-eval/SKILL.md` + `references/agent-rag-eval-rigor.md`：生产级 LLM Agent 工具契约、结构化混合检索 RAG（Dense + BM25 + RRF + Rerank + 引用与拒答）、`pass@k` vs `pass^k` 状态断言评测、人工校准 LLM-as-a-Judge（$\kappa \ge 0.70$），对接 `algo-architecture-lab/scripts/ablation_stats.py --paired` 门禁。
