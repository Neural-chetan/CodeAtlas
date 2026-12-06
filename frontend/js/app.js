
/* =========================================
   CODEATLAS — APPLICATION CONTROLLER
========================================= */

// APPLICATION ELEMENTS

const appContainer = document.querySelector(".app-container");
const navigationItems = document.querySelectorAll("[data-page]");
const pages = document.querySelectorAll(".page");

const pageTitle = document.getElementById("page-title");
const breadcrumb = document.getElementById("breadcrumb");

const sidebarToggle = document.getElementById("sidebar-toggle");
const mobileMenu = document.getElementById("mobile-menu");

const themeToggle = document.getElementById("theme-toggle");
const themeIcon = document.getElementById("theme-icon");

const pageNames = {
    overview: "Overview",
    explorer: "Code Explorer",
    graph: "Dependency Graph",
    assistant: "AI Assistant",
    projects: "Projects",
    settings: "Settings"
};


// =========================================
// PAGE NAVIGATION
// =========================================

function navigateToPage(pageName) {
    const selectedPage = document.getElementById(pageName);

    if (!selectedPage) return;

    pages.forEach(page => page.classList.remove("active"));
    selectedPage.classList.add("active");

    document.querySelectorAll(".nav-item").forEach(item => {
        item.classList.toggle(
            "active",
            item.dataset.page === pageName
        );
    });

    const name = pageNames[pageName] || pageName;

    if (pageTitle) pageTitle.textContent = name;
    if (breadcrumb) breadcrumb.textContent = name;

    appContainer?.classList.remove("mobile-sidebar-open");
    if (pageName === "graph") {
    loadDependencyGraph();
}
}


navigationItems.forEach(item => {
    item.addEventListener("click", () => {
        navigateToPage(item.dataset.page);
    });
});


// =========================================
// SIDEBAR CONTROLS
// =========================================

sidebarToggle?.addEventListener("click", () => {
    appContainer?.classList.toggle("sidebar-collapsed");
});

mobileMenu?.addEventListener("click", () => {
    appContainer?.classList.toggle("mobile-sidebar-open");
});

document.addEventListener("click", event => {
    if (!appContainer || window.innerWidth > 760) return;

    const sidebar = document.getElementById("sidebar");

    if (
        appContainer.classList.contains("mobile-sidebar-open") &&
        sidebar &&
        !sidebar.contains(event.target) &&
        !mobileMenu?.contains(event.target)
    ) {
        appContainer.classList.remove("mobile-sidebar-open");
    }
});


// =========================================
// THEME CONTROLLER
// =========================================

function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;

    if (themeIcon) {
        themeIcon.textContent = theme === "dark" ? "☀" : "☾";
    }

    themeToggle?.setAttribute(
        "aria-label",
        theme === "dark"
            ? "Switch to light theme"
            : "Switch to dark theme"
    );

    try {
        localStorage.setItem("codeatlas-theme", theme);
    } catch (error) {
        console.warn("Could not save theme preference.");
    }
}

let savedTheme = "dark";

try {
    savedTheme = localStorage.getItem("codeatlas-theme") || "dark";
} catch (error) {
    console.warn("Could not load theme preference.");
}

if (!["dark", "light"].includes(savedTheme)) {
    savedTheme = "dark";
}

applyTheme(savedTheme);

themeToggle?.addEventListener("click", () => {
    const currentTheme =
        document.documentElement.dataset.theme || "dark";

    applyTheme(currentTheme === "dark" ? "light" : "dark");
});


// =========================================
// BACKEND CONNECTION
// =========================================

async function checkBackend() {
    const status = document.getElementById("server-status");

    if (!status) return;

    try {
        const response = await fetch("/api/health");

        if (!response.ok) {
            throw new Error("Backend unavailable");
        }

        await response.json();

        status.innerHTML = `
            <span class="status-dot"></span>
            Backend Online
        `;

        status.dataset.status = "online";

    } catch (error) {
        status.innerHTML = `
            <span class="status-dot" style="background:#ef7777"></span>
            Backend Offline
        `;

        status.dataset.status = "offline";
    }
}

checkBackend();
setInterval(checkBackend, 15000);


// =========================================
// CODE EXPLORER ELEMENTS
// =========================================

const projectPathInput = document.getElementById("project-path");
const scanButton = document.getElementById("scan-project");
const scanStatus = document.getElementById("scan-status");

