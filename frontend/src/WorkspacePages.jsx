import { useEffect, useState } from "react";
import { Activity, Bell, CheckCircle2, Database, FileText, Plus, RefreshCw, Trash2, Users } from "lucide-react";
import api from "./api";

const panelStyle = { background: "#fff", border: "1px solid #e6e9ef", borderRadius: 12, padding: 22 };
const inputStyle = { width: "100%", height: 40, padding: "0 11px", border: "1px solid #dce1e9", borderRadius: 8, background: "#fff", color: "#273044", font: "inherit" };
const muted = { color: "#7b8495", fontSize: 13 };

function Message({ error, success }) {
    if (!error && !success) return null;
    return <p role="status" style={{ color: error ? "#be123c" : "#187344", fontSize: 13 }}>{error || success}</p>;
}

function WorkspacePages({ page, user }) {
    const [items, setItems] = useState([]);
    const [datasets, setDatasets] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({});

    const pageInfo = {
        sources: { title: "Data Sources", description: "Keep track of the systems and files your workspace uses.", icon: Database },
        alerts: { title: "Smart Alerts", description: "Define metric thresholds and enable or pause alert rules.", icon: Bell },
        reports: { title: "Reports", description: "Create reusable report definitions and export dataset records.", icon: FileText },
        users: { title: "Workspace Users", description: "Manage who can access this organization and their roles.", icon: Users },
        audit: { title: "Audit History", description: "Review recent changes made in this workspace.", icon: Activity },
        settings: { title: "Settings", description: "Workspace and account information.", icon: Activity }
    };
    const info = pageInfo[page] || pageInfo.settings;
    const Icon = info.icon;
    const canManage = user?.role === "admin" || user?.role === "analyst";
    const canManageUsers = user?.role === "admin";

    async function load() {
        setLoading(true);
        setError("");
        try {
            const [response, datasetResponse] = await Promise.all([
                page === "settings" ? Promise.resolve({ data: [] }) :
                    api.get(page === "sources" ? "/workspace/sources" :
                        page === "alerts" ? "/workspace/alerts" :
                        page === "reports" ? "/workspace/reports" :
                        page === "users" ? "/workspace/users" : "/workspace/audit-logs"),
                page === "alerts" || page === "reports" ? api.get("/datasets") : Promise.resolve({ data: [] })
            ]);
            setItems(Array.isArray(response.data) ? response.data : []);
            setDatasets(Array.isArray(datasetResponse.data) ? datasetResponse.data : datasetResponse.data.datasets || []);
        } catch (err) {
            setError(err.response?.data?.error || "Unable to load this workspace page.");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { load(); }, [page]);

    function setField(key, value) {
        setForm((current) => ({ ...current, [key]: value }));
    }

    async function submit(event) {
        event.preventDefault();
        setError("");
        setSuccess("");
        setSaving(true);
        try {
            if (page === "sources") {
                await api.post("/workspace/sources", form);
                setSuccess("Data source added.");
            } else if (page === "alerts") {
                await api.post("/workspace/alerts", { ...form, threshold: Number(form.threshold), dataset_id: form.dataset_id || null });
                setSuccess("Alert rule created.");
            } else if (page === "reports") {
                await api.post("/workspace/reports", { ...form, dataset_id: form.dataset_id || null });
                setSuccess("Report definition created.");
            } else if (page === "users") {
                await api.post("/users", form);
                setSuccess("Workspace user created.");
            }
            setForm({});
            await load();
        } catch (err) {
            setError(err.response?.data?.error || "The action could not be completed.");
        } finally {
            setSaving(false);
        }
    }

    async function removeItem(id, endpoint, label) {
        if (!window.confirm(`Delete this ${label}?`)) return;
        try {
            await api.delete(`${endpoint}/${id}`);
            setSuccess(`${label} deleted.`);
            await load();
        } catch (err) {
            setError(err.response?.data?.error || `Unable to delete ${label}.`);
        }
    }

    async function toggleAlert(item) {
        try {
            await api.patch(`/workspace/alerts/${item.id}`, { enabled: !item.enabled });
            await load();
        } catch (err) {
            setError(err.response?.data?.error || "Unable to update alert.");
        }
    }

    async function generateReport(item) {
        setError("");
        try {
            const response = await api.get(`/workspace/reports/${item.id}/generate`, {
                responseType: item.format === "csv" ? "blob" : "json"
            });
            if (item.format === "csv") {
                const url = URL.createObjectURL(new Blob([response.data], { type: "text/csv" }));
                const link = document.createElement("a");
                link.href = url;
                link.download = `datapulse-report-${item.id}.csv`;
                document.body.appendChild(link);
                link.click();
                link.remove();
                URL.revokeObjectURL(url);
            } else {
                const url = URL.createObjectURL(new Blob([JSON.stringify(response.data, null, 2)], { type: "application/json" }));
                const link = document.createElement("a");
                link.href = url;
                link.download = `datapulse-report-${item.id}.json`;
                document.body.appendChild(link);
                link.click();
                link.remove();
                URL.revokeObjectURL(url);
            }
            setSuccess("Report generated and downloaded.");
            await load();
        } catch (err) {
            setError(err.response?.data?.error || "Unable to generate report. Check that the report has a dataset.");
        }
    }

    const field = (label, key, placeholder, type = "text", required = true) => (
        <label style={{ display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 600 }}>
            {label}
            <input style={inputStyle} type={type} required={required} placeholder={placeholder} value={form[key] || ""} onChange={(event) => setField(key, event.target.value)} />
        </label>
    );

    const select = (label, key, options, required = true) => (
        <label style={{ display: "grid", gap: 6, color: "#344054", fontSize: 12, fontWeight: 600 }}>
            {label}
            <select style={inputStyle} required={required} value={form[key] || ""} onChange={(event) => setField(key, event.target.value)}>
                <option value="">Select {label.toLowerCase()}</option>
                {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
        </label>
    );

    const buttonStyle = { border: "1px solid #635bff", borderRadius: 8, background: "#635bff", color: "#fff", padding: "10px 14px", fontWeight: 600, cursor: "pointer" };
    const dangerStyle = { border: "1px solid #fecdd3", borderRadius: 8, background: "#fff5f6", color: "#be123c", padding: "7px 10px", cursor: "pointer" };

    return (
        <section className="dashboard-content workspace-page" style={{ display: "grid", gap: 18 }}>
            <div className="welcome-section">
                <div>
                    <p className="eyebrow">WORKSPACE</p>
                    <h3 style={{ display: "flex", alignItems: "center", gap: 9 }}><Icon size={22} />{info.title}</h3>
                    <p>{info.description}</p>
                </div>
                <button className="secondary-button" style={{ width: "auto", display: "flex", alignItems: "center", gap: 8 }} onClick={load}><RefreshCw size={15} /> Refresh</button>
            </div>

            <Message error={error} success={success} />

            {page === "settings" ? (
                <div style={panelStyle}>
                    <h4 style={{ marginTop: 0 }}>Your account</h4>
                    <p style={muted}>Name: <strong>{user?.name || "—"}</strong></p>
                    <p style={muted}>Email: <strong>{user?.email || "—"}</strong></p>
                    <p style={muted}>Role: <strong style={{ textTransform: "capitalize" }}>{user?.role || "—"}</strong></p>
                    <p style={muted}>Organization ID: <strong>{user?.organization_id || user?.organizationId || "—"}</strong></p>
                    <p style={muted}>DataPulse uses organization-scoped access controls. Ask an administrator to change your role.</p>
                </div>
            ) : (
                <>
                    {(["sources", "alerts", "reports"].includes(page) && canManage || page === "users" && canManageUsers) && (
                        <form onSubmit={submit} style={{ ...panelStyle, display: "grid", gap: 14 }}>
                            <h4 style={{ margin: 0 }}> {page === "sources" ? "Add a source" : page === "alerts" ? "Create an alert rule" : page === "reports" ? "Create a report" : "Add a workspace user"}</h4>
                            {page === "sources" && <>
                                {field("Source name", "name", "e.g. Production API")}
                                {select("Source type", "source_type", ["postgresql","mysql","rest_api","csv","json","other"].map(v => ({ value: v, label: v.replace("_", " ").toUpperCase() })))}
                                {field("Endpoint / connection reference", "endpoint", "https://api.example.com", "text", false)}
                                {field("Description", "description", "Optional notes", "text", false)}
                            </>}
                            {page === "alerts" && <>
                                {field("Alert name", "name", "e.g. Low monthly sales")}
                                {field("Metric / column", "metric", "e.g. Sales")}
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                    {select("Condition", "operator", [">",">=","<","<=","="].map(v => ({ value: v, label: v })))}
                                    {field("Threshold", "threshold", "10000", "number")}
                                </div>
                                {select("Dataset (optional)", "dataset_id", datasets.map(d => ({ value: String(d.id), label: d.name })), false)}
                            </>}
                            {page === "reports" && <>
                                {field("Report name", "name", "e.g. Monthly sales report")}
                                {select("Dataset", "dataset_id", datasets.map(d => ({ value: String(d.id), label: d.name })))}
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                    {select("Format", "format", [{ value: "json", label: "JSON" }, { value: "csv", label: "CSV" }])}
                                    {select("Frequency", "frequency", ["manual","daily","weekly","monthly"].map(v => ({ value: v, label: v })))}
                                </div>
                            </>}
                            {page === "users" && <>
                                {field("Full name", "name", "New team member")}
                                {field("Email", "email", "name@example.com", "email")}
                                {field("Temporary password", "password", "At least 8 characters", "password")}
                                {select("Role", "role", ["viewer","analyst","admin"].map(v => ({ value: v, label: v })))}
                            </>}
                            <div><button type="submit" style={buttonStyle} disabled={saving}><Plus size={15} style={{ verticalAlign: "middle", marginRight: 5 }} />{saving ? "Saving..." : "Save"}</button></div>
                        </form>
                    )}

                    <div style={{ ...panelStyle, overflowX: "auto" }}>
                        {loading ? <p style={muted}>Loading {info.title.toLowerCase()}…</p> : items.length === 0 ? (
                            <div style={{ textAlign: "center", padding: 28 }}>
                                <CheckCircle2 size={30} color="#98a1b2" />
                                <p style={{ ...muted, marginBottom: 0 }}>Nothing here yet. Add your first item using the form above.</p>
                            </div>
                        ) : (
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
                                <thead><tr>{(page === "sources" ? ["Name","Type","Endpoint","Status",""] :
                                    page === "alerts" ? ["Alert","Metric","Condition","Dataset","Triggers","Last triggered","Status",""] :
                                    page === "reports" ? ["Report","Dataset","Format","Frequency","Last generated",""] :
                                    page === "users" ? ["Name","Email","Role","Created",""] :
                                    ["When","User","Action","Entity","Details"]).map(h => <th key={h} style={{ padding: "11px 9px", color: "#7b8495", borderBottom: "1px solid #edf0f4", whiteSpace: "nowrap" }}>{h}</th>)}</tr></thead>
                                <tbody>{items.map(item => <tr key={item.id}>
                                    {page === "sources" && <>
                                        <td style={{ padding: 10 }}>{item.name}</td><td style={{ padding: 10 }}>{item.source_type}</td><td style={{ padding: 10 }}>{item.endpoint || "—"}</td><td style={{ padding: 10 }}>{item.status}</td>
                                        <td style={{ padding: 10 }}>{canManage && <button style={dangerStyle} onClick={() => removeItem(item.id, "/workspace/sources", "source")}><Trash2 size={14} /></button>}</td>
                                    </>}
                                    {page === "alerts" && <>
                                        <td style={{ padding: 10 }}>{item.name}</td><td style={{ padding: 10 }}>{item.metric}</td><td style={{ padding: 10 }}>{item.operator} {item.threshold}</td><td style={{ padding: 10 }}>{item.dataset_name || "All datasets"}</td><td style={{ padding: 10 }}>{item.trigger_count || 0}</td><td style={{ padding: 10, whiteSpace: "nowrap" }}>{item.last_triggered_at ? new Date(item.last_triggered_at).toLocaleString() : "Never"}</td>
                                        <td style={{ padding: 10 }}>{canManage ? <button style={{ ...dangerStyle, borderColor: item.enabled ? "#bce6cc" : "#dce1e9", background: item.enabled ? "#f1fbf5" : "#f7f8fb", color: item.enabled ? "#187344" : "#667085" }} onClick={() => toggleAlert(item)}>{item.enabled ? "Enabled" : "Paused"}</button> : (item.enabled ? "Enabled" : "Paused")}</td>
                                        <td style={{ padding: 10 }}>{canManage && <button style={dangerStyle} onClick={() => removeItem(item.id, "/workspace/alerts", "alert")}><Trash2 size={14} /></button>}</td>
                                    </>}
                                    {page === "reports" && <>
                                        <td style={{ padding: 10 }}>{item.name}</td><td style={{ padding: 10 }}>{item.dataset_name || "No dataset"}</td><td style={{ padding: 10 }}>{item.format.toUpperCase()}</td><td style={{ padding: 10 }}>{item.frequency}</td><td style={{ padding: 10 }}>{item.last_generated_at ? new Date(item.last_generated_at).toLocaleString() : "Never"}</td>
                                        <td style={{ padding: 10, display: "flex", gap: 6 }}><button style={buttonStyle} onClick={() => generateReport(item)}>Export</button>{canManage && <button style={dangerStyle} onClick={() => removeItem(item.id, "/workspace/reports", "report")}><Trash2 size={14} /></button>}</td>
                                    </>}
                                    {page === "users" && <>
                                        <td style={{ padding: 10 }}>{item.name}</td><td style={{ padding: 10 }}>{item.email}</td><td style={{ padding: 10, textTransform: "capitalize" }}>{item.role}</td><td style={{ padding: 10 }}>{new Date(item.created_at).toLocaleDateString()}</td>
                                    </>}
                                    {page === "audit" && <>
                                        <td style={{ padding: 10, whiteSpace: "nowrap" }}>{new Date(item.created_at).toLocaleString()}</td><td style={{ padding: 10 }}>{item.user_name || "Former user"}</td><td style={{ padding: 10 }}>{item.action}</td><td style={{ padding: 10 }}>{item.entity_type} #{item.entity_id || "—"}</td><td style={{ padding: 10 }}>{JSON.stringify(item.details || {})}</td>
                                    </>}
                                </tr>)}</tbody>
                            </table>
                        )}
                    </div>
                </>
            )}
        </section>
    );
}

export default WorkspacePages;
