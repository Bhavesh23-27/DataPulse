import { useEffect, useState } from "react";
import {
    AlertTriangle,
    Database,
    Download,
    FileText,
    Printer,
    RefreshCw,
    Sparkles
} from "lucide-react";
import { getAiExecutiveReport } from "./api";
import DynamicChart from "./DynamicChart.jsx";
import { humanizeColumnName } from "./analyticsHelpers.js";

function buildMarkdownReport(report) {
    const lines = [
        `# ${report.report_meta.title}`,
        `Generated: ${new Date(report.report_meta.generated_at).toLocaleString()}`,
        "",
        "## Executive Summary",
        report.executive_summary,
        "",
        "## Key Performance Indicators",
        ...report.kpis.map((k) => `- **${k.label}**: ${k.value} (${k.detail})`),
        "",
        "## Statistically Detected Findings",
        ...(report.findings.length
            ? report.findings.map((f) => `- **${f.title}**: ${f.summary}`)
            : ["- No statistical findings recorded."]),
        "",
        "## Trends & Anomalies",
        ...(report.anomalies.length
            ? report.anomalies.map((a) => `- ${a.summary}`)
            : ["- No statistical anomalies detected."]),
        "",
        "## Suggested Areas for Further Investigation",
        ...(report.recommended_investigations.length
            ? report.recommended_investigations.map((r) => `- **${r.title}**: ${r.description}`)
            : ["- Continue monitoring incoming records."])
    ];
    return lines.join("\n");
}

export default function AiReportPage({ datasets = [], selectedDatasetId, onSelectDataset }) {
    const [report, setReport] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        if (!selectedDatasetId) return;
        let ignore = false;
        async function loadReport() {
            setLoading(true);
            setError("");
            try {
                const data = await getAiExecutiveReport(selectedDatasetId);
                if (!ignore) setReport(data);
            } catch (err) {
                if (!ignore) setError(err.response?.data?.error || "Unable to generate AI report.");
            } finally {
                if (!ignore) setLoading(false);
            }
        }
        loadReport();
        return () => {
            ignore = true;
        };
    }, [selectedDatasetId, refreshKey]);

    function handleExportPdf() {
        window.print();
    }

    function handleDownloadMarkdown() {
        if (!report) return;
        const md = buildMarkdownReport(report);
        const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `datapulse-executive-report-${report.report_meta.dataset_id}.md`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    return (
        <div className="dp-ai-report-wrap">
            <div className="dp-panel dp-report-controls-bar dp-no-print">
                <div className="dp-report-controls-left">
                    {datasets.length > 0 && (
                        <label className="dp-dataset-picker">
                            <Database size={16} />
                            <select
                                aria-label="Select dataset for AI Executive Report"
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
                    <button
                        type="button"
                        className="dp-button dp-button-secondary"
                        onClick={() => setRefreshKey((k) => k + 1)}
                        disabled={loading}
                    >
                        <RefreshCw size={15} className={loading ? "dp-rotate" : ""} /> Regenerate
                    </button>
                </div>
                <div className="dp-report-controls-right">
                    <button
                        type="button"
                        className="dp-button dp-button-secondary"
                        onClick={handleDownloadMarkdown}
                        disabled={!report || loading}
                    >
                        <Download size={15} /> Export Markdown
                    </button>
                    <button
                        type="button"
                        className="dp-button dp-button-primary"
                        onClick={handleExportPdf}
                        disabled={!report || loading}
                    >
                        <Printer size={15} /> Export PDF
                    </button>
                </div>
            </div>

            {error && (
                <div className="dp-notice is-error dp-no-print" role="alert">
                    <AlertTriangle size={16} /> {error}
                </div>
            )}

            {loading && (
                <div className="dp-loading dp-no-print">
                    <span className="dp-spinner" /> Generating AI Executive Report…
                </div>
            )}

            {!loading && report && (
                <article className="dp-panel dp-executive-report" id="datapulse-printable-report">
                    <header className="dp-exec-report-head">
                        <div>
                            <span className="dp-kicker">
                                <Sparkles size={13} /> DATAPULSE EXECUTIVE BRIEF
                            </span>
                            <h2>{report.report_meta.title}</h2>
                            <p>
                                Generated {new Date(report.report_meta.generated_at).toLocaleString()} ·{" "}
                                {report.profile_overview.row_count} records ·{" "}
                                {report.profile_overview.column_count} columns
                            </p>
                        </div>
                        <span className="dp-status is-good">
                            <i /> Verified Analytics
                        </span>
                    </header>

                    <section className="dp-exec-section">
                        <h3>
                            <FileText size={16} /> Executive Summary
                        </h3>
                        <p className="dp-exec-prose">{report.executive_summary}</p>
                    </section>

                    <section className="dp-exec-section">
                        <h3>Key Performance Indicators</h3>
                        <div className="dp-exec-kpi-grid">
                            {report.kpis.map((kpi) => (
                                <div key={kpi.label} className="dp-exec-kpi-card">
                                    <span>{kpi.label}</span>
                                    <strong>{kpi.value}</strong>
                                    <small>{kpi.detail}</small>
                                </div>
                            ))}
                        </div>
                    </section>

                    {report.visualizations?.length > 0 && (
                        <section className="dp-exec-section">
                            <h3>Charts & Visual Breakdowns</h3>
                            <div className="dp-exec-charts-grid">
                                {report.visualizations.map((viz) => (
                                    <div key={viz.id} className="dp-exec-chart-card">
                                        <h4>{viz.title}</h4>
                                        <DynamicChart
                                            type={viz.type}
                                            data={viz.data}
                                            xKey={viz.xKey}
                                            yKey={viz.yKey}
                                            metricName={viz.metricName}
                                            valueLabel={
                                                viz.isCount
                                                    ? "Records"
                                                    : humanizeColumnName(viz.metricName)
                                            }
                                            isCount={viz.isCount}
                                            usePalette={viz.type === "bar"}
                                            height={230}
                                        />
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}

                    <section className="dp-exec-section">
                        <h3>Key Findings & Segment Performance</h3>
                        {report.findings.length === 0 ? (
                            <p className="dp-muted-text">No significant findings detected yet.</p>
                        ) : (
                            <ul className="dp-exec-list">
                                {report.findings.map((f) => (
                                    <li key={f.id}>
                                        <strong>{f.title}:</strong> {f.summary}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <section className="dp-exec-section">
                        <h3>Trends & Detected Anomalies</h3>
                        {report.anomalies.length === 0 ? (
                            <p className="dp-muted-text">
                                No statistical outliers or period anomalies crossed the detection threshold.
                            </p>
                        ) : (
                            <ul className="dp-exec-list">
                                {report.anomalies.map((a, idx) => (
                                    <li key={idx}>{a.summary}</li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <section className="dp-exec-section">
                        <h3>Suggested Areas for Further Investigation</h3>
                        <ul className="dp-exec-list">
                            {report.recommended_investigations.map((r, idx) => (
                                <li key={idx}>
                                    <strong>{r.title}:</strong> {r.description}
                                </li>
                            ))}
                        </ul>
                    </section>
                </article>
            )}
        </div>
    );
}
