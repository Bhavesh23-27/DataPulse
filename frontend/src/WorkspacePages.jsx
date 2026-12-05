import { useCallback, useEffect, useState } from "react";
import {
    Activity,
    AlertTriangle,
    Bell,
    CheckCircle2,
    CircleCheck,
    CirclePause,
    Clock3,
    Database,
    Download,
    Eye,
    FileText,
    History,
    LogOut,
    Moon,
    Play,
    Plus,
    RefreshCw,
    Settings2,
    ShieldCheck,
    Sun,
    Trash2,
    Users,
    Wifi,
    X,
    Sparkles
} from "lucide-react";
import api, { getDatasetColumns } from "./api";
import AiReportPage from "./AiReportPage.jsx";
import { formatMetricValue, formatNumber, humanizeColumnName } from "./analyticsHelpers";

const pageInfo = {
    sources: {
        title: "Data sources",
        eyebrow: "DATA CONNECTIONS",
        description:
            "Register external connections and test HTTP reachability for REST API endpoints.",
        icon: Database,
        empty: "No data sources configured yet."
    },
    alerts: {
        title: "Smart alerts",
        eyebrow: "MONITORING",
        description:
            "Monitor numeric metrics on new imports or run on-demand threshold checks against stored records.",
        icon: Bell,
        empty: "No alert rules created yet."
    },
    reports: {
        title: "Reports",
        eyebrow: "SHARE YOUR DATA",
        description:
            "Create reusable report definitions, preview summaries in-app, and export CSV or JSON snapshots.",
        icon: FileText,
        empty: "No reports created yet."
    },
    users: {
        title: "Workspace users",
        eyebrow: "TEAM ACCESS",
        description: "Manage the people and roles that can access this organization workspace.",
        icon: Users,
        empty: "No workspace users found."
    },
    audit: {
        title: "Audit history",
        eyebrow: "WORKSPACE ACTIVITY",
        description: "A chronological trail of important mutations across your organization.",
        icon: Activity,
        empty: "No activity has been recorded yet."
    },
    settings: {
        title: "Settings",
        eyebrow: "PREFERENCES",
        description: "Review your account, organization role, and workspace appearance.",
        icon: Settings2,
        empty: ""
    }
};

function Notice({ error, success }) {
    if (!error && !success) return null;
    return (
        <div className={"dp-notice " + (error ? "is-error" : "is-success")} role="status">
            {error ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />} {error || success}
        </div>
    );
}

function Status({ children, tone = "warn" }) {
    const cls = tone === "good" ? "is-good" : tone === "bad" ? "is-bad" : "";
    return (
        <span className={"dp-status " + cls}>
            <i />
            {children}
        </span>
    );
}

function formatAuditDetails(details) {
    if (!details || typeof details !== "object") return "—";
    const entries = Object.entries(details).filter(
        ([k]) => !["method", "status"].includes(k)
    );
    if (entries.length === 0) return details.path || "—";
    return entries
        .map(([k, v]) => `${k.replace(/_/g, " ")}: ${typeof v === "object" ? JSON.stringify(v) : v}`)
        .join(" · ");
}

