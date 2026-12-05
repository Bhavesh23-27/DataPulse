import { useState } from "react";
import {
    Activity,
    BarChart3,
    CalendarDays,
    Database,
    Layers3,
    SlidersHorizontal,
    Sparkles,
    TrendingUp,
    Upload
} from "lucide-react";
import DynamicChart from "./DynamicChart.jsx";
import {
    buildInsights,
    detectDatasetProfile,
    formatMetricValue,
    formatNumber,
    getDimensionBreakdown,
    getTrendPoints,
    humanizeColumnName
} from "./analyticsHelpers.js";

export default function AnalyticsPage({
    dashboardData,
    datasets = [],
    loading,
    error,
    onSelectDataset,
    onImport,
    onCreate
}) {
    const [explorerState, setExplorerState] = useState({});

    const selectedId = dashboardData?.dataset?.id ? String(dashboardData.dataset.id) : "";
    const rowCount = Number(dashboardData?.summary?.row_count || 0);

    const profile = detectDatasetProfile(dashboardData);
    const {
        columns,
        dateColumns,
        numericColumns,
        categoricalColumns,
        summaryColumns,
        revenueCol,
        primaryDateCol,
        primaryDimension
    } = profile;

    const currentPref = explorerState[selectedId] || {};
    const dateCol =
        dateColumns.find((c) => c.name === currentPref.dateCol)?.name ||
        primaryDateCol?.name ||
        "";
    const metricCol =
        numericColumns.find((c) => c.name === currentPref.metricCol)?.name ||
        revenueCol?.name ||
        numericColumns[0]?.name ||
        "";
    const dimensionCol =
        categoricalColumns.find((c) => c.name === currentPref.dimensionCol)?.name ||
        primaryDimension?.name ||
        "";
    const aggregation = currentPref.aggregation || (metricCol ? "sum" : "count");
    const granularity = currentPref.granularity || "day";
    const trendType = currentPref.trendType || "line";
    const breakdownType = currentPref.breakdownType || "bar";

    function updatePref(patch) {
        if (!selectedId) return;
        setExplorerState((prev) => ({
            ...prev,
            [selectedId]: { ...(prev[selectedId] || {}), ...patch }
        }));
    }

    const activeMetricSummary = metricCol ? summaryColumns[metricCol] : null;
    const trendPoints = getTrendPoints(dashboardData, dateCol, metricCol, granularity);
    const breakdownRows = getDimensionBreakdown(
        dashboardData,
        dimensionCol,
        metricCol,
        aggregation
    );
    const insights = buildInsights(dashboardData, profile);

    return (
        <section className="dp-workspace">
            <div className="dp-page-heading dp-workspace-heading">
                <div>
                    <div className="dp-breadcrumb">
                        <span>Workspace</span>
                        <span>/</span>
                        <strong>Analytics Explorer</strong>
                    </div>
                    <p className="dp-kicker">INTERACTIVE DATA ANALYSIS</p>
                    <h1>Analytics</h1>
                    <p className="dp-page-subtitle">
                        Explore time trends, grouped metrics, and distributions for any dataset.
                    </p>
                </div>
                <div className="dp-heading-actions">
                    {datasets.length > 0 && (
                        <label className="dp-dataset-picker">
                            <Database size={16} />
                            <select
                                aria-label="Select analytics dataset"
                                value={selectedId}
                                onChange={(e) => onSelectDataset(e.target.value)}
                            >
                                {datasets.map((ds) => (
                                    <option key={ds.id} value={String(ds.id)}>
                                        {ds.name}
                                        {typeof ds.record_count === "number"
                                            ? ` (${ds.record_count})`
                                            : ""}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <button className="dp-button dp-button-primary" onClick={onImport}>
                        <Upload size={16} /> Import data
                    </button>
                </div>
            </div>

            {error && (
                <div className="dp-notice is-error" role="alert">
                    {error}
                </div>
            )}

            {loading && (
                <div className="dp-loading">
                    <span className="dp-spinner" /> Loading dataset analytics…
                </div>
            )}

            {!loading && (!dashboardData || rowCount === 0) && (
                <div className="dp-panel dp-table-empty" style={{ padding: 48 }}>
                    <span className="dp-empty-icon">
                        <BarChart3 size={24} />
                    </span>
                    <strong>
                        {dashboardData?.dataset
                            ? `"${dashboardData.dataset.name}" has no records yet`
                            : "No analytics data available"}
                    </strong>
                    <p>
                        {dashboardData?.dataset
                            ? "Import a CSV or JSON file into this dataset to explore trends and breakdowns."
                            : "Create a dataset and import records to unlock interactive analytics."}
                    </p>
                    <div style={{ marginTop: 14, display: "flex", gap: 10 }}>
                        {dashboardData?.dataset ? (
                            <button className="dp-button dp-button-primary" onClick={onImport}>
                                <Upload size={15} /> Import data
                            </button>
                        ) : (
                            <button className="dp-button dp-button-primary" onClick={onCreate}>
                                Create dataset
                            </button>
                        )}
                    </div>
                </div>
            )}

            {!loading && dashboardData && rowCount > 0 && (
                <>
                    {/* INTERACTIVE QUERY CONTROLS */}
                    <article className="dp-panel dp-create-panel">
                        <div className="dp-panel-heading">
                            <div>
                                <span className="dp-kicker">EXPLORER CONTROLS</span>
                                <h2>Configure dimensions & metrics</h2>
                                <p>
                                    Switch metrics, grouping dimensions, time granularity, and chart styles in real time.
                                </p>
                            </div>
                            <span className="dp-create-icon">
                                <SlidersHorizontal size={17} />
                            </span>
                        </div>
                        <div className="dp-controls-grid">
                            <label className="dp-field">
                                Numeric metric
                                <select
                                    value={metricCol}
                                    onChange={(e) => updatePref({ metricCol: e.target.value })}
                                    disabled={numericColumns.length === 0}
                                >
                                    {numericColumns.length === 0 ? (
                                        <option value="">No numeric columns</option>
                                    ) : (
                                        numericColumns.map((col) => (
                                            <option key={col.name} value={col.name}>
                                                {humanizeColumnName(col.name)}
                                            </option>
                                        ))
                                    )}
                                </select>
                            </label>

                            <label className="dp-field">
                                Group by dimension
                                <select
                                    value={dimensionCol}
                                    onChange={(e) => updatePref({ dimensionCol: e.target.value })}
                                    disabled={categoricalColumns.length === 0}
                                >
                                    {categoricalColumns.length === 0 ? (
                                        <option value="">No categorical columns</option>
                                    ) : (
                                        categoricalColumns.map((col) => (
                                            <option key={col.name} value={col.name}>
                                                {humanizeColumnName(col.name)}
                                            </option>
                                        ))
                                    )}
                                </select>
                            </label>

                            <label className="dp-field">
                                Aggregation
                                <select
                                    value={aggregation}
                                    onChange={(e) => updatePref({ aggregation: e.target.value })}
                                >
                                    {metricCol && <option value="sum">Sum ({humanizeColumnName(metricCol)})</option>}
                                    {metricCol && <option value="average">Average ({humanizeColumnName(metricCol)})</option>}
                                    <option value="count">Record count</option>
                                </select>
                            </label>

                            <label className="dp-field">
                                Date column & granularity
                                <div className="dp-inline-select-pair">
                                    <select
                                        aria-label="Date column"
                                        value={dateCol}
                                        onChange={(e) => updatePref({ dateCol: e.target.value })}
                                        disabled={dateColumns.length === 0}
                                    >
                                        {dateColumns.length === 0 ? (
                                            <option value="">No date columns</option>
                                        ) : (
                                            dateColumns.map((col) => (
                                                <option key={col.name} value={col.name}>
                                                    {humanizeColumnName(col.name)}
                                                </option>
                                            ))
                                        )}
                                    </select>
                                    <select
                                        aria-label="Granularity"
                                        value={granularity}
                                        onChange={(e) => updatePref({ granularity: e.target.value })}
                                        disabled={dateColumns.length === 0}
                                    >
                                        <option value="day">Daily</option>
                                        <option value="month">Monthly</option>
                                    </select>
                                </div>
                            </label>

                            <label className="dp-field">
                                Trend chart type
                                <select
                                    value={trendType}
                                    onChange={(e) => updatePref({ trendType: e.target.value })}
                                >
                                    <option value="line">Line chart</option>
                                    <option value="area">Area chart</option>
                                    <option value="bar">Bar chart</option>
                                </select>
                            </label>

                            <label className="dp-field">
                                Breakdown chart type
                                <select
                                    value={breakdownType}
                                    onChange={(e) => updatePref({ breakdownType: e.target.value })}
                                >
                                    <option value="bar">Bar chart</option>
                                    <option value="pie">Donut chart</option>
                                </select>
                            </label>
                        </div>
                    </article>

                    {/* METRIC KPI SUMMARY */}
                    <div className="dp-metrics-grid">
                        <article className="dp-metric-card tone-mint">
                            <div className="dp-metric-top">
                                <span className="dp-metric-icon">
                                    <TrendingUp size={19} />
                                </span>
                                <span className="dp-metric-note">
                                    <span className="dp-note-dot" />
                                    {metricCol ? humanizeColumnName(metricCol) : "Rows"}
                                </span>
                            </div>
                            <p>{metricCol ? `Total ${humanizeColumnName(metricCol)}` : "Total records"}</p>
                            <strong>
                                {activeMetricSummary
                                    ? formatMetricValue(activeMetricSummary.sum, metricCol)
                                    : formatNumber(rowCount, 0)}
                            </strong>
                        </article>

                        <article className="dp-metric-card tone-violet">
                            <div className="dp-metric-top">
                                <span className="dp-metric-icon">
                                    <Activity size={19} />
                                </span>
                                <span className="dp-metric-note">
                                    <span className="dp-note-dot" /> Mean
                                </span>
                            </div>
                            <p>{metricCol ? `Average ${humanizeColumnName(metricCol)}` : "Schema columns"}</p>
                            <strong>
                                {activeMetricSummary
                                    ? formatMetricValue(activeMetricSummary.average, metricCol)
                                    : formatNumber(columns.length, 0)}
                            </strong>
                        </article>

                        <article className="dp-metric-card tone-blue">
                            <div className="dp-metric-top">
                                <span className="dp-metric-icon">
                                    <CalendarDays size={19} />
                                </span>
                                <span className="dp-metric-note">
                                    <span className="dp-note-dot" /> Spread
                                </span>
                            </div>
                            <p>{metricCol ? "Minimum – Maximum" : "Date fields"}</p>
                            <strong>
                                {activeMetricSummary
                                    ? `${formatMetricValue(activeMetricSummary.minimum, metricCol)} – ${formatMetricValue(activeMetricSummary.maximum, metricCol)}`
                                    : formatNumber(dateColumns.length, 0)}
                            </strong>
                        </article>

                        <article className="dp-metric-card tone-amber">
                            <div className="dp-metric-top">
                                <span className="dp-metric-icon">
                                    <Layers3 size={19} />
                                </span>
                                <span className="dp-metric-note">
                                    <span className="dp-note-dot" /> Coverage
                                </span>
                            </div>
                            <p>
                                {dimensionCol
                                    ? `Top ${humanizeColumnName(dimensionCol)}`
                                    : "Records analyzed"}
                            </p>
                            <strong>
                                {breakdownRows[0]?.label || formatNumber(rowCount, 0)}
                            </strong>
                        </article>
                    </div>

                    {/* CHARTS */}
                    <div className="dp-chart-grid dp-chart-grid-equal">
                        <article className="dp-panel dp-chart-panel">
                            <div className="dp-panel-heading">
                                <div>
                                    <span className="dp-kicker">TREND ANALYSIS</span>
                                    <h2>
                                        {metricCol
                                            ? `${humanizeColumnName(metricCol)} (${granularity === "month" ? "Monthly" : "Daily"})`
                                            : "Time Trend"}
                                    </h2>
                                    <p>
                                        {dateCol && metricCol
                                            ? `Aggregated by ${humanizeColumnName(dateCol)}.`
                                            : "Requires a date/datetime column and a numeric column."}
                                    </p>
                                </div>
                                <span className="dp-panel-tag">{trendPoints.length} points</span>
                            </div>
                            {trendPoints.length > 0 ? (
                                <div className="dp-chart-area">
                                    <DynamicChart
                                        type={trendType}
                                        data={trendPoints}
                                        xKey="date"
                                        yKey={aggregation === "average" ? "average" : aggregation === "count" ? "count" : "value"}
                                        metricName={metricCol}
                                        valueLabel={
                                            aggregation === "count"
                                                ? "Records"
                                                : humanizeColumnName(metricCol)
                                        }
                                        isCount={aggregation === "count"}
                                        color="#7454d6"
                                        height={290}
                                    />
                                </div>
                            ) : (
                                <div className="dp-chart-empty">
                                    <CalendarDays size={22} />
                                    <strong>No trend data available</strong>
                                    <span>Select a date column and numeric metric above.</span>
                                </div>
                            )}
                        </article>

                        <article className="dp-panel dp-chart-panel">
                            <div className="dp-panel-heading">
                                <div>
                                    <span className="dp-kicker">DIMENSION BREAKDOWN</span>
                                    <h2>
                                        {dimensionCol
                                            ? `${aggregation === "count" || !metricCol ? "Record count" : `${aggregation === "average" ? "Average" : "Total"} ${humanizeColumnName(metricCol)}`} by ${humanizeColumnName(dimensionCol)}`
                                            : "Dimension Breakdown"}
                                    </h2>
                                    <p>
                                        {dimensionCol
                                            ? `Comparing ${breakdownRows.length} unique values in ${humanizeColumnName(dimensionCol)}.`
                                            : "Requires a text or boolean column."}
                                    </p>
                                </div>
                                <span className="dp-panel-tag">{breakdownRows.length} groups</span>
                            </div>
                            {breakdownRows.length > 0 ? (
                                <div className="dp-chart-area">
                                    <DynamicChart
                                        type={breakdownType}
                                        data={breakdownRows.slice(0, 12)}
                                        xKey="label"
                                        yKey="value"
                                        metricName={metricCol}
                                        valueLabel={
                                            aggregation === "count" || !metricCol
                                                ? "Records"
                                                : humanizeColumnName(metricCol)
                                        }
                                        isCount={aggregation === "count" || !metricCol}
                                        usePalette
                                        height={290}
                                    />
                                </div>
                            ) : (
                                <div className="dp-chart-empty">
                                    <Layers3 size={22} />
                                    <strong>No categorical breakdown available</strong>
                                    <span>Add a text or boolean column to group records.</span>
                                </div>
                            )}
                        </article>
                    </div>

                    {/* TABLE + INSIGHTS */}
                    <div className="dp-chart-grid" style={{ marginTop: 16 }}>
                        <article className="dp-panel dp-table-panel">
                            <div className="dp-table-heading">
                                <div>
                                    <span className="dp-kicker">RANKED PERFORMANCE</span>
                                    <h2>
                                        {dimensionCol
                                            ? `${humanizeColumnName(dimensionCol)} breakdown`
                                            : "Numeric column statistics"}
                                    </h2>
                                    <p>Exact figures computed from PostgreSQL records.</p>
                                </div>
                                <span className="dp-count-pill">
                                    {dimensionCol ? `${breakdownRows.length} groups` : `${numericColumns.length} metrics`}
                                </span>
                            </div>
                            <div className="dp-table-scroll">
                                {dimensionCol && breakdownRows.length > 0 ? (
                                    <table className="dp-data-table">
                                        <thead>
                                            <tr>
                                                <th>{humanizeColumnName(dimensionCol)}</th>
                                                <th>Records</th>
                                                {metricCol && <th>Total</th>}
                                                {metricCol && <th>Average</th>}
                                                {metricCol && <th>Min – Max</th>}
                                                <th>Share</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {breakdownRows.map((row) => (
                                                <tr key={row.label}>
                                                    <td>
                                                        <strong>{row.label}</strong>
                                                    </td>
                                                    <td>{formatNumber(row.count, 0)}</td>
                                                    {metricCol && (
                                                        <td>{formatMetricValue(row.sum, metricCol)}</td>
                                                    )}
                                                    {metricCol && (
                                                        <td>{formatMetricValue(row.average, metricCol)}</td>
                                                    )}
                                                    {metricCol && (
                                                        <td className="dp-cell-muted">
                                                            {row.minimum !== undefined
                                                                ? `${formatMetricValue(row.minimum, metricCol)} – ${formatMetricValue(row.maximum, metricCol)}`
                                                                : "—"}
                                                        </td>
                                                    )}
                                                    <td>
                                                        <div className="dp-share-cell">
                                                            <div className="dp-share-bar">
                                                                <span
                                                                    style={{
                                                                        width: `${Math.min(100, Math.max(4, row.share))}%`
                                                                    }}
                                                                />
                                                            </div>
                                                            <small>{row.share.toFixed(1)}%</small>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                ) : (
                                    <table className="dp-data-table">
                                        <thead>
                                            <tr>
                                                <th>Numeric Column</th>
                                                <th>Count</th>
                                                <th>Sum</th>
                                                <th>Average</th>
                                                <th>Min – Max</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {numericColumns.map((col) => {
                                                const s = summaryColumns[col.name] || {};
                                                return (
                                                    <tr key={col.name}>
                                                        <td>
                                                            <strong>{humanizeColumnName(col.name)}</strong>
                                                        </td>
                                                        <td>{formatNumber(s.count, 0)}</td>
                                                        <td>{formatMetricValue(s.sum, col.name)}</td>
                                                        <td>{formatMetricValue(s.average, col.name)}</td>
                                                        <td className="dp-cell-muted">
                                                            {formatMetricValue(s.minimum, col.name)} –{" "}
                                                            {formatMetricValue(s.maximum, col.name)}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </article>

                        <article className="dp-panel dp-chart-panel">
                            <div className="dp-panel-heading">
                                <div>
                                    <span className="dp-kicker">INSIGHTS</span>
                                    <h2>Dataset highlights</h2>
                                    <p>Key signals automatically extracted from this dataset.</p>
                                </div>
                                <span className="dp-panel-tag">
                                    <Sparkles size={13} /> Auto
                                </span>
                            </div>
                            <div className="dp-insights-list">
                                {insights.length > 0 ? (
                                    insights.map((ins) => (
                                        <div key={ins.label} className="dp-insight-card-row">
                                            <span>{ins.label}</span>
                                            <strong>{ins.value}</strong>
                                            <small>{ins.subtext}</small>
                                        </div>
                                    ))
                                ) : (
                                    <div className="dp-chart-empty" style={{ height: 180 }}>
                                        <Sparkles size={20} />
                                        <strong>{formatNumber(rowCount, 0)} rows loaded</strong>
                                        <span>Add numeric or date columns to surface automated insights.</span>
                                    </div>
                                )}
                            </div>
                        </article>
                    </div>
                </>
            )}
        </section>
    );
}