const projectNameElement =
    document.getElementById("explorer-project-name");

const fileTree = document.getElementById("file-tree");
const codeViewer = document.getElementById("code-viewer");

const selectedFileName =
    document.getElementById("selected-file-name");

const selectedFileLanguage =
    document.getElementById("selected-file-language");

const fileCountElement =
    document.getElementById("explorer-file-count");

const functionCountElement =
    document.getElementById("explorer-function-count");

const classCountElement =
    document.getElementById("explorer-class-count");

const importCountElement =
    document.getElementById("explorer-import-count");

const functionList = document.getElementById("function-list");
const classList = document.getElementById("class-list");
const importList = document.getElementById("import-list");

const functionListCount =
    document.getElementById("function-list-count");

const classListCount =
    document.getElementById("class-list-count");

const importListCount =
    document.getElementById("import-list-count");

const errorCountElement =
    document.getElementById("error-count");

const errorList = document.getElementById("error-list");

let currentProject = null;
let selectedFile = null;


// =========================================
// SAFE ELEMENT CREATION
// =========================================

function createElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) element.className = className;

    if (text !== undefined) {
        element.textContent = text;
    }

    return element;
}


// =========================================
// STATUS DISPLAY
// =========================================

function updateScanStatus(message, type = "normal") {
    if (!scanStatus) return;

    scanStatus.replaceChildren();

    const dot = createElement("span", "status-dot");

    if (type === "error") {
        dot.style.background = "#ef7777";
        dot.style.boxShadow = "none";
    }

    if (type === "loading") {
        dot.style.background = "#e7b76a";
        dot.style.boxShadow = "none";
    }

    scanStatus.append(dot);
    scanStatus.append(document.createTextNode(message));
}


// =========================================
// EMPTY STATES
// =========================================

function showEmptyState(container, title, description) {
    if (!container) return;

    const wrapper = createElement("div", "explorer-empty");

    wrapper.append(createElement("span", "", "▤"));
    wrapper.append(createElement("p", "", title));
    wrapper.append(createElement("small", "", description));

    container.replaceChildren(wrapper);
}

function clearAnalysisPanels() {
    showEmptyState(
        functionList,
        "No functions detected",
        "Select a Python file."
    );

    showEmptyState(
        classList,
        "No classes detected",
        "Select a Python file."
    );

    showEmptyState(
        importList,
        "No imports detected",
        "Select a Python file."
    );

    if (functionListCount) functionListCount.textContent = "0";
    if (classListCount) classListCount.textContent = "0";
    if (importListCount) importListCount.textContent = "0";
}


// =========================================
// SCAN PROJECT
// =========================================

async function scanProject() {
    if (!projectPathInput) return;

    const folderPath = projectPathInput.value.trim();

    if (!folderPath) {
        updateScanStatus("Please enter a project folder path.", "error");
        return;
    }

    if (scanButton) {
        scanButton.disabled = true;
        scanButton.textContent = "Scanning...";
    }

    updateScanStatus("Analyzing Python project...", "loading");

    try {
        const response = await fetch("/api/scan", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                folder_path: folderPath
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.error || "Project scanning failed.");
        }

        currentProject = result.project;
        selectedFile = null;

        displayProject(currentProject);
        await loadDependencyGraph();

        updateScanStatus(
            `Successfully scanned ${currentProject.project_name}`,
            "normal"
        );

    } catch (error) {
        currentProject = null;
        selectedFile = null;

        updateScanStatus(error.message, "error");

        showEmptyState(fileTree, "Project scan failed", error.message);

        showEmptyState(
            codeViewer,
            "No project loaded",
            "Check the folder path and try again."
        );

        clearAnalysisPanels();

    } finally {
        if (scanButton) {
            scanButton.disabled = false;
            scanButton.textContent = "Scan Project →";
        }
    }
}

scanButton?.addEventListener("click", scanProject);

projectPathInput?.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        scanProject();
    }
});


// =========================================
// DISPLAY PROJECT
// =========================================

