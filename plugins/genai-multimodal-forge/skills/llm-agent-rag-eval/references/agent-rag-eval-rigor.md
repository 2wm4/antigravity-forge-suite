# Agent & Hybrid RAG Anti-Inflation Evaluation Reference

Production LLM evaluations fail most often by **over-reporting capability** (lucky single runs, biased LLM judges, synthetic leakage, or ignoring unanswerable queries). Use this protocol to make every score trustworthy.

---

## 1. Agent Evaluation: Capability vs Reliability (`pass@k` vs `pass^k`)

A single run (`k=1`) hides non-deterministic tool failures, while reporting only `pass@k` masks flaky systems unsuitable for production.

| Metric | Formula / Meaning | What It Exposes |
| :--- | :--- | :--- |
| **`pass@k`** | Probability that **at least 1** of $k$ independent rollouts succeeds | Upper-bound capability (can the agent solve it at all?) |
| **`pass^k`** | Probability that **all $k$** independent rollouts succeed ($\approx p^k$) | Production reliability! An agent with $p=0.80$ has `pass@5 = 99.97%` but **`pass^5 = 32.8%`** |
| **Step & Cost Efficiency** | Median / P95 turns, tool calls, wall-clock latency, and **cost per *solved* task** | Catches retry storms and runaway token budgets hidden by raw accuracy |

### 1.1 State-Assertion Oracles (Never Prose-Only Grading)
- Grade tool-using agents in a deterministic sandbox by asserting **end-state invariants** (DB rows written, file diff, API call arguments & idempotency, unit tests passing), never by asking an LLM if the agent's final summary "sounds right."
- **Failure Taxonomy** (tag every failed trajectory so fixes target root causes):
  1. `SCHEMA_ERR` (invalid JSON / wrong enum / missing required arg)
  2. `WRONG_TOOL_OR_ARG` (hallucinated ID, wrong filter, silent wrong query)
  3. `LOOP_OR_BUDGET` (repeated identical failing tool call, max-turn exhaustion)
  4. `CONTEXT_BLOAT` (untruncated tool dump overflows or dilutes key instructions)
  5. `UNSAFE_SIDE_EFFECT` (mutating/destructive action without confirmation or rollback)
  6. `FALSE_COMPLETION` (claims task succeeded despite tool error or empty result)

---

## 2. Hybrid RAG Evaluation: Decouple Retrieval from Generation

Never diagnose a RAG system from end-to-end answer accuracy alone—you cannot tell whether the retriever missed the document or the generator hallucinated over good context.

| Stage | Mandatory Metrics | Common Inflation Trap & Fix |
| :--- | :--- | :--- |
| **Retrieval** | `Recall@k`, `MRR`, `nDCG@k`, **Context Precision** | *Trap*: Stuffing `k=50` chunks inflates `Recall@50` while causing lost-in-the-middle failure. *Fix*: Report `Recall@5/10` + post-rerank `nDCG@5`. |
| **Faithfulness** | Claim-level Entailment (fraction of atomic claims directly supported by retrieved spans) | *Trap*: Model answers correctly from parametric memory despite bad retrieval! *Fix*: Include **counterfactual / private-enterprise / post-cutoff** facts so parametric guessing fails. |
| **Citations** | **Citation Precision** (cited chunk actually entails claim) & **Citation Recall** | *Trap*: Appending `[1][2][3]` to every sentence inflates recall. *Fix*: Check minimal-span support per atomic claim. |
| **Abstention** | **Unanswerable Abstention Rate** + False-Refusal Rate on answerable slice | *Trap*: Omitting unanswerable queries hides 40–70% hallucination rate when evidence is absent. *Fix*: Reserve `>= 15–20%` of the Golden Set for unanswerable / conflicting-version queries. |

### 2.1 Corpus & Split Hygiene
- Never evaluate a RAG pipeline on QA pairs naively generated from the exact same chunk boundaries used at index time—that leaks chunk borders and inflates retrieval recall artificially. Generate ground-truth questions from **real user logs** or **full-document multi-section synthesis** (including tables, cross-references, and versioned updates).
- Pin index snapshot hash, embedding model version, reranker checkpoint, and chunker parameters in every eval run manifest.

---

## 3. LLM-as-a-Judge Calibration & Anti-Bias Protocol

Uncalibrated LLM judges routinely produce `10–25%` systematic score inflation. Enforce all four safeguards before using an automated judge for gating:

1. **Eliminate Known Biases**:
   - **Position Bias (Pairwise)**: Always run both `(A, B)` and `(B, A)` orders; treat inconsistent flips as `TIE` and report flip rate (healthy `< 10%`).
   - **Verbosity Bias**: Score via **atomic rubric checklists** (binary pass/fail per concrete requirement) instead of holistic 1–10 "quality" scores that reward wordy fluff.
   - **Self-Preference Bias**: Never judge Model X exclusively with Model X; use a stronger or cross-family judge model (or a calibrated ensemble).
   - **Reference Leakage**: Provide the gold reference answer / verifiable criteria explicitly to the judge rather than asking it to solve hard math/code/domain facts from scratch.
2. **Human Calibration Gate**:
   - Before trusting a judge rubric on a new task, double-annotate **`>= 30–50` stratified examples** (easy, hard, adversarial, edge cases) with human ground truth.
   - Compute inter-rater agreement (**Cohen's $\kappa$** for binary/categorical or **Krippendorff's $\alpha$** for ordinal) and confusion matrix (false-positive vs false-negative rate).
   - **Threshold**: Require **$\kappa \ge 0.70$** (or explicitly apply bias-corrected prevalence estimation when judge FPR/FNR are known) before relying on automated scores for CI gating.
3. **Statistical Significance Before Shipping**:
   - Compare baseline vs candidate prompt/retriever/model on the **exact same Golden Set items** using **paired bootstrap 95% CI** via `algo-architecture-lab/scripts/ablation_stats.py --paired`.
   - Ship only when the paired CI excludes 0 on primary task metrics **and** neither unanswerable abstention nor P95 latency/cost regresses beyond SLA.
