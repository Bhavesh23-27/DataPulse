import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Search, Trash2, X } from "lucide-react";
import { deleteDatasetRecord, getDatasetColumns, getDatasetRecords } from "./api";
import { formatNumber } from "./analyticsHelpers";

export default function DatasetRecordsModal({ dataset, user, onClose, onRecordsChanged }) {
    const [records, setRecords] = useState([]);
    const [columns, setColumns] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [page, setPage] = useState(1);
    const [deletingId, setDeletingId] = useState(null);

    const canManage = user?.role === "admin" || user?.role === "analyst";
    const pageSize = 20;

    useEffect(() => {
        let ignore = false;
        async function load() {
            setLoading(true);
            setError("");
            try {
                const [recordsRes, colsRes] = await Promise.all([
                    getDatasetRecords(dataset.id),
                    getDatasetColumns(dataset.id)
                ]);
                if (ignore) return;
                setRecords(recordsRes.records || []);
                setColumns(colsRes.columns || []);
            } catch (err) {
                if (ignore) return;
                setError(err.response?.data?.error || "Unable to load dataset records.");
            } finally {
                if (!ignore) setLoading(false);
            }
        }
        load();
        return () => {
            ignore = true;
        };
    }, [dataset.id]);

    const columnNames = useMemo(() => {
        if (columns.length > 0) return columns.map((c) => c.name);
        const set = new Set();
        records.slice(0, 20).forEach((r) => {
            Object.keys(r.data || {}).forEach((k) => set.add(k));
        });
        return Array.from(set);
    }, [columns, records]);

    const filteredRecords = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return records;
        return records.filter((rec) =>
            Object.values(rec.data || {}).some((val) =>
                String(val ?? "").toLowerCase().includes(q)
            )
        );
    }, [records, searchQuery]);

    const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
    const currentPage = Math.min(page, totalPages);
    const pageRows = filteredRecords.slice(
        (currentPage - 1) * pageSize,
        currentPage * pageSize
    );

    async function handleDeleteRecord(recordId) {
        if (!window.confirm("Delete this record permanently?")) return;
        setDeletingId(recordId);
        try {
            await deleteDatasetRecord(dataset.id, recordId);
            setRecords((prev) => prev.filter((r) => r.id !== recordId));
            if (onRecordsChanged) onRecordsChanged(dataset.id);
        } catch (err) {
            setError(err.response?.data?.error || "Unable to delete record.");
        } finally {
            setDeletingId(null);
        }
    }

    return (
        <div
            className="import-modal-overlay"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div className="import-modal dp-modal-wide">
                <div className="import-modal-header">
                    <div>
                        <p className="card-eyebrow">DATASET RECORDS</p>
                        <h3>{dataset.name}</h3>
                        <p>
                            {formatNumber(records.length, 0)} stored record(s) across{" "}
                            {columnNames.length} column(s).
                        </p>
                    </div>
                    <button type="button" className="modal-close-button" onClick={onClose}>
                        <X size={19} />
                    </button>
                </div>

                <div className="import-modal-body" style={{ display: "grid", gap: 14 }}>
                    <label className="dp-search-input">
                        <Search size={15} />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Filter records by any value..."
                        />
                    </label>

                    {error && (
                        <div className="import-message error">
                            <AlertCircle size={17} />
                            <div>
                                <strong>Error</strong>
                                <p>{error}</p>
                            </div>
                        </div>
                    )}

                    {loading ? (
                        <div className="dp-table-empty">
                            <span className="dp-spinner" />
                            Loading records…
                        </div>
                    ) : pageRows.length === 0 ? (
                        <div className="dp-table-empty" style={{ minHeight: 150 }}>
                            <CheckCircle2 size={20} />
                            <strong>
                                {records.length === 0 ? "No records imported yet" : "No matching records"}
                            </strong>
                            <p>
                                {records.length === 0
                                    ? "Import a CSV or JSON file to populate this dataset."
                                    : "Try adjusting your search query."}
                            </p>
                        </div>
                    ) : (
                        <div className="dp-table-scroll dp-preview-table-wrap">
                            <table className="dp-data-table">
                                <thead>
                                    <tr>
                                        <th>#</th>
                                        {columnNames.map((col) => (
                                            <th key={col}>{col}</th>
                                        ))}
                                        {canManage && <th />}
                                    </tr>
                                </thead>
                                <tbody>
                                    {pageRows.map((rec) => (
                                        <tr key={rec.id}>
                                            <td className="dp-cell-muted">{rec.row_number}</td>
                                            {columnNames.map((col) => {
                                                const val = rec.data?.[col];
                                                return (
                                                    <td key={col}>
                                                        {val === null || val === undefined || val === ""
                                                            ? "—"
                                                            : String(val)}
                                                    </td>
                                                );
                                            })}
                                            {canManage && (
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="dp-icon-button danger"
                                                        onClick={() => handleDeleteRecord(rec.id)}
                                                        disabled={deletingId === rec.id}
                                                        title="Delete row"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {totalPages > 1 && (
                        <div className="dp-pagination">
                            <span>
                                Page {currentPage} of {totalPages} ({filteredRecords.length} rows)
                            </span>
                            <div style={{ display: "flex", gap: 8 }}>
                                <button
                                    type="button"
                                    className="dp-button dp-button-secondary dp-btn-sm"
                                    disabled={currentPage <= 1}
                                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                                >
                                    Previous
                                </button>
                                <button
                                    type="button"
                                    className="dp-button dp-button-secondary dp-btn-sm"
                                    disabled={currentPage >= totalPages}
                                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                <div className="import-modal-footer">
                    <button type="button" className="modal-cancel-button" onClick={onClose}>
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
}
