# Self-RAG Production Support Prototype

This repository contains a notebook prototype for a self-correcting RAG assistant. It helps support engineers answer questions from a small company-document knowledge base by checking retrieved material and generated answers before returning a response.

## Current implementation

The runnable workflow is in [`self_rag_final.ipynb`](./self_rag_final.ipynb). It:

1. Loads the PDFs in `documents/` and splits them into 600-character chunks with a 150-character overlap.
2. Embeds chunks locally with FastEmbed and `BAAI/bge-small-en-v1.5`, then indexes them in an in-memory FAISS vector store. Retrieval returns up to four chunks.
3. Uses a Groq chat model to decide whether retrieval is needed. General questions use a direct-answer path.
4. For document questions, grades retrieved documents for relevance and generates an answer from relevant context.
5. Checks whether the answer is supported by evidence (IsSUP) and whether it answers the question (IsUSE). The graph can revise an answer or rewrite the retrieval query and try again, subject to retry limits.

The Groq model ID and API key are read from environment variables. Embeddings are generated locally; the first use downloads the model files from Hugging Face and caches them.

## Requirements

- Python 3.12 or newer
- A Groq API key and a Groq model ID compatible with LangChain structured output
- Internet access for Groq requests and the initial BGE model download

## Setup

Create and activate a virtual environment from the repository root:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
```

On Windows, activate it with:

```powershell
.venv\Scripts\Activate.ps1
```

Install the dependencies:

```bash
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

For notebook execution, make sure `ipykernel` is available in this environment. If VS Code prompts you to install it, run:

```bash
python -m pip install ipykernel
```

Create a `.env` file in the repository root:

```dotenv
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=your_groq_model_id
```

Do not commit `.env` or put credentials in notebook cells. The notebook loads it with `python-dotenv`.

## Run the notebook

Open `self_rag_final.ipynb` in VS Code, select the virtual environment as the notebook kernel, and run the cells from top to bottom. Run it from the repository root so the relative paths to `documents/` resolve.

When providing a question in the final cell, set `retrieval_query` to an appropriate search query or leave it empty to fall back to the question. A non-empty `retrieval_query` takes precedence over the original question for the initial vector search.

## Repository contents

- `self_rag_final.ipynb` - self-RAG workflow and example invocation.
- `documents/` - company policies, profile, and product/pricing PDFs used by the notebook.
- `ProblemStatement.txt` - project motivation and broader target design.
- `Architecture_animated.gif` - architecture asset.
- `main.py` - currently a placeholder; it does not run the notebook workflow.
- `requirements.txt` - Python dependencies used by the prototype.

## Scope and limitations

The problem statement describes a broader design involving persistent incident state in SQLite, Pinecone, and Tavily web search. Those integrations are not currently part of `self_rag_final.ipynb`: it builds a local, in-memory FAISS index from the included PDFs, and the graph does not persist conversations between runs or search the web. The notebook is a prototype, not yet a production service or a configured command-line application.

## Problem statement

A cloud platform supports multiple production services, such as payment, catalog, identity, and order processing. Support engineers need to review runbooks, standard operating procedures, deployment rollback guides, troubleshooting notes, and incident documents. Although the relevant knowledge exists, engineers spend too much time searching documents and deciding whether a retrieved guide will resolve their problem.

## First solution: traditional RAG

A traditional RAG chatbot can return potentially related documents through keyword or semantic search, but those documents might not be sufficient to resolve the problem. It may also generate confident troubleshooting recommendations from weak, incomplete, or unrelated chunks.

During a production incident, this can increase resolution time. Some problems may require current technical documentation that is not present in the RAG chunks - for example, an engineer may need a Kubernetes troubleshooting guide.

## Problems with simple RAG

1. Retrieved chunks may be weak or incomplete, but the system still generates an answer.
2. The system does not automatically retry or rewrite the query when retrieval quality is weak.
3. Current technical information cannot be used if it is not present in the runbook.
4. There is no way to check whether the generated answer is supported by evidence (IsSUP).
5. There is no way to check whether the response actually resolved the engineer's question (IsUSE).
6. There is no persistent memory, so follow-up questions lose the previous incident context.

## Self-RAG Copilot (agentic RAG)

The broader design uses LangGraph to execute a self-corrective retrieval workflow:

- **SQLite** - restore the current incident session and provide persistent memory.
- **Pinecone** - store and retrieve trusted evidence chunks.
- **Tavily** - search the internet.

## Self-RAG behavior

1. Load the persistent incident from SQLite using the current thread ID.
2. Contextualize the user's question with prior incident context when needed.
3. Retrieve relevant chunks from Pinecone.
4. Grade whether the private evidence is sufficient and relevant.
5. If the evidence is good, generate an answer from the private knowledge base.
6. If the evidence is weak, rewrite or refine the query and search the internet with Tavily.
7. Grade the web evidence before using it.
8. Generate an answer from the web evidence.
9. Run IsSUP; revise or retry if the response is not sufficiently supported.
10. Run IsUSE; refine or retry if the response does not answer the question.
11. Return the final answer and persist the updated session state.