function displayProject(project) {
    if (projectNameElement) {
        projectNameElement.textContent = project.project_name;
    }

    if (fileCountElement) {
        fileCountElement.textContent = project.file_count;
    }

    if (functionCountElement) {
        functionCountElement.textContent = project.function_count;
    }

    if (classCountElement) {
        classCountElement.textContent = project.class_count;
    }

    if (importCountElement) {
        importCountElement.textContent = project.import_count;
    }

    if (fileTree) fileTree.hidden = false;

    if (projectSearchResults) {
        projectSearchResults.replaceChildren();
    }

    displayFileTree(project.files);
    displayProjectErrors(project.files);
    clearSelectedFile();
}


// =========================================
// NESTED FILE EXPLORER
// =========================================

function displayFileTree(files) {
    if (!fileTree) return;

    fileTree.replaceChildren();

    if (!files || files.length === 0) {
        showEmptyState(
            fileTree,
            "No Python files found",
            "This project contains no scanned .py files."
        );
        return;
    }

    const root = {
        folders: new Map(),
        files: []
    };

    files.forEach(file => {
        const parts = file.path.split("/");
        const fileName = parts.pop();

        let current = root;

        parts.forEach(folderName => {
            if (!current.folders.has(folderName)) {
                current.folders.set(folderName, {
                    folders: new Map(),
                    files: []
                });
            }

            current = current.folders.get(folderName);
        });

        current.files.push({
            ...file,
            name: file.name || fileName
        });
    });

    function renderFolder(folder, container, depth = 0) {
        const folderNames = [...folder.folders.keys()]
            .sort((a, b) => a.localeCompare(b));

        folderNames.forEach(folderName => {
            const folderContent = folder.folders.get(folderName);

            const folderWrapper = createElement("div", "tree-folder");

            const folderButton = createElement(
                "button",
                "tree-folder-button"
            );

            folderButton.type = "button";
            folderButton.style.paddingLeft = `${12 + depth * 14}px`;

            const arrow = createElement("span", "tree-arrow", "▸");
            const folderIcon = createElement("span", "tree-icon", "📁");
            const folderLabel = createElement(
                "span",
                "tree-label",
                folderName
            );

            folderButton.append(arrow, folderIcon, folderLabel);

            const children = createElement("div", "tree-children");
            children.hidden = true;

            folderButton.setAttribute("aria-expanded", "false");

            folderButton.addEventListener("click", () => {
                const isOpen = !children.hidden;

                children.hidden = isOpen;

                folderButton.classList.toggle("expanded", !isOpen);

                folderButton.setAttribute(
                    "aria-expanded",
                    String(!isOpen)
                );

                arrow.textContent = isOpen ? "▸" : "▾";
                folderIcon.textContent = isOpen ? "📁" : "📂";
            });

            folderWrapper.append(folderButton, children);
            container.append(folderWrapper);

            renderFolder(folderContent, children, depth + 1);
        });

        const sortedFiles = [...folder.files].sort(
            (a, b) => a.name.localeCompare(b.name)
        );

        sortedFiles.forEach(file => {
            const button = createElement(
                "button",
                "explorer-file-button"
            );

            button.type = "button";
            button.style.paddingLeft = `${14 + depth * 14}px`;

            const icon = createElement("span", "tree-icon", "🐍");

            const label = createElement(
                "span",
                "tree-label",
                file.name
            );

            button.append(icon, label);
            button.title = file.path;

            button.addEventListener("click", () => {
                document.querySelectorAll(".explorer-file-button")
                    .forEach(item => item.classList.remove("active"));

                button.classList.add("active");

                openProjectFile(file);
            });

            container.append(button);
        });
    }

    renderFolder(root, fileTree);
}


// =========================================
// PROJECT-WIDE SEARCH
// =========================================

let projectSearchToolbar = null;
let projectSearchInput = null;
let projectSearchResults = null;

function initializeProjectSearch() {
    if (!fileTree || projectSearchToolbar) return;

    projectSearchToolbar = createElement(
        "div",
        "project-search-toolbar"
    );

    projectSearchInput = createElement("input");
    projectSearchInput.type = "search";
    projectSearchInput.placeholder = "Search project files...";
    projectSearchInput.maxLength = 100;

    projectSearchInput.setAttribute(
        "aria-label",
        "Search all Python project files"
    );

    const searchButton = createElement(
        "button",
        "project-search-button",
        "Search"
    );

    searchButton.type = "button";

    const clearButton = createElement(
        "button",
        "project-search-clear",
        "Clear"
    );

    clearButton.type = "button";

    projectSearchResults = createElement(
        "div",
        "project-search-results"
    );

    searchButton.addEventListener("click", searchProject);

    projectSearchInput.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            searchProject();
        }
    });

    clearButton.addEventListener("click", () => {
        projectSearchInput.value = "";
        projectSearchResults.replaceChildren();
        fileTree.hidden = false;
    });

    projectSearchToolbar.append(
        projectSearchInput,
        searchButton,
        clearButton
    );

    fileTree.parentElement.insertBefore(
        projectSearchToolbar,
        fileTree
    );

    fileTree.parentElement.insertBefore(
        projectSearchResults,
        fileTree
    );
}


