import { useCallback, useEffect, useState } from "react";
import {
    Activity,
    AlertCircle,
    BarChart3,
    CheckCircle2,
    Database,
    FileSpreadsheet,
    FileUp,
    LayoutDashboard,
    LogOut,
    Moon,
    Settings,
    Sparkles,
    Sun,
    Upload,
    Users,
    X
} from "lucide-react";

import {
    createDataset,
    deleteDataset,
    getCurrentUser,
    getDatasetDashboard,
    getDatasets,
    getStoredUser,
    logout,
    updateDataset
} from "./api";

import "./App.css";
import "./product-ui.css";
import "./product-experience.css";
import AiAnalystPage from "./AiAnalystPage.jsx";
import AuthPage from "./AuthPage.jsx";
import DashboardExperience from "./DashboardExperience.jsx";
import AnalyticsPage from "./AnalyticsPage.jsx";
import DatasetsPage from "./DatasetsPage.jsx";
import WorkspacePages from "./WorkspacePages.jsx";
import DatasetColumnsManager from "./DatasetColumnsManager.jsx";
import DatasetRecordsModal from "./DatasetRecordsModal.jsx";
import ImportModal from "./ImportModal.jsx";

const PAGE_TITLES = {
    dashboard: "Dashboard",
    "ai-analyst": "AI Data Analyst",
    datasets: "Datasets",
    analytics: "Analytics",
    sources: "Data Sources",
    alerts: "Alerts",
    reports: "Reports",
    users: "Users",
    audit: "Audit Logs",
    settings: "Settings"
};

function pickPreferredDatasetId(datasetList, currentSelectedId) {
    if (!Array.isArray(datasetList) || datasetList.length === 0) return "";
    if (
        currentSelectedId &&
        datasetList.some((ds) => String(ds.id) === String(currentSelectedId))
    ) {
        return String(currentSelectedId);
    }
    const populated = datasetList.find((ds) => Number(ds.record_count || 0) > 0);
    return String((populated || datasetList[0]).id);
}

