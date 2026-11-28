
import ast
from pathlib import Path

SKIP_DIRECTORIES = {
    ".git",
    ".venv",
    "venv",
    "__pycache__",
    "node_modules",
    ".idea",
    ".vscode",
    "site-packages",
    "dist",
    "build",
}

MAX_FILES = 1500
MAX_FILE_SIZE = 1024 * 1024  # 1 MB


def analyze_python_file(file_path, project_root):
    relative_path = file_path.relative_to(project_root).as_posix()

    result = {
        "path": relative_path,
        "name": file_path.name,
        "size": file_path.stat().st_size,
        "functions": [],
        "classes": [],
        "imports": [],
        "syntax_error": None,
    }

    if result["size"] > MAX_FILE_SIZE:
        result["syntax_error"] = "File exceeds the 1 MB analysis limit."
        return result

    try:
        source = file_path.read_text(encoding="utf-8")
        tree = ast.parse(source, filename=relative_path)

        for node in ast.walk(tree):

            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                result["functions"].append({
                    "name": node.name,
                    "line": node.lineno,
                })

            elif isinstance(node, ast.ClassDef):
                result["classes"].append({
                    "name": node.name,
                    "line": node.lineno,
                })

            elif isinstance(node, ast.Import):
                for alias in node.names:
                    result["imports"].append(alias.name)

            elif isinstance(node, ast.ImportFrom):
                module = node.module or ""
                result["imports"].append(module)

        return result

    except SyntaxError as error:
        result["syntax_error"] = (
            f"Line {error.lineno}: {error.msg}"
        )
        return result

    except UnicodeDecodeError:
        result["syntax_error"] = "File is not valid UTF-8 text."
        return result

    except OSError as error:
        result["syntax_error"] = str(error)
        return result


def scan_project(folder_path):

    project_root = Path(folder_path).expanduser().resolve(strict=True)

    if not project_root.is_dir():
        raise ValueError("The selected path is not a folder.")

    files = []
    skipped = 0

    for current_folder, directories, filenames in __import__("os").walk(
        project_root,
        followlinks=False
    ):

        current_path = Path(current_folder)

        directories[:] = [
            name for name in directories
            if name not in SKIP_DIRECTORIES
            and not (current_path / name).is_symlink()
        ]

        for filename in filenames:

            if not filename.endswith(".py"):
                continue

            file_path = current_path / filename

            if file_path.is_symlink():
                continue

            if len(files) >= MAX_FILES:
                skipped += 1
                continue

            try:
                files.append(
                    analyze_python_file(file_path, project_root)
                )
            except OSError:
                skipped += 1

    total_functions = sum(
        len(item["functions"]) for item in files
    )

    total_classes = sum(
        len(item["classes"]) for item in files
    )

    total_imports = sum(
        len(item["imports"]) for item in files
    )

    syntax_errors = sum(
        item["syntax_error"] is not None for item in files
    )

    return {
        "project_name": project_root.name,
        "project_path": str(project_root),
        "file_count": len(files),
        "function_count": total_functions,
        "class_count": total_classes,
        "import_count": total_imports,
        "syntax_error_count": syntax_errors,
        "skipped_files": skipped,
        "files": files,
    }


def read_project_file(project_root, relative_path):

    root = Path(project_root).resolve(strict=True)

    requested_path = (root / relative_path).resolve(strict=True)

    try:
        requested_path.relative_to(root)
    except ValueError:
        raise ValueError("Access outside the selected project is not allowed.")

    if not requested_path.is_file():
        raise ValueError("The requested path is not a file.")

    if requested_path.suffix.lower() != ".py":
        raise ValueError("Only Python files can be previewed.")

    if requested_path.stat().st_size > MAX_FILE_SIZE:
        raise ValueError("File exceeds the 1 MB preview limit.")

    return requested_path.read_text(encoding="utf-8")
