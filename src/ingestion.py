# To ingest the data and store into pinecone vector DB
from pathlib import Path
from typing import List
#to store the unique  chunk id
from hashlib import sha256
from langchain_core.documents import Document
from langchain_community.document_loaders import PyPDFLoader, TextLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
#for docx file format
from docx import Document as DocxDocument
from src.config import get_settings
from src.vectorstore import get_vector_store

SUPPORTED ={".pdf",".txt",".md",".docx"}


def _load_docx(path: Path) -> List[Document]:
    doc = DocxDocument(str(path))
    text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
    return [Document(page_content=text, metadata ={"source":str(path),"title":path.name})]

#FILE PARSER
def load_file(path:Path) -> List[Document]:
    
    extension =path.suffix.lower()
    
    if extension == ".pdf":
        docs = PyPDFLoader(str(path)).load()
    elif extension in {".txt",".md"}:
        docs = TextLoader(str(path),encoding="utf-8").load()
    elif extension == ".docx":
        docs = _load_docx(path)
    else:
        raise ValueError(f"Unsuported file type : {extension}. Use PDF, TXT, MD, or DOCX.")

    #Update with metadata
    for d in docs:        
        d.metadata.setdefault("source",str(path))
        d.metadata.setdefault("title", path.name)
        d.metadata["document_name"] = path.name

    return docs

#UNIQUE CHUNK ID GENERATOR
def _stable_chunk_id(path: Path, chunk: Document, position: int) -> str:
    """Stable IDs make repeat ingestion idempotent instead of creating duplicates."""
    material = f"{path.name}|{position}|{chunk.page_content}".encode("utf-8")
    digest = sha256(material).hexdigest()[:24]
    safe_stem = "".join(c if c.isalnum() or c in "-_" else "-" for c in path.stem)[:60]
    return f"{safe_stem}-{position}-{digest}"


#FILE INGESTION
def ingest_file(path: Path) -> int:
    docs = load_file(path)
    #CHUNKING
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=800,
        chunk_overlap=160,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    chunks = splitter.split_documents(docs)

    for i, chunk in enumerate(chunks):
        chunk.metadata["chunk_index"] = i
        chunk.metadata["knowledge_base"] = get_settings().pinecone_namespace

    ids = [_stable_chunk_id(path, chunk, i) for i, chunk in enumerate(chunks)]
    #EMBEDDING
    get_vector_store().add_documents(chunks, ids=ids)
    return len(chunks)



#INGEST ALL FILES PRESENT IN THE DIRECTORY
def ingest_directory(directory: Path) -> int:
    total = 0
    if not directory.exists():
        return 0
    for path in sorted(directory.iterdir()):
        if path.is_file() and path.suffix.lower() in SUPPORTED:
            total += ingest_file(path)
    return total

def namespace() -> str:
    return get_settings().pinecone_namespace



 
