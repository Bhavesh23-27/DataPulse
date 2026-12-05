import { useEffect, useState } from "react";
import {
    AlertCircle,
    CheckCircle2,
    Columns3,
    FileUp,
    Sparkles,
    Upload,
    X
} from "lucide-react";
import {
    createDatasetColumn,
    getDatasetColumns,
    importDatasetFile,
    previewImportFile
} from "./api";

function inferColumnType(rows, colName) {
    const samples = rows
        .map((r) => r?.[colName])
        .filter((v) => v !== null && v !== undefined && String(v).trim() !== "")
        .slice(0, 50);

    if (samples.length === 0) return "text";

    const allNumbers = samples.every((v) => Number.isFinite(Number(String(v).trim())));
    if (allNumbers) return "number";

    const allBooleans = samples.every((v) =>
        ["true", "false"].includes(String(v).trim().toLowerCase())
    );
    if (allBooleans) return "boolean";

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const allDates = samples.every((v) => {
        const s = String(v).trim();
        if (!datePattern.test(s)) return false;
        const d = new Date(`${s}T00:00:00Z`);
        return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
    });
    if (allDates) return "date";

    const allDatetimes = samples.every((v) => {
        const s = String(v).trim();
        return s.includes("T") && !Number.isNaN(Date.parse(s));
    });
    if (allDatetimes) return "datetime";

    return "text";
}