// =========================================
// SEARCH PROJECT API
// =========================================

async function searchProject() {
    if (!projectSearchInput || !projectSearchResults) return;

    const query = projectSearchInput.value.trim();

    if (!query) {
        projectSearchResults.textContent =
            "Enter a keyword to search.";
        return;
    }

    if (!currentProject) {
        projectSearchResults.textContent =
            "Scan a project before searching.";
        return;
    }

    projectSearchResults.replaceChildren();

    projectSearchResults.append(
        createElement("p", "search-loading", "Searching project...")
    );

    fileTree.hidden = true;

    try {
        const response = await fetch("/api/search", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ query })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.error || "Search failed.");
        }

        displaySearchResults(result);

    } catch (error) {
        projectSearchResults.replaceChildren();

        projectSearchResults.append(
            createElement("p", "search-error", error.message)
        );
    }
}


// =========================================
// DISPLAY SEARCH RESULTS
// =========================================

function displaySearchResults(result) {
    projectSearchResults.replaceChildren();

    const heading = createElement(
        "p",
        "search-summary",
        `${result.match_count} matches in ${result.files_searched} files`
    );

    projectSearchResults.append(heading);

    if (result.truncated) {
        projectSearchResults.append(
            createElement(
                "small",
                "search-notice",
                "Showing the first 200 matches. Narrow your search for more specific results."
            )
        );
    }

    if (result.matches.length === 0) {
        projectSearchResults.append(
            createElement(
                "p",
                "search-empty",
                "No matching lines found."
            )
        );

        return;
    }

    result.matches.forEach(match => {
        const file = currentProject.files.find(
            item => item.path === match.path
        );

        if (!file) return;

        const button = createElement(
            "button",
            "search-result"
        );

        button.type = "button";

        const path = createElement(
            "strong",
            "search-result-path",
            match.path
        );

        const line = createElement(
            "small",
            "search-result-line",
            `Line ${match.line}`
        );

        const preview = createElement(
            "span",
            "search-result-preview",
            match.preview
        );

        button.append(path, line, preview);

        button.addEventListener("click", async () => {
            await openProjectFile(file);

            navigateToLine(match.line);

            document.querySelectorAll(".explorer-file-button")
                .forEach(item => {
                    item.classList.toggle(
                        "active",
                        item.title === file.path
                    );
                });
        });

        projectSearchResults.append(button);
    });
}


// =========================================
// OPEN FILE API
// =========================================

async function openProjectFile(file) {
    selectedFile = file;

    if (selectedFileName) {
        selectedFileName.textContent = file.name;
    }

    if (selectedFileLanguage) {
        selectedFileLanguage.textContent = "Python";
    }

    showEmptyState(
        codeViewer,
        "Loading source code...",
        file.path
    );

    try {
        const response = await fetch("/api/open-file", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                relative_path: file.path
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.error || "Unable to open file.");
        }

        displayCode(result.content);
        displayFileAnalysis(file);

    } catch (error) {
        showEmptyState(
            codeViewer,
            "Unable to open file",
            error.message
        );

        clearAnalysisPanels();
    }
}


// =========================================
// DISPLAY SOURCE CODE
// =========================================

function displayCode(source) {
    if (!codeViewer) return;

    const pre = document.createElement("pre");
    pre.className = "line-numbers";
    pre.setAttribute("data-line", "");

    const code = document.createElement("code");
    code.className = "language-python";
    code.textContent = source;

    pre.appendChild(code);
    codeViewer.replaceChildren(pre);

    if (window.Prism) {
        Prism.highlightElement(code);
    }
}


// =========================================
// CODE NAVIGATION
// =========================================

