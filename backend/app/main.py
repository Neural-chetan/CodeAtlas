
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import logging

from analyzer import scan_project, read_project_file

BASE_DIR = Path(__file__).resolve().parents[2]
FRONTEND_DIR = BASE_DIR / "frontend"

HOST = "127.0.0.1"
PORT = 8000

# Currently selected project and its latest scan
CURRENT_PROJECT = None
CURRENT_SCAN = None

logging.basicConfig(level=logging.INFO)


class CodeAtlasHandler(SimpleHTTPRequestHandler):

    def __init__(self, *args, **kwargs):
        super().__init__(
            *args,
            directory=str(FRONTEND_DIR),
            **kwargs
        )

    def send_json(self, status_code, data):

        response = json.dumps(data).encode("utf-8")

        self.send_response(status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(response)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

        self.wfile.write(response)

    def read_json(self):

        length = int(self.headers.get("Content-Length", "0"))

        if length <= 0 or length > 1024 * 1024:
            raise ValueError("Invalid request size.")

        return json.loads(self.rfile.read(length))

    def do_GET(self):

        # Backend health check
        if self.path == "/api/health":

            self.send_json(200, {
                "status": "online",
                "application": "CodeAtlas",
                "version": "1.0.0"
            })
            return

        # Dependency Graph API
        if self.path == "/api/dependency-graph":

            if not CURRENT_SCAN:
                self.send_json(400, {
                    "success": False,
                    "error": "Scan a project first."
                })
                return

            self.send_json(200, {
                "success": True,
                "graph": CURRENT_SCAN["dependency_graph"]
            })
            return

        # Static frontend files
        if self.path.startswith("/static/"):
            self.path = self.path[len("/static"):]

        super().do_GET()

    def do_POST(self):

        global CURRENT_PROJECT, CURRENT_SCAN

        # PROJECT SCAN
        if self.path == "/api/scan":

            try:
                data = self.read_json()
                folder_path = data.get("folder_path", "").strip()

                if not folder_path:
                    raise ValueError("Please provide a project folder path.")

                result = scan_project(folder_path)

                CURRENT_PROJECT = result["project_path"]
                CURRENT_SCAN = result

                self.send_json(200, {
                    "success": True,
                    "project": result
                })

            except (ValueError, OSError, json.JSONDecodeError) as error:
                self.send_json(400, {
                    "success": False,
                    "error": str(error)
                })

            return

        # OPEN FILE
        if self.path == "/api/open-file":

            try:
                data = self.read_json()

                if not CURRENT_PROJECT:
                    raise ValueError("Scan a project first.")

                relative_path = data.get("relative_path", "")

                if not relative_path:
                    raise ValueError("Select a file first.")

                content = read_project_file(
                    CURRENT_PROJECT,
                    relative_path
                )

                self.send_json(200, {
                    "success": True,
                    "path": relative_path,
                    "content": content
                })

            except (ValueError, OSError, UnicodeDecodeError,
                    json.JSONDecodeError) as error:

                self.send_json(400, {
                    "success": False,
                    "error": str(error)
                })

            return

        # PROJECT-WIDE SEARCH
        if self.path == "/api/search":

            try:
                data = self.read_json()
                query = data.get("query", "").strip()

                if not query:
                    raise ValueError("Enter something to search.")

                if len(query) > 100:
                    raise ValueError("Search query is too long.")

                if not CURRENT_PROJECT:
                    raise ValueError("Scan a project first.")

                project = scan_project(CURRENT_PROJECT)

                matches = []
                files_searched = 0
                max_results = 200

                for file in project["files"]:

                    if len(matches) >= max_results:
                        break

                    try:
                        content = read_project_file(
                            CURRENT_PROJECT,
                            file["path"]
                        )

                        files_searched += 1

                        for line_number, line in enumerate(
                            content.splitlines(),
                            start=1
                        ):

                            if query.casefold() in line.casefold():

                                matches.append({
                                    "path": file["path"],
                                    "line": line_number,
                                    "preview": line.strip()[:240]
                                })

                                if len(matches) >= max_results:
                                    break

                    except (ValueError, OSError, UnicodeDecodeError):
                        continue

                self.send_json(200, {
                    "success": True,
                    "query": query,
                    "files_searched": files_searched,
                    "match_count": len(matches),
                    "truncated": len(matches) >= max_results,
                    "matches": matches
                })

            except (ValueError, OSError, json.JSONDecodeError) as error:

                self.send_json(400, {
                    "success": False,
                    "error": str(error)
                })

            return

        # UNKNOWN API
        self.send_json(404, {
            "success": False,
            "error": "API endpoint not found."
        })


def start_server():

    server = ThreadingHTTPServer(
        (HOST, PORT),
        CodeAtlasHandler
    )

    print("=" * 45)
    print("           CODEATLAS SERVER")
    print("=" * 45)
    print(f"Dashboard: http://{HOST}:{PORT}")
    print(f"API:       http://{HOST}:{PORT}/api/health")
    print("Code Explorer API: READY")
    print("Dependency Graph API: READY")
    print("Project Search API: READY")
    print("Status: ONLINE")
    print("Press CTRL+C to stop.")
    print("=" * 45)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down CodeAtlas...")
    finally:
        server.server_close()


if __name__ == "__main__":
    start_server()