export default function WorkspacePages({
    page,
    user,
    theme,
    onToggleTheme,
    onLogout,
    datasets: workspaceDatasets = [],
    selectedDatasetId = "",
    onSelectDataset
}) {
    const [items, setItems] = useState([]);
    const [datasets, setDatasets] = useState([]);
    const [reportTab, setReportTab] = useState("ai"); // "ai" | "saved"
    const [alertDatasetNumericCols, setAlertDatasetNumericCols] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({});
    const [busyId, setBusyId] = useState(null);

    const [alertEventsModal, setAlertEventsModal] = useState(null);
    const [eventsLoading, setEventsLoading] = useState(false);
    const [reportPreviewModal, setReportPreviewModal] = useState(null);
    const [auditActionFilter, setAuditActionFilter] = useState("all");

    const info = pageInfo[page] || pageInfo.settings;
    const Icon = info.icon;
    const canManage = user?.role === "admin" || user?.role === "analyst";
    const canManageUsers = user?.role === "admin";

    const fetchPageData = useCallback(async () => {
        if (page === "settings") {
            return { items: [], datasets: [] };
        }
        const endpoint =
            page === "sources"
                ? "/workspace/sources"
                : page === "alerts"
                  ? "/workspace/alerts"
                  : page === "reports"
                    ? "/workspace/reports"
                    : page === "users"
                      ? "/workspace/users"
                      : "/workspace/audit-logs";

        const [response, datasetResponse] = await Promise.all([
            api.get(endpoint),
            page === "alerts" || page === "reports"
                ? api.get("/datasets")
                : Promise.resolve({ data: [] })
        ]);
        return {
            items: Array.isArray(response.data) ? response.data : [],
            datasets: Array.isArray(datasetResponse.data)
                ? datasetResponse.data
                : datasetResponse.data.datasets || []
        };
    }, [page]);

    useEffect(() => {
        let ignore = false;
        async function run() {
            setLoading(true);
            setError("");
            setSuccess("");
            setForm({});
            setAlertDatasetNumericCols([]);
            try {
                const data = await fetchPageData();
                if (ignore) return;
                setItems(data.items);
                setDatasets(data.datasets);
            } catch (err) {
                if (ignore) return;
                setError(err.response?.data?.error || "Unable to load this workspace page.");
            } finally {
                if (!ignore) setLoading(false);
            }
        }
        run();
        return () => {
            ignore = true;
        };
    }, [fetchPageData]);

    async function load() {
        setLoading(true);
        setError("");
        try {
            const data = await fetchPageData();
            setItems(data.items);
            setDatasets(data.datasets);
        } catch (err) {
            setError(err.response?.data?.error || "Unable to load this workspace page.");
        } finally {
            setLoading(false);
        }
    }

    async function handleAlertDatasetChange(datasetId) {
        setForm((current) => ({ ...current, dataset_id: datasetId, metric: "" }));
        if (!datasetId) {
            setAlertDatasetNumericCols([]);
            return;
        }
        try {
            const res = await getDatasetColumns(datasetId);
            const numCols = (res.columns || []).filter((c) => c.data_type === "number");
            setAlertDatasetNumericCols(numCols);
            if (numCols.length > 0) {
                setForm((current) => ({ ...current, dataset_id: datasetId, metric: numCols[0].name }));
            }
        } catch {
            setAlertDatasetNumericCols([]);
        }
    }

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
                setSuccess(
                    form.source_type === "rest_api"
                        ? "REST API source added. Click Test to check endpoint reachability."
                        : "Data source connection metadata saved."
                );
            } else if (page === "alerts") {
                await api.post("/workspace/alerts", {
                    ...form,
                    threshold: Number(form.threshold),
                    dataset_id: form.dataset_id || null
                });
                setSuccess("Alert rule created.");
            } else if (page === "reports") {
                await api.post("/workspace/reports", {
                    ...form,
                    dataset_id: form.dataset_id || null
                });
                setSuccess("Report definition created.");
            } else if (page === "users") {
                await api.post("/users", form);
                setSuccess("Workspace user created.");
            }
            setForm({});
            setAlertDatasetNumericCols([]);
            await load();
        } catch (err) {
            setError(err.response?.data?.error || "The action could not be completed.");
        } finally {
            setSaving(false);
        }
    }

    async function removeItem(id, endpoint, label) {
        if (!window.confirm("Delete this " + label + "?")) return;
        setError("");
        setSuccess("");
        try {
            await api.delete(endpoint + "/" + id);
            setSuccess(label.charAt(0).toUpperCase() + label.slice(1) + " deleted.");
            await load();
        } catch (err) {
            setError(err.response?.data?.error || "Unable to delete " + label + ".");
        }
    }

    async function testSource(item) {
        setError("");
        setSuccess("");
        setBusyId(`source-${item.id}`);
        try {
            const res = await api.post(`/workspace/sources/${item.id}/test`);
            if (res.data.metadata_only) {
                setSuccess(res.data.message);
            } else if (res.data.reachable) {
                setSuccess(res.data.message);
            } else {
                setError(res.data.message || "Endpoint could not be reached.");
            }
            await load();
        } catch (err) {
            setError(err.response?.data?.error || err.response?.data?.message || "Source test failed.");
            await load();
        } finally {
            setBusyId(null);
        }
    }

    async function toggleAlert(item) {
        setError("");
        try {
            await api.patch("/workspace/alerts/" + item.id, { enabled: !item.enabled });
            await load();
        } catch (err) {
            setError(err.response?.data?.error || "Unable to update alert.");
        }
    }

    async function evaluateAlertNow(item) {
        setError("");
        setSuccess("");
        setBusyId(`eval-${item.id}`);
        try {
            const res = await api.post(`/workspace/alerts/${item.id}/evaluate`);
            setSuccess(res.data.message);
            await load();
        } catch (err) {
            setError(err.response?.data?.error || "Unable to evaluate alert rule.");
        } finally {
            setBusyId(null);
        }
    }

    async function openAlertEvents(item) {
        setAlertEventsModal({ alert: item, events: [] });
        setEventsLoading(true);
        try {
            const res = await api.get(`/workspace/alerts/${item.id}/events`);
            setAlertEventsModal({ alert: item, events: Array.isArray(res.data) ? res.data : [] });
        } catch (err) {
            setError(err.response?.data?.error || "Unable to load alert trigger history.");
            setAlertEventsModal(null);
        } finally {
            setEventsLoading(false);
        }
    }

    async function previewReport(item) {
        setError("");
        setBusyId(`preview-${item.id}`);
        try {
            const res = await api.get(`/workspace/reports/${item.id}/preview`);
            setReportPreviewModal({ item, data: res.data });
        } catch (err) {
            setError(err.response?.data?.error || "Unable to preview report.");
        } finally {
            setBusyId(null);
        }
    }

    async function generateReport(item) {
        setError("");
        setBusyId(`gen-${item.id}`);
        try {
            const response = await api.get("/workspace/reports/" + item.id + "/generate", {
                responseType: item.format === "csv" ? "blob" : "json"
            });
            const blob =
                item.format === "csv"
                    ? new Blob([response.data], { type: "text/csv" })
                    : new Blob([JSON.stringify(response.data, null, 2)], {
                          type: "application/json"
                      });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download =
                "datapulse-report-" + item.id + "." + (item.format === "csv" ? "csv" : "json");
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
            setSuccess("Report generated and downloaded.");
            await load();
        } catch (err) {
            setError(
                err.response?.data?.error ||
                    "Unable to generate report. Check that the report has a valid dataset."
            );
        } finally {
            setBusyId(null);
        }
    }

    const field = (label, key, placeholder, type = "text", required = true) => (
        <label className="dp-field">
            {label}
            <input
                type={type}
                required={required}
                placeholder={placeholder}
                value={form[key] || ""}
                onChange={(e) => setField(key, e.target.value)}
            />
        </label>
    );

    const select = (label, key, options, required = true, onCustomChange = null) => (
        <label className="dp-field">
            {label}
            <select
                required={required}
                value={form[key] || ""}
                onChange={(e) =>
                    onCustomChange ? onCustomChange(e.target.value) : setField(key, e.target.value)
                }
            >
                <option value="">Select {label.toLowerCase()}</option>
                {options.map((o) => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>
        </label>
    );

    const formTitle =
        page === "sources"
            ? "Register a data source"
            : page === "alerts"
              ? "Create an alert rule"
              : page === "reports"
                ? "Create a report"
                : "Invite a workspace user";

    const canCreate =
        (["sources", "alerts", "reports"].includes(page) && canManage) ||
        (page === "users" && canManageUsers);

    const displayedItems =
        page === "audit" && auditActionFilter !== "all"
            ? items.filter((item) => item.action === auditActionFilter)
            : items;

    function renderRows() {
        if (page === "sources") {
            return displayedItems.map((item) => {
                const isRest = item.source_type === "rest_api";
                const statusTone =
                    item.status === "connected"
                        ? "good"
                        : item.status === "error"
                          ? "bad"
                          : "warn";
                return (
                    <tr key={item.id}>
                        <td>
                            <strong>{item.name}</strong>
                            <small>{item.description || (isRest ? "REST API endpoint" : "Metadata registry")}</small>
                        </td>
                        <td>
                            <span className="dp-action-label">
                                {item.source_type?.replace("_", " ").toUpperCase()}
                            </span>
                        </td>
                        <td className="dp-cell-muted">{item.endpoint || "No endpoint specified"}</td>
                        <td>
                            <Status tone={statusTone}>
                                {item.status === "disconnected" && !isRest
                                    ? "configured (metadata)"
                                    : item.status || "disconnected"}
                            </Status>
                        </td>
                        <td className="dp-row-actions">
                            {canManage && isRest && (
                                <button
                                    type="button"
                                    className="dp-small-button"
                                    onClick={() => testSource(item)}
                                    disabled={busyId === `source-${item.id}`}
                                    title="Test HTTP reachability"
                                >
                                    <Wifi size={13} />
                                    {busyId === `source-${item.id}` ? "Testing…" : "Test"}
                                </button>
                            )}
                            {canManage && (
                                <button
                                    type="button"
                                    className="dp-icon-button danger"
                                    title="Delete source"
                                    onClick={() => removeItem(item.id, "/workspace/sources", "source")}
                                >
                                    <Trash2 size={15} />
                                </button>
                            )}
                        </td>
                    </tr>
                );
            });
        }

        if (page === "alerts") {
            return displayedItems.map((item) => (
                <tr key={item.id}>
                    <td>
                        <strong>{item.name}</strong>
                        <small>{item.dataset_name || "All datasets"}</small>
                    </td>
                    <td>{item.metric}</td>
                    <td>
                        <span className="dp-condition">
                            {item.operator} {item.threshold}
                        </span>
                    </td>
                    <td>{item.trigger_count || 0}</td>
                    <td className="dp-cell-muted">
                        {item.last_triggered_at
                            ? new Date(item.last_triggered_at).toLocaleString()
                            : "Never"}
                    </td>
                    <td>
                        <Status tone={item.enabled ? "good" : "warn"}>
                            {item.enabled ? "Enabled" : "Paused"}
                        </Status>
                    </td>
                    <td className="dp-row-actions">
                        <button
                            type="button"
                            className="dp-icon-button"
                            title="View trigger history"
                            onClick={() => openAlertEvents(item)}
                        >
                            <History size={15} />
                        </button>
                        {canManage && (
                            <>
                                <button
                                    type="button"
                                    className="dp-small-button"
                                    title="Evaluate rule now against stored records"
                                    onClick={() => evaluateAlertNow(item)}
                                    disabled={busyId === `eval-${item.id}`}
                                >
                                    <Play size={13} />
                                    {busyId === `eval-${item.id}` ? "Checking…" : "Run"}
                                </button>
                                <button
                                    type="button"
                                    className="dp-icon-button"
                                    title={item.enabled ? "Pause alert" : "Enable alert"}
                                    onClick={() => toggleAlert(item)}
                                >
                                    {item.enabled ? (
                                        <CirclePause size={15} />
                                    ) : (
                                        <CircleCheck size={15} />
                                    )}
                                </button>
                                <button
                                    type="button"
                                    className="dp-icon-button danger"
                                    title="Delete alert"
                                    onClick={() =>
                                        removeItem(item.id, "/workspace/alerts", "alert")
                                    }
                                >
                                    <Trash2 size={15} />
                                </button>
                            </>
                        )}
                    </td>
                </tr>
            ));
        }

        if (page === "reports") {
            return displayedItems.map((item) => (
                <tr key={item.id}>
                    <td>
                        <strong>{item.name}</strong>
                        <small>{item.dataset_name || "No dataset selected"}</small>
                    </td>
                    <td>
                        <span className="dp-format">{item.format?.toUpperCase()}</span>
                    </td>
                    <td>{item.frequency}</td>
                    <td className="dp-cell-muted">
                        {item.last_generated_at
                            ? new Date(item.last_generated_at).toLocaleString()
                            : "Not generated"}
                    </td>
                    <td className="dp-row-actions">
                        <button
                            type="button"
                            className="dp-small-button"
                            onClick={() => previewReport(item)}
                            disabled={busyId === `preview-${item.id}`}
                        >
                            <Eye size={14} /> Preview
                        </button>
                        <button
                            type="button"
                            className="dp-small-button"
                            onClick={() => generateReport(item)}
                            disabled={busyId === `gen-${item.id}`}
                        >
                            <Download size={14} /> Export
                        </button>
                        {canManage && (
                            <button
                                type="button"
                                className="dp-icon-button danger"
                                title="Delete report"
                                onClick={() => removeItem(item.id, "/workspace/reports", "report")}
                            >
                                <Trash2 size={15} />
                            </button>
                        )}
                    </td>
                </tr>
            ));
        }

        if (page === "users") {
            return displayedItems.map((item) => (
                <tr key={item.id}>
                    <td>
                        <div className="dp-user-cell">
                            <span>{item.name?.charAt(0)?.toUpperCase() || "U"}</span>
                            <div>
                                <strong>{item.name}</strong>
                                <small>{item.email}</small>
                            </div>
                        </div>
                    </td>
                    <td>
                        <span className="dp-role">{item.role}</span>
                    </td>
                    <td className="dp-cell-muted">
                        {new Date(item.created_at).toLocaleDateString()}
                    </td>
                    <td>
                        <ShieldCheck size={17} color="var(--aurora-green)" />
                    </td>
                </tr>
            ));
        }

        return displayedItems.map((item) => (
            <tr key={item.id}>
                <td className="dp-cell-muted">{new Date(item.created_at).toLocaleString()}</td>
                <td>
                    <strong>{item.user_name || "Former user"}</strong>
                </td>
                <td>
                    <span className="dp-action-label">{item.action}</span>
                </td>
                <td>
                    {item.entity_type} {item.entity_id ? `#${item.entity_id}` : ""}
                </td>
                <td className="dp-cell-muted dp-details-cell">{formatAuditDetails(item.details)}</td>
            </tr>
        ));
    }

    return (
        <section className="dp-workspace">
            <div className="dp-page-heading dp-workspace-heading dp-no-print">
                <div>
                    <div className="dp-breadcrumb">
                        <span>Workspace</span>
                        <span>/</span>
                        <strong>{info.title}</strong>
                    </div>
                    <p className="dp-kicker">{info.eyebrow}</p>
                    <h1>{info.title}</h1>
                    <p className="dp-page-subtitle">{info.description}</p>
                </div>
                {page !== "settings" && (
                    <button
                        className="dp-button dp-button-secondary"
                        onClick={load}
                        disabled={loading}
                    >
                        <RefreshCw size={15} className={loading ? "dp-rotate" : ""} /> Refresh
                    </button>
                )}
            </div>

            {page === "reports" && (
                <div className="dp-ai-toolbar dp-no-print" style={{ marginBottom: 16 }}>
                    <div className="dp-ai-tabs" role="tablist">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={reportTab === "ai"}
                            className={reportTab === "ai" ? "is-active" : ""}
                            onClick={() => setReportTab("ai")}
                        >
                            <Sparkles size={15} /> AI Executive Report (PDF)
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={reportTab === "saved"}
                            className={reportTab === "saved" ? "is-active" : ""}
                            onClick={() => setReportTab("saved")}
                        >
                            <FileText size={15} /> Saved Data Exports ({items.length})
                        </button>
                    </div>
                </div>
            )}

            <Notice error={error} success={success} />

            {page === "reports" && reportTab === "ai" ? (
                <AiReportPage
                    datasets={datasets.length > 0 ? datasets : workspaceDatasets}
                    selectedDatasetId={
                        selectedDatasetId ||
                        (datasets[0]?.id ? String(datasets[0].id) : workspaceDatasets[0]?.id ? String(workspaceDatasets[0].id) : "")
                    }
                    onSelectDataset={onSelectDataset || (() => {})}
                />
            ) : page === "settings" ? (
                <div className="dp-settings-grid">
                    <article className="dp-panel dp-account-card">
                        <div className="dp-account-avatar">
                            {user?.name?.charAt(0)?.toUpperCase() || "B"}
                        </div>
                        <div>
                            <span className="dp-kicker">SIGNED IN AS</span>
                            <h2>{user?.name || "Workspace member"}</h2>
                            <p>{user?.email || "No email available"}</p>
                        </div>
                        <span className="dp-role">{user?.role || "member"}</span>
                        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
                            {onToggleTheme && (
                                <button
                                    type="button"
                                    className="dp-button dp-button-secondary"
                                    onClick={onToggleTheme}
                                >
                                    {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
                                    {theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
                                </button>
                            )}
                            {onLogout && (
                                <button
                                    type="button"
                                    className="dp-button dp-button-secondary"
                                    onClick={onLogout}
                                >
                                    <LogOut size={15} /> Sign out
                                </button>
                            )}
                        </div>
                    </article>
                    <article className="dp-panel dp-settings-details">
                        <div className="dp-panel-heading">
                            <div>
                                <span className="dp-kicker">WORKSPACE PROFILE</span>
                                <h2>Account details</h2>
                                <p>Your current access, appearance, and organization boundaries.</p>
                            </div>
                            <ShieldCheck size={22} color="var(--aurora-purple)" />
                        </div>
                        {[
                            ["Full name", user?.name || "—"],
                            ["Email address", user?.email || "—"],
                            ["Workspace role", user?.role || "—"],
                            ["Organization ID", "#" + (user?.organization_id || user?.organizationId || "—")],
                            ["Active theme", theme === "dark" ? "Aurora Dark" : "Aurora Light"]
                        ].map(([label, value]) => (
                            <div className="dp-settings-row" key={label}>
                                <span>{label}</span>
                                <strong className={label === "Workspace role" ? "capitalize" : ""}>
                                    {value}
                                </strong>
                            </div>
                        ))}
                        <p className="dp-settings-note">
                            <ShieldCheck size={15} /> DataPulse enforces strict organization-level isolation on all datasets, analytics, alerts, and reports.
                        </p>
                    </article>
                </div>
            ) : (
                <>
                    <div className="dp-workspace-stats">
                        <div className="dp-panel">
                            <span className="dp-stat-icon">
                                <Icon size={18} />
                            </span>
                            <div>
                                <small>Total {page === "users" ? "members" : page}</small>
                                <strong>{loading ? "—" : items.length}</strong>
                            </div>
                        </div>
                        <div className="dp-panel">
                            <span className="dp-stat-icon mint">
                                <CheckCircle2 size={18} />
                            </span>
                            <div>
                                <small>
                                    {page === "alerts"
                                        ? "Active rules"
                                        : page === "sources"
                                          ? "Connected REST APIs"
                                          : "Workspace status"}
                                </small>
                                <strong>
                                    {page === "alerts"
                                        ? items.filter((i) => i.enabled).length
                                        : page === "sources"
                                          ? items.filter((i) => i.status === "connected").length
                                          : "Healthy"}
                                </strong>
                            </div>
                        </div>
                        <div className="dp-panel">
                            <span className="dp-stat-icon blue">
                                <Clock3 size={18} />
                            </span>
                            <div>
                                <small>
                                    {page === "reports"
                                        ? "Generated reports"
                                        : page === "alerts"
                                          ? "Total triggers"
                                          : "Last refreshed"}
                                </small>
                                <strong>
                                    {page === "reports"
                                        ? items.filter((i) => Boolean(i.last_generated_at)).length
                                        : page === "alerts"
                                          ? items.reduce((s, i) => s + Number(i.trigger_count || 0), 0)
                                          : "Just now"}
                                </strong>
                            </div>
                        </div>
                    </div>

                    {canCreate && (
                        <form className="dp-panel dp-create-panel" onSubmit={submit}>
                            <div className="dp-panel-heading">
                                <div>
                                    <span className="dp-kicker">WORKSPACE ACTION</span>
                                    <h2>{formTitle}</h2>
                                    <p>
                                        {page === "sources"
                                            ? "REST API sources can be live-tested via HTTP; database & file types store connection metadata."
                                            : page === "reports"
                                              ? "Schedule frequency is saved as metadata; use Preview or Export to generate snapshots on demand."
                                              : "Fill in the details below to add it to your workspace."}
                                    </p>
                                </div>
                                <span className="dp-create-icon">
                                    <Plus size={18} />
                                </span>
                            </div>
                            <div className="dp-form-grid">
                                {page === "sources" && (
                                    <>
                                        {field("Source name", "name", "e.g. Orders REST API")}
                                        {select(
                                            "Source type",
                                            "source_type",
                                            ["rest_api", "postgresql", "mysql", "csv", "json", "other"].map(
                                                (v) => ({
                                                    value: v,
                                                    label:
                                                        v === "rest_api"
                                                            ? "REST API (live HTTP test supported)"
                                                            : `${v.replace("_", " ").toUpperCase()} (metadata)`
                                                })
                                            )
                                        )}
                                        {field(
                                            "Endpoint / connection reference",
                                            "endpoint",
                                            "https://api.example.com/health",
                                            "text",
                                            false
                                        )}
                                        {field("Description", "description", "Optional notes", "text", false)}
                                    </>
                                )}
                                {page === "alerts" && (
                                    <>
                                        {field("Alert name", "name", "e.g. High revenue order")}
                                        {select(
                                            "Dataset (optional)",
                                            "dataset_id",
                                            datasets.map((d) => ({ value: String(d.id), label: d.name })),
                                            false,
                                            handleAlertDatasetChange
                                        )}
                                        {alertDatasetNumericCols.length > 0 ? (
                                            select(
                                                "Numeric metric column",
                                                "metric",
                                                alertDatasetNumericCols.map((c) => ({
                                                    value: c.name,
                                                    label: `${c.name} (number)`
                                                }))
                                            )
                                        ) : (
                                            field("Metric / numeric column", "metric", "e.g. revenue")
                                        )}
                                        {select(
                                            "Condition",
                                            "operator",
                                            [">", ">=", "<", "<=", "="].map((v) => ({ value: v, label: v }))
                                        )}
                                        {field("Threshold", "threshold", "10000", "number")}
                                    </>
                                )}
                                {page === "reports" && (
                                    <>
                                        {field("Report name", "name", "e.g. Monthly sales snapshot")}
                                        {select(
                                            "Dataset",
                                            "dataset_id",
                                            datasets.map((d) => ({ value: String(d.id), label: d.name }))
                                        )}
                                        {select("Format", "format", [
                                            { value: "csv", label: "CSV" },
                                            { value: "json", label: "JSON (includes summary)" }
                                        ])}
                                        {select(
                                            "Frequency metadata",
                                            "frequency",
                                            ["manual", "daily", "weekly", "monthly"].map((v) => ({
                                                value: v,
                                                label: v
                                            }))
                                        )}
                                    </>
                                )}
                                {page === "users" && (
                                    <>
                                        {field("Full name", "name", "New team member")}
                                        {field("Email address", "email", "name@example.com", "email")}
                                        {field(
                                            "Temporary password",
                                            "password",
                                            "At least 8 characters",
                                            "password"
                                        )}
                                        {select(
                                            "Role",
                                            "role",
                                            ["viewer", "analyst", "admin"].map((v) => ({
                                                value: v,
                                                label: v
                                            }))
                                        )}
                                    </>
                                )}
                            </div>
                            <div className="dp-form-footer">
                                <span>Complete the required fields to continue.</span>
                                <button
                                    className="dp-button dp-button-primary"
                                    type="submit"
                                    disabled={saving}
                                >
                                    <Plus size={15} />
                                    {saving ? "Saving…" : "Save entry"}
                                </button>
                            </div>
                        </form>
                    )}

                    <article className="dp-panel dp-table-panel">
                        <div className="dp-table-heading">
                            <div>
                                <span className="dp-kicker">DIRECTORY</span>
                                <h2>{info.title}</h2>
                                <p>
                                    {displayedItems.length}{" "}
                                    {displayedItems.length === 1 ? "entry" : "entries"} in this workspace
                                </p>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                {page === "audit" && (
                                    <select
                                        className="dp-compact-select"
                                        aria-label="Filter audit logs by action"
                                        value={auditActionFilter}
                                        onChange={(e) => setAuditActionFilter(e.target.value)}
                                    >
                                        <option value="all">All actions</option>
                                        {[...new Set(items.map((i) => i.action).filter(Boolean))].map((act) => (
                                            <option key={act} value={act}>
                                                {act}
                                            </option>
                                        ))}
                                    </select>
                                )}
                                <span className="dp-count-pill">{displayedItems.length} total</span>
                            </div>
                        </div>
                        {loading ? (
                            <div className="dp-table-empty">
                                <span className="dp-spinner" />
                                Loading workspace data…
                            </div>
                        ) : displayedItems.length === 0 ? (
                            <div className="dp-table-empty">
                                <span className="dp-empty-icon">
                                    <Icon size={23} />
                                </span>
                                <strong>{info.empty}</strong>
                                <p>
                                    {canCreate
                                        ? "Use the form above to add your first entry."
                                        : "New entries will appear here when available."}
                                </p>
                            </div>
                        ) : (
                            <div className="dp-table-scroll">
                                <table className="dp-data-table">
                                    <thead>
                                        <tr>
                                            {(page === "sources"
                                                ? ["Source", "Type", "Endpoint", "Status", ""]
                                                : page === "alerts"
                                                  ? [
                                                        "Alert rule",
                                                        "Metric",
                                                        "Condition",
                                                        "Triggers",
                                                        "Last triggered",
                                                        "Status",
                                                        ""
                                                    ]
                                                  : page === "reports"
                                                    ? [
                                                          "Report",
                                                          "Format",
                                                          "Frequency",
                                                          "Last generated",
                                                          ""
                                                      ]
                                                    : page === "users"
                                                      ? ["Member", "Role", "Joined", "Access"]
                                                      : ["When", "User", "Action", "Entity", "Details"]
                                            ).map((h, idx) => (
                                                <th key={`${h}-${idx}`}>{h}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>{renderRows()}</tbody>
                                </table>
                            </div>
                        )}
                    </article>
                </>
            )}

            {/* ALERT TRIGGER HISTORY MODAL */}
            {alertEventsModal && (
                <div
                    className="import-modal-overlay"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) setAlertEventsModal(null);
                    }}
                >
                    <div className="import-modal dp-modal-medium">
                        <div className="import-modal-header">
                            <div>
                                <p className="card-eyebrow">ALERT HISTORY</p>
                                <h3>{alertEventsModal.alert.name}</h3>
                                <p>
                                    Rule: {alertEventsModal.alert.metric}{" "}
                                    {alertEventsModal.alert.operator}{" "}
                                    {alertEventsModal.alert.threshold}
                                </p>
                            </div>
                            <button
                                type="button"
                                className="modal-close-button"
                                onClick={() => setAlertEventsModal(null)}
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="import-modal-body">
                            {eventsLoading ? (
                                <div className="dp-table-empty" style={{ minHeight: 140 }}>
                                    <span className="dp-spinner" /> Loading trigger events…
                                </div>
                            ) : alertEventsModal.events.length === 0 ? (
                                <div className="dp-table-empty" style={{ minHeight: 140 }}>
                                    <Bell size={22} />
                                    <strong>No trigger events yet</strong>
                                    <p>
                                        Import matching data or click Run on the alert row to evaluate existing records.
                                    </p>
                                </div>
                            ) : (
                                <div className="dp-table-scroll">
                                    <table className="dp-data-table">
                                        <thead>
                                            <tr>
                                                <th>Triggered at</th>
                                                <th>Matched rows</th>
                                                <th>Observed value</th>
                                                <th>Row numbers</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {alertEventsModal.events.map((ev) => (
                                                <tr key={ev.id}>
                                                    <td className="dp-cell-muted">
                                                        {new Date(ev.created_at).toLocaleString()}
                                                    </td>
                                                    <td>
                                                        <strong>{ev.matched_count}</strong>
                                                    </td>
                                                    <td>{formatNumber(ev.observed_value)}</td>
                                                    <td className="dp-cell-muted">
                                                        {Array.isArray(ev.details?.row_numbers)
                                                            ? ev.details.row_numbers.slice(0, 10).join(", ")
                                                            : "—"}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                        <div className="import-modal-footer">
                            <button
                                type="button"
                                className="modal-cancel-button"
                                onClick={() => setAlertEventsModal(null)}
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* REPORT PREVIEW MODAL */}
            {reportPreviewModal && (
                <div
                    className="import-modal-overlay"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) setReportPreviewModal(null);
                    }}
                >
                    <div className="import-modal dp-modal-wide">
                        <div className="import-modal-header">
                            <div>
                                <p className="card-eyebrow">REPORT PREVIEW</p>
                                <h3>{reportPreviewModal.item.name}</h3>
                                <p>
                                    Dataset: {reportPreviewModal.data.dataset} ·{" "}
                                    {formatNumber(reportPreviewModal.data.total_rows, 0)} total row(s)
                                </p>
                            </div>
                            <button
                                type="button"
                                className="modal-close-button"
                                onClick={() => setReportPreviewModal(null)}
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="import-modal-body" style={{ display: "grid", gap: 16 }}>
                            {Object.keys(reportPreviewModal.data.summary?.columns || {}).length > 0 && (
                                <div className="dp-preview-stats">
                                    {Object.entries(reportPreviewModal.data.summary.columns).map(
                                        ([colName, stats]) => (
                                            <div key={colName}>
                                                <span>{humanizeColumnName(colName)} total</span>
                                                <strong>{formatMetricValue(stats.sum, colName)}</strong>
                                            </div>
                                        )
                                    )}
                                </div>
                            )}
                            {reportPreviewModal.data.rows?.length > 0 ? (
                                <div className="dp-table-scroll dp-preview-table-wrap">
                                    <table className="dp-data-table">
                                        <thead>
                                            <tr>
                                                <th>#</th>
                                                {reportPreviewModal.data.columns.map((c) => (
                                                    <th key={c.name}>{c.name}</th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {reportPreviewModal.data.rows.map((row) => (
                                                <tr key={row.row_number}>
                                                    <td className="dp-cell-muted">{row.row_number}</td>
                                                    {reportPreviewModal.data.columns.map((c) => (
                                                        <td key={c.name}>
                                                            {row[c.name] === null || row[c.name] === undefined
                                                                ? "—"
                                                                : String(row[c.name])}
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <div className="dp-table-empty" style={{ minHeight: 130 }}>
                                    <strong>No records in this dataset yet</strong>
                                </div>
                            )}
                        </div>
                        <div className="import-modal-footer">
                            <button
                                type="button"
                                className="modal-cancel-button"
                                onClick={() => setReportPreviewModal(null)}
                            >
                                Close
                            </button>
                            <button
                                type="button"
                                className="primary-button modal-upload-button"
                                onClick={() => generateReport(reportPreviewModal.item)}
                            >
                                <Download size={15} /> Export{" "}
                                {reportPreviewModal.item.format?.toUpperCase()}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}
