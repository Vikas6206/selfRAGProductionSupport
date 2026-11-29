# CloudOps Sentinel

CloudOps Sentinel is a FastAPI web application that helps support engineers investigate cloud and production incidents. It prioritizes internal runbooks in Pinecone, can fall back to Tavily web search when internal evidence is insufficient, and checks generated answers for evidence support and usefulness.

## What it does

- Accepts incident questions in a browser chat interface and retains conversation context by thread.
- Retrieves private operational documents from Pinecone and grades their relevance before using them.
- Rewrites queries and retries retrieval when evidence is weak; can search the web as a fallback.
- Grounds answers in the selected evidence, checks support and usefulness, and revises or retries when needed.
- Uploads PDF, TXT, Markdown, and DOCX runbooks to the configured Pinecone namespace.
- Displays evidence sources and a workflow trace, and records recent requests in a SQLite audit database.
- Uses Groq structured output with JSON Schema for routing and grading decisions.

## How it works

1. A question is contextualized using prior turns for its `thread_id`.
2. The model decides whether to answer from general knowledge or retrieve evidence.
3. Operations questions search the internal Pinecone knowledge base first. Relevant chunks are used to draft an answer; otherwise the workflow rewrites the query and may search the web through Tavily.
4. The answer is checked for evidence support and whether it addresses the question. The workflow can revise it or retry retrieval before returning a response.
5. Conversation state is checkpointed in SQLite, and the request and result are recorded in the audit database.

The workflow is implemented in [`src/self_rag.py`](./src/self_rag.py). File parsing and indexing are in [`src/ingestion.py`](./src/ingestion.py); Pinecone and embeddings are configured in [`src/vectorstore.py`](./src/vectorstore.py).

![Animated CloudOps Sentinel architecture diagram](docs/architecture_diagram.gif)

## Requirements

- Python 3.12 or newer
- Groq API key and a model that supports Groq structured outputs (JSON Schema). The default model is `openai/gpt-oss-120b`.
- Pinecone API key and permission to create or access the configured index
- Tavily API key for web search fallback (optional; without it, external search cannot provide evidence)
- Internet access for the Groq and Pinecone APIs and the initial FastEmbed model download

## Setup

Run commands from the repository root:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip install fastembed
```

Create a `.env` file in the repository root. Add your own credentials; do not commit this file:

```dotenv
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b

PINECONE_API_KEY=your_pinecone_api_key
PINECONE_INDEX_NAME=runbook-knowledge-base
PINECONE_NAMESPACE=runbook-knowledge
PINECONE_CLOUD=aws
PINECONE_REGION=us-east-1

TAVILY_API_KEY=your_tavily_api_key
```

`GROQ_API_KEY` and `PINECONE_API_KEY` are required for chat retrieval and document indexing. `TAVILY_API_KEY` is optional. The app creates the configured Pinecone index when needed; its dimension must match the embedding dimension.

## Run the application

```bash
python -m uvicorn app:app --reload --host 127.0.0.1 --port 8080
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). The app initializes the audit database at startup. The first chat or upload request may take longer while the local embedding model is downloaded and the Pinecone index is checked.

Alternatively, run `python app.py` to start the development server on port 8080.

## Add runbooks

Use the **Runbook Vault** in the UI to upload a `.pdf`, `.txt`, `.md`, or `.docx` file. Uploads are saved under `uploads/`, parsed, split into 800-character chunks with 160-character overlap, embedded using FastEmbed, and indexed in the configured Pinecone namespace. PDF page metadata is retained for source citations.

The same file and unchanged chunks reuse stable vector IDs on re-ingestion. If a document changes or is replaced with fewer chunks, obsolete vectors are not automatically deleted; remove them from Pinecone or use a clean namespace when replacing a corpus.

## Configuration

Settings are read from environment variables (typically via `.env`). Defaults are defined in [`src/config.py`](./src/config.py):

| Variable | Default | Purpose |
| --- | --- | --- |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | Groq chat model; must support the configured structured-output mode |
| `EMBEDDING_MODEL` | `BAAI/bge-small-en-v1.5` | Local FastEmbed model |
| `EMBEDDING_DIMENSION` | `384` | Must match the Pinecone index dimension |
| `PINECONE_INDEX_NAME` | `runbook-knowledge-base` | Pinecone index |
| `PINECONE_NAMESPACE` | `runbook-knowledge` | Namespace used for indexing and retrieval |
| `PINECONE_CLOUD` | `aws` | Cloud provider for a newly created serverless index |
| `PINECONE_REGION` | `us-east-1` | Region for a newly created serverless index |
| `TOP_K` | `5` | Number of chunks returned by retrieval |
| `MAX_RETRIEVAL_REWRITES` | `2` | Internal retrieval-query rewrites |
| `MAX_WEB_REWRITES` | `2` | Web-search query rewrites |
| `MAX_SUPPORT_RETRIES` | `2` | Answer revisions after support checks |
| `DATABASE_PATH` | `data/audit.db` | SQLite audit database path; relative paths resolve from the project root |

Conversation checkpoints use `data/langgraph_memory.sqlite`. This path is currently fixed in the workflow.

## HTTP endpoints

- `GET /api/health` — service health response.
- `POST /api/chat` — accepts JSON with `question` and `thread_id`; returns the answer, route, evidence sources, checks, and workflow trace.
- `POST /api/upload` — multipart upload using the `file` field; supports PDF, TXT, MD, and DOCX.
- `GET /api/audits?limit=20` — returns recent audit records (the limit is capped at 100).

## Data and security notes

- `data/audit.db` stores questions, answers, routes, source metadata, checks, and traces.
- `data/langgraph_memory.sqlite` stores conversation checkpoints for follow-up questions.
- Uploaded originals are stored in `uploads/`; indexed chunks and embeddings are stored in Pinecone.
- Keep API keys in `.env` or a secret manager, never in source control.
- The HTTP endpoints do not implement authentication. Do not expose the app publicly without adding appropriate access controls.
