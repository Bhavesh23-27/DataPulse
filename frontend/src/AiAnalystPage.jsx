import { useEffect, useState } from "react";
import {
    Activity,
    AlertTriangle,
    ArrowUpRight,
    Bot,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Database,
    FileSearch,
    Lightbulb,
    Send,
    ShieldCheck,
    Sparkles,
    TrendingUp,
    Upload
} from "lucide-react";
import { askDatasetAi, getDatasetInsights, getDatasetProfile } from "./api";
import DynamicChart from "./DynamicChart.jsx";
import { formatMetricValue, formatNumber, humanizeColumnName } from "./analyticsHelpers.js";

function formatStatCell(stats, colName) {
    if (!stats || stats.count === 0) return "—";
    return `Sum ${formatMetricValue(stats.sum, colName)} · Avg ${formatMetricValue(stats.average, colName)} · Med ${formatMetricValue(stats.median, colName)}`;
}

export default function AiAnalystPage({
    datasets = [],
    selectedDatasetId,
    onSelectDataset,
    onImport,
    initialQuestion = "",
    onClearInitialQuestion
}) {
    const [tab, setTab] = useState("analyst"); // "analyst" | "profile" | "insights"
    const [profile, setProfile] = useState(null);
    const [insights, setInsights] = useState(null);
    const [loadingMeta, setLoadingMeta] = useState(false);
    const [metaError, setMetaError] = useState("");

    const [question, setQuestion] = useState("");
    const [asking, setAsking] = useState(false);
    const [askError, setAskError] = useState("");
    const [conversationsByDataset, setConversationsByDataset] = useState({});
    const [expandedQueries, setExpandedQueries] = useState({});

    const activeDataset = datasets.find((d) => String(d.id) === String(selectedDatasetId));
    const messages = conversationsByDataset[selectedDatasetId] || [];

    useEffect(() => {
        if (!selectedDatasetId) return;
        let ignore = false;
        async function loadAiContext() {
            setLoadingMeta(true);
            setMetaError("");
            try {
                const [prof, ins] = await Promise.all([
                    getDatasetProfile(selectedDatasetId),
                    getDatasetInsights(selectedDatasetId)
                ]);
                if (ignore) return;
                setProfile(prof);
                setInsights(ins);
            } catch (err) {
                if (ignore) return;
                setMetaError(err.response?.data?.error || "Unable to load AI dataset profile.");
            } finally {
                if (!ignore) setLoadingMeta(false);
            }
        }
        loadAiContext();
        return () => {
            ignore = true;
        };
    }, [selectedDatasetId]);

    async function submitQuestion(textToAsk) {
        const trimmed = String(textToAsk || "").trim();
        if (!trimmed || !selectedDatasetId || asking) return;
        setAskError("");
        setAsking(true);
        setTab("analyst");
        try {
            const result = await askDatasetAi(selectedDatasetId, trimmed);
            const entry = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                question: trimmed,
                result
            };
            setConversationsByDataset((prev) => ({
                ...prev,
                [selectedDatasetId]: [...(prev[selectedDatasetId] || []), entry]
            }));
            setQuestion("");
        } catch (err) {
            setAskError(err.response?.data?.error || "Unable to analyze that question.");
        } finally {
            setAsking(false);
        }
    }

    useEffect(() => {
        if (initialQuestion && selectedDatasetId) {
            const q = initialQuestion;
            if (onClearInitialQuestion) onClearInitialQuestion();
            submitQuestion(q);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialQuestion, selectedDatasetId]);

    function toggleQueryDetails(id) {
        setExpandedQueries((prev) => ({ ...prev, [id]: !prev[id] }));
    }

    const aiModeLabel =
        profile?.ai_mode === "llm_assisted"
            ? "LLM-Assisted + Verified PostgreSQL Engine"
            : "Verified Natural-Language Analytics Engine";

    return (
        <section className="dp-workspace">
            <div className="dp-page-heading dp-workspace-heading">
                <div>
                    <div className="dp-breadcrumb">
                        <span>Workspace</span>
                        <span>/</span>
                        <strong>AI Data Analyst</strong>
                    </div>
                    <p className="dp-kicker">
                        <Sparkles size={13} /> YOUR DATA. YOUR QUESTIONS. INTELLIGENT ANSWERS.
                    </p>
                    <h1>AI Data Analyst</h1>
                    <p className="dp-page-subtitle">
                        Ask questions in plain English, understand dataset quality, and inspect statistically verified insights.
                    </p>
                </div>
                <div className="dp-heading-actions">
                    {datasets.length > 0 && (
                        <label className="dp-dataset-picker">
                            <Database size={16} />
                            <select
                                aria-label="Select dataset for AI analysis"
                                value={selectedDatasetId}
                                onChange={(e) => onSelectDataset(e.target.value)}
                            >
                                {datasets.map((ds) => (
                                    <option key={ds.id} value={String(ds.id)}>
                                        {ds.name} ({ds.record_count ?? 0})
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <button type="button" className="dp-button dp-button-primary" onClick={onImport}>
                        <Upload size={16} /> Import data
                    </button>
                </div>
            </div>

            {metaError && (
                <div className="dp-notice is-error" role="alert">
                    <AlertTriangle size={16} /> {metaError}
                </div>
            )}

            {!selectedDatasetId || datasets.length === 0 ? (
                <div className="dp-panel dp-table-empty" style={{ padding: 48 }}>
                    <span className="dp-empty-icon">
                        <Bot size={24} />
                    </span>
                    <strong>No dataset selected</strong>
                    <p>Create a dataset and import records to start asking AI questions.</p>
                </div>
            ) : (
                <>
                    {/* SUB-TABS + AI ENGINE BADGE */}
                    <div className="dp-ai-toolbar">
                        <div className="dp-ai-tabs" role="tablist">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === "analyst"}
                                className={tab === "analyst" ? "is-active" : ""}
                                onClick={() => setTab("analyst")}
                            >
                                <Bot size={15} /> AI Data Analyst
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === "profile"}
                                className={tab === "profile" ? "is-active" : ""}
                                onClick={() => setTab("profile")}
                            >
                                <FileSearch size={15} /> Data Understanding
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === "insights"}
                                className={tab === "insights" ? "is-active" : ""}
                                onClick={() => setTab("insights")}
                            >
                                <Lightbulb size={15} /> Insights & Anomalies
                                {insights?.anomalies?.length > 0 && (
                                    <span className="dp-tab-badge">{insights.anomalies.length}</span>
                                )}
                            </button>
                        </div>
                        <span className="dp-panel-tag">
                            <ShieldCheck size={14} /> {aiModeLabel}
                        </span>
                    </div>

                    {loadingMeta && (
                        <div className="dp-loading">
                            <span className="dp-spinner" /> Profiling "{activeDataset?.name}"…
                        </div>
                    )}

                    {/* TAB 1: AI DATA ANALYST CONVERSATIONAL INTERFACE */}
                    {tab === "analyst" && (
                        <div className="dp-ai-analyst-layout">
                            {profile?.narrative && (
                                <article className="dp-panel dp-ai-brief">
                                    <div className="dp-insight-icon">
                                        <Sparkles size={18} />
                                    </div>
                                    <div>
                                        <strong>AI Understanding of "{activeDataset?.name}"</strong>
                                        <p>{profile.narrative}</p>
                                    </div>
                                </article>
                            )}

                            {/* SUGGESTED QUESTIONS */}
                            {profile?.recommended_questions?.length > 0 && (
                                <div className="dp-ai-suggestions">
                                    <span>Try asking:</span>
                                    <div className="dp-suggestion-chips">
                                        {profile.recommended_questions.map((q) => (
                                            <button
                                                key={q}
                                                type="button"
                                                className="dp-chip-button"
                                                disabled={asking || Number(profile?.overview?.row_count || 0) === 0}
                                                onClick={() => submitQuestion(q)}
                                            >
                                                <Sparkles size={12} /> {q}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* QUESTION COMPOSER */}
                            <form
                                className="dp-panel dp-ai-composer"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    submitQuestion(question);
                                }}
                            >
                                <input
                                    type="text"
                                    value={question}
                                    onChange={(e) => setQuestion(e.target.value)}
                                    placeholder={
                                        Number(profile?.overview?.row_count || 0) === 0
                                            ? "Import records into this dataset to ask analytical questions…"
                                            : `Ask anything about "${activeDataset?.name}" (e.g. Which product generated the highest revenue?)`
                                    }
                                    disabled={asking || Number(profile?.overview?.row_count || 0) === 0}
                                    aria-label="Ask a question about your dataset"
                                />
                                <button
                                    type="submit"
                                    className="dp-button dp-button-primary"
                                    disabled={
                                        asking ||
                                        !question.trim() ||
                                        Number(profile?.overview?.row_count || 0) === 0
                                    }
                                >
                                    <Send size={15} />
                                    {asking ? "Analyzing…" : "Ask AI"}
                                </button>
                            </form>

                            {askError && (
                                <div className="dp-notice is-error" role="alert">
                                    <AlertTriangle size={16} /> {askError}
                                </div>
                            )}

                            {/* CONVERSATION FEED */}
                            {messages.length === 0 ? (
                                <div className="dp-panel dp-table-empty" style={{ minHeight: 240, padding: 36 }}>
                                    <span className="dp-empty-icon">
                                        <Bot size={24} />
                                    </span>
                                    <strong>Ask your first data question</strong>
                                    <p>
                                        DataPulse converts your question into a validated analytics plan, runs it safely on PostgreSQL records, and returns verified numbers with charts.
                                    </p>
                                </div>
                            ) : (
                                <div className="dp-ai-thread">
                                    {[...messages].reverse().map((item) => {
                                        const res = item.result;
                                        const isExpanded = Boolean(expandedQueries[item.id]);
                                        return (
                                            <article key={item.id} className="dp-panel dp-ai-answer-card">
                                                <div className="dp-ai-q-header">
                                                    <span className="dp-kicker">YOUR QUESTION</span>
                                                    <h3>{item.question}</h3>
                                                </div>

                                                <div className="dp-ai-answer-body">
                                                    <div className="dp-ai-avatar">
                                                        <Bot size={17} />
                                                    </div>
                                                    <div>
                                                        <p className="dp-ai-prose">{res.answer}</p>
                                                        {res.metrics?.length > 0 && (
                                                            <div className="dp-ai-metrics-row">
                                                                {res.metrics.map((m) => (
                                                                    <div key={m.label} className="dp-ai-metric-pill">
                                                                        <span>{m.label}</span>
                                                                        <strong>{m.value}</strong>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {res.chart?.data?.length > 0 && (
                                                    <div className="dp-ai-chart-box">
                                                        <h4>{res.chart.title}</h4>
                                                        <DynamicChart
                                                            type={res.chart.type}
                                                            data={res.chart.data}
                                                            xKey={res.chart.xKey || "label"}
                                                            yKey={res.chart.yKey || "value"}
                                                            metricName={res.chart.metricName}
                                                            valueLabel={
                                                                res.chart.isCount
                                                                    ? "Records"
                                                                    : humanizeColumnName(res.chart.metricName || "Value")
                                                            }
                                                            isCount={Boolean(res.chart.isCount)}
                                                            usePalette={res.chart.type === "bar" || res.chart.type === "pie"}
                                                            height={240}
                                                        />
                                                    </div>
                                                )}

                                                {res.table?.rows?.length > 0 && (
                                                    <div className="dp-table-scroll dp-preview-table-wrap">
                                                        <table className="dp-data-table">
                                                            <thead>
                                                                <tr>
                                                                    {res.table.columns.map((c) => (
                                                                        <th key={c}>{c}</th>
                                                                    ))}
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                {res.table.rows.map((row, idx) => (
                                                                    <tr key={idx}>
                                                                        {res.table.columns.map((c) => (
                                                                            <td key={c}>
                                                                                {row[c] === null || row[c] === undefined
                                                                                    ? "—"
                                                                                    : String(row[c])}
                                                                            </td>
                                                                        ))}
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                )}

                                                <div className="dp-ai-audit-bar">
                                                    <button
                                                        type="button"
                                                        className="dp-text-link"
                                                        onClick={() => toggleQueryDetails(item.id)}
                                                    >
                                                        <ShieldCheck size={13} /> Verified read-only calculation{" "}
                                                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                                    </button>
                                                    {isExpanded && (
                                                        <div className="dp-ai-audit-details">
                                                            <p>
                                                                <strong>Read-only query:</strong>{" "}
                                                                <code>{res.safe_query?.sql_preview}</code>
                                                            </p>
                                                            <p>
                                                                <strong>Validated plan:</strong>{" "}
                                                                <code>{JSON.stringify(res.plan)}</code>
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>
                                            </article>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB 2: AI DATA UNDERSTANDING & PROFILING */}
                    {tab === "profile" && profile && (
                        <div className="dp-ai-analyst-layout">
                            <article className="dp-panel dp-ai-brief">
                                <div className="dp-insight-icon">
                                    <FileSearch size={18} />
                                </div>
                                <div>
                                    <strong>Dataset Explanation</strong>
                                    <p>{profile.narrative}</p>
                                </div>
                            </article>

                            <div className="dp-metrics-grid">
                                <article className="dp-metric-card tone-mint">
                                    <div className="dp-metric-top">
                                        <span className="dp-metric-icon">
                                            <ShieldCheck size={19} />
                                        </span>
                                        <span className="dp-metric-note">
                                            <span className="dp-note-dot" /> Quality
                                        </span>
                                    </div>
                                    <p>Data health score</p>
                                    <strong>{profile.overview.health_score} / 100</strong>
                                </article>
                                <article className="dp-metric-card tone-violet">
                                    <div className="dp-metric-top">
                                        <span className="dp-metric-icon">
                                            <CheckCircle2 size={19} />
                                        </span>
                                        <span className="dp-metric-note">
                                            <span className="dp-note-dot" /> Cells
                                        </span>
                                    </div>
                                    <p>Completeness</p>
                                    <strong>{profile.overview.completeness_percentage}%</strong>
                                </article>
                                <article className="dp-metric-card tone-blue">
                                    <div className="dp-metric-top">
                                        <span className="dp-metric-icon">
                                            <AlertTriangle size={19} />
                                        </span>
                                        <span className="dp-metric-note">
                                            <span className="dp-note-dot" /> Nulls
                                        </span>
                                    </div>
                                    <p>Missing cells</p>
                                    <strong>{formatNumber(profile.overview.missing_cells, 0)}</strong>
                                </article>
                                <article className="dp-metric-card tone-amber">
                                    <div className="dp-metric-top">
                                        <span className="dp-metric-icon">
                                            <Activity size={19} />
                                        </span>
                                        <span className="dp-metric-note">
                                            <span className="dp-note-dot" /> Uniqueness
                                        </span>
                                    </div>
                                    <p>Duplicate rows</p>
                                    <strong>{formatNumber(profile.overview.duplicate_rows, 0)}</strong>
                                </article>
                            </div>

                            <article className="dp-panel dp-table-panel">
                                <div className="dp-table-heading">
                                    <div>
                                        <span className="dp-kicker">COLUMN PROFILING</span>
                                        <h2>Detected schema & statistical profile</h2>
                                        <p>Automatic semantic role classification, completeness, and summaries.</p>
                                    </div>
                                    <span className="dp-count-pill">{profile.columns.length} columns</span>
                                </div>
                                <div className="dp-table-scroll">
                                    <table className="dp-data-table">
                                        <thead>
                                            <tr>
                                                <th>Column</th>
                                                <th>Type</th>
                                                <th>Detected Role</th>
                                                <th>Missing</th>
                                                <th>Distinct</th>
                                                <th>Summary / Top Values</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {profile.columns.map((col) => (
                                                <tr key={col.name}>
                                                    <td>
                                                        <strong>{col.name}</strong>
                                                        <small>{col.nullable ? "optional" : "required"}</small>
                                                    </td>
                                                    <td>
                                                        <span className="dp-condition">{col.data_type}</span>
                                                    </td>
                                                    <td>
                                                        <span className="dp-action-label">
                                                            {col.semantic_role.replace(/_/g, " ")}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        {col.missing_count} ({col.missing_percentage}%)
                                                    </td>
                                                    <td>{col.distinct_count}</td>
                                                    <td className="dp-cell-muted">
                                                        {col.stats
                                                            ? formatStatCell(col.stats, col.name)
                                                            : col.date_stats
                                                              ? `${col.date_stats.min_date || "—"} → ${col.date_stats.max_date || "—"}`
                                                              : col.top_values
                                                                    .slice(0, 3)
                                                                    .map((t) => `${t.value} (${t.count})`)
                                                                    .join(", ") || "—"}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </article>
                        </div>
                    )}

                    {/* TAB 3: INTELLIGENT INSIGHTS & ANOMALY DETECTION */}
                    {tab === "insights" && insights && (
                        <div className="dp-ai-analyst-layout">
                            <div className="dp-section-line">
                                <div>
                                    <span className="dp-section-mark" />
                                    <strong>Statistically Detected Findings</strong>
                                    <span className="dp-muted">
                                        Computed via z-score, IQR, period deltas, and segment share
                                    </span>
                                </div>
                                <span className="dp-count-pill">{insights.findings.length} findings</span>
                            </div>

                            {insights.findings.length === 0 ? (
                                <div className="dp-panel dp-table-empty" style={{ padding: 40 }}>
                                    <TrendingUp size={22} />
                                    <strong>No significant patterns detected yet</strong>
                                    <p>Import more records across dates or categories to surface trends and anomalies.</p>
                                </div>
                            ) : (
                                <div className="dp-findings-grid">
                                    {insights.findings.map((finding) => (
                                        <article key={finding.id} className="dp-panel dp-finding-card">
                                            <div className="dp-finding-top">
                                                <span
                                                    className={`dp-status ${
                                                        finding.severity === "positive"
                                                            ? "is-good"
                                                            : finding.severity === "warning"
                                                              ? ""
                                                              : ""
                                                    }`}
                                                >
                                                    <i />
                                                    {finding.category.replace("_", " ")}
                                                </span>
                                                <span className="dp-epistemic-badge">
                                                    Statistically detected
                                                </span>
                                            </div>
                                            <h3>{finding.title}</h3>
                                            <p>{finding.summary}</p>
                                            {finding.investigation_prompt && (
                                                <button
                                                    type="button"
                                                    className="dp-text-link"
                                                    onClick={() => submitQuestion(finding.investigation_prompt)}
                                                >
                                                    Ask AI: "{finding.investigation_prompt}"{" "}
                                                    <ArrowUpRight size={13} />
                                                </button>
                                            )}
                                        </article>
                                    ))}
                                </div>
                            )}

                            {insights.recommended_investigations?.length > 0 && (
                                <article className="dp-panel dp-create-panel">
                                    <div className="dp-panel-heading">
                                        <div>
                                            <span className="dp-kicker">SUGGESTED FOLLOW-UP</span>
                                            <h2>Areas for further investigation</h2>
                                            <p>
                                                Exploratory hypotheses separated from statistically confirmed findings above.
                                            </p>
                                        </div>
                                        <span className="dp-panel-tag">Suggested investigation</span>
                                    </div>
                                    <div className="dp-insights-list">
                                        {insights.recommended_investigations.map((inv, idx) => (
                                            <div key={idx} className="dp-insight-card-row">
                                                <strong>{inv.title}</strong>
                                                <small>{inv.description}</small>
                                                {inv.suggested_question && (
                                                    <button
                                                        type="button"
                                                        className="dp-text-link"
                                                        style={{ justifySelf: "start", marginTop: 4 }}
                                                        onClick={() => submitQuestion(inv.suggested_question)}
                                                    >
                                                        Explore with AI Analyst →
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </article>
                            )}
                        </div>
                    )}
                </>
            )}
        </section>
    );
}
