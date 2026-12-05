import { useMemo, useState } from "react";
import {
    BarChart3,
    Columns3,
    Database,
    Edit3,
    Plus,
    Search,
    Table2,
    Trash2,
    Upload
} from "lucide-react";
import { formatNumber } from "./analyticsHelpers.js";

export default function DatasetsPage({
    user,
    datasets = [],
    loading,
    error,
    onCreate,
    onEdit,
    onDelete,
    onManageColumns,
    onViewDashboard,
    onImportForDataset,
    onInspectRecords
}) {
    const [searchQuery, setSearchQuery] = useState("");
    const [sourceFilter, setSourceFilter] = useState("all");
    const [statusFilter, setStatusFilter] = useState("all");
    const [deletingId, setDeletingId] = useState(null);

    const canManage = user?.role === "admin" || user?.role === "analyst";

    const filteredDatasets = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        return datasets.filter((dataset) => {
            const matchesQuery =
                !query ||
                dataset.name?.toLowerCase().includes(query) ||
                dataset.description?.toLowerCase().includes(query);
            const matchesSource =
                sourceFilter === "all" || dataset.source_type === sourceFilter;
            const matchesStatus =
                statusFilter === "all" || dataset.status === statusFilter;
            return matchesQuery && matchesSource && matchesStatus;
        });
    }, [datasets, searchQuery, sourceFilter, statusFilter]);

    const totalRecords = datasets.reduce(
        (sum, ds) => sum + Number(ds.record_count || 0),
        0
    );
    const readyCount = datasets.filter((ds) => ds.status === "ready").length;

    async function handleDeleteClick(dataset) {
        const confirmed = window.confirm(
            `Delete dataset "${dataset.name}"? This will permanently remove its ${dataset.record_count || 0} record(s), columns, and linked alerts.`
        );
        if (!confirmed) return;
        setDeletingId(dataset.id);
        try {
            await onDelete(dataset.id);
        } finally {
            setDeletingId(null);
        }
    }

    return (
        <section className="dp-workspace">
            <div className="dp-page-heading dp-workspace-heading">
                <div>
                    <div className="dp-breadcrumb">
                        <span>Workspace</span>
                        <span>/</span>
                        <strong>Datasets</strong>
                    </div>
                    <p className="dp-kicker">DATA MANAGEMENT</p>
                    <h1>Your Datasets</h1>
                    <p className="dp-page-subtitle">
                        Create schemas, manage columns, import CSV/JSON files, and explore records.
                    </p>
                </div>
                <div className="dp-heading-actions">
                    {canManage && (
                        <button
                            type="button"
                            className="dp-button dp-button-secondary"
                            onClick={onCreate}
                        >
                            <Plus size={16} /> Create dataset
                        </button>
                    )}
                    {canManage && (
                        <button
                            type="button"
                            className="dp-button dp-button-primary"
                            onClick={() => onImportForDataset()}
                        >
                            <Upload size={16} /> Import data
                        </button>
                    )}
                </div>
            </div>

            <div className="dp-workspace-stats">
                <div className="dp-panel">
                    <span className="dp-stat-icon">
                        <Database size={18} />
                    </span>
                    <div>
                        <small>Total datasets</small>
                        <strong>{loading ? "—" : formatNumber(datasets.length, 0)}</strong>
                    </div>
                </div>
                <div className="dp-panel">
                    <span className="dp-stat-icon mint">
                        <Table2 size={18} />
                    </span>
                    <div>
                        <small>Total records</small>
                        <strong>{loading ? "—" : formatNumber(totalRecords, 0)}</strong>
                    </div>
                </div>
                <div className="dp-panel">
                    <span className="dp-stat-icon blue">
                        <BarChart3 size={18} />
                    </span>
                    <div>
                        <small>Ready for analytics</small>
                        <strong>{loading ? "—" : formatNumber(readyCount, 0)}</strong>
                    </div>
                </div>
            </div>

            {datasets.length > 0 && (
                <div className="dp-panel dp-filter-bar">
                    <label className="dp-search-input">
                        <Search size={16} />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search datasets by name or description..."
                            aria-label="Search datasets"
                        />
                    </label>
                    <div className="dp-filter-selects">
                        <select
                            aria-label="Filter by source type"
                            value={sourceFilter}
                            onChange={(e) => setSourceFilter(e.target.value)}
                        >
                            <option value="all">All sources</option>
                            <option value="csv">CSV</option>
                            <option value="json">JSON</option>
                            <option value="api">API</option>
                        </select>
                        <select
                            aria-label="Filter by status"
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                        >
                            <option value="all">All statuses</option>
                            <option value="ready">Ready</option>
                            <option value="pending">Pending</option>
                            <option value="processing">Processing</option>
                            <option value="failed">Failed</option>
                        </select>
                    </div>
                </div>
            )}

            {loading && (
                <div className="dp-panel dp-table-empty">
                    <span className="dp-spinner" />
                    Loading datasets…
                </div>
            )}

            {error && (
                <div className="dp-notice is-error" role="alert">
                    {error}
                </div>
            )}

            {!loading && !error && datasets.length === 0 && (
                <div className="dp-panel dp-table-empty" style={{ padding: 48 }}>
                    <span className="dp-empty-icon">
                        <Database size={24} />
                    </span>
                    <strong>No datasets found</strong>
                    <p>Create your first dataset to define columns and import data.</p>
                    {canManage && (
                        <button
                            type="button"
                            className="dp-button dp-button-primary"
                            style={{ marginTop: 12 }}
                            onClick={onCreate}
                        >
                            <Plus size={15} /> Create Dataset
                        </button>
                    )}
                </div>
            )}

            {!loading && !error && datasets.length > 0 && filteredDatasets.length === 0 && (
                <div className="dp-panel dp-table-empty" style={{ padding: 40 }}>
                    <strong>No matching datasets</strong>
                    <p>Try clearing your search or filter selections.</p>
                </div>
            )}

            {!loading && !error && filteredDatasets.length > 0 && (
                <div className="dp-datasets-grid">
                    {filteredDatasets.map((dataset) => {
                        const recordCount = Number(dataset.record_count || 0);
                        const columnCount = Number(dataset.column_count || 0);
                        return (
                            <article key={dataset.id} className="dp-panel dp-dataset-card">
                                <div className="dp-dataset-card-top">
                                    <div>
                                        <span className="dp-kicker">DATASET #{dataset.id}</span>
                                        <h3>{dataset.name}</h3>
                                    </div>
                                    <span
                                        className={`dp-status ${
                                            dataset.status === "ready" ? "is-good" : ""
                                        }`}
                                    >
                                        <i />
                                        {dataset.status}
                                    </span>
                                </div>

                                <p className="dp-dataset-desc">
                                    {dataset.description || "No description provided."}
                                </p>

                                <div className="dp-dataset-meta-grid">
                                    <div>
                                        <span>Records</span>
                                        <strong>{formatNumber(recordCount, 0)}</strong>
                                    </div>
                                    <div>
                                        <span>Columns</span>
                                        <strong>{formatNumber(columnCount, 0)}</strong>
                                    </div>
                                    <div>
                                        <span>Source</span>
                                        <strong>{dataset.source_type?.toUpperCase() || "CSV"}</strong>
                                    </div>
                                </div>

                                <div className="dp-dataset-actions">
                                    <button
                                        type="button"
                                        className="dp-button dp-button-primary dp-btn-sm"
                                        onClick={() => onViewDashboard(dataset.id)}
                                    >
                                        <BarChart3 size={14} /> View Dashboard
                                    </button>
                                    <button
                                        type="button"
                                        className="dp-button dp-button-secondary dp-btn-sm"
                                        onClick={() => onInspectRecords(dataset)}
                                    >
                                        <Table2 size={14} /> Records
                                    </button>
                                    {canManage && (
                                        <button
                                            type="button"
                                            className="dp-button dp-button-secondary dp-btn-sm"
                                            onClick={() => onManageColumns(dataset)}
                                        >
                                            <Columns3 size={14} /> Columns
                                        </button>
                                    )}
                                    {canManage && (
                                        <button
                                            type="button"
                                            className="dp-button dp-button-secondary dp-btn-sm"
                                            onClick={() => onImportForDataset(dataset.id)}
                                        >
                                            <Upload size={14} /> Import
                                        </button>
                                    )}
                                    {canManage && (
                                        <button
                                            type="button"
                                            className="dp-button dp-button-secondary dp-btn-sm"
                                            onClick={() => onEdit(dataset)}
                                            title="Edit dataset metadata"
                                        >
                                            <Edit3 size={14} /> Edit
                                        </button>
                                    )}
                                    {canManage && (
                                        <button
                                            type="button"
                                            className="dp-icon-button danger"
                                            onClick={() => handleDeleteClick(dataset)}
                                            disabled={deletingId === dataset.id}
                                            title="Delete dataset"
                                            aria-label={`Delete ${dataset.name}`}
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
