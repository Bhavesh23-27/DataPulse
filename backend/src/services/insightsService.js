const pool = require("../db");
const { computeBreakdowns, computeSummary, computeTrendSeries } = require("./analyticsService");
const { inferSemanticRole, pickPrimaryMetricColumn } = require("./profilingService");

function formatVal(value, colName, dataType = "number") {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return "N/A";
    const role = inferSemanticRole(colName, dataType);
    const num = Number(value);
    if (role === "currency_metric") {
        return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    }
    return num.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function quartile(sorted, q) {
    if (!sorted.length) return 0;
    const pos = (sorted.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (sorted[base + 1] !== undefined) {
        return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
    }
    return sorted[base];
}

function detectDatasetInsights(dataset, columns, records) {
    const summary = computeSummary(dataset.id, dataset.name, columns, records);
    const breakdowns = computeBreakdowns(columns, records, 25);

    const dateCols = columns.filter((c) => c.data_type === "date" || c.data_type === "datetime");
    const numCols = columns.filter((c) => c.data_type === "number");
    const catCols = columns.filter((c) => c.data_type === "text" || c.data_type === "boolean");

    const primaryMetricCol = pickPrimaryMetricColumn(columns);
    const primaryDateCol = dateCols[0] || null;

    const findings = [];
    const anomalies = [];
    const periodChanges = [];
    const investigations = [];

    if (records.length === 0) {
        return {
            dataset: { id: dataset.id, name: dataset.name },
            row_count: 0,
            findings: [],
            anomalies: [],
            period_changes: [],
            recommended_investigations: [
                {
                    epistemic_status: "suggested_investigation",
                    title: "Import records to unlock AI insights",
                    description: "Upload a CSV or JSON file so DataPulse can detect trends, anomalies, and segment drivers."
                }
            ]
        };
    }

    // 1. Time-series trend changes and period anomalies
    if (primaryDateCol && primaryMetricCol) {
        const { trend, monthly_trend } = computeTrendSeries(
            records,
            primaryDateCol.name,
            primaryMetricCol.name
        );
        const series = monthly_trend.length >= 2 ? monthly_trend : trend;
        const unitLabel = monthly_trend.length >= 2 ? "month" : "date";

        for (let i = 1; i < series.length; i++) {
            const prev = series[i - 1];
            const curr = series[i];
            const delta = curr.value - prev.value;
            const pctChange = prev.value !== 0 ? (delta / Math.abs(prev.value)) * 100 : null;

            const entry = {
                granularity: unitLabel,
                from_period: prev.date,
                to_period: curr.date,
                from_value: prev.value,
                to_value: curr.value,
                delta,
                pct_change: pctChange !== null ? Number(pctChange.toFixed(1)) : null
            };
            periodChanges.push(entry);

            if (pctChange !== null && Math.abs(pctChange) >= 20) {
                const isUp = delta > 0;
                findings.push({
                    id: `change-${curr.date}`,
                    category: "trend",
                    severity: isUp ? "positive" : "warning",
                    epistemic_status: "statistically_detected",
                    title: `${isUp ? "Significant increase" : "Significant decrease"} in ${primaryMetricCol.name} (${curr.date})`,
                    summary: `${primaryMetricCol.name} ${isUp ? "rose" : "dropped"} by ${Math.abs(pctChange).toFixed(1)}% (${isUp ? "+" : ""}${formatVal(delta, primaryMetricCol.name)}) from ${prev.date} (${formatVal(prev.value, primaryMetricCol.name)}) to ${curr.date} (${formatVal(curr.value, primaryMetricCol.name)}).`,
                    evidence: entry,
                    investigation_prompt: `Compare ${prev.date} and ${curr.date} ${primaryMetricCol.name}`
                });
            }
        }

        // Period z-score anomalies
        if (series.length >= 4) {
            const vals = series.map((s) => s.value);
            const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
            const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
            const stdDev = Math.sqrt(variance);
            if (stdDev > 0) {
                for (const pt of series) {
                    const z = (pt.value - mean) / stdDev;
                    if (Math.abs(z) >= 1.4) {
                        const direction = z > 0 ? "spike" : "drop";
                        const item = {
                            type: "period_anomaly",
                            direction,
                            period: pt.date,
                            column: primaryMetricCol.name,
                            value: pt.value,
                            average: Number(mean.toFixed(2)),
                            z_score: Number(z.toFixed(2)),
                            epistemic_status: "statistically_detected",
                            summary: `${pt.date} recorded an unusual ${direction} in ${primaryMetricCol.name} at ${formatVal(pt.value, primaryMetricCol.name)} (period average: ${formatVal(mean, primaryMetricCol.name)}, z-score: ${z.toFixed(2)}).`
                        };
                        anomalies.push(item);
                        findings.push({
                            id: `period-anom-${pt.date}`,
                            category: "anomaly",
                            severity: z > 0 ? "info" : "warning",
                            epistemic_status: "statistically_detected",
                            title: `Unusual ${direction} on ${pt.date}`,
                            summary: item.summary,
                            evidence: item,
                            investigation_prompt: `What happened in ${pt.date} for ${primaryMetricCol.name}?`
                        });
                    }
                }
            }
        }
    }

    // 2. Record-level statistical outliers (IQR + z-score)
    for (const col of numCols) {
        const entries = records
            .map((r) => ({
                row_number: r.row_number,
                value: r.data?.[col.name],
                data: r.data || {}
            }))
            .filter(
                (e) =>
                    e.value !== null &&
                    e.value !== undefined &&
                    e.value !== "" &&
                    Number.isFinite(Number(e.value))
            )
            .map((e) => ({ ...e, value: Number(e.value) }));

        if (entries.length < 5) continue;

        const sorted = entries.map((e) => e.value).sort((a, b) => a - b);
        const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
        const stdDev = Math.sqrt(
            sorted.reduce((a, b) => a + (b - mean) ** 2, 0) / sorted.length
        );
        const q1 = quartile(sorted, 0.25);
        const q3 = quartile(sorted, 0.75);
        const iqr = q3 - q1;
        const upperFence = q3 + 1.5 * iqr;
        const lowerFence = q1 - 1.5 * iqr;

        for (const entry of entries) {
            const z = stdDev > 0 ? (entry.value - mean) / stdDev : 0;
            const isIqrOutlier = iqr > 0 && (entry.value > upperFence || entry.value < lowerFence);
            if (Math.abs(z) >= 2.0 || isIqrOutlier) {
                const direction = entry.value >= mean ? "unusually high" : "unusually low";
                const contextLabel = catCols
                    .slice(0, 2)
                    .map((c) => entry.data[c.name])
                    .filter(Boolean)
                    .join(" · ");
                const anom = {
                    type: "record_outlier",
                    direction,
                    row_number: entry.row_number,
                    column: col.name,
                    value: entry.value,
                    average: Number(mean.toFixed(2)),
                    z_score: Number(z.toFixed(2)),
                    context: contextLabel || `Row #${entry.row_number}`,
                    epistemic_status: "statistically_detected",
                    summary: `Row #${entry.row_number}${contextLabel ? ` (${contextLabel})` : ""} has an ${direction} ${col.name} of ${formatVal(entry.value, col.name)} vs dataset average ${formatVal(mean, col.name)} (z-score: ${z.toFixed(2)}).`
                };
                anomalies.push(anom);
            }
        }
    }

    if (anomalies.some((a) => a.type === "record_outlier")) {
        const topOutlier = [...anomalies]
            .filter((a) => a.type === "record_outlier")
            .sort((a, b) => Math.abs(b.z_score) - Math.abs(a.z_score))[0];
        findings.push({
            id: `outlier-${topOutlier.column}-${topOutlier.row_number}`,
            category: "anomaly",
            severity: "warning",
            epistemic_status: "statistically_detected",
            title: `Statistical outlier detected in ${topOutlier.column}`,
            summary: topOutlier.summary,
            evidence: topOutlier,
            investigation_prompt: `Identify unusual changes in ${topOutlier.column}`
        });
    }

    // 3. Top, low, and concentration findings across categorical dimensions
    if (primaryMetricCol && catCols.length > 0) {
        for (const dim of catCols.slice(0, 3)) {
            const grouped = breakdowns[dim.name]?.[primaryMetricCol.name];
            if (!grouped || grouped.items.length === 0) continue;

            const top = grouped.items[0];
            const bottom = grouped.items[grouped.items.length - 1];

            findings.push({
                id: `top-${dim.name}`,
                category: "top_performer",
                severity: "positive",
                epistemic_status: "statistically_detected",
                title: `Top ${dim.name}: ${top.dimension}`,
                summary: `"${top.dimension}" leads ${dim.name} with ${formatVal(top.sum, primaryMetricCol.name)} (${top.share.toFixed(1)}% of total ${primaryMetricCol.name} across ${top.count} record(s)).`,
                evidence: top,
                investigation_prompt: `Compare ${primaryMetricCol.name} by ${dim.name}`
            });

            if (grouped.items.length >= 2 && bottom.dimension !== top.dimension) {
                findings.push({
                    id: `low-${dim.name}`,
                    category: "low_performer",
                    severity: "info",
                    epistemic_status: "statistically_detected",
                    title: `Lowest ${dim.name}: ${bottom.dimension}`,
                    summary: `"${bottom.dimension}" has the lowest ${primaryMetricCol.name} in ${dim.name} at ${formatVal(bottom.sum, primaryMetricCol.name)} (${bottom.share.toFixed(1)}% share across ${bottom.count} record(s)).`,
                    evidence: bottom,
                    investigation_prompt: `Which ${dim.name} had the lowest ${primaryMetricCol.name}?`
                });
            }

            if (grouped.items.length >= 2 && top.share >= 55) {
                findings.push({
                    id: `conc-${dim.name}`,
                    category: "concentration",
                    severity: "warning",
                    epistemic_status: "statistically_detected",
                    title: `High concentration in ${dim.name}`,
                    summary: `${top.share.toFixed(1)}% of ${primaryMetricCol.name} comes from a single ${dim.name} ("${top.dimension}").`,
                    evidence: { dimension: dim.name, leader: top.dimension, share: top.share },
                    investigation_prompt: `What is the ${primaryMetricCol.name} distribution by ${dim.name}?`
                });
            }
        }
    }

    // 4. Suggested investigations (explicitly labeled as exploratory/next-step, not proven causes)
    if (periodChanges.length > 0) {
        const biggestSwing = [...periodChanges].sort(
            (a, b) => Math.abs(b.delta) - Math.abs(a.delta)
        )[0];
        if (biggestSwing) {
            investigations.push({
                epistemic_status: "suggested_investigation",
                title: `Investigate driver of ${biggestSwing.from_period} → ${biggestSwing.to_period} shift`,
                description: `Check whether product mix, unit volume, or regional orders changed between ${biggestSwing.from_period} and ${biggestSwing.to_period} (a ${biggestSwing.delta >= 0 ? "+" : ""}${formatVal(biggestSwing.delta, primaryMetricCol?.name)} swing).`,
                suggested_question: `Compare ${biggestSwing.from_period} and ${biggestSwing.to_period} ${primaryMetricCol?.name || "records"}`
            });
        }
    }
    if (anomalies.length > 0) {
        investigations.push({
            epistemic_status: "suggested_investigation",
            title: "Verify flagged statistical outliers",
            description: `${anomalies.length} anomalous period/record value(s) were detected statistically. Confirm whether they represent genuine high-value orders, seasonality, or data entry variance.`,
            suggested_question: `Identify unusual changes in ${primaryMetricCol?.name || numCols[0]?.name || "data"}`
        });
    }
    if (catCols[0] && primaryMetricCol) {
        investigations.push({
            epistemic_status: "suggested_investigation",
            title: `Evaluate expansion opportunities across ${catCols[0].name}`,
            description: `Review whether lower-share segments in ${catCols[0].name} suffer from lower order frequency or lower average order value.`,
            suggested_question: `What are the top 5 ${catCols[0].name}s by ${primaryMetricCol.name}?`
        });
    }

    return {
        dataset: { id: dataset.id, name: dataset.name },
        row_count: records.length,
        primary_metric: primaryMetricCol?.name || null,
        primary_date: primaryDateCol?.name || null,
        summary,
        findings,
        anomalies: anomalies.slice(0, 20),
        period_changes: periodChanges,
        recommended_investigations: investigations
    };
}

async function getDatasetInsights(datasetId, organizationId) {
    const datasetResult = await pool.query(
        `SELECT id, name, description, source_type, status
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

    return detectDatasetInsights(
        datasetResult.rows[0],
        columnsResult.rows,
        recordsResult.rows
    );
}

module.exports = {
    detectDatasetInsights,
    getDatasetInsights
};