function App() {
    const [user, setUser] = useState(getStoredUser);
    const [theme, setTheme] = useState(() => {
        try {
            return localStorage.getItem("datapulse-theme") || "light";
        } catch {
            return "light";
        }
    });

    useEffect(() => {
        document.documentElement.dataset.theme = theme;
        document.body.dataset.theme = theme;
        try {
            localStorage.setItem("datapulse-theme", theme);
        } catch {
            // Theme remains usable for this session if storage is unavailable.
        }
    }, [theme]);

    const [activePage, setActivePage] = useState("dashboard");
    const [selectedDatasetId, setSelectedDatasetId] = useState("");
    const [pendingAiQuestion, setPendingAiQuestion] = useState("");
    const [profileMenuOpen, setProfileMenuOpen] = useState(false);

    const [columnsDataset, setColumnsDataset] = useState(null);
    const [recordsDataset, setRecordsDataset] = useState(null);

    const [dashboardData, setDashboardData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const [datasets, setDatasets] = useState([]);
    const [datasetsLoading, setDatasetsLoading] = useState(false);
    const [datasetsError, setDatasetsError] = useState("");

    // Import modal state
    const [showImportModal, setShowImportModal] = useState(false);
    const [importTargetDatasetId, setImportTargetDatasetId] = useState("");

    // Create dataset modal state
    const [showCreateDatasetModal, setShowCreateDatasetModal] = useState(false);
    const [datasetName, setDatasetName] = useState("");
    const [datasetDescription, setDatasetDescription] = useState("");
    const [datasetSourceType, setDatasetSourceType] = useState("csv");
    const [createDatasetLoading, setCreateDatasetLoading] = useState(false);
    const [createDatasetError, setCreateDatasetError] = useState("");
    const [createDatasetSuccess, setCreateDatasetSuccess] = useState("");

    // Edit dataset modal state
    const [showEditDatasetModal, setShowEditDatasetModal] = useState(false);
    const [editingDatasetId, setEditingDatasetId] = useState(null);
    const [editDatasetName, setEditDatasetName] = useState("");
    const [editDatasetDescription, setEditDatasetDescription] = useState("");
    const [editDatasetSourceType, setEditDatasetSourceType] = useState("csv");
    const [editDatasetStatus, setEditDatasetStatus] = useState("pending");
    const [editDatasetLoading, setEditDatasetLoading] = useState(false);
    const [editDatasetError, setEditDatasetError] = useState("");
    const [editDatasetSuccess, setEditDatasetSuccess] = useState("");

    const handleSessionExpired = useCallback(() => {
        logout();
        setUser(null);
        setDashboardData(null);
        setDatasets([]);
        setSelectedDatasetId("");
        setActivePage("dashboard");
        setProfileMenuOpen(false);
    }, []);

    // Verify stored token on boot
    useEffect(() => {
        if (!user) return;
        let ignore = false;
        getCurrentUser()
            .then((res) => {
                if (!ignore && res?.user) {
                    setUser(res.user);
                    localStorage.setItem("user", JSON.stringify(res.user));
                }
            })
            .catch((err) => {
                if (!ignore && err.response?.status === 401) {
                    handleSessionExpired();
                }
            });
        return () => {
            ignore = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Load datasets list and active dashboard when authenticated & viewing workspace data views
    useEffect(() => {
        if (!user) return;
        if (!["dashboard", "ai-analyst", "analytics", "datasets", "reports"].includes(activePage)) return;

        let ignore = false;
        async function loadWorkspaceData() {
            if (activePage === "datasets") {
                setDatasetsLoading(true);
                setDatasetsError("");
            } else {
                setLoading(true);
                setError("");
            }

            try {
                const datasetResponse = await getDatasets();
                if (ignore) return;
                const availableDatasets = Array.isArray(datasetResponse)
                    ? datasetResponse
                    : datasetResponse.datasets || [];
                setDatasets(availableDatasets);

                const nextId = pickPreferredDatasetId(availableDatasets, selectedDatasetId);
                if (nextId && nextId !== selectedDatasetId) {
                    setSelectedDatasetId(nextId);
                }

                if (activePage === "dashboard" || activePage === "analytics") {
                    if (availableDatasets.length === 0) {
                        setDashboardData(null);
                        setError("");
                        return;
                    }
                    const data = await getDatasetDashboard(nextId);
                    if (!ignore) setDashboardData(data);
                }
            } catch (err) {
                if (ignore) return;
                if (err.response?.status === 401) {
                    handleSessionExpired();
                    setError("Your session has expired. Please log in again.");
                    return;
                }
                const message =
                    err.response?.data?.error ||
                    (activePage === "datasets"
                        ? "Unable to load datasets."
                        : "Unable to load dashboard data.");
                if (activePage === "datasets") {
                    setDatasetsError(message);
                } else {
                    setError(message);
                }
            } finally {
                if (!ignore) {
                    setLoading(false);
                    setDatasetsLoading(false);
                }
            }
        }

        loadWorkspaceData();
        return () => {
            ignore = true;
        };
    }, [user, activePage, selectedDatasetId, handleSessionExpired]);

    async function refreshWorkspaceAfterMutation(targetId = null) {
        const refreshedDatasets = await getDatasets();
        const datasetList = Array.isArray(refreshedDatasets)
            ? refreshedDatasets
            : refreshedDatasets.datasets || [];
        setDatasets(datasetList);

        const nextId = pickPreferredDatasetId(
            datasetList,
            targetId || selectedDatasetId
        );
        setSelectedDatasetId(nextId);

        if (nextId) {
            const dash = await getDatasetDashboard(nextId);
            setDashboardData(dash);
        } else {
            setDashboardData(null);
        }
    }

    function handleAuthenticated(authenticatedUser) {
        setUser(authenticatedUser);
        setSelectedDatasetId("");
        setError("");
    }

    function handleLogout() {
        handleSessionExpired();
        setError("");
        setDatasetsError("");
    }

    function navigateTo(page) {
        setProfileMenuOpen(false);
        setActivePage(page);
    }

    async function handleSelectDataset(datasetId) {
        if (!datasetId) return;
        setSelectedDatasetId(String(datasetId));
        try {
            setLoading(true);
            setError("");
            const data = await getDatasetDashboard(datasetId);
            setDashboardData(data);
        } catch (err) {
            setError(err.response?.data?.error || "Unable to load the selected dataset.");
        } finally {
            setLoading(false);
        }
    }

    function handleViewDatasetDashboard(datasetId) {
        setSelectedDatasetId(String(datasetId));
        setActivePage("dashboard");
    }

    // Create dataset handlers
    function openCreateDatasetModal() {
        setDatasetName("");
        setDatasetDescription("");
        setDatasetSourceType("csv");
        setCreateDatasetError("");
        setCreateDatasetSuccess("");
        setShowCreateDatasetModal(true);
    }

    function closeCreateDatasetModal() {
        if (createDatasetLoading) return;
        setShowCreateDatasetModal(false);
        setCreateDatasetError("");
        setCreateDatasetSuccess("");
    }

    async function handleCreateDataset(event) {
        if (event) event.preventDefault();
        setCreateDatasetError("");
        setCreateDatasetSuccess("");
        if (!datasetName.trim()) {
            setCreateDatasetError("Dataset name is required.");
            return;
        }
        try {
            setCreateDatasetLoading(true);
            const result = await createDataset({
                name: datasetName.trim(),
                description: datasetDescription.trim() || null,
                source_type: datasetSourceType
            });
            setCreateDatasetSuccess(result.message || "Dataset created successfully.");
            await refreshWorkspaceAfterMutation(result.dataset?.id);
            setTimeout(() => {
                setShowCreateDatasetModal(false);
                setCreateDatasetSuccess("");
                if (result.dataset) {
                    setColumnsDataset(result.dataset);
                }
            }, 600);
        } catch (err) {
            if (err.response?.status === 401) {
                handleSessionExpired();
                return;
            }
            setCreateDatasetError(err.response?.data?.error || "Unable to create dataset.");
        } finally {
            setCreateDatasetLoading(false);
        }
    }

    // Edit dataset handlers
    function openEditDatasetModal(dataset) {
        setEditingDatasetId(dataset.id);
        setEditDatasetName(dataset.name || "");
        setEditDatasetDescription(dataset.description || "");
        setEditDatasetSourceType(dataset.source_type || "csv");
        setEditDatasetStatus(dataset.status || "pending");
        setEditDatasetError("");
        setEditDatasetSuccess("");
        setShowEditDatasetModal(true);
    }

    function closeEditDatasetModal() {
        if (editDatasetLoading) return;
        setShowEditDatasetModal(false);
        setEditingDatasetId(null);
        setEditDatasetError("");
        setEditDatasetSuccess("");
    }

    async function handleUpdateDataset(event) {
        if (event) event.preventDefault();
        setEditDatasetError("");
        setEditDatasetSuccess("");
        if (!editDatasetName.trim()) {
            setEditDatasetError("Dataset name is required.");
            return;
        }
        if (!editingDatasetId) {
            setEditDatasetError("No dataset selected.");
            return;
        }
        try {
            setEditDatasetLoading(true);
            const result = await updateDataset(editingDatasetId, {
                name: editDatasetName.trim(),
                description: editDatasetDescription.trim() || null,
                source_type: editDatasetSourceType,
                status: editDatasetStatus
            });
            setEditDatasetSuccess(result.message || "Dataset updated successfully.");
            await refreshWorkspaceAfterMutation(editingDatasetId);
            setTimeout(() => {
                setShowEditDatasetModal(false);
                setEditingDatasetId(null);
                setEditDatasetSuccess("");
            }, 600);
        } catch (err) {
            if (err.response?.status === 401) {
                handleSessionExpired();
                return;
            }
            setEditDatasetError(err.response?.data?.error || "Unable to update dataset.");
        } finally {
            setEditDatasetLoading(false);
        }
    }

    async function handleDeleteDataset(datasetId) {
        try {
            await deleteDataset(datasetId);
            const nextPreferred =
                String(selectedDatasetId) === String(datasetId) ? "" : selectedDatasetId;
            await refreshWorkspaceAfterMutation(nextPreferred);
        } catch (err) {
            setDatasetsError(err.response?.data?.error || "Unable to delete dataset.");
        }
    }

    // Open import modal (optionally targeted to a specific dataset)
    async function openImportModal(explicitDatasetId = null) {
        let currentDatasets = datasets;
        if (currentDatasets.length === 0) {
            try {
                const res = await getDatasets();
                currentDatasets = Array.isArray(res) ? res : res.datasets || [];
                setDatasets(currentDatasets);
            } catch {
                currentDatasets = [];
            }
        }
        if (currentDatasets.length === 0) {
            openCreateDatasetModal();
            return;
        }
        const preferred =
            (explicitDatasetId && String(explicitDatasetId)) ||
            selectedDatasetId ||
            String(currentDatasets[0].id);
        setImportTargetDatasetId(preferred);
        setShowImportModal(true);
    }

    function handleAskAiFromDashboard(questionText) {
        setPendingAiQuestion(questionText);
        setActivePage("ai-analyst");
    }

    function toggleTheme() {
        setTheme((current) => (current === "light" ? "dark" : "light"));
    }

    // =========================
    // AUTH SCREEN (AURORA)
    // =========================
    if (!user) {
        return (
            <AuthPage
                theme={theme}
                onToggleTheme={toggleTheme}
                onAuthenticated={handleAuthenticated}
            />
        );
    }

    const canManage = user.role === "admin" || user.role === "analyst";

    return (
        <>
            <div className="app">
                <aside className="sidebar dp-no-print">
                    <div className="sidebar-logo">
                        <div className="logo-mark">DP</div>
                        <div>
                            <h1>DataPulse</h1>
                            <span>AI Analytics Platform</span>
                        </div>
                    </div>

                    <nav className="sidebar-nav">
                        <p className="nav-section-title">MAIN</p>

                        <button
                            type="button"
                            className={`nav-item ${activePage === "dashboard" ? "active" : ""}`}
                            onClick={() => navigateTo("dashboard")}
                        >
                            <LayoutDashboard size={19} />
                            <span>Dashboard</span>
                        </button>

                        <button
                            type="button"
                            className={`nav-item ${activePage === "ai-analyst" ? "active" : ""}`}
                            onClick={() => navigateTo("ai-analyst")}
                        >
                            <Sparkles size={19} />
                            <span>AI Analyst</span>
                        </button>

                        <button
                            type="button"
                            className={`nav-item ${activePage === "datasets" ? "active" : ""}`}
                            onClick={() => navigateTo("datasets")}
                        >
                            <Database size={19} />
                            <span>Datasets</span>
                        </button>

                        <button
                            type="button"
                            className={`nav-item ${activePage === "analytics" ? "active" : ""}`}
                            onClick={() => navigateTo("analytics")}
                        >
                            <BarChart3 size={19} />
                            <span>Analytics</span>
                        </button>

                        <p className="nav-section-title">DATA</p>

                        {canManage && (
                            <button
                                type="button"
                                className="nav-item"
                                onClick={() => openImportModal()}
                            >
                                <Upload size={19} />
                                <span>Import Data</span>
                            </button>
                        )}

                        <button
                            type="button"
                            className={`nav-item ${activePage === "sources" ? "active" : ""}`}
                            onClick={() => navigateTo("sources")}
                        >
                            <FileSpreadsheet size={19} />
                            <span>Data Sources</span>
                        </button>

                        <button
                            type="button"
                            className={`nav-item ${activePage === "alerts" ? "active" : ""}`}
                            onClick={() => navigateTo("alerts")}
                        >
                            <AlertCircle size={19} />
                            <span>Alerts</span>
                        </button>

                        <button
                            type="button"
                            className={`nav-item ${activePage === "reports" ? "active" : ""}`}
                            onClick={() => navigateTo("reports")}
                        >
                            <FileUp size={19} />
                            <span>Reports</span>
                        </button>

                        <p className="nav-section-title">SYSTEM</p>

                        {user.role === "admin" && (
                            <button
                                type="button"
                                className={`nav-item ${activePage === "users" ? "active" : ""}`}
                                onClick={() => navigateTo("users")}
                            >
                                <Users size={19} />
                                <span>Users</span>
                            </button>
                        )}

                        {user.role !== "viewer" && (
                            <button
                                type="button"
                                className={`nav-item ${activePage === "audit" ? "active" : ""}`}
                                onClick={() => navigateTo("audit")}
                            >
                                <Activity size={19} />
                                <span>Audit Logs</span>
                            </button>
                        )}

                        <button
                            type="button"
                            className={`nav-item ${activePage === "settings" ? "active" : ""}`}
                            onClick={() => navigateTo("settings")}
                        >
                            <Settings size={19} />
                            <span>Settings</span>
                        </button>
                    </nav>

                    <div className="sidebar-footer">
                        <div className="profile-avatar">
                            {user.name?.charAt(0).toUpperCase() || "B"}
                        </div>
                        <div className="user-info">
                            <strong>{user.name}</strong>
                            <span>{user.role}</span>
                        </div>
                    </div>
                </aside>

                <main className="main-content">
                    <header className="topbar dp-no-print">
                        <div>
                            <p className="breadcrumb">
                                Workspace / {PAGE_TITLES[activePage] || "Workspace"}
                            </p>
                            <h2>{PAGE_TITLES[activePage] || "Workspace"}</h2>
                        </div>

                        <div className="topbar-actions">
                            <button
                                type="button"
                                className="dp-theme-toggle"
                                onClick={toggleTheme}
                                aria-label={
                                    theme === "light"
                                        ? "Switch to dark mode"
                                        : "Switch to light mode"
                                }
                                title={
                                    theme === "light"
                                        ? "Switch to dark mode"
                                        : "Switch to light mode"
                                }
                            >
                                {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
                                <span>{theme === "light" ? "Dark mode" : "Light mode"}</span>
                            </button>

                            <div className="dp-profile-menu-wrap">
                                <button
                                    type="button"
                                    className="profile-button"
                                    onClick={() => setProfileMenuOpen((open) => !open)}
                                    aria-expanded={profileMenuOpen}
                                >
                                    <span className="profile-avatar">
                                        {user.name?.charAt(0).toUpperCase() || "B"}
                                    </span>
                                    <span>{user.name}</span>
                                </button>
                                {profileMenuOpen && (
                                    <div className="dp-profile-popover">
                                        <div className="dp-profile-popover-head">
                                            <strong>{user.name}</strong>
                                            <small>{user.email}</small>
                                            <span className="dp-role">{user.role}</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => navigateTo("settings")}
                                        >
                                            <Settings size={14} /> Workspace settings
                                        </button>
                                        <button
                                            type="button"
                                            className="danger"
                                            onClick={handleLogout}
                                        >
                                            <LogOut size={14} /> Sign out
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </header>

                    {activePage === "dashboard" && (
                        <DashboardExperience
                            user={user}
                            dashboardData={dashboardData}
                            datasets={datasets}
                            loading={loading}
                            error={error}
                            onImport={() => openImportModal(selectedDatasetId)}
                            onCreate={openCreateDatasetModal}
                            onNavigate={navigateTo}
                            onSelectDataset={handleSelectDataset}
                            onManageColumns={(ds) => setColumnsDataset(ds)}
                            onInspectRecords={(ds) => setRecordsDataset(ds)}
                            onAskAi={handleAskAiFromDashboard}
                        />
                    )}

                    {activePage === "ai-analyst" && (
                        <AiAnalystPage
                            datasets={datasets}
                            selectedDatasetId={selectedDatasetId}
                            onSelectDataset={handleSelectDataset}
                            onImport={() => openImportModal(selectedDatasetId)}
                            initialQuestion={pendingAiQuestion}
                            onClearInitialQuestion={() => setPendingAiQuestion("")}
                        />
                    )}

                    {activePage === "datasets" && (
                        <DatasetsPage
                            user={user}
                            datasets={datasets}
                            loading={datasetsLoading}
                            error={datasetsError}
                            onCreate={openCreateDatasetModal}
                            onEdit={openEditDatasetModal}
                            onDelete={handleDeleteDataset}
                            onManageColumns={(ds) => setColumnsDataset(ds)}
                            onViewDashboard={handleViewDatasetDashboard}
                            onImportForDataset={(id) => openImportModal(id)}
                            onInspectRecords={(ds) => setRecordsDataset(ds)}
                        />
                    )}

                    {activePage === "analytics" && (
                        <AnalyticsPage
                            dashboardData={dashboardData}
                            datasets={datasets}
                            loading={loading}
                            error={error}
                            onSelectDataset={handleSelectDataset}
                            onImport={() => openImportModal(selectedDatasetId)}
                            onCreate={openCreateDatasetModal}
                        />
                    )}

                    {["sources", "alerts", "reports", "users", "audit", "settings"].includes(
                        activePage
                    ) && (
                        <WorkspacePages
                            key={activePage}
                            page={activePage}
                            user={user}
                            theme={theme}
                            onToggleTheme={toggleTheme}
                            onLogout={handleLogout}
                            datasets={datasets}
                            selectedDatasetId={selectedDatasetId}
                            onSelectDataset={handleSelectDataset}
                        />
                    )}
                </main>
            </div>

            {/* EDIT DATASET MODAL */}
            {showEditDatasetModal && (
                <div
                    className="import-modal-overlay"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) closeEditDatasetModal();
                    }}
                >
                    <div className="import-modal">
                        <div className="import-modal-header">
                            <div>
                                <p className="card-eyebrow">DATASET</p>
                                <h3>Edit dataset</h3>
                                <p>Update the dataset details for your organization.</p>
                            </div>
                            <button
                                type="button"
                                className="modal-close-button"
                                onClick={closeEditDatasetModal}
                                disabled={editDatasetLoading}
                            >
                                <X size={19} />
                            </button>
                        </div>

                        <form onSubmit={handleUpdateDataset}>
                            <div className="import-modal-body">
                                <div className="import-field">
                                    <label>Dataset name</label>
                                    <input
                                        type="text"
                                        value={editDatasetName}
                                        onChange={(e) => setEditDatasetName(e.target.value)}
                                        placeholder="e.g. Monthly Sales"
                                        disabled={editDatasetLoading}
                                    />
                                </div>

                                <div className="import-field">
                                    <label>Description</label>
                                    <textarea
                                        value={editDatasetDescription}
                                        onChange={(e) => setEditDatasetDescription(e.target.value)}
                                        placeholder="Describe this dataset..."
                                        rows={3}
                                        disabled={editDatasetLoading}
                                    />
                                </div>

                                <div className="import-field">
                                    <label>Source type</label>
                                    <select
                                        value={editDatasetSourceType}
                                        onChange={(e) => setEditDatasetSourceType(e.target.value)}
                                        disabled={editDatasetLoading}
                                    >
                                        <option value="csv">CSV</option>
                                        <option value="json">JSON</option>
                                        <option value="api">API</option>
                                    </select>
                                </div>

                                <div className="import-field">
                                    <label>Status</label>
                                    <select
                                        value={editDatasetStatus}
                                        onChange={(e) => setEditDatasetStatus(e.target.value)}
                                        disabled={editDatasetLoading}
                                    >
                                        <option value="pending">Pending</option>
                                        <option value="processing">Processing</option>
                                        <option value="ready">Ready</option>
                                        <option value="failed">Failed</option>
                                    </select>
                                </div>

                                {editDatasetError && (
                                    <div className="import-message error">
                                        <AlertCircle size={18} />
                                        <div>
                                            <strong>Update failed</strong>
                                            <p>{editDatasetError}</p>
                                        </div>
                                    </div>
                                )}

                                {editDatasetSuccess && (
                                    <div className="import-message success">
                                        <CheckCircle2 size={18} />
                                        <div>
                                            <strong>Dataset updated</strong>
                                            <p>{editDatasetSuccess}</p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="import-modal-footer">
                                <button
                                    type="button"
                                    className="modal-cancel-button"
                                    onClick={closeEditDatasetModal}
                                    disabled={editDatasetLoading}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="primary-button modal-upload-button"
                                    disabled={editDatasetLoading}
                                >
                                    {editDatasetLoading ? "Saving..." : "Save Changes"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* CREATE DATASET MODAL */}
            {showCreateDatasetModal && (
                <div
                    className="import-modal-overlay"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) closeCreateDatasetModal();
                    }}
                >
                    <div className="import-modal">
                        <div className="import-modal-header">
                            <div>
                                <p className="card-eyebrow">DATASET</p>
                                <h3>Create dataset</h3>
                                <p>Create a new dataset, then define columns or import a CSV/JSON file.</p>
                            </div>
                            <button
                                type="button"
                                className="modal-close-button"
                                onClick={closeCreateDatasetModal}
                                disabled={createDatasetLoading}
                            >
                                <X size={19} />
                            </button>
                        </div>

                        <form onSubmit={handleCreateDataset}>
                            <div className="import-modal-body">
                                <div className="import-field">
                                    <label>Dataset name</label>
                                    <input
                                        type="text"
                                        value={datasetName}
                                        onChange={(e) => setDatasetName(e.target.value)}
                                        placeholder="e.g. Monthly Sales"
                                        disabled={createDatasetLoading}
                                    />
                                </div>

                                <div className="import-field">
                                    <label>Description</label>
                                    <textarea
                                        value={datasetDescription}
                                        onChange={(e) => setDatasetDescription(e.target.value)}
                                        placeholder="Describe this dataset..."
                                        rows={3}
                                        disabled={createDatasetLoading}
                                    />
                                </div>

                                <div className="import-field">
                                    <label>Source type</label>
                                    <select
                                        value={datasetSourceType}
                                        onChange={(e) => setDatasetSourceType(e.target.value)}
                                        disabled={createDatasetLoading}
                                    >
                                        <option value="csv">CSV</option>
                                        <option value="json">JSON</option>
                                        <option value="api">API</option>
                                    </select>
                                </div>

                                {createDatasetError && (
                                    <div className="import-message error">
                                        <AlertCircle size={18} />
                                        <div>
                                            <strong>Creation failed</strong>
                                            <p>{createDatasetError}</p>
                                        </div>
                                    </div>
                                )}

                                {createDatasetSuccess && (
                                    <div className="import-message success">
                                        <CheckCircle2 size={18} />
                                        <div>
                                            <strong>Dataset created</strong>
                                            <p>{createDatasetSuccess}</p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="import-modal-footer">
                                <button
                                    type="button"
                                    className="modal-cancel-button"
                                    onClick={closeCreateDatasetModal}
                                    disabled={createDatasetLoading}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="primary-button modal-upload-button"
                                    disabled={createDatasetLoading}
                                >
                                    {createDatasetLoading ? "Creating..." : "Create Dataset"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showImportModal && (
                <ImportModal
                    datasets={datasets}
                    initialDatasetId={importTargetDatasetId}
                    onClose={() => setShowImportModal(false)}
                    onImported={async (dsId) => {
                        await refreshWorkspaceAfterMutation(dsId);
                    }}
                    onOpenColumns={(ds) => {
                        setShowImportModal(false);
                        setColumnsDataset(ds);
                    }}
                />
            )}

            {columnsDataset && (
                <DatasetColumnsManager
                    dataset={columnsDataset}
                    onClose={() => setColumnsDataset(null)}
                    onColumnsChanged={async (dsId) => {
                        await refreshWorkspaceAfterMutation(dsId);
                    }}
                />
            )}

            {recordsDataset && (
                <DatasetRecordsModal
                    dataset={recordsDataset}
                    user={user}
                    onClose={() => setRecordsDataset(null)}
                    onRecordsChanged={async (dsId) => {
                        await refreshWorkspaceAfterMutation(dsId);
                    }}
                />
            )}
        </>
    );
}

export default App;
