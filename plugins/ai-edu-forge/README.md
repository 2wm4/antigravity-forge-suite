# AI Education, Diagnosis & Curriculum Forge (`ai-edu-forge`)

双轨 **AI + 教育** 垂直扩展插件（默认 `disabled: true`，日常零常驻 Token；用于学情诊断、精准出题、最新教材/考纲同步备课或 AI 教育产品研发时在 **Customizations / Plugins** 一键开启）。

## 核心铁律
1. **先查最新教材与考纲，严禁凭旧记忆编造**：默认深度适配中国 K12 新课标（人教版/北师大版/各地新教材修订与中高考命题趋势），同时兼容高校/考研/职业资格考试；未核验当前年份课标与教材版本前不得直接输出考情预测或备课讲义。
2. **理科题目与答案强制代码验算（Zero-Hallucination Math/STEM）**：凡生成数学、物理、化学、信息学等计算/逻辑题，必须使用 Python（`sympy`/`numpy` 等）校验唯一正确解、中间步骤与干扰项合理性，杜绝 AI 心算错题。

## 包含内容
- `skills/ai-edu-forge/SKILL.md`：教研实操流（学情诊断矩阵 → 分层验算题集 → 考纲证据链预测与 45 分钟备课教案）+ AI 教育系统研发路由。
- `skills/ai-edu-forge/references/edtech-architecture-and-eval.md`：知识追踪（BKT/IRT/DKT）、先修知识图谱 Schema、教材/考纲版本化 RAG 与自动阅卷防幻觉评测架构手册。
