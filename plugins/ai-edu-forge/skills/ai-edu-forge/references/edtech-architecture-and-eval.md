# AI EdTech System Architecture & Evaluation Reference

Use this guide when designing or implementing AI-powered adaptive learning, question generation, syllabus prediction, or automated grading software.

## 1. Core Data & Knowledge Graph Architecture
- **Curriculum Knowledge Graph (DAG)**:
  - Entities: `Subject -> Edition(Publisher, Year) -> Unit -> KnowledgeNode(id, standard_code, bloom_level) -> PrerequisiteEdge(from, to, weight)`.
  - Always version-tag every node and question with `curriculum_edition` and `exam_region` so textbook updates never silently mix incompatible progressions.
- **Item Bank Metadata Schema**:
  - Store `stem_latex`, `knowledge_node_ids[]`, `irt_difficulty (b)`, `irt_discrimination (a)`, `irt_guessing (c)`, `error_distractor_map`, `verification_script` (optional SymPy/unit test), and `source_provenance` (original vs past-paper year/region).

## 2. Student Mastery & Knowledge Tracing Models
Choose model complexity matched to available student interaction volume:
| Data Scale | Recommended Model | Strengths |
| :--- | :--- | :--- |
| **Cold Start / Single Paper** | Rule-based Prerequisite Propagation + LLM Error Taxonomy (`E1–E5`) | Zero training data needed; instant interpretable diagnosis |
| **Small–Medium (100–10k students)** | **BKT** (Bayesian Knowledge Tracing) + **2PL/3PL IRT** (`pyBKT`, `girth`) | Calibrated mastery probability $P(L_t)$, interpretable slip/guess parameters, optimal CAT item selection via Fisher Information |
| **Large Longitudinal Logs** | **DKT / AKT / SAKT** (`pykt-toolkit`) + Graph/Forgetting Curves (Ebbinghaus decay $\Delta t$) | Captures cross-concept transfer, forgetting intervals, and sequential learning trajectories |

## 3. Syllabus-Grounded RAG & Anti-Hallucination Pipelines
- **Metadata-Filtered Retrieval**: Hard-filter vector + BM25 queries by `{subject, grade, publisher, edition_year, province}` before semantic ranking; never allow an outdated textbook chunk to outrank the current edition.
- **Generate-Verify-Repair Loop for STEM Questions**:
  1. LLM drafts problem + step-by-step solution + Python/SymPy check script.
  2. Sandboxed verifier executes the check script (asserts domain validity, exact symbolic equality, unique answer, distinct distractors).
  3. Any failed verification loops back with exact counterexample (cap `<= 3` retries) before exposing the item to a teacher or student.
- **Automated Grading & Socratic Tutoring**:
  - Grade open-ended responses strictly against an explicit **step-point rubric** (separating method credit from arithmetic slip credit).
  - In student-facing tutoring mode, enforce Socratic scaffolding (give graduated hints targeting the diagnosed error step instead of dumping final answers on turn 1).

## 4. EdTech Evaluation Metrics
Evaluate on: **Mastery Prediction AUC/RMSE** (on held-out future student responses), **Question Mathematical Correctness Rate (target: 100% via verifier)**, **Syllabus Alignment Precision**, **Grading Agreement (Cohen's Kappa / QWK vs expert teachers)**, and **Learning Gain** (pre-test vs post-test).
