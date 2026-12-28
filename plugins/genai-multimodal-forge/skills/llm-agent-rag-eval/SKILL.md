---
name: llm-agent-rag-eval
description: Production engineering protocol for LLM Agents, tool-calling orchestration, Hybrid RAG (chunking, dense+BM25 retrieval, reranking, citation grounding), structured outputs, and automated offline/online evaluation harnesses. Load when building AI agent workflows, RAG pipelines, or LLM evaluation systems.
---

# Production LLM Agent, Hybrid RAG & Evaluation Protocol

Design reliable, measurable AI applications—never ship unverified prompt chains or ungrounded RAG.

## 1. Architecture & Tool-Contract Discipline
- **Smallest Necessary Agency**: Prefer deterministic code -> single structured LLM call -> constrained workflow graph -> open-ended autonomous loop (escalate autonomy only when static routing truly cannot solve the task).
- **Strict Tool & Output Schemas**: Define typed schemas (JSON Schema / Pydantic / Zod) with concise descriptions, bounded enums, explicit error codes, and idempotent side-effect guards.
- **Model Tiering**: Route planning/complex synthesis to high-reasoning models (Gemini Neon/Carbon) and extraction/classification/reranking/bounded tool steps to fast models (Helium/Flash).

## 2. Grounded Hybrid RAG Discipline
1. **Structure-Aware Chunking**: Split by document semantics (headings, code AST, table rows, syllabus sections) with metadata (`doc_id`, `version`, `effective_date`, `section_path`)—never blind fixed-char slicing that splits tables or formulas in half.
2. **Hybrid Retrieval + Rerank**: Combine lexical search (BM25 / FTS) + dense embeddings via Reciprocal Rank Fusion (RRF), then apply a cross-encoder / lightweight reranker before context assembly.
3. **Citation & Abstention**: Require inline source IDs for factual claims and explicit abstention ("insufficient evidence in retrieved context") when retrieval confidence is below threshold.

## 3. Mandatory Evaluation Harness (Before & After Prompt/Model Changes)
Never tweak prompts by "vibe checking" 2 examples:
- Build a versioned **Golden Eval Set** (`>= 20–50` representative + adversarial/unanswerable cases).
- Measure **Retrieval separately from Generation**:
  - Retrieval: `Recall@k`, `MRR` / `nDCG@k`.
  - Generation / Agent: Task Completion Rate, Faithfulness / Hallucination Rate, Tool-Call Schema Validity, p50/p95 Latency, and Token Cost per Task.
- Calibrate any LLM-as-a-Judge rubric against human-labeled spot checks before trusting automated scores.
