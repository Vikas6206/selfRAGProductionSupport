#This file is used to generate the project structure

from pathlib import Path

# List of Folders
folders = [
    "src",
    "documents",
    "templates",
    "static",
    "uploads",
    "data"
]


#List of Files to be created

files = [
    # Root files
    "app.py",
    "data_ingestion.py",
    "requirements.txt",
    "Dockerfile",
    ".env",


    # Source files
    "src/__init__.py", #constructor for src folder
    "src/config.py",
    "src/db.py",
    "src/ingestion.py",
    "src/models.py",
    "src/self_rag.py",
    "src/vectorstore.py",

    # Frontend
    "templates/index.html",
    "static/style.css",
    "static/app.js",
]


def create_project_structure():
    # Create folders
    for folder in folders:
        Path(folder).mkdir(parents=True, exist_ok=True)

    # Create files
    for file in files:
        Path(file).touch(exist_ok=True)

    print(f"Project structure created successfully.")


if __name__ == "__main__":
    create_project_structure()