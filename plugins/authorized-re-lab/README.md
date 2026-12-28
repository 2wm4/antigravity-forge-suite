# Authorized Reverse Engineering & Format Lab (`authorized-re-lab`)

面向**开源项目、自有软件/资产或获原作者明确许可**场景的合规逆向工程与格式互通插件（默认 `disabled: true`，日常零常驻 Token；需要时在 **Customizations / Plugins** 一键开启）。

## 合规红线
- 仅服务于开源生态互通、自有系统维护、原作者授权解包/Mod 生态或合法文档重建。
- **严禁**用于绕过版权保护/DRM/付费墙/登录鉴权/反作弊/CAPTCHA，或分析/攻击未授权目标。

## 包含内容
- `rules/AGENTS.md`：启用时生效的授权边界与科学结构验证规范。
- `skills/authorized-re/SKILL.md`：三轨路由与科学逆向工作流（先熵值/魔数探针 → 提出结构体假设 → 声明式解码 → 往返/几何一致性校验）。
- `skills/authorized-re/references/3d-asset-and-anim-formats.md`：3D 模型顶点缓冲、量化法线、骨骼逆绑定矩阵、四元数压缩轨道与轴系转换手册。
- `skills/authorized-re/references/software-and-protocol-re.md`：开源/授权软件静态架构还原、ABI/结构体对齐、自定义二进制协议与 Kaitai/Construct 建模。
- `skills/authorized-re/references/web-and-webgl-analysis.md`：授权 Web 应用前端状态机、接口契约与 WebGL/RenderDoc 帧分析。
- `skills/authorized-re/scripts/bin_probe.py`：零依赖 Python 二进制探针（魔数识别、分块香农熵、ASCII/UTF-16 字符串提取、对齐浮点/结构体假设校验）。