function navigateToLine(lineNumber) {
    if (!codeViewer || !lineNumber || lineNumber < 1) {
        return;
    }

    const pre = codeViewer.querySelector("pre");

    if (!pre) return;

    const code = pre.querySelector("code");

    if (!code) return;

    pre.removeAttribute("data-line");
    pre.setAttribute("data-line", String(lineNumber));

    if (window.Prism) {
        Prism.highlightElement(code);
    }

    const lineHeight = parseFloat(
        getComputedStyle(code).lineHeight
    ) || 24;

    codeViewer.scrollTo({
        top: Math.max(0, (lineNumber - 1) * lineHeight),
        behavior: "smooth"
    });
}


// =========================================
// FILE ANALYSIS
// =========================================

function displayFileAnalysis(file) {
    displayAnalysisList(
        functionList,
        file.functions,
        "function",
        true
    );

    displayAnalysisList(
        classList,
        file.classes,
        "class",
        true
    );

    displayAnalysisList(
        importList,
        file.imports,
        "import",
        false
    );

    if (functionListCount) {
        functionListCount.textContent = file.functions.length;
    }

    if (classListCount) {
        classListCount.textContent = file.classes.length;
    }

    if (importListCount) {
        importListCount.textContent = file.imports.length;
    }
}


// =========================================
// ANALYSIS LIST RENDERER
// =========================================

function displayAnalysisList(container, items, type, clickable = false) {
    if (!container) return;

    container.replaceChildren();

    if (!items || items.length === 0) {
        container.append(
            createElement(
                "p",
                "analysis-empty",
                `No ${type}s detected.`
            )
        );

        return;
    }

    items.forEach(item => {
        const name = typeof item === "string"
            ? item
            : item.name;

        const line = typeof item === "object"
            ? item.line
            : null;

        const wrapper = createElement(
            clickable ? "button" : "div",
            clickable
                ? "analysis-item analysis-navigable"
                : "analysis-item"
        );

        if (clickable) {
            wrapper.type = "button";
            wrapper.title = `Go to line ${line}`;
        }

        wrapper.append(
            createElement("strong", "", name)
        );

        if (line !== null) {
            wrapper.append(
                createElement("small", "", `Line ${line}`)
            );
        }

        if (clickable && line) {
            wrapper.addEventListener("click", () => {
                navigateToLine(line);
            });
        }

        container.append(wrapper);
    });
}


// =========================================
// PROJECT SYNTAX ERRORS
// =========================================

function displayProjectErrors(files) {
    if (!errorList) return;

    errorList.replaceChildren();

    const errors = files.filter(file => file.syntax_error);

    if (errorCountElement) {
        errorCountElement.textContent = errors.length;
    }

    if (errors.length === 0) {
        errorList.append(
            createElement(
                "p",
                "analysis-empty",
                "No syntax or file analysis errors found."
            )
        );

        return;
    }

    errors.forEach(file => {
        const wrapper = createElement("div", "analysis-item");

        wrapper.append(
            createElement("strong", "", file.path)
        );

        wrapper.append(
            createElement("small", "", file.syntax_error)
        );

        errorList.append(wrapper);
    });
}


// =========================================
// CLEAR SELECTED FILE
// =========================================

function clearSelectedFile() {
    selectedFile = null;

    if (selectedFileName) {
        selectedFileName.textContent = "Code Viewer";
    }

    if (selectedFileLanguage) {
        selectedFileLanguage.textContent = "Python";
    }

    showEmptyState(
        codeViewer,
        "No file selected",
        "Select a Python file from the project explorer."
    );

    clearAnalysisPanels();
}


// =========================================
// INITIALIZE APPLICATION
// =========================================

navigateToPage("overview");

initializeProjectSearch();

console.log("CodeAtlas initialized successfully.");




// =========================================
// DEPENDENCY GRAPH
// =========================================

const graphCanvas = document.getElementById("graph-canvas");
const dependencySvg = document.getElementById("dependency-svg");
const graphEmpty = document.getElementById("graph-empty");

const graphNodeCount = document.getElementById("graph-node-count");
const graphEdgeCount = document.getElementById("graph-edge-count");
const graphIsolatedCount = document.getElementById("graph-isolated-count");

const graphProjectName = document.getElementById("graph-project-name");
const graphStatus = document.getElementById("graph-status");
const graphFileDetails = document.getElementById("graph-file-details");

const refreshGraphButton = document.getElementById("refresh-graph");
const fitGraphButton = document.getElementById("fit-graph");

