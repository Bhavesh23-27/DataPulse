import { useState } from "react";
import {
    Activity,
    BarChart3,
    Bot,
    CalendarDays,
    Database,
    FileSpreadsheet,
    Layers3,
    MapPin,
    Package,
    Plus,
    Send,
    SlidersHorizontal,
    Sparkles,
    Table2,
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

function MetricCard({ icon: Icon, label, value, note, tone = "violet" }) {
    return (
        <article className={"dp-metric-card tone-" + tone}>
            <div className="dp-metric-top">
                <span className="dp-metric-icon">
                    <Icon size={19} strokeWidth={2.1} />
                </span>
                <span className="dp-metric-note">
                    <span className="dp-note-dot" />
                    {note}
                </span>
            </div>
            <p>{label}</p>
            <strong>{value}</strong>
        </article>
    );
}

function EmptyDashboard({ hasDataset, columnCount, onCreate, onImport, onManageColumns, activeDataset }) {
    const needsColumns = hasDataset && columnCount === 0;
    return (
        <section className="dp-empty-hero">
            <div className="dp-empty-copy">
                <span className="dp-kicker">
                    <Sparkles size={14} /> YOUR WORKSPACE, READY
                </span>
                <h2>
                    {needsColumns
                        ? "Define your schema to unlock imports."
                        : hasDataset
                          ? "Your first insight is one import away."
                          : "Turn your data into your next decision."}
                </h2>
                <p>
                    {needsColumns
                        ? `Dataset "${activeDataset?.name}" has no columns yet. Add columns (or jump straight to Import where DataPulse helps validate your file) to start visualizing data.`
                        : hasDataset
                          ? `Dataset "${activeDataset?.name}" is ready. Upload a CSV or JSON file and DataPulse will automatically generate metrics, trends, and breakdowns.`
                          : "Create a dataset, bring in your first CSV or JSON file, and get an instant view of the metrics and trends that matter."}
                </p>
                <div className="dp-empty-actions">
                    {needsColumns ? (
                        <>
                            <button className="dp-button dp-button-primary" onClick={() => onManageColumns(activeDataset)}>
                                <Table2 size={16} /> Define columns
                            </button>
                            <button className="dp-button dp-button-secondary" onClick={onImport}>
                                <Upload size={16} /> Import file
                            </button>
                        </>
                    ) : hasDataset ? (
                        <button className="dp-button dp-button-primary" onClick={onImport}>
                            <Upload size={16} /> Import your first file
                        </button>
                    ) : (
                        <button className="dp-button dp-button-primary" onClick={onCreate}>
                            <Plus size={16} /> Create your first dataset
                        </button>
                    )}
                </div>
            </div>
            <div className="dp-empty-art" aria-hidden="true">
                <div className="dp-art-orbit orbit-one" />
                <div className="dp-art-orbit orbit-two" />
                <div className="dp-art-core">
                    <Activity size={35} />
                </div>
                <div className="dp-art-chip chip-a">
                    <BarChart3 size={17} /> Trends
                </div>
                <div className="dp-art-chip chip-b">
                    <Database size={17} /> Datasets
                </div>
                <div className="dp-art-chip chip-c">
                    <Sparkles size={16} /> Insights
                </div>
            </div>
        </section>
    );
}

export default function DashboardExperience({
    user,
    dashboardData,
    datasets = [],
    loading,
    error,
    onImport,
    onCreate,
    onNavigate,
    onSelectDataset,
    onManageColumns,
    onInspectRecords,
    onAskAi
}) {
    const [chartSelections, setChartSelections] = useState({});
    const [quickQuestion, setQuickQuestion] = useState("");
    const [showCustomize, setShowCustomize] = useState(false);
    const [layoutPrefs, setLayoutPrefs] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem("datapulse-dashboard-layout") || "{}");
        } catch {
            return {};
        }
    });

    function toggleWidget(datasetKey, widgetKey) {
        setLayoutPrefs((prev) => {
            const current = prev[datasetKey] || {};
            const nextVal = current[widgetKey] === false;
            const next = {
                ...prev,
                [datasetKey]: { ...current, [widgetKey]: nextVal }
            };
            try {
                localStorage.setItem("datapulse-dashboard-layout", JSON.stringify(next));
            } catch {
                // Ignore storage errors
            }
            return next;
        });
    }

    const rowCount = Number(dashboardData?.summary?.row_count || 0);
    const hasRecords = rowCount > 0;
    const selectedId = dashboardData?.dataset?.id ? String(dashboardData.dataset.id) : "";

    const profile = detectDatasetProfile(dashboardData);
    const {
        columns,
        dateColumns,
        numericColumns,
        categoricalColumns,
        summaryColumns,
        revenueCol,
        quantityCol,
        primaryDateCol,
        locationCol,
        productCol,
        primaryDimension,
        isSalesLike
    } = profile;

    const currentPref = chartSelections[selectedId] || {};
    const activeDateCol =
        dateColumns.find((c) => c.name === currentPref.dateCol)?.name ||
        primaryDateCol?.name ||
        "";
    const activeMetricCol =
        numericColumns.find((c) => c.name === currentPref.metricCol)?.name ||
        revenueCol?.name ||
        numericColumns[0]?.name ||
        "";
    const activeDimCol =
        categoricalColumns.find((c) => c.name === currentPref.dimCol)?.name ||
        primaryDimension?.name ||
        "";
    const activeGranularity = currentPref.granularity || (
        (getTrendPoints(dashboardData, activeDateCol, activeMetricCol, "day").length > 10 &&
            getTrendPoints(dashboardData, activeDateCol, activeMetricCol, "month").length >= 2)
            ? "month"
            : "day"
    );
    const trendChartType = currentPref.trendType || "area";
    const breakdownChartType = currentPref.breakdownType || "bar";
    const breakdownMode = currentPref.breakdownMode || (activeMetricCol ? "sum" : "count");

    function updatePref(patch) {
        if (!selectedId) return;
        setChartSelections((prev) => ({
            ...prev,
            [selectedId]: { ...(prev[selectedId] || {}), ...patch }
        }));
    }

    const trendData = getTrendPoints(
        dashboardData,
        activeDateCol,
        activeMetricCol,
        activeGranularity
    );
    const primaryBreakdownData = getDimensionBreakdown(
        dashboardData,
        activeDimCol,
        activeMetricCol,
        breakdownMode
    );

    // Secondary dimension (e.g., City alongside Category)
    const secondaryDimCol =
        (locationCol && locationCol.name !== activeDimCol ? locationCol : null) ||
        categoricalColumns.find(
            (c) => c.name !== activeDimCol && c.name !== productCol?.name
        ) ||
        null;
    const secondaryBreakdownData = secondaryDimCol
        ? getDimensionBreakdown(
              dashboardData,
              secondaryDimCol.name,
              activeMetricCol,
              activeMetricCol ? "sum" : "count"
          )
        : [];

    // Product / Top Performing entity breakdown
    const topEntityCol =
        (productCol && productCol.name !== activeDimCol ? productCol : null) ||
        categoricalColumns.find(
            (c) => c.name !== activeDimCol && c.name !== secondaryDimCol?.name
        ) ||
        productCol ||
        primaryDimension;
    const topEntityData = topEntityCol
        ? getDimensionBreakdown(
              dashboardData,
              topEntityCol.name,
              activeMetricCol,
              activeMetricCol ? "sum" : "count"
          )
        : [];
    const topEntityQuantityMap = new Map(
        topEntityCol && quantityCol
            ? getDimensionBreakdown(dashboardData, topEntityCol.name, quantityCol.name, "sum").map(
                  (row) => [row.label, row.sum]
              )
            : []
    );

    const insights = buildInsights(dashboardData, profile);
    const primaryInsight = insights[2] || insights[1] || insights[0] || null;

    const greeting = (() => {
        const hour = new Date().getHours();
        return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    })();

    // Dynamic 4-card KPI strip
    const kpiCards = (() => {
        if (isSalesLike && revenueCol) {
            const revStats = summaryColumns[revenueCol.name] || {};
            const qtyStats = quantityCol ? summaryColumns[quantityCol.name] : null;
            const dateRange = activeDateCol
                ? dashboardData?.summary?.date_ranges?.[activeDateCol]
                : null;
            const dateNote =
                dateRange?.min_date && dateRange?.max_date
                    ? `${dateRange.min_date} – ${dateRange.max_date}`
                    : "All records";
            return [
                {
                    icon: TrendingUp,
                    label: `Total ${humanizeColumnName(revenueCol.name)}`,
                    value: formatMetricValue(revStats.sum, revenueCol.name),
                    note: dateNote,
                    tone: "mint"
                },
                {
                    icon: Database,
                    label: "Total orders / records",
                    value: formatNumber(rowCount, 0),
                    note: `${columns.length} schema fields`,
                    tone: "violet"
                },
                {
                    icon: Activity,
                    label: `Average ${humanizeColumnName(revenueCol.name)}`,
                    value: formatMetricValue(revStats.average, revenueCol.name),
                    note: `Peak ${formatMetricValue(revStats.maximum, revenueCol.name)}`,
                    tone: "blue"
                },
                quantityCol && qtyStats
                    ? {
                          icon: Layers3,
                          label: `Total ${humanizeColumnName(quantityCol.name)}`,
                          value: formatNumber(qtyStats.sum),
                          note: `Avg ${formatNumber(qtyStats.average)} / record`,
                          tone: "amber"
                      }
                    : {
                          icon: Package,
                          label: topEntityCol
                              ? `Distinct ${humanizeColumnName(topEntityCol.name)}`
                              : "Numeric metrics",
                          value: formatNumber(
                              topEntityCol
                                  ? dashboardData?.distributions?.[topEntityCol.name]?.distinct_count ||
                                        topEntityData.length
                                  : numericColumns.length,
                              0
                          ),
                          note: "Active dimension",
                          tone: "amber"
                      }
            ];
        }

        const firstNum = numericColumns[0] || null;
        const secondNum = numericColumns[1] || null;
        const firstStats = firstNum ? summaryColumns[firstNum.name] : null;
        const secondStats = secondNum ? summaryColumns[secondNum.name] : null;

        return [
            {
                icon: Database,
                label: "Total records",
                value: formatNumber(rowCount, 0),
                note: "Rows imported",
                tone: "violet"
            },
            firstNum && firstStats
                ? {
                      icon: BarChart3,
                      label: `Total ${humanizeColumnName(firstNum.name)}`,
                      value: formatMetricValue(firstStats.sum, firstNum.name),
                      note: `${formatNumber(firstStats.count, 0)} non-empty`,
                      tone: "mint"
                  }
                : {
                      icon: Table2,
                      label: "Schema columns",
                      value: formatNumber(columns.length, 0),
                      note: `${categoricalColumns.length} categorical`,
                      tone: "mint"
                  },
            firstNum && firstStats
                ? {
                      icon: Activity,
                      label: `Average ${humanizeColumnName(firstNum.name)}`,
                      value: formatMetricValue(firstStats.average, firstNum.name),
                      note: `Max ${formatMetricValue(firstStats.maximum, firstNum.name)}`,
                      tone: "blue"
                  }
                : {
                      icon: Layers3,
                      label: primaryDimension
                          ? `Distinct ${humanizeColumnName(primaryDimension.name)}`
                          : "Text dimensions",
                      value: formatNumber(
                          primaryDimension
                              ? dashboardData?.distributions?.[primaryDimension.name]
                                    ?.distinct_count || 0
                              : categoricalColumns.length,
                          0
                      ),
                      note: "Unique categories",
                      tone: "blue"
                  },
            secondNum && secondStats
                ? {
                      icon: Layers3,
                      label: `Total ${humanizeColumnName(secondNum.name)}`,
                      value: formatMetricValue(secondStats.sum, secondNum.name),
                      note: `Avg ${formatMetricValue(secondStats.average, secondNum.name)}`,
                      tone: "amber"
                  }
                : {
                      icon: CalendarDays,
                      label: "Dataset columns",
                      value: formatNumber(columns.length, 0),
                      note: `${dateColumns.length} date · ${numericColumns.length} numeric`,
                      tone: "amber"
                  }
        ];
    })();

    return (
        <section className="dp-dashboard">
            <div className="dp-page-heading">
                <div>
                    <div className="dp-breadcrumb">
                        <span>Workspace</span>
                        <span>/</span>
                        <strong>Overview</strong>
                    </div>
                    <p className="dp-kicker">YOUR ANALYTICS AT A GLANCE</p>
                    <h1>
                        {greeting}, {user?.name?.split(" ")[0] || "there"}{" "}
                        <span className="dp-wave">✦</span>
                    </h1>
                    <p className="dp-page-subtitle">
                        {dashboardData?.dataset
                            ? `Live insights from "${dashboardData.dataset.name}" (${formatNumber(rowCount, 0)} records, ${columns.length} columns).`
                            : "Here’s what’s happening across your data today."}
                    </p>
                </div>
                <div className="dp-heading-actions">
                    {datasets.length > 0 && (
                        <label className="dp-dataset-picker">
                            <Database size={16} />
                            <select
                                aria-label="Select dashboard dataset"
                                value={selectedId}
                                onChange={(event) => onSelectDataset(event.target.value)}
                            >
                                {datasets.map((dataset) => (
                                    <option key={dataset.id} value={String(dataset.id)}>
                                        {dataset.name}
                                        {typeof dataset.record_count === "number"
                                            ? ` (${dataset.record_count})`
                                            : ""}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <button className="dp-button dp-button-primary" onClick={onImport}>
                        <Upload size={16} /> Import data
                    </button>
                    {hasRecords && (
                        <button
                            type="button"
                            className="dp-button dp-button-secondary"
                            onClick={() => setShowCustomize((s) => !s)}
                        >
                            <SlidersHorizontal size={15} /> Customize
                        </button>
                    )}
                </div>
            </div>

            {showCustomize && hasRecords && (
                <div className="dp-panel dp-customize-bar">
                    <strong>Customize dashboard widgets</strong>
                    <div className="dp-customize-toggles">
                        {[
                            ["kpis", "KPI Cards"],
                            ["trend", "Time-Series Trend"],
                            ["breakdown", "Primary Breakdown"],
                            ["secondary", "Regional & Top Performers"]
                        ].map(([wKey, label]) => {
                            const visible = layoutPrefs[selectedId]?.[wKey] !== false;
                            return (
                                <label key={wKey} className="dp-inline-check">
                                    <input
                                        type="checkbox"
                                        checked={visible}
                                        onChange={() => toggleWidget(selectedId, wKey)}
                                    />
                                    <span>{label}</span>
                                </label>
                            );
                        })}
                    </div>
                </div>
            )}

            {error && (
                <div className="dp-alert dp-alert-error" role="alert">
                    {error}
                </div>
            )}
            {loading && (
                <div className="dp-loading">
                    <span className="dp-spinner" /> Refreshing your workspace…
                </div>
            )}

            {!loading && !hasRecords ? (
                <EmptyDashboard
                    hasDataset={Boolean(dashboardData?.dataset)}
                    columnCount={columns.length}
                    activeDataset={dashboardData?.dataset}
                    onCreate={onCreate}
                    onImport={onImport}
                    onManageColumns={onManageColumns}
                />
            ) : (
                <>
                    <div className="dp-section-line">
                        <div>
                            <span className="dp-section-mark" />
                            <strong>Performance overview</strong>
                            <span className="dp-muted">
                                Automatically mapped from {dashboardData?.dataset?.name}
                            </span>
                        </div>
                        <span className="dp-updated">
                            <span /> Live PostgreSQL data
                        </span>
                    </div>

                    {layoutPrefs[selectedId]?.kpis !== false && (
                        <div className="dp-metrics-grid">
                            {kpiCards.map((card) => (
                                <MetricCard key={card.label} {...card} />
                            ))}
                        </div>
                    )}

                    {onAskAi && (
                        <form
                            className="dp-panel dp-quick-ask-bar"
                            onSubmit={(e) => {
                                e.preventDefault();
                                if (!quickQuestion.trim()) return;
                                onAskAi(quickQuestion.trim());
                                setQuickQuestion("");
                            }}
                        >
                            <span className="dp-insight-icon">
                                <Bot size={17} />
                            </span>
                            <input
                                type="text"
                                value={quickQuestion}
                                onChange={(e) => setQuickQuestion(e.target.value)}
                                placeholder={`Ask AI about "${dashboardData?.dataset?.name}": e.g. Which product generated the highest revenue?`}
                                aria-label="Quick ask AI question"
                            />
                            <button
                                type="submit"
                                className="dp-button dp-button-primary dp-btn-sm"
                                disabled={!quickQuestion.trim()}
                            >
                                <Send size={13} /> Ask AI
                            </button>
                        </form>
                    )}

                    <div className="dp-insight-strip">
                        <div className="dp-insight-icon">
                            <Sparkles size={18} />
                        </div>
                        <div>
                            <strong>Quick insight</strong>
                            <p>
                                {primaryInsight
                                    ? `${primaryInsight.label}: ${primaryInsight.value} — ${primaryInsight.subtext}.`
                                    : "Your dataset is loaded. Explore interactive trends and breakdowns below."}
                            </p>
                        </div>
                        <button onClick={() => onNavigate("ai-analyst")}>
                            View AI Insights <span>→</span>
                        </button>
                    </div>

                    {/* PRIMARY CHARTS ROW: TREND + PRIMARY BREAKDOWN */}
                    {(layoutPrefs[selectedId]?.trend !== false ||
                        layoutPrefs[selectedId]?.breakdown !== false) && (
                    <div className="dp-chart-grid">
                        {layoutPrefs[selectedId]?.trend !== false && (
                        <article className="dp-panel dp-chart-panel dp-chart-wide">
                            <div className="dp-panel-heading">
                                <div>
                                    <span className="dp-kicker">TIME SERIES</span>
                                    <h2>
                                        {activeMetricCol
                                            ? `${humanizeColumnName(activeMetricCol)} over time`
                                            : "Trend over time"}
                                    </h2>
                                    <p>
                                        {activeDateCol && activeMetricCol
                                            ? `${activeGranularity === "month" ? "Monthly" : "Daily"} aggregated ${humanizeColumnName(activeMetricCol)} by ${humanizeColumnName(activeDateCol)}.`
                                            : "Select a date column and numeric metric to view time trends."}
                                    </p>
                                </div>
                                <div className="dp-chart-controls">
                                    {dateColumns.length > 1 && (
                                        <select
                                            aria-label="Trend date column"
                                            value={activeDateCol}
                                            onChange={(e) => updatePref({ dateCol: e.target.value })}
                                        >
                                            {dateColumns.map((col) => (
                                                <option key={col.name} value={col.name}>
                                                    {humanizeColumnName(col.name)}
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                    {numericColumns.length > 1 && (
                                        <select
                                            aria-label="Trend metric column"
                                            value={activeMetricCol}
                                            onChange={(e) => updatePref({ metricCol: e.target.value })}
                                        >
                                            {numericColumns.map((col) => (
                                                <option key={col.name} value={col.name}>
                                                    {humanizeColumnName(col.name)}
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                    {dateColumns.length > 0 && numericColumns.length > 0 && (
                                        <>
                                            <select
                                                aria-label="Time granularity"
                                                value={activeGranularity}
                                                onChange={(e) => updatePref({ granularity: e.target.value })}
                                            >
                                                <option value="month">Monthly</option>
                                                <option value="day">Daily</option>
                                            </select>
                                            <select
                                                aria-label="Trend chart type"
                                                value={trendChartType}
                                                onChange={(e) => updatePref({ trendType: e.target.value })}
                                            >
                                                <option value="area">Area</option>
                                                <option value="line">Line</option>
                                                <option value="bar">Bar</option>
                                            </select>
                                        </>
                                    )}
                                </div>
                            </div>

                            {trendData.length > 0 ? (
                                <div className="dp-chart-area">
                                    <DynamicChart
                                        type={trendChartType}
                                        data={trendData}
                                        xKey="date"
                                        yKey="value"
                                        metricName={activeMetricCol}
                                        valueLabel={humanizeColumnName(activeMetricCol)}
                                        color="#7454d6"
                                        height={270}
                                    />
                                </div>
                            ) : (
                                <div className="dp-chart-empty">
                                    <BarChart3 size={22} />
                                    <strong>No time-series columns detected</strong>
                                    <span>
                                        Include at least one date/datetime column and one numeric column to plot trends.
                                    </span>
                                </div>
                            )}
                            <div className="dp-chart-foot">
                                <span>
                                    <i className="dp-legend-dot violet" />{" "}
                                    {activeMetricCol ? humanizeColumnName(activeMetricCol) : "Metric"}
                                </span>
                                <span>{trendData.length} aggregated points</span>
                            </div>
                        </article>
                        )}

                        {layoutPrefs[selectedId]?.breakdown !== false && (
                        <article className="dp-panel dp-chart-panel">
                            <div className="dp-panel-heading">
                                <div>
                                    <span className="dp-kicker">BREAKDOWN</span>
                                    <h2>
                                        {activeDimCol
                                            ? breakdownMode === "count" || !activeMetricCol
                                                ? `Records by ${humanizeColumnName(activeDimCol)}`
                                                : `${humanizeColumnName(activeMetricCol)} by ${humanizeColumnName(activeDimCol)}`
                                            : "Category breakdown"}
                                    </h2>
                                    <p>
                                        {activeDimCol
                                            ? `Grouped by ${humanizeColumnName(activeDimCol)}.`
                                            : "Add a text or boolean column to group records."}
                                    </p>
                                </div>
                                <div className="dp-chart-controls">
                                    {categoricalColumns.length > 1 && (
                                        <select
                                            aria-label="Breakdown dimension"
                                            value={activeDimCol}
                                            onChange={(e) => updatePref({ dimCol: e.target.value })}
                                        >
                                            {categoricalColumns.map((col) => (
                                                <option key={col.name} value={col.name}>
                                                    {humanizeColumnName(col.name)}
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                    {activeDimCol && (
                                        <>
                                            {activeMetricCol && (
                                                <select
                                                    aria-label="Breakdown aggregation"
                                                    value={breakdownMode}
                                                    onChange={(e) => updatePref({ breakdownMode: e.target.value })}
                                                >
                                                    <option value="sum">
                                                        Sum ({humanizeColumnName(activeMetricCol)})
                                                    </option>
                                                    <option value="count">Record count</option>
                                                </select>
                                            )}
                                            <select
                                                aria-label="Breakdown chart type"
                                                value={breakdownChartType}
                                                onChange={(e) => updatePref({ breakdownType: e.target.value })}
                                            >
                                                <option value="bar">Bar</option>
                                                <option value="pie">Donut</option>
                                            </select>
                                        </>
                                    )}
                                </div>
                            </div>

                            {primaryBreakdownData.length > 0 ? (
                                <div className="dp-chart-area">
                                    <DynamicChart
                                        type={breakdownChartType}
                                        data={primaryBreakdownData}
                                        xKey="label"
                                        yKey="value"
                                        metricName={activeMetricCol}
                                        valueLabel={
                                            breakdownMode === "count" || !activeMetricCol
                                                ? "Records"
                                                : humanizeColumnName(activeMetricCol)
                                        }
                                        isCount={breakdownMode === "count" || !activeMetricCol}
                                        usePalette
                                        height={270}
                                    />
                                </div>
                            ) : (
                                <div className="dp-chart-empty">
                                    <Layers3 size={22} />
                                    <strong>No categorical dimensions</strong>
                                    <span>Add a text or boolean column to view grouped breakdowns.</span>
                                </div>
                            )}
                            <div className="dp-chart-foot">
                                <span>
                                    <i className="dp-legend-dot mint" />{" "}
                                    {primaryBreakdownData.length} groups
                                </span>
                                <span>
                                    {breakdownMode === "count" || !activeMetricCol
                                        ? "By record count"
                                        : `By ${humanizeColumnName(activeMetricCol)}`}
                                </span>
                            </div>
                        </article>
                        )}
                    </div>
                    )}

                    {/* SECONDARY ANALYTICS GRID: CITY/SECONDARY DIMENSION + TOP PERFORMING ITEMS / NUMERIC SUMMARY */}
                    {layoutPrefs[selectedId]?.secondary !== false &&
                        (secondaryBreakdownData.length > 0 || topEntityData.length > 0 || numericColumns.length > 0) && (
                        <div className="dp-chart-grid dp-chart-grid-equal">
                            {secondaryDimCol && secondaryBreakdownData.length > 0 ? (
                                <article className="dp-panel dp-chart-panel">
                                    <div className="dp-panel-heading">
                                        <div>
                                            <span className="dp-kicker">REGIONAL / SEGMENT MIX</span>
                                            <h2>
                                                {activeMetricCol
                                                    ? `${humanizeColumnName(activeMetricCol)} by ${humanizeColumnName(secondaryDimCol.name)}`
                                                    : `${humanizeColumnName(secondaryDimCol.name)} distribution`}
                                            </h2>
                                            <p>
                                                Top segments ranked by{" "}
                                                {activeMetricCol
                                                    ? humanizeColumnName(activeMetricCol)
                                                    : "record count"}
                                                .
                                            </p>
                                        </div>
                                        <span className="dp-panel-tag">
                                            <MapPin size={13} /> {secondaryBreakdownData.length} values
                                        </span>
                                    </div>
                                    <div className="dp-chart-area">
                                        <DynamicChart
                                            type="bar"
                                            data={secondaryBreakdownData.slice(0, 10)}
                                            xKey="label"
                                            yKey="value"
                                            metricName={activeMetricCol}
                                            valueLabel={
                                                activeMetricCol
                                                    ? humanizeColumnName(activeMetricCol)
                                                    : "Records"
                                            }
                                            isCount={!activeMetricCol}
                                            color="#259b78"
                                            usePalette
                                            height={250}
                                        />
                                    </div>
                                    <div className="dp-chart-foot">
                                        <span>
                                            Top: {secondaryBreakdownData[0]?.label} (
                                            {secondaryBreakdownData[0]?.share.toFixed(1)}%)
                                        </span>
                                        <span>{humanizeColumnName(secondaryDimCol.name)}</span>
                                    </div>
                                </article>
                            ) : (
                                <article className="dp-panel dp-chart-panel">
                                    <div className="dp-panel-heading">
                                        <div>
                                            <span className="dp-kicker">NUMERIC METRICS</span>
                                            <h2>Metric summary</h2>
                                            <p>Aggregated statistics across numeric columns.</p>
                                        </div>
                                        <span className="dp-panel-tag">{numericColumns.length} columns</span>
                                    </div>
                                    {numericColumns.length > 0 ? (
                                        <div className="dp-mini-table-wrap">
                                            <table className="dp-data-table">
                                                <thead>
                                                    <tr>
                                                        <th>Column</th>
                                                        <th>Total</th>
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
                                        </div>
                                    ) : (
                                        <div className="dp-chart-empty">
                                            <Activity size={22} />
                                            <strong>No numeric columns</strong>
                                            <span>Showing record counts and categorical distributions.</span>
                                        </div>
                                    )}
                                </article>
                            )}

                            {topEntityCol && topEntityData.length > 0 ? (
                                <article className="dp-panel dp-chart-panel">
                                    <div className="dp-panel-heading">
                                        <div>
                                            <span className="dp-kicker">TOP PERFORMERS</span>
                                            <h2>
                                                {humanizeColumnName(topEntityCol.name)} performance
                                            </h2>
                                            <p>
                                                Ranked by{" "}
                                                {activeMetricCol
                                                    ? `total ${humanizeColumnName(activeMetricCol)}`
                                                    : "frequency"}
                                                .
                                            </p>
                                        </div>
                                        <span className="dp-panel-tag">
                                            <Package size={13} /> Top {Math.min(topEntityData.length, 6)}
                                        </span>
                                    </div>
                                    <div className="dp-mini-table-wrap">
                                        <table className="dp-data-table">
                                            <thead>
                                                <tr>
                                                    <th>{humanizeColumnName(topEntityCol.name)}</th>
                                                    <th>Records</th>
                                                    {quantityCol && topEntityCol.name !== quantityCol.name && (
                                                        <th>{humanizeColumnName(quantityCol.name)}</th>
                                                    )}
                                                    <th>
                                                        {activeMetricCol
                                                            ? humanizeColumnName(activeMetricCol)
                                                            : "Share"}
                                                    </th>
                                                    <th>Share</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {topEntityData.slice(0, 6).map((item) => (
                                                    <tr key={item.label}>
                                                        <td>
                                                            <strong>{item.label}</strong>
                                                        </td>
                                                        <td>{formatNumber(item.count, 0)}</td>
                                                        {quantityCol && topEntityCol.name !== quantityCol.name && (
                                                            <td>
                                                                {formatNumber(
                                                                    topEntityQuantityMap.get(item.label) ?? 0
                                                                )}
                                                            </td>
                                                        )}
                                                        <td>
                                                            {activeMetricCol
                                                                ? formatMetricValue(item.sum, activeMetricCol)
                                                                : `${item.share.toFixed(1)}%`}
                                                        </td>
                                                        <td>
                                                            <div className="dp-share-cell">
                                                                <div className="dp-share-bar">
                                                                    <span
                                                                        style={{
                                                                            width: `${Math.min(100, Math.max(4, item.share))}%`
                                                                        }}
                                                                    />
                                                                </div>
                                                                <small>{item.share.toFixed(1)}%</small>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </article>
                            ) : (
                                <article className="dp-panel dp-chart-panel">
                                    <div className="dp-panel-heading">
                                        <div>
                                            <span className="dp-kicker">KEY INSIGHTS</span>
                                            <h2>Automated summary</h2>
                                            <p>Highlights computed directly from database records.</p>
                                        </div>
                                    </div>
                                    <div className="dp-insights-list">
                                        {insights.map((ins) => (
                                            <div key={ins.label} className="dp-insight-card-row">
                                                <span>{ins.label}</span>
                                                <strong>{ins.value}</strong>
                                                <small>{ins.subtext}</small>
                                            </div>
                                        ))}
                                    </div>
                                </article>
                            )}
                        </div>
                    )}

                    <div className="dp-bottom-grid">
                        <article className="dp-panel dp-dataset-summary">
                            <div className="dp-panel-heading">
                                <div>
                                    <span className="dp-kicker">ACTIVE DATASET</span>
                                    <h2>{dashboardData?.dataset?.name || "Dataset overview"}</h2>
                                    <p>
                                        {dashboardData?.dataset?.description ||
                                            "Your current data workspace."}
                                    </p>
                                </div>
                                <span className="dp-status-pill">
                                    {dashboardData?.dataset?.status || "Active"}
                                </span>
                            </div>
                            <div className="dp-summary-stats">
                                <div>
                                    <span>Rows</span>
                                    <strong>{formatNumber(rowCount, 0)}</strong>
                                </div>
                                <div>
                                    <span>Columns</span>
                                    <strong>{formatNumber(columns.length, 0)}</strong>
                                </div>
                                <div>
                                    <span>Source</span>
                                    <strong>
                                        {dashboardData?.dataset?.source_type?.toUpperCase() || "CSV"}
                                    </strong>
                                </div>
                            </div>
                            <div className="dp-inline-links">
                                <button
                                    className="dp-text-link"
                                    onClick={() => onNavigate("datasets")}
                                >
                                    Manage datasets <span>→</span>
                                </button>
                                {dashboardData?.dataset && onInspectRecords && (
                                    <button
                                        className="dp-text-link"
                                        onClick={() => onInspectRecords(dashboardData.dataset)}
                                    >
                                        Browse records <span>→</span>
                                    </button>
                                )}
                            </div>
                        </article>
                        <article className="dp-panel dp-next-actions">
                            <div className="dp-panel-heading">
                                <div>
                                    <span className="dp-kicker">KEEP EXPLORING</span>
                                    <h2>Next steps</h2>
                                    <p>Make more of the data you’ve collected.</p>
                                </div>
                            </div>
                            <button onClick={onImport}>
                                <span className="dp-action-icon">
                                    <Upload size={16} />
                                </span>
                                <span>
                                    <strong>Import new data</strong>
                                    <small>Preview and upload a CSV or JSON file</small>
                                </span>
                                <span className="dp-action-arrow">↗</span>
                            </button>
                            <button onClick={() => onNavigate("analytics")}>
                                <span className="dp-action-icon">
                                    <BarChart3 size={16} />
                                </span>
                                <span>
                                    <strong>Open Analytics Explorer</strong>
                                    <small>Compare custom metrics, dimensions & charts</small>
                                </span>
                                <span className="dp-action-arrow">↗</span>
                            </button>
                            <button onClick={() => onNavigate("reports")}>
                                <span className="dp-action-icon">
                                    <FileSpreadsheet size={16} />
                                </span>
                                <span>
                                    <strong>Build a report</strong>
                                    <small>Export a CSV or JSON snapshot</small>
                                </span>
                                <span className="dp-action-arrow">↗</span>
                            </button>
                        </article>
                    </div>
                </>
            )}
        </section>
    );
}