export default function ImportModal({
    datasets = [],
    initialDatasetId = "",
    onClose,
    onImported,
    onOpenColumns
}) {
    const [datasetId, setDatasetId] = useState(
        initialDatasetId || (datasets[0]?.id ? String(datasets[0].id) : "")
    );
    const [selectedFile, setSelectedFile] = useState(null);
    const [schemaColumns, setSchemaColumns] = useState([]);
    const [preview, setPreview] = useState(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [skipDuplicates, setSkipDuplicates] = useState(true);
    const [creatingCols, setCreatingCols] = useState(false);
    const [importing, setImporting] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        if (!datasetId) return;
        let ignore = false;
        async function loadCols() {
            try {
                const res = await getDatasetColumns(datasetId);
                if (!ignore) setSchemaColumns(res.columns || []);
            } catch {
                if (!ignore) setSchemaColumns([]);
            }
        }
        loadCols();
        return () => {
            ignore = true;
        };
    }, [datasetId]);

    async function runPreview(targetDatasetId, file) {
        if (!targetDatasetId || !file) {
            setPreview(null);
            return;
        }
        setPreviewLoading(true);
        setError("");
        try {
            const result = await previewImportFile(targetDatasetId, file);
            setPreview(result);
        } catch (err) {
            setPreview(null);
            setError(err.response?.data?.error || "Unable to preview the selected file.");
        } finally {
            setPreviewLoading(false);
        }
    }

    function handleDatasetChange(nextId) {
        setDatasetId(nextId);
        if (!nextId) setSchemaColumns([]);
        setSuccess("");
        setError("");
        if (selectedFile) {
            runPreview(nextId, selectedFile);
        } else {
            setPreview(null);
        }
    }

    function handleFileChange(event) {
        const file = event.target.files?.[0];
        setError("");
        setSuccess("");
        setPreview(null);

        if (!file) {
            setSelectedFile(null);
            return;
        }

        const lower = file.name.toLowerCase();
        if (!lower.endsWith(".csv") && !lower.endsWith(".json")) {
            setSelectedFile(null);
            setError("Only CSV and JSON files are supported.");
            event.target.value = "";
            return;
        }

        setSelectedFile(file);
        if (datasetId) {
            runPreview(datasetId, file);
        }
    }

    async function handleAutoCreateColumns() {
        if (!preview || !datasetId || !preview.file_headers?.length) return;
        setCreatingCols(true);
        setError("");
        try {
            let pos = schemaColumns.length + 1;
            for (const header of preview.file_headers) {
                if (schemaColumns.some((c) => c.name === header)) continue;
                const inferredType = inferColumnType(preview.preview_rows || [], header);
                await createDatasetColumn(datasetId, {
                    name: header,
                    data_type: inferredType,
                    position: pos++,
                    nullable: true
                });
            }
            const refreshed = await getDatasetColumns(datasetId);
            setSchemaColumns(refreshed.columns || []);
            if (selectedFile) {
                await runPreview(datasetId, selectedFile);
            }
        } catch (err) {
            setError(err.response?.data?.error || "Unable to create columns automatically.");
        } finally {
            setCreatingCols(false);
        }
    }

    function formatImportError(err) {
        const data = err.response?.data;
        if (Array.isArray(data?.errors) && data.errors.length > 0) {
            return data.errors
                .slice(0, 8)
                .map((item) => {
                    const msgs = Array.isArray(item.errors) ? item.errors.join(", ") : item.errors;
                    return `Row ${item.row}: ${msgs}`;
                })
                .join("\n");
        }
        return data?.error || err.message || "Unable to import the file.";
    }

    async function handleImport() {
        setError("");
        setSuccess("");
        if (!datasetId) {
            setError("Please select a dataset.");
            return;
        }
        if (!selectedFile) {
            setError("Please select a CSV or JSON file.");
            return;
        }
        setImporting(true);
        try {
            const result = await importDatasetFile(datasetId, selectedFile, {
                skipDuplicates
            });
            const imported = Number(result.imported_count || 0);
            const skipped = Number(result.skipped_duplicates || 0);
            const alertsTriggered = result.triggered_alerts?.length || 0;

            const parts = [`${imported} record(s) imported successfully.`];
            if (skipped > 0) parts.push(`${skipped} duplicate row(s) skipped.`);
            if (alertsTriggered > 0) parts.push(`${alertsTriggered} alert rule(s) triggered.`);
            setSuccess(parts.join(" "));
            setSelectedFile(null);
            setPreview(null);

            if (onImported) {
                await onImported(datasetId);
            }
        } catch (err) {
            setError(formatImportError(err));
        } finally {
            setImporting(false);
        }
    }

    const activeDataset = datasets.find((d) => String(d.id) === String(datasetId));
    const previewColumns =
        preview?.file_headers?.length > 0
            ? preview.file_headers
            : schemaColumns.map((c) => c.name);

    return (
        <div
            className="import-modal-overlay"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !importing) onClose();
            }}
        >
            <div className="import-modal dp-modal-wide">
                <div className="import-modal-header">
                    <div>
                        <p className="card-eyebrow">DATA IMPORT</p>
                        <h3>Import CSV or JSON data</h3>
                        <p>
                            Validate headers, preview rows, and import clean records into PostgreSQL.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="modal-close-button"
                        onClick={onClose}
                        disabled={importing}
                    >
                        <X size={19} />
                    </button>
                </div>

                <div className="import-modal-body" style={{ display: "grid", gap: 18 }}>
                    <div className="import-field" style={{ marginBottom: 0 }}>
                        <label>Target dataset</label>
                        <select
                            value={datasetId}
                            onChange={(e) => handleDatasetChange(e.target.value)}
                            disabled={importing}
                        >
                            {datasets.map((ds) => (
                                <option key={ds.id} value={String(ds.id)}>
                                    {ds.name} ({ds.record_count ?? 0} rows · {ds.column_count ?? 0} cols)
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* Expected schema guide */}
                    <div className="dp-schema-strip">
                        <div className="dp-schema-strip-head">
                            <strong>Expected schema ({schemaColumns.length} columns)</strong>
                            {activeDataset && onOpenColumns && (
                                <button
                                    type="button"
                                    className="dp-text-link"
                                    onClick={() => onOpenColumns(activeDataset)}
                                >
                                    <Columns3 size={13} /> Manage columns
                                </button>
                            )}
                        </div>
                        {schemaColumns.length === 0 ? (
                            <p className="dp-muted-text" style={{ margin: "6px 0 0", fontSize: 12 }}>
                                No columns defined yet. Select a file below to auto-detect headers, or click Manage columns first.
                            </p>
                        ) : (
                            <div className="dp-schema-pills">
                                {schemaColumns.map((col) => (
                                    <span key={col.id} className="dp-schema-pill">
                                        <strong>{col.name}</strong>
                                        <em>{col.data_type}</em>
                                        {!col.nullable && <abbr title="Required">*</abbr>}
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="import-field" style={{ marginBottom: 0 }}>
                        <label>File (CSV or JSON)</label>
                        <label className={`file-dropzone ${selectedFile ? "has-file" : ""}`}>
                            <input
                                type="file"
                                accept=".csv,.json"
                                onChange={handleFileChange}
                                disabled={importing}
                            />
                            {selectedFile ? (
                                <>
                                    <div className="file-drop-icon success">
                                        <CheckCircle2 size={24} />
                                    </div>
                                    <strong>{selectedFile.name}</strong>
                                    <span>{(selectedFile.size / 1024).toFixed(1)} KB · Click to change file</span>
                                </>
                            ) : (
                                <>
                                    <div className="file-drop-icon">
                                        <FileUp size={24} />
                                    </div>
                                    <strong>Choose a CSV or JSON file</strong>
                                    <span>UTF-8 CSV (with headers) or JSON array of objects · Up to 5 MB</span>
                                </>
                            )}
                        </label>
                    </div>

                    {previewLoading && (
                        <div className="dp-loading">
                            <span className="dp-spinner" /> Validating file against schema…
                        </div>
                    )}

                    {preview && (
                        <div className="dp-preview-box">
                            <div className="dp-preview-stats">
                                <div>
                                    <span>Rows detected</span>
                                    <strong>{preview.total_rows}</strong>
                                </div>
                                <div>
                                    <span>Valid rows</span>
                                    <strong>{preview.valid_count}</strong>
                                </div>
                                <div>
                                    <span>Errors</span>
                                    <strong>{preview.error_count}</strong>
                                </div>
                                <div>
                                    <span>Duplicates</span>
                                    <strong>{preview.duplicate_count}</strong>
                                </div>
                            </div>

                            {!preview.has_schema && preview.file_headers?.length > 0 && (
                                <div className="import-message error" style={{ flexDirection: "column", gap: 10 }}>
                                    <div>
                                        <strong>No schema columns defined on this dataset yet</strong>
                                        <p>
                                            Detected headers: {preview.file_headers.join(", ")}. You can create these columns automatically with inferred types.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        className="dp-button dp-button-primary dp-btn-sm"
                                        onClick={handleAutoCreateColumns}
                                        disabled={creatingCols}
                                    >
                                        <Sparkles size={14} />
                                        {creatingCols
                                            ? "Creating columns…"
                                            : `Auto-create ${preview.file_headers.length} columns & re-validate`}
                                    </button>
                                </div>
                            )}

                            {preview.has_schema && preview.unknown_columns?.length > 0 && (
                                <div className="import-message error">
                                    <AlertCircle size={17} />
                                    <div>
                                        <strong>Unknown columns in file</strong>
                                        <p>
                                            Not in dataset schema: {preview.unknown_columns.join(", ")}. Add them in Manage Columns or remove them from the file.
                                        </p>
                                    </div>
                                </div>
                            )}

                            {preview.has_schema && preview.missing_required_columns?.length > 0 && (
                                <div className="import-message error">
                                    <AlertCircle size={17} />
                                    <div>
                                        <strong>Missing required columns</strong>
                                        <p>{preview.missing_required_columns.join(", ")}</p>
                                    </div>
                                </div>
                            )}

                            {preview.errors?.length > 0 && (
                                <div className="import-message error">
                                    <AlertCircle size={17} />
                                    <div>
                                        <strong>Row validation errors ({preview.error_count})</strong>
                                        <p>
                                            {preview.errors
                                                .slice(0, 5)
                                                .map((item) => `Row ${item.row}: ${item.errors.join(", ")}`)
                                                .join("\n")}
                                        </p>
                                    </div>
                                </div>
                            )}

                            {preview.valid && (
                                <label className="dp-inline-check" style={{ padding: "4px 0" }}>
                                    <input
                                        type="checkbox"
                                        checked={skipDuplicates}
                                        onChange={(e) => setSkipDuplicates(e.target.checked)}
                                        disabled={importing}
                                    />
                                    <span>
                                        Skip duplicate rows automatically
                                        {preview.duplicate_count > 0
                                            ? ` (${preview.duplicate_count} duplicate${preview.duplicate_count === 1 ? "" : "s"} detected)`
                                            : " (none detected)"}
                                    </span>
                                </label>
                            )}

                            {preview.preview_rows?.length > 0 && (
                                <div className="dp-table-scroll dp-preview-table-wrap">
                                    <table className="dp-data-table">
                                        <thead>
                                            <tr>
                                                {previewColumns.map((col) => (
                                                    <th key={col}>{col}</th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {preview.preview_rows.map((row, idx) => (
                                                <tr key={idx}>
                                                    {previewColumns.map((col) => (
                                                        <td key={col}>
                                                            {row?.[col] === null ||
                                                            row?.[col] === undefined ||
                                                            row?.[col] === ""
                                                                ? "—"
                                                                : String(row[col])}
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {error && (
                        <div className="import-message error">
                            <AlertCircle size={18} />
                            <div>
                                <strong>Import failed</strong>
                                <p>{error}</p>
                            </div>
                        </div>
                    )}

                    {success && (
                        <div className="import-message success">
                            <CheckCircle2 size={18} />
                            <div>
                                <strong>Import complete</strong>
                                <p>{success}</p>
                            </div>
                        </div>
                    )}
                </div>

                <div className="import-modal-footer">
                    <button
                        type="button"
                        className="modal-cancel-button"
                        onClick={onClose}
                        disabled={importing}
                    >
                        {success ? "Done" : "Cancel"}
                    </button>
                    <button
                        type="button"
                        className="primary-button modal-upload-button"
                        onClick={handleImport}
                        disabled={
                            importing ||
                            previewLoading ||
                            !selectedFile ||
                            (preview && !preview.valid)
                        }
                    >
                        <Upload size={17} />
                        {importing ? "Importing..." : "Import Records"}
                    </button>
                </div>
            </div>
        </div>
    );
}
