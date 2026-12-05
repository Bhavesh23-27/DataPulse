const pool = require("../db");
const { buildDashboardPayload } = require("./analyticsService");
const { detectDatasetInsights } = require("./insightsService");
const { generateText, getLlmConfig } = require("./llmClient");
const { buildDatasetProfile, inferSemanticRole, pickPrimaryMetricColumn } = require("./profilingService");

function formatMetric(value, colName) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
    const role = inferSemanticRole(colName, "number");
    const num = Number(value);
    if (role === "currency_metric") {
        return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    }
    return num.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function buildAiExecutiveReport(dataset, columns, records) {
    const profile = buildDatasetProfile(dataset, columns, records);
    const dashboard = buildDashboardPayload(dataset, columns, records);
    const insights = detectDatasetInsights(dataset, columns, records);

    const numCols = columns.filter((c) => c.data_type === "number");
    const dateCols = columns.filter((c) => c.data_type === "date" || c.data_type === "datetime");
    const catCols = columns.filter((c) => c.data_type === "text" || c.data_type === "boolean");

    const primaryMetric = pickPrimaryMetricColumn(columns);
    const secondaryMetric =
        numCols.find((c) => c.name !== primaryMetric?.name && inferSemanticRole(c.name, "number") === "quantity_metric") ||
        numCols.find((c) => c.name !== primaryMetric?.name) ||
        null;
    const primaryDate = dateCols[0] || null;

    const kpis = [
        { label: "Total Records", value: String(profile.overview.row_count), detail: `${columns.length} schema fields` },
        { label: "Data Health Score", value: `${profile.overview.health_score}/100`, detail: `${profile.overview.completeness_percentage}% complete` }
    ];

    if (primaryMetric && dashboard.summary.columns[primaryMetric.name]) {
        const s = dashboard.summary.columns[primaryMetric.name];
        kpis.push({
            label: `Total ${primaryMetric.name}`,
            value: formatMetric(s.sum, primaryMetric.name),
            detail: `Avg ${formatMetric(s.average, primaryMetric.name)}`
        });
        kpis.push({
            label: `Peak ${primaryMetric.name}`,
            value: formatMetric(s.maximum, primaryMetric.name),
            detail: `Min ${formatMetric(s.minimum, primaryMetric.name)}`
        });
    }

    if (secondaryMetric && dashboard.summary.columns[secondaryMetric.name]) {
        const s2 = dashboard.summary.columns[secondaryMetric.name];
        kpis.push({
            label: `Total ${secondaryMetric.name}`,
            value: formatMetric(s2.sum, secondaryMetric.name),
            detail: `Avg ${formatMetric(s2.average, secondaryMetric.name)}`
        });
    }

    const visualizations = [];
    if (primaryDate && primaryMetric) {
        const t = dashboard.trends[`${primaryDate.name}:${primaryMetric.name}`];
        const series = t?.monthly_trend?.length >= 2 ? t.monthly_trend : t?.trend || [];
        if (series.length > 0) {
            visualizations.push({
                id: "trend",
                title: `${primaryMetric.name} Trend (${t?.monthly_trend?.length >= 2 ? "Monthly" : "Daily"})`,
                type: "area",
                xKey: "date",
                yKey: "value",
                metricName: primaryMetric.name,
                isCount: false,
                data: series
            });
        }
    }

    for (const dim of catCols.slice(0, 2)) {
        if (primaryMetric && dashboard.breakdowns[dim.name]?.[primaryMetric.name]?.items?.length) {
            const items = dashboard.breakdowns[dim.name][primaryMetric.name].items.slice(0, 8);
            visualizations.push({
                id: `breakdown-${dim.name}`,
                title: `${primaryMetric.name} by ${dim.name}`,
                type: "bar",
                xKey: "label",
                yKey: "value",
                metricName: primaryMetric.name,
                isCount: false,
                data: items.map((it) => ({ label: it.dimension, value: it.sum, share: it.share }))
            });
        } else if (dashboard.distributions[dim.name]?.values?.length) {
            const vals = dashboard.distributions[dim.name].values.slice(0, 8);
            visualizations.push({
                id: `dist-${dim.name}`,
                title: `Records by ${dim.name}`,
                type: "bar",
                xKey: "label",
                yKey: "value",
                metricName: "records",
                isCount: true,
                data: vals.map((v) => ({ label: v.value, value: v.count, share: v.percentage }))
            });
        }
    }

    const summaryLines = [profile.narrative];
    if (insights.findings.length > 0) {
        summaryLines.push(
            `Key statistical findings: ${insights.findings
                .slice(0, 3)
                .map((f) => f.summary)
                .join(" ")}`
        );
    }

    return {
        report_meta: {
            title: `DataPulse Executive Analytics Report — ${dataset.name}`,
            generated_at: new Date().toISOString(),
            dataset_id: dataset.id,
            dataset_name: dataset.name,
            ai_mode: getLlmConfig().configured ? "llm_assisted" : "verified_engine"
        },
        executive_summary: summaryLines.join(" "),
        kpis,
        profile_overview: profile.overview,
        column_profiles: profile.columns,
        visualizations,
        findings: insights.findings,
        anomalies: insights.anomalies,
        period_changes: insights.period_changes,
        recommended_investigations: insights.recommended_investigations
    };
}

async function generateAiReport(datasetId, organizationId) {
    const datasetResult = await pool.query(
        `SELECT id, name, description, source_type, status, created_at
         FROM datasets WHERE id = $1 AND organization_id = $2`,
        [datasetId, organizationId]
    );
    if (!datasetResult.rowCount) {
        throw new Error("Dataset not found");
    }
    const columnsResult = await pool.query(
        `SELECT id, name, data_type, position, nullable
         FROM dataset_columns WHERE dataset_id = $1 ORDER BY position`,
        [datasetId]
    );
    const recordsResult = await pool.query(
        `SELECT row_number, data
         FROM dataset_records WHERE dataset_id = $1 ORDER BY row_number`,
        [datasetId]
    );

    const report = buildAiExecutiveReport(
        datasetResult.rows[0],
        columnsResult.rows,
        recordsResult.rows
    );

    if (getLlmConfig().configured && report.profile_overview.row_count > 0) {
        const polished = await generateText({
            systemPrompt:
                "You are DataPulse Executive Report Writer. Write a crisp 4-sentence executive summary using ONLY the verified KPIs, findings, and anomalies provided. Never invent statistics.",
            userPrompt: JSON.stringify({
                dataset: report.report_meta.dataset_name,
                kpis: report.kpis,
                findings: report.findings.slice(0, 5).map((f) => f.summary),
                anomalies: report.anomalies.slice(0, 3).map((a) => a.summary)
            })
        });
        if (polished && polished.trim().length > 25) {
            report.executive_summary = polished.trim();
        }
    }

    return report;
}

module.exports = {
    buildAiExecutiveReport,
    generateAiReport
};
