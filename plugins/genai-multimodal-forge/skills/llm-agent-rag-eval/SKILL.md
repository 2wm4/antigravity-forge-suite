---
name: llm-agent-rag-eval
description: Production engineering protocol for LLM Agents, tool-calling orchestration, Hybrid RAG (chunking, dense+BM25 retrieval, reranking, citation grounding), structured outputs, and automated offline/online evaluation harnesses. Load when building AI agent workflows, RAG pipelines, or LLM evaluation systems.
---

# Production LLM Agent, Hybrid RAG & Evaluation Protocol

Design reliable, measurable AI applications—never ship unverified prompt chains, ungrounded RAG, or inflated single-run evals.

## 1. Architecture & Tool-Contract Discipline
- **Smallest Necessary Agency**: Escalate only when needed: deterministic code -> single structured LLM call -> constrained workflow graph -> open-ended autonomous loop.
- **Strict Tool & Output Schemas**: Define typed schemas (JSON Schema / Pydantic / Zod) with bounded enums, explicit error codes, max-step budgets, and idempotent side-effect guards.
- **Model Tiering**: Route planning/complex synthesis to high-reasoning models and extraction/classification/reranking/bounded tool steps to fast low-latency models.

## 2. Grounded Hybrid RAG Discipline
1. **Structure-Aware Chunking**: Split by document semantics (headings, code AST, intact tables, syllabus units) with metadata (`doc_id`, `version`, `effective_date`, `section_path`)—never blind fixed-char slicing that cuts tables or formulas.
2. **Hybrid Retrieval + Rerank**: Combine lexical search (BM25/FTS) + dense embeddings via Reciprocal Rank Fusion (RRF), apply metadata pre-filtering, then run a cross-encoder / reranker before context assembly.
3. **Citation & Abstention**: Require inline source IDs for every factual claim and explicit abstention ("insufficient evidence in retrieved context") whenever retrieval confidence falls below threshold.

## 3. Anti-Inflation Evaluation Gate
Load [agent-rag-eval-rigor.md](./references/agent-rag-eval-rigor.md) before declaring any prompt, retriever, or agent upgrade complete:
- **Versioned Golden + Adversarial Eval Set** (`>= 50` stratified tasks including unanswerable, multi-hop, stale-doc, and tool-error cases).
- **Decouple Retrieval from Generation**: Track `Recall@k`, `MRR`/`nDCG@k`, and Context Precision separately from Faithfulness, Citation Precision, and **Unanswerable Abstention Rate**.
- **Measure Reliability, Not Lucky Runs**: Report both `pass@k` (capability) and **`pass^k`** (consistency across $k$ repeated trials) using state-assertion oracles, plus p50/p95 latency and token cost per solved task.
- **Calibrated Judge + Statistical CI**: Audit LLM-as-a-Judge against human labels (swap A/B order, control verbosity, cross-family judge, $\kappa \ge 0.70$) and gate regressions with `algo-architecture-lab/scripts/ablation_stats.py`.
