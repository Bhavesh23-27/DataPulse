import { useEffect, useState } from "react";
import { Check, CheckCircle2, Edit3, Plus, X } from "lucide-react";
import {
    createDatasetColumn,
    getDatasetColumns,
    updateDatasetColumn
} from "./api";

const DATA_TYPES = [
    { value: "text", label: "text (strings, categories)" },
    { value: "number", label: "number (metrics, prices, quantities)" },
    { value: "boolean", label: "boolean (true / false)" },
    { value: "date", label: "date (YYYY-MM-DD)" },
    { value: "datetime", label: "datetime (ISO timestamp)" }
];

export default function DatasetColumnsManager({ dataset, onClose, onColumnsChanged }) {
    const [columns, setColumns] = useState([]);
    const [name, setName] = useState("");
    const [dataType, setDataType] = useState("text");
    const [nullable, setNullable] = useState(true);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [editingId, setEditingId] = useState(null);
    const [editName, setEditName] = useState("");
    const [editNullable, setEditNullable] = useState(true);
    const [editSaving, setEditSaving] = useState(false);

    useEffect(() => {
        let ignore = false;
        async function fetchCols() {
            setLoading(true);
            setError("");
            try {
                const response = await getDatasetColumns(dataset.id);
                if (!ignore) setColumns(response.columns || []);
            } catch (err) {
                if (!ignore) {
                    setError(err.response?.data?.error || "Unable to load dataset columns.");
                }
            } finally {
                if (!ignore) setLoading(false);
            }
        }
        fetchCols();
        return () => {
            ignore = true;
        };
    }, [dataset.id]);

    async function refreshColumns() {
        const response = await getDatasetColumns(dataset.id);
        setColumns(response.columns || []);
        if (onColumnsChanged) {
            await onColumnsChanged(dataset.id);
        }
    }

    async function addColumn(event) {
        event.preventDefault();
        setError("");
        setSuccess("");
        if (!name.trim()) {
            setError("Column name is required.");
            return;
        }
        setSaving(true);
        try {
            await createDatasetColumn(dataset.id, {
                name: name.trim(),
                data_type: dataType,
                position: columns.length + 1,
                nullable
            });
            setName("");
            setSuccess(`Column "${name.trim()}" added.`);
            await refreshColumns();
        } catch (err) {
            setError(err.response?.data?.error || "Unable to add column.");
        } finally {
            setSaving(false);
        }
    }

    function startEdit(column) {
        setEditingId(column.id);
        setEditName(column.name);
        setEditNullable(Boolean(column.nullable));
        setError("");
        setSuccess("");
    }

    async function saveEdit(columnId) {
        setError("");
        setSuccess("");
        if (!editName.trim()) {
            setError("Column name cannot be empty.");
            return;
        }
        setEditSaving(true);
        try {
            await updateDatasetColumn(dataset.id, columnId, {
                name: editName.trim(),
                nullable: editNullable
            });
            setEditingId(null);
            setSuccess("Column updated safely across existing records.");
            await refreshColumns();
        } catch (err) {
            setError(err.response?.data?.error || "Unable to update column.");
        } finally {
            setEditSaving(false);
        }
    }

    return (
        <div
            className="import-modal-overlay"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div className="import-modal dp-modal-medium">
                <div className="import-modal-header">
                    <div>
                        <p className="card-eyebrow">DATASET STRUCTURE</p>
                        <h3>Manage columns</h3>
                        <p>
                            {dataset.name} · Define and maintain column names, types, and required rules before importing data.
                        </p>
                    </div>
                    <button type="button" className="modal-close-button" onClick={onClose}>
                        <X size={19} />
                    </button>
                </div>

                <div className="import-modal-body" style={{ display: "grid", gap: 18 }}>
                    <form onSubmit={addColumn} className="dp-column-form">
                        <label className="dp-field">
                            Column name (must match CSV/JSON header)
                            <input
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                placeholder="e.g. order_date, revenue, category"
                                required
                                maxLength={150}
                            />
                        </label>
                        <div className="dp-column-form-row">
                            <label className="dp-field">
                                Data type
                                <select
                                    value={dataType}
                                    onChange={(event) => setDataType(event.target.value)}
                                >
                                    {DATA_TYPES.map((t) => (
                                        <option key={t.value} value={t.value}>
                                            {t.label}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="dp-checkbox-field">
                                <input
                                    type="checkbox"
                                    checked={nullable}
                                    onChange={(event) => setNullable(event.target.checked)}
                                />
                                <span>
                                    <strong>Optional (allow empty)</strong>
                                    <small>Uncheck to make this column required on import</small>
                                </span>
                            </label>
                        </div>
                        <button type="submit" className="primary-button" disabled={saving}>
                            <Plus size={15} />
                            {saving ? "Adding..." : "Add column"}
                        </button>
                    </form>

                    {error && (
                        <div className="import-message error">
                            <div>
                                <strong>Column action failed</strong>
                                <p>{error}</p>
                            </div>
                        </div>
                    )}
                    {success && (
                        <div className="import-message success">
                            <CheckCircle2 size={17} />
                            <div>
                                <strong>Success</strong>
                                <p>{success}</p>
                            </div>
                        </div>
                    )}

                    <div>
                        <div className="card-header" style={{ marginBottom: 10 }}>
                            <div>
                                <p className="card-eyebrow">SCHEMA</p>
                                <h4>Existing columns ({columns.length})</h4>
                            </div>
                        </div>

                        {loading ? (
                            <p className="dp-muted-text">Loading columns…</p>
                        ) : columns.length === 0 ? (
                            <p className="dp-muted-text">
                                No columns defined yet. Add columns above (or use Import Data to auto-detect headers from a CSV/JSON file).
                            </p>
                        ) : (
                            <div className="dp-column-list">
                                {columns.map((column) => (
                                    <div key={column.id} className="dp-column-item">
                                        {editingId === column.id ? (
                                            <div className="dp-column-edit-row">
                                                <input
                                                    value={editName}
                                                    onChange={(e) => setEditName(e.target.value)}
                                                    aria-label="Edit column name"
                                                    disabled={editSaving}
                                                />
                                                <label className="dp-inline-check">
                                                    <input
                                                        type="checkbox"
                                                        checked={editNullable}
                                                        onChange={(e) =>
                                                            setEditNullable(e.target.checked)
                                                        }
                                                        disabled={editSaving}
                                                    />
                                                    Optional
                                                </label>
                                                <button
                                                    type="button"
                                                    className="dp-small-button"
                                                    onClick={() => saveEdit(column.id)}
                                                    disabled={editSaving}
                                                >
                                                    <Check size={14} /> Save
                                                </button>
                                                <button
                                                    type="button"
                                                    className="dp-icon-button"
                                                    onClick={() => setEditingId(null)}
                                                    disabled={editSaving}
                                                >
                                                    <X size={14} />
                                                </button>
                                            </div>
                                        ) : (
                                            <>
                                                <div className="dp-column-meta">
                                                    <strong>
                                                        {column.position}. {column.name}
                                                    </strong>
                                                    <span className="dp-col-badges">
                                                        <span className="dp-condition">{column.data_type}</span>
                                                        <span
                                                            className={`dp-status ${
                                                                column.nullable ? "" : "is-good"
                                                            }`}
                                                        >
                                                            {column.nullable ? "optional" : "required"}
                                                        </span>
                                                    </span>
                                                </div>
                                                <button
                                                    type="button"
                                                    className="dp-icon-button"
                                                    title="Edit column name or required rule"
                                                    onClick={() => startEdit(column)}
                                                >
                                                    <Edit3 size={14} />
                                                </button>
                                            </>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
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