let currentGraph = null;
let selectedGraphNode = null;


// SVG helper
function createSvgElement(tag, attributes = {}) {
    const element = document.createElementNS(
        "http://www.w3.org/2000/svg",
        tag
    );

    Object.entries(attributes).forEach(([key, value]) => {
        element.setAttribute(key, value);
    });

    return element;
}


// Graph status
function updateGraphStatus(message, type = "normal") {
    if (!graphStatus) return;

    graphStatus.textContent = message;
    graphStatus.dataset.status = type;
}


// Graph empty state
function showGraphEmptyState(title, description) {
    if (graphEmpty) {
        graphEmpty.hidden = false;

        const heading = graphEmpty.querySelector("h3");
        const paragraph = graphEmpty.querySelector("p");

        if (heading) heading.textContent = title;
        if (paragraph) paragraph.textContent = description;
    }

    if (dependencySvg) {
        dependencySvg.replaceChildren();
        dependencySvg.removeAttribute("viewBox");
    }

    if (graphFileDetails) {
        showEmptyState(
            graphFileDetails,
            "No file selected",
            "Select a node to inspect its details."
        );
    }
}


// Load graph from backend
async function loadDependencyGraph() {
    if (!dependencySvg) return;

    updateGraphStatus("Loading graph...", "loading");

    try {
        const response = await fetch("/api/dependency-graph");
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.error || "Unable to load dependency graph."
            );
        }

        currentGraph = result.graph;

        if (!currentGraph || !Array.isArray(currentGraph.nodes)) {
            throw new Error("The backend returned an invalid graph.");
        }

        renderDependencyGraph(currentGraph);

        if (graphProjectName) {
            graphProjectName.textContent =
                projectNameElement?.textContent || "Scanned project";
        }

        updateGraphStatus("Graph loaded", "online");

    } catch (error) {
        currentGraph = null;

        const message = error.message.includes("Scan a project first")
            ? "Scan a project in Code Explorer to view its dependencies."
            : error.message;

        showGraphEmptyState("No graph available", message);

        if (
            graphNodeCount &&
            graphEdgeCount &&
            graphIsolatedCount
        ) {
            graphNodeCount.textContent = "0";
            graphEdgeCount.textContent = "0";
            graphIsolatedCount.textContent = "0";
        }

        updateGraphStatus(
            error.message.includes("Scan a project first")
                ? "Waiting for scan"
                : "Graph unavailable",
            "error"
        );
    }
}


