// Dynamic schema inspection, semantic metric detection, formatting, and chart helpers

export const CHART_PALETTE = [
    "#7454d6",
    "#259b78",
    "#e58b4c",
    "#4e91e8",
    "#d56cae",
    "#9b7bed",
    "#3aa8c1",
    "#c97a63"
];

export function humanizeColumnName(name) {
    if (!name) return "";
    return String(name)
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function isCurrencyColumn(colName) {
    if (!colName) return false;
    return /(revenue|sales|amount|price|cost|profit|income|spend|budget|margin|subtotal|gmv|arr|mrr|turnover|earnings|value)/i.test(
        String(colName)
    );
}

export function formatNumber(value, maximumFractionDigits = 2) {
    if (value === undefined || value === null || Number.isNaN(Number(value))) {
        return "—";
    }
    return Number(value).toLocaleString("en-IN", { maximumFractionDigits });
}

export function formatCurrency(value, maximumFractionDigits = 0) {
    if (value === undefined || value === null || Number.isNaN(Number(value))) {
        return "—";
    }
    return `₹${Number(value).toLocaleString("en-IN", { maximumFractionDigits })}`;
}

export function formatMetricValue(value, colName) {
    if (value === undefined || value === null || Number.isNaN(Number(value))) {
        return "—";
    }
    return isCurrencyColumn(colName)
        ? formatCurrency(value, Math.abs(Number(value)) < 100 ? 2 : 0)
        : formatNumber(value);
}

export function formatCompactAxis(value, colName) {
    const num = Number(value);
    if (!Number.isFinite(num)) return "";
    const prefix = isCurrencyColumn(colName) ? "₹" : "";
    const abs = Math.abs(num);
    if (abs >= 1_000_000) return `${prefix}${(num / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${prefix}${(num / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
    return `${prefix}${num}`;
}

export function classifyColumns(columns = []) {
    const dateColumns = columns.filter(
        (col) => col.data_type === "date" || col.data_type === "datetime"
    );
    const numericColumns = columns.filter((col) => col.data_type === "number");
    const categoricalColumns = columns.filter(
        (col) => col.data_type === "text" || col.data_type === "boolean"
    );

    return { dateColumns, numericColumns, categoricalColumns };
}

function findColumnByPriority(columns, patterns) {
    for (const pattern of patterns) {
        const match = columns.find((col) => pattern.test(col.name));
        if (match) return match;
    }
    return null;
}

export function detectDatasetProfile(dashboardData) {
    const columns = dashboardData?.columns || [];
    const { dateColumns, numericColumns, categoricalColumns } = classifyColumns(columns);
    const summaryColumns = dashboardData?.summary?.columns || {};
    const distributions = dashboardData?.distributions || {};
    const breakdowns = dashboardData?.breakdowns || {};
    const trends = dashboardData?.trends || {};

    const revenueCol =
        findColumnByPriority(numericColumns, [
            /^revenue$/i,
            /^total_?revenue$/i,
            /^sales$/i,
            /^total_?sales$/i,
            /(revenue|sales)/i,
            /(amount|income|profit|turnover|earnings|gmv)/i,
            /(total|spend|budget|cost)/i
        ]) ||
        numericColumns.find((c) => !/price|rate|id$/i.test(c.name)) ||
        numericColumns[0] ||
        null;

    const quantityCol = findColumnByPriority(numericColumns, [
        /^quantity$/i,
        /^qty$/i,
        /(quantity|qty|units|volume|items|orders)/i
    ]);

    const unitPriceCol = findColumnByPriority(numericColumns, [
        /unit_?price/i,
        /^price$/i,
        /rate/i
    ]);

    const primaryDateCol =
        findColumnByPriority(dateColumns, [
            /order_?date/i,
            /sale_?date/i,
            /transaction_?date/i,
            /date/i,
            /created/i
        ]) ||
        dateColumns[0] ||
        null;

    const categoryCol = findColumnByPriority(categoricalColumns, [
        /^category$/i,
        /(category|segment|department|group|type|class)/i
    ]);

    const locationCol = findColumnByPriority(categoricalColumns, [
        /^city$/i,
        /(city|region|state|country|location|branch|store|market|area)/i
    ]);

    const productCol = findColumnByPriority(categoricalColumns, [
        /^product$/i,
        /product_?name/i,
        /(product|item|sku|service|plan|title)/i
    ]);

    const primaryDimension =
        categoryCol || locationCol || productCol || categoricalColumns[0] || null;

    const isSalesLike = Boolean(
        revenueCol &&
            (isCurrencyColumn(revenueCol.name) ||
                quantityCol ||
                productCol ||
                categoryCol)
    );

    return {
        columns,
        dateColumns,
        numericColumns,
        categoricalColumns,
        summaryColumns,
        distributions,
        breakdowns,
        trends,
        revenueCol,
        quantityCol,
        unitPriceCol,
        primaryDateCol,
        categoryCol,
        locationCol,
        productCol,
        primaryDimension,
        isSalesLike
    };
}

export function getTrendPoints(dashboardData, dateColName, metricColName, granularity = "day") {
    if (!dateColName || !metricColName) return [];
    const entry = dashboardData?.trends?.[`${dateColName}:${metricColName}`];
    if (!entry) return [];

    if (granularity === "month" && Array.isArray(entry.monthly_trend)) {
        return entry.monthly_trend.map((pt) => ({
            date: pt.month || pt.date,
            value: pt.value,
            average: pt.average,
            count: pt.count
        }));
    }

    // Fallback aggregation on client if older payload shape arrives
    const raw = entry.trend || [];
    if (granularity === "month") {
        const buckets = new Map();
        for (const item of raw) {
            const month = String(item.date || "").slice(0, 7);
            if (!month) continue;
            const prev = buckets.get(month) || { date: month, value: 0, count: 0 };
            prev.value += Number(item.value || 0);
            prev.count += Number(item.count || 1);
            buckets.set(month, prev);
        }
        return Array.from(buckets.values()).map((b) => ({
            ...b,
            average: b.count ? b.value / b.count : 0
        }));
    }

    return raw.map((pt) => ({
        date: pt.date,
        value: Number(pt.value || 0),
        average: pt.average ?? Number(pt.value || 0),
        count: pt.count ?? 1
    }));
}

export function getDimensionBreakdown(
    dashboardData,
    dimensionColName,
    metricColName,
    mode = "sum"
) {
    if (!dimensionColName) return [];

    if (metricColName && mode !== "count") {
        const grouped = dashboardData?.breakdowns?.[dimensionColName]?.[metricColName];
        if (grouped?.items?.length) {
            return grouped.items.map((item) => ({
                label: item.dimension,
                value: mode === "average" ? item.average : item.sum,
                sum: item.sum,
                average: item.average,
                count: item.count,
                minimum: item.minimum,
                maximum: item.maximum,
                share: item.share
            }));
        }
    }

    const dist = dashboardData?.distributions?.[dimensionColName]?.values;
    if (!dist?.length) return [];
    return dist.map((item) => ({
        label: item.value,
        value: item.count,
        sum: item.count,
        average: item.count,
        count: item.count,
        share: item.percentage
    }));
}

export function buildInsights(dashboardData, profile) {
    const insights = [];
    const {
        revenueCol,
        quantityCol,
        primaryDateCol,
        categoryCol,
        locationCol,
        productCol,
        primaryDimension,
        summaryColumns
    } = profile;

    const primaryMetric = revenueCol || profile.numericColumns[0] || null;

    if (primaryMetric) {
        const stats = summaryColumns[primaryMetric.name];
        if (stats && stats.count > 0) {
            insights.push({
                label: `Highest ${humanizeColumnName(primaryMetric.name)}`,
                value: formatMetricValue(stats.maximum, primaryMetric.name),
                subtext: `Range: ${formatMetricValue(stats.minimum, primaryMetric.name)} – ${formatMetricValue(stats.maximum, primaryMetric.name)}`
            });
        }
    }

    if (primaryDateCol && primaryMetric) {
        const monthly = getTrendPoints(dashboardData, primaryDateCol.name, primaryMetric.name, "month");
        const daily = getTrendPoints(dashboardData, primaryDateCol.name, primaryMetric.name, "day");
        const series = monthly.length > 1 ? monthly : daily;
        if (series.length > 0) {
            const peak = [...series].sort((a, b) => b.value - a.value)[0];
            insights.push({
                label: `Peak ${monthly.length > 1 ? "month" : "date"}`,
                value: peak.date,
                subtext: `${formatMetricValue(peak.value, primaryMetric.name)} across ${peak.count} record${peak.count === 1 ? "" : "s"}`
            });
        }
    }

    const driverDimension = categoryCol || locationCol || productCol || primaryDimension;
    if (driverDimension) {
        const rows = getDimensionBreakdown(
            dashboardData,
            driverDimension.name,
            primaryMetric?.name,
            primaryMetric ? "sum" : "count"
        );
        if (rows.length > 0) {
            const top = rows[0];
            insights.push({
                label: `Top ${humanizeColumnName(driverDimension.name)}`,
                value: top.label,
                subtext: primaryMetric
                    ? `${formatMetricValue(top.value, primaryMetric.name)} (${top.share.toFixed(1)}% share)`
                    : `${formatNumber(top.count)} records (${top.share.toFixed(1)}%)`
            });
        }
    }

    if (quantityCol && summaryColumns[quantityCol.name]) {
        const q = summaryColumns[quantityCol.name];
        insights.push({
            label: `${humanizeColumnName(quantityCol.name)} spread`,
            value: `${formatNumber(q.minimum)} – ${formatNumber(q.maximum)}`,
            subtext: `Average ${formatNumber(q.average)} per record`
        });
    }

    return insights;
}
