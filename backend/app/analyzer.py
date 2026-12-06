
import ast
import os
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
        "import_details": [],
        "syntax_error": None,
    }

    if result["size"] > MAX_FILE_SIZE:
        result["syntax_error"] = "File exceeds the 1 MB analysis limit."
        return result

    try:
        source = file_path.read_text(encoding="utf-8")
        tree = ast.parse(source, filename=relative_path)

        for node in ast.walk(tree):

            # Functions
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                result["functions"].append({
                    "name": node.name,
                    "line": node.lineno,
                })

            # Classes
            elif isinstance(node, ast.ClassDef):
                result["classes"].append({
                    "name": node.name,
                    "line": node.lineno,
                })

            # import module
            elif isinstance(node, ast.Import):
                for alias in node.names:
                    result["imports"].append(alias.name)

                    result["import_details"].append({
                        "module": alias.name,
                        "level": 0,
                        "names": [],
                        "line": node.lineno,
                        "kind": "import",
                    })

            # from module import name
            elif isinstance(node, ast.ImportFrom):
                module = node.module or ""
                level = node.level

                import_name = ("." * level) + module
                result["imports"].append(import_name)

                result["import_details"].append({
                    "module": module,
                    "level": level,
                    "names": [
                        {
                            "name": alias.name,
                            "alias": alias.asname,
                        }
                        for alias in node.names
                    ],
                    "line": node.lineno,
                    "kind": "from",
                })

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


def build_dependency_graph(files):
    """Find relationships between Python files in a project."""

    module_map = {}

    # Map module names to file paths.
    for file in files:
        path = Path(file["path"])
        parts = list(path.with_suffix("").parts)

        if parts[-1] == "__init__":
            parts.pop()

        module_name = ".".join(parts)

        if module_name:
            module_map[module_name] = file["path"]

    nodes = [
        {
            "id": file["path"],
            "label": file["name"],
            "path": file["path"],
            "functions": len(file["functions"]),
            "classes": len(file["classes"]),
            "imports": len(file["imports"]),
        }
        for file in files
    ]

    edges = []
    seen = set()

    for file in files:
        path = Path(file["path"])
        parts = list(path.with_suffix("").parts)

        is_package = parts[-1] == "__init__"

        if is_package:
            parts.pop()

        current_package = (
            parts if is_package else parts[:-1]
        )

        for item in file.get("import_details", []):

            module = item["module"]
            level = item["level"]
            names = item["names"]

            if level:
                base_parts = current_package[:max(
                    0, len(current_package) - level + 1
                )]

                if module:
                    base_parts.extend(module.split("."))

                base_module = ".".join(base_parts)
            else:
                base_module = module

            candidates = []

            for imported_name in names:
                name = (
                    imported_name["name"]
                    if isinstance(imported_name, dict)
                    else imported_name
                )

                if name != "*":
                    candidates.append(
                        f"{base_module}.{name}"
                        if base_module else name
                    )

            if base_module:
                candidates.append(base_module)

            for candidate in candidates:
                target = module_map.get(candidate)

                if not target or target == file["path"]:
                    continue

                edge_key = (file["path"], target)

                if edge_key in seen:
                    continue

                seen.add(edge_key)

                edges.append({
                    "source": file["path"],
                    "target": target,
                    "import": candidate,
                })

                break

    return {
        "nodes": nodes,
        "edges": edges,
        "node_count": len(nodes),
        "edge_count": len(edges),
    }






def scan_project(folder_path):
    
    project_root = Path(folder_path).expanduser().resolve(strict=True)

    if not project_root.is_dir():
        raise ValueError("The selected path is not a folder.")

    files = []
    skipped = 0

    for current_folder, directories, filenames in os.walk(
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

            if not filename.lower().endswith(".py"):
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
         "dependency_graph": build_dependency_graph(files),
        "files": files,
    }


def read_project_file(project_root, relative_path):

    root = Path(project_root).resolve(strict=True)

    requested_path = (root / relative_path).resolve(strict=True)

    try:
        requested_path.relative_to(root)
    except ValueError:
        raise ValueError(
            "Access outside the selected project is not allowed."
        )

    if not requested_path.is_file():
        raise ValueError("The requested path is not a file.")

    if requested_path.suffix.lower() != ".py":
        raise ValueError("Only Python files can be previewed.")

    if requested_path.stat().st_size > MAX_FILE_SIZE:
        raise ValueError("File exceeds the 1 MB preview limit.")

    return requested_path.read_text(encoding="utf-8")
