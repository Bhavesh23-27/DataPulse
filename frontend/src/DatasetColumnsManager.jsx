import { useEffect, useState } from "react";
import { CheckCircle2, Plus, X } from "lucide-react";
import api from "./api";

export default function DatasetColumnsManager({ dataset, onClose }) {
    const [columns, setColumns] = useState([]);
    const [name, setName] = useState("");
    const [dataType, setDataType] = useState("text");
    const [nullable, setNullable] = useState(true);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    async function loadColumns() {
        setLoading(true);
        setError("");
        try {
            const response = await api.get(`/datasets/${dataset.id}/columns`);
            setColumns(response.data.columns || []);
        } catch (err) {
            setError(err.response?.data?.error || "Unable to load dataset columns.");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { loadColumns(); }, [dataset.id]);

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
            await api.post(`/datasets/${dataset.id}/columns`, {
                name: name.trim(),
                data_type: dataType,
                position: columns.length + 1,
                nullable
            });
            setName("");
            setSuccess("Column added successfully.");
            await loadColumns();
        } catch (err) {
            setError(err.response?.data?.error || "Unable to add column.");
        } finally {
            setSaving(false);
        }
    }

    const field = { width: "100%", height: 40, padding: "0 11px", border: "1px solid #dce1e9", borderRadius: 8, background: "#fff", color: "#273044", font: "inherit" };
    return (
        <div className="import-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
            <div className="import-modal" style={{ maxWidth: 620 }}>
                <div className="import-modal-header">
                    <div>
                        <p className="card-eyebrow">DATASET STRUCTURE</p>
                        <h3>Manage columns</h3>
                        <p>{dataset.name} · Define the fields before importing rows.</p>
                    </div>
                    <button type="button" className="modal-close-button" onClick={onClose}><X size={19} /></button>
                </div>
                <div className="import-modal-body" style={{ display: "grid", gap: 18 }}>
                    <form onSubmit={addColumn} style={{ display: "grid", gap: 12 }}>
                        <label style={{ display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 700 }}>
                            Column name
                            <input style={field} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Sales" required maxLength={150} />
                        </label>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                            <label style={{ display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 700 }}>
                                Data type
                                <select style={field} value={dataType} onChange={(event) => setDataType(event.target.value)}>
                                    {["text","number","boolean","date","datetime"].map(type => <option key={type} value={type}>{type}</option>)}
                                </select>
                            </label>
                            <label style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 22, color: "#344054", fontSize: 12 }}>
                                <input type="checkbox" checked={nullable} onChange={(event) => setNullable(event.target.checked)} />
                                Allow empty values
                            </label>
                        </div>
                        <button type="submit" className="primary-button" disabled={saving}><Plus size={15} style={{ verticalAlign: "middle", marginRight: 5 }} />{saving ? "Adding..." : "Add column"}</button>
                    </form>
                    {error && <div className="import-message error">{error}</div>}
                    {success && <div className="import-message success"><CheckCircle2 size={17} />{success}</div>}
                    <div>
                        <div className="card-header" style={{ marginBottom: 10 }}>
                            <div><p className="card-eyebrow">SCHEMA</p><h4>Existing columns ({columns.length})</h4></div>
                        </div>
                        {loading ? <p style={{ color: "#7b8495", fontSize: 13 }}>Loading columns…</p> : columns.length === 0 ? <p style={{ color: "#7b8495", fontSize: 13 }}>No columns yet. Add at least one column to enable imports.</p> : (
                            <div style={{ display: "grid", gap: 8 }}>
                                {columns.map(column => (
                                    <div key={column.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 12px", border: "1px solid #edf0f4", borderRadius: 8 }}>
                                        <strong style={{ color: "#273044", fontSize: 13 }}>{column.position}. {column.name}</strong>
                                        <span style={{ color: "#7b8495", fontSize: 12 }}>{column.data_type} · {column.nullable ? "optional" : "required"}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
                <div className="import-modal-footer">
                    <button type="button" className="modal-cancel-button" onClick={onClose}>Close</button>
                </div>
            </div>
        </div>
    );
}
