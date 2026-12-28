# Desktop CUA & OS Automation Forge (`desktop-cua-forge`)

双轨操作系统级 **Computer Use Agent (CUA)** 扩展插件（默认 `disabled: true`，日常零常驻 Token；需要开发桌面级生活/工作助手或直接安全操作 Windows 软件时在 **Customizations / Plugins** 一键开启）。

## 包含内容
- `rules/AGENTS.md`：启用时生效的高危桌面操作安全铁律（支付/删除/外发消息/密码/提权必人工确认；优先 CLI/API/MCP；操作后必须二次核验状态）。
- `skills/desktop-cua/SKILL.md`：双轨协议（Track A 本地 Windows 桌面受控操作闭环；Track B 独立 OS 级 CUA 产品架构与评测）。
- `skills/desktop-cua/references/cua-architecture-and-safety.md`：UIA + 视觉定位（SoM/OmniParser）双通道、DPI 归一化、Planner/Grounder 分离与风险分级策略。
- `skills/desktop-cua/scripts/win_cua_tool.py`：零第三方强依赖（纯 Python 标准库 + Windows Per-Monitor-V2 DPI 感知 Win32 API + `.NET UIAutomationClient` 回退）的桌面窗口列表、焦点切换、截图、UIA 控件树读取与受控键鼠 CLI。
