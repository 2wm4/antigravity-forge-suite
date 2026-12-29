# Antigravity Forge Suite (`antigravity-forge-suite` v2.0.0)

面向 **Google Antigravity（Gemini Neon / Carbon & Gemini Helium / Hydrogen）** 的团队级全领域工程增强插件套件：采用 **「3 个常驻精炼底座 + 4 个按需开关垂直插件」** 分层架构，兼顾全域深度与极低常驻 Token 消耗（仅 ~2.1k tokens/turn）。

---

## 插件版图（共 7 个插件）

### 一、3 个常驻核心底座（安装后默认启用）
| 插件 | 仓库来源 | 核心能力 |
| :--- | :--- | :--- |
| **`codex-gemini-forge`** (`v2.0.0`) | [2wm4/codex-gemini-forge](https://github.com/2wm4/codex-gemini-forge) | **7 个正交模块化核心 Skill + 4 套零依赖预检/统计/V&V CLI**：全尺度 3A 3D/2D/NPR（核心 7 册 + 万物专科 4 册 + L0/L1 双层 `visual_asset_preflight.py`）、3D 图形/着色器/布料物理、全域多物理耦合与反问题/UQ 仿真（6 册 + 6 引擎 `vv_audit.py`）、T1–T3 AI/RLVR/Flow-GRPO/HPC 架构实验室（5 册 + FDR/Pareto `ablation_stats.py`）、多语言全栈/C++ FFI/三态存储/五大桌面 IPC 与 OWASP 2025（5 册 + 55ms `fullstack-preflight.mjs`）、游戏开发、多文件重构 |
| **`doc-sniffer-guard`** (`v1.9.0`) | [2wm4/doc-sniffer-guard](https://github.com/2wm4/doc-sniffer-guard) | **双通道防过时守卫**：Fast Web Sniff（arXiv/HF/GitHub/SOTA 范式快查）+ Full Engineering Sniff（本地 Monorepo/SDK/注册表探测 + 10 源云端查新 + 14 份 0-token 按需领域参考包，全量同步至 2026-12 实证基线：UE 5.7/5.8、Blender 5.2 LTS/5.3、DOLFINx 0.12、OpenMM 8.6、Cantera 3.2、MuJoCo 4.2、Warp 1.20、FA4/GSPO/OWASP 2025） |
| **`quota-guard`** (`v1.3.0`) | 本仓库 `plugins/quota-guard` | **零 Token 预警与防死循环硬熔断 Hook**：`.db >= 10 MB`/429 静默 UI 预警卡、同文件连改 `>= 4` 次 / 重型 DCC/引擎冷启 `>= 5` 次 / CUA 连续盲点 `>= 8` 次软熔断，附带本机配额体检脚本 `audit-quota.ps1` |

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
