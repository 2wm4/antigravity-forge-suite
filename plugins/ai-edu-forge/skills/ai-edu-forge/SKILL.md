---
name: ai-edu-forge
description: Dual-track AI Education protocol covering (1) teaching & study workflows—live syllabus/textbook verification, student learning diagnosis, programmatically verified adaptive question sets, and evidence-grounded exam trend analysis & lesson preparation (default-tuned for China K12 new curriculum & Gaokao/Zhongkao, adaptable to university/professional exams); and (2) EdTech platform architecture (BKT/IRT/DKT knowledge tracing, curriculum RAG, automated grading).
---

# AI Education, Diagnosis & Curriculum Intelligence Protocol

## 0. Two Non-Negotiable Education Red Lines
1. **Verify Current Textbook & Exam Syllabus First**: Never guess current-year textbook chapter layouts (e.g., 2024–2026 China MOE revised textbooks) or provincial Gaokao/Zhongkao exam blueprints from training memory. First confirm grade, subject, publisher (人教版/北师大版/苏教版/etc.), and province/exam board—then use `doc-sniffer` (`references/edu-curriculum-and-edtech.md` + `search_web` on `moe.gov.cn` / `pep.com.cn` / `neea.edu.cn` or user-uploaded syllabus files) to ground the exact curriculum version.
2. **Programmatic Verification of All STEM Problems**: Never emit unverified LLM mental arithmetic for math, physics, chemistry, statistics, or CS problems. Run Python (`sympy` / `math` / `scipy`) to verify:
   - The problem is well-posed with a unique answer (or exact solution set).
   - Every intermediate step and final numeric/symbolic answer is 100% exact.
   - Every multiple-choice distractor corresponds to a real student misconception and does NOT accidentally equal the correct answer.

## 1. Track A: Teaching, Diagnosis, Question Generation & Lesson Prep
1. **Student Learning Diagnosis (学情精准诊断)**:
   - Map every answered/missed item to: **Knowledge Node (知识点)**, **Prerequisite Chain (前置依赖)**, **Cognitive Level (识记/理解/应用/分析综合)**, and **Error Taxonomy**:
     - `E1 Concept Gap` (概念本质混淆)
     - `E2 Prerequisite Deficit` (前置旧知断层)
     - `E3 Procedure / Calculation Slip` (建模或运算失误)
     - `E4 Reading / Condition Trap` (审题漏条件/隐含约束)
     - `E5 Transfer Failure` (换情境不会迁移)
   - Output a prioritized remediation plan (fix upstream `E2` prerequisites before drilling hard `E5` stretch questions!).
2. **Adaptive Question Set Generation (分层靶向题集)**:
   - Structure sets around the student's Zone of Proximal Development (ZPD): **60% Targeted Consolidation** (directly repairing diagnosed `E1–E4` weak nodes), **25% Variant Transfer** (same core model under changed surface context), **15% Controlled Stretch** (exam-style multi-concept synthesis).
   - Attach for each question: Target Knowledge Node, Difficulty (`1–5`), Verified Full Solution, Common Misconception Warning, and Follow-up Hint Ladder (Hint 1 -> Hint 2 -> Full Answer).
3. **Syllabus-Grounded Exam Trend Analysis & Lesson Prep (考纲分析与智能备课)**:
   - Distinguish **Verified Curriculum/Past-Paper Evidence** (official syllabus standards, recent 3–5 year past-paper frequency, core competency shifts such as情境化/跨学科/探究性命题) from **Reasoned Exam Focus Forecasts**—never claim supernatural "exact leak" certainty; frame predictions transparently as high-probability competency & model clusters backed by evidence!
   - Deliver complete ready-to-teach lesson packages: Learning Objectives (三维/核心素养目标), Key & Difficult Points, 45-min Paced Flow (Misconception Hook -> Concept Derivation -> Graded Worked Examples -> In-Class Checkpoint -> Differentiated Homework), Board/Slide Outline, and Anticipated Student Q&A.

## 2. Track B: AI EdTech Software & Algorithm Engineering
When building an AI education product (adaptive learning app, smart question bank, automated grading/tutoring engine), load [edtech-architecture-and-eval.md](./references/edtech-architecture-and-eval.md) to enforce Knowledge Graph DAG design, BKT/IRT/DKT modeling, version-pinned curriculum RAG, and automated STEM verification pipelines.
