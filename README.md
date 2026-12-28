# Antigravity Forge Suite (`antigravity-forge-suite`)

面向 **Google Antigravity（Gemini Neon / Carbon & Gemini Helium / Hydrogen）** 的团队级全领域工程增强插件套件：采用 **「3 个常驻精炼底座 + 4 个按需开关垂直插件」** 分层架构，兼顾全域深度与极低常驻 Token 消耗（仅 ~2.1k tokens/turn）。

---

## 插件版图（共 7 个插件）

### 一、3 个常驻核心底座（安装后默认启用）
| 插件 | 仓库来源 | 核心能力 |
| :--- | :--- | :--- |
| **`codex-gemini-forge`** (`v1.6.0`) | [2wm4/codex-gemini-forge](https://github.com/2wm4/codex-gemini-forge) | **7 个正交核心 Skill**：AAA 3D 资产/绑定/动作（Blender 5.1+ MCP/UE5）、3D 图形/着色器/布料物理、**全域数理化生现实多物理仿真 V&V**、**AI 自主算法/ML 架构创新与 HPC 消融**、全栈 Web & 桌面端工程、游戏框架/剧情/玩法开发、多文件重构与并行子代理纪律 |
| **`doc-sniffer-guard`** (`v1.8.2`) | [2wm4/doc-sniffer-guard](https://github.com/2wm4/doc-sniffer-guard) | **双通道防过时守卫**：Fast Web Sniff（arXiv/HF/GitHub/SOTA 范式快查）+ Full Engineering Sniff（本地 Monorepo/SDK/注册表探测 + 10 源云端查新 + 14 份 0-token 按需领域参考包） |
| **`quota-guard`** (`v1.2.2`) | 本仓库 `plugins/quota-guard` | **零 Token 预警与防死循环硬熔断 Hook**：`.db >= 20 MB`/429 静默 UI 预警卡、同文件连改 `>= 4` 次 / 重型 DCC/引擎冷启 `>= 5` 次 / CUA 连续盲点 `>= 8` 次软熔断，附带本机配额体检脚本 `audit-quota.ps1` |

### 二、4 个按需开关垂直扩展插件（默认 `disabled: true`，0 常驻 Token）
需要时在 Antigravity 的 **Customizations → Plugins** 页面一键启用，用完一键关闭：
| 插件 | 所在目录 | 核心能力 |
| :--- | :--- | :--- |
| **`desktop-cua-forge`** | `plugins/desktop-cua-forge` | **OS 级桌面智能体（CUA）双轨插件**：完整桌面 CUA 架构协议 + 高危人工确认安全护栏 + 零依赖 Per-Monitor-V2 DPI 感知 Windows 工具 `win_cua_tool.py` |
| **`authorized-re-lab`** | `plugins/authorized-re-lab` | **合规/开源/授权逆向工程实验室**：前置开源/授权硬边界，含 3D 模型骨骼动画二进制、软件结构协议、授权 Web/WebGL 三份手册 + 零依赖探针 `bin_probe.py` |
| **`genai-multimodal-forge`** | `plugins/genai-multimodal-forge` | **LLM + 扩散/Flow-Matching 深度融合 & Agent/RAG**：ComfyUI API/节点工程、VLM 视觉审稿定向重绘闭环 + 生产级 Hybrid RAG 与黄金评测 |
| **`ai-edu-forge`** | `plugins/ai-edu-forge` | **AI + 教育双轨插件**：默认适配中国 K12 新课标/中高考（兼顾高校与职业考试），强制“先核验最新教材考纲 + Python 代码验算防错题” + 学情诊断/分层题集/备课与 EdTech 架构 |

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
