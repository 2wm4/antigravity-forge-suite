# Antigravity Forge Suite (`antigravity-forge-suite` v3.3.0)

面向 **Google Antigravity（Gemini Neon / Carbon & Gemini Helium / Hydrogen）** 的团队级全领域工程增强插件套件：采用 **「3 个常驻精炼底座 + 4 个按需开关垂直插件」** 分层架构，兼顾全域深度与极低常驻 Token 消耗（仅 ~1.9k tokens/turn）。

---

## 插件版图（共 7 个插件）

### 一、3 个常驻核心底座（安装后默认启用）
| 插件 | 仓库来源 | 核心能力 |
| :--- | :--- | :--- |
| **`codex-gemini-forge`** (`v3.3.0`) | [2wm4/codex-gemini-forge](https://github.com/2wm4/codex-gemini-forge) | **7 个正交模块化核心 Skill + 零依赖验证/审计 CLI + `aaa-3d-art-lookdev v7.6`（全仓 0 硬路径）**：新增零 Token 膨胀融合的 **`forge3d_kit/blender_tools/` 15 套 Blender 5.3 无头工具夹具**（MIT 抽髓自 `EL4CTEO/blender-skills`：`run_in_blender` 0/1/2/3 退出码调度、`toon_setup` 切线空间平滑描边、`groom` 发片与图集、`garment` 多帧穿模检测、`shapekeys` ARKit 审计、`check_export` 导出逐帧顶点误差追踪、`qa_check`/`review_shots`/`texel_density`/`uv_pack`、`splat` 原生 5.3 3DGS、`gn_builder` JSON→GeoNodes 与气象特效 + `blender-5x-api-changes.md`）+ 便携 8GB 本地 `Hunyuan3D 2.1` 驱动 `providers/hy3d21_local.py` + `hard_surface_kit.py` + `artist_hands/` + `universal_l3/`、3D 图形与 UE5 RDG-VSM-Lumen-TSR、全域多物理耦合与 V&V、T1–T3 AI/RLVR/HPC、多语言全栈/桌面 IPC、游戏开发、多文件重构 |
| **`doc-sniffer-guard`** (`v1.9.1`) | [2wm4/doc-sniffer-guard](https://github.com/2wm4/doc-sniffer-guard) | **双通道防过时守卫**：Fast Web Sniff（arXiv/HF/GitHub/SOTA 范式快查）+ Full Engineering Sniff（本地 Monorepo/SDK/3D 资产注册表与生成式 3D 后端探测 + 10 源云端查新 + 14 份 0-token 按需领域参考包，全量同步至 2026-12 实证基线） |
| **`quota-guard`** (`v1.4.0`) | 本仓库 `plugins/quota-guard` | **零 Token 预警、活跃上下文/缓存 TTL 监控与防死循环硬熔断 Hook**：读取 `transcript.jsonl` 实时追踪 `/compact` 活跃上下文（`150K/250K`）与 `>5m` 缓存失效预警、`>400` 行脚本超时护栏、每轮最多 1 张合并缓存友好卡片、同文件连改 `>= 4` 次 / 重型 DCC 冷启 `>= 5` 次 / CUA 连续盲点 `>= 8` 次软熔断；内置 `scripts/agy_hygiene.py`（`profile 3d-headless` / `handoff` / `sheet` / `audit`）与 `audit-quota.ps1` |

### 二、4 个按需开关垂直扩展插件（默认 `disabled: true`，0 常驻 Token）
需要时在 Antigravity 的 **Customizations → Plugins** 页面一键启用，用完一键关闭：
| 插件 | 所在目录 | 核心能力 |
| :--- | :--- | :--- |
| **`desktop-cua-forge`** (`v1.0.0`) | `plugins/desktop-cua-forge` | **OS 级桌面智能体（CUA）双轨插件**：完整桌面 CUA 架构协议 + 高危人工确认安全护栏 + 零依赖 Per-Monitor-V2 DPI 感知 Windows 工具 `win_cua_tool.py` |
| **`authorized-re-lab`** (`v1.0.0`) | `plugins/authorized-re-lab` | **合规/开源/授权逆向工程实验室**：前置开源/授权硬边界，含 3D 模型骨骼动画二进制、软件结构协议、授权 Web/WebGL 三份手册 + 零依赖探针 `bin_probe.py` |
| **`genai-multimodal-forge`** (`v1.1.0`) | `plugins/genai-multimodal-forge` | **LLM + 扩散/Flow-Matching 应用编排 & Agent/RAG**：与 `algo-architecture-lab` 严格分层去重，专攻 Scene Plan JSON、ComfyUI API/节点契约、VLM 审稿局部重绘闭环 + `pass^k`/人工校准 Hybrid RAG 黄金评测 |
| **`ai-edu-forge`** (`v1.0.0`) | `plugins/ai-edu-forge` | **AI + 教育双轨插件**：默认适配中国 K12 新课标/中高考（兼顾高校与职业考试），强制“先核验最新教材考纲 + Python 代码验算防错题” + 学情诊断/分层题集/备课与 EdTech 架构 |

---

## 团队一键安装与日常更新（无需重启 Antigravity）

### Windows (PowerShell)
```powershell
# 1. 克隆团队总仓（任意工作目录）
git clone https://github.com/2wm4/antigravity-forge-suite.git
cd antigravity-forge-suite

# 2. 一键安装/更新全部 7 个插件到 %USERPROFILE%\.gemini\config\plugins\
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1

# 可选参数：
#   -DryRun          仅预览动作不落盘
#   -SkipVerticals   仅装 3 个核心底座，跳过 4 个垂直插件
#   -Audit           安装完成后自动运行 quota-guard 配额与常驻体积自检
```

### macOS / Linux (Bash)
```bash
git clone https://github.com/2wm4/antigravity-forge-suite.git
cd antigravity-forge-suite
bash ./install.sh
# 可选：bash ./install.sh --dry-run | --skip-verticals
```

### 团队成员日常同步最新更新
```powershell
cd antigravity-forge-suite
git pull --ff-only
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```
运行完成后，Antigravity 会在**下一轮对话自动热加载**所有更新。