// Render graph
function renderDependencyGraph(graph) {
    if (!dependencySvg) return;

    const nodes = graph.nodes || [];
    const edges = graph.edges || [];

    dependencySvg.replaceChildren();

    if (nodes.length === 0) {
        showGraphEmptyState(
            "No Python files found",
            "This project does not contain any scanned Python files."
        );

        graphNodeCount.textContent = "0";
        graphEdgeCount.textContent = "0";
        graphIsolatedCount.textContent = "0";
        return;
    }

    if (graphEmpty) {
        graphEmpty.hidden = true;
    }

    const columns = Math.min(3, Math.max(1, nodes.length));
    const rows = Math.ceil(nodes.length / columns);

    const nodeWidth = 220;
    const nodeHeight = 88;
    const horizontalGap = 300;
    const verticalGap = 150;

    const width = Math.max(900, columns * horizontalGap + 80);
    const height = Math.max(500, rows * verticalGap + 100);

    dependencySvg.setAttribute(
        "viewBox",
        `0 0 ${width} ${height}`
    );

    dependencySvg.setAttribute(
        "preserveAspectRatio",
        "xMidYMid meet"
    );

    const positions = new Map();

    nodes.forEach((node, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);

        positions.set(node.id, {
            x: 40 + column * horizontalGap,
            y: 40 + row * verticalGap
        });
    });

    // Draw only relationships supplied by the backend.
    const connectedNodeIds = new Set();

    edges.forEach(edge => {
        const sourceId = edge.source ?? edge.from;
        const targetId = edge.target ?? edge.to;

        const source = positions.get(sourceId);
        const target = positions.get(targetId);

        if (!source || !target) return;

        connectedNodeIds.add(sourceId);
        connectedNodeIds.add(targetId);

        const line = createSvgElement("line", {
            x1: source.x + nodeWidth / 2,
            y1: source.y + nodeHeight / 2,
            x2: target.x + nodeWidth / 2,
            y2: target.y + nodeHeight / 2,
            class: "graph-edge"
        });

        dependencySvg.append(line);
    });

    // Draw file nodes.
    nodes.forEach(node => {
        const position = positions.get(node.id);

        const group = createSvgElement("g", {
            class: "graph-node",
            tabindex: "0",
            role: "button",
            "aria-label": `Select ${node.label || node.path}`
        });

        group.dataset.nodeId = node.id;

        const rectangle = createSvgElement("rect", {
            x: position.x,
            y: position.y,
            width: nodeWidth,
            height: nodeHeight,
            rx: 12,
            class: "graph-node-rect"
        });

        const title = createSvgElement("text", {
            x: position.x + 16,
            y: position.y + 29,
            class: "graph-node-title"
        });

        title.textContent = node.label || node.path;

        const subtitle = createSvgElement("text", {
            x: position.x + 16,
            y: position.y + 53,
            class: "graph-node-subtitle"
        });

        const functionCount = node.functions ?? 0;
        const classCount = node.classes ?? 0;
        const importCount = node.imports ?? 0;

        subtitle.textContent =
            `${functionCount} functions · ${classCount} classes · ${importCount} imports`;

        group.append(rectangle, title, subtitle);

        group.addEventListener("click", () => {
            selectGraphNode(node);
        });

        group.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                selectGraphNode(node);
            }
        });

        dependencySvg.append(group);
    });

    const isolatedCount = nodes.length - connectedNodeIds.size;

    if (graphNodeCount) {
        graphNodeCount.textContent = nodes.length;
    }

    if (graphEdgeCount) {
        graphEdgeCount.textContent = edges.length;
    }

    if (graphIsolatedCount) {
        graphIsolatedCount.textContent = isolatedCount;
    }

    selectedGraphNode = null;

    if (graphFileDetails) {
        showEmptyState(
            graphFileDetails,
            "No file selected",
            "Select a node to inspect its details."
        );
    }
}


// Select a graph node
function selectGraphNode(node) {
    selectedGraphNode = node;

    dependencySvg
        ?.querySelectorAll(".graph-node")
        .forEach(element => {
            element.classList.toggle(
                "selected",
                element.dataset.nodeId === node.id
            );
        });

    if (!graphFileDetails) return;

    graphFileDetails.replaceChildren();

    const icon = createElement(
        "div",
        "graph-detail-icon",
        "🐍"
    );

    const name = createElement(
        "h3",
        "graph-detail-name",
        node.label || node.path
    );

    const path = createElement(
        "p",
        "graph-detail-path",
        node.path || "Path unavailable"
    );

    const stats = createElement("div", "graph-detail-stats");

    const details = [
        ["Functions", node.functions ?? 0],
        ["Classes", node.classes ?? 0],
        ["Imports", node.imports ?? 0]
    ];

    details.forEach(([label, value]) => {
        const item = createElement("div", "graph-detail-stat");

        item.append(
            createElement("span", "", label),
            createElement("strong", "", String(value))
        );

        stats.append(item);
    });

    const section = createElement(
        "div",
        "graph-detail-section"
    );

    section.append(
        createElement("h4", "", "File information"),
        createElement(
            "p",
            "",
            "This node represents a Python file detected during project scanning."
        )
    );

    const openButton = createElement(
        "button",
        "primary-button",
        "Open in Code Explorer →"
    );

    openButton.type = "button";

    openButton.addEventListener("click", async () => {
        if (!currentProject || !node.path) return;

        const file = currentProject.files.find(
            item => item.path === node.path
        );

        if (!file) {
            updateGraphStatus(
                "File is not available in the current scan",
                "error"
            );
            return;
        }

        navigateToPage("explorer");

        await openProjectFile(file);

        document.querySelectorAll(".explorer-file-button")
            .forEach(button => {
                button.classList.toggle(
                    "active",
                    button.title === file.path
                );
            });
    });

    graphFileDetails.append(
        icon,
        name,
        path,
        stats,
        section,
        openButton
    );
}


// Refresh graph
refreshGraphButton?.addEventListener("click", () => {
    loadDependencyGraph();
});


// Fit graph to its default layout
fitGraphButton?.addEventListener("click", () => {
    if (!currentGraph) return;

    renderDependencyGraph(currentGraph);
});


