# GenAI Multimodal, LLM+Diffusion & Agent Forge (`genai-multimodal-forge`)

生成式多模态与大模型应用垂直插件（默认 `disabled: true`，日常零常驻 Token；做图像生成管线、ComfyUI 自定义节点、LLM+扩散模型融合或 LLM Agent/RAG 应用时在 **Customizations / Plugins** 一键开启）。

## 包含内容
- `skills/llm-diffusion-studio/SKILL.md` + `references/llm-diffusion-coupling.md`：LLM 与扩散/Flow-Matching 模型深度耦合（架构层条件注入与区域注意力 + 代理闭环层「LLM 布局规划 → ComfyUI/Diffusers 执行 → VLM 瑕疵定位 → 定向重绘」）与 PyTorch/VRAM/LoRA 评测规范。
- `skills/llm-agent-rag-eval/SKILL.md`：生产级 LLM Agent 工具编排、混合检索 RAG（Dense + BM25 + Rerank + 引用溯源）、结构化输出与自动化黄金评测闭环。
