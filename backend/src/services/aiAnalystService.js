const pool = require("../db");
const { computeBreakdowns, computeSummary, computeTrendSeries, normalizeDateKey } = require("./analyticsService");
const { detectDatasetInsights } = require("./insightsService");
const { generateText, getLlmConfig } = require("./llmClient");
const { inferSemanticRole, pickPrimaryMetricColumn } = require("./profilingService");

const MONTH_MAP = {
    january: "01", jan: "01",
    february: "02", feb: "02",
    march: "03", mar: "03",
    april: "04", apr: "04",
    may: "05",
    june: "06", jun: "06",
    july: "07", jul: "07",
    august: "08", aug: "08",
    september: "09", sep: "09", sept: "09",
    october: "10", oct: "10",
    november: "11", nov: "11",
    december: "12", dec: "12"
};

const MONTH_LABELS = {
    "01": "January", "02": "February", "03": "March", "04": "April",
    "05": "May", "06": "June", "07": "July", "08": "August",
    "09": "September", "10": "October", "11": "November", "12": "December"
};

const WORD_NUMBERS = {
    one: 1, two: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    fifteen: 15, twenty: 20
};

const VALID_INTENTS = new Set([
    "top_dimension",
    "aggregation",
    "period_comparison",
    "filtered_metric",
    "trend",
    "anomaly_detection",
    "summary"
]);

const VALID_AGGS = new Set(["sum", "avg", "min", "max", "count"]);

function normalizeToken(str) {
    return String(str || "")
        .toLowerCase()
        .replace(/[_-]+/g, " ")
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function singularize(word) {
    if (word.endsWith("ies") && word.length > 4) return word.slice(0, -3) + "y";
    if (word.endsWith("ses") && word.length > 4) return word.slice(0, -2);
    if (word.endsWith("s") && word.length > 3 && !word.endsWith("ss")) return word.slice(0, -1);
    return word;
}

function formatStat(value, colName, isCount = false) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return "N/A";
    const num = Number(value);
    if (isCount) return num.toLocaleString("en-IN", { maximumFractionDigits: 0 });
    const role = inferSemanticRole(colName, "number");
    if (role === "currency_metric") {
        return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    }
    return num.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function matchColumnInQuestion(questionNorm, candidateColumns, synonymsMap = {}) {
    if (!candidateColumns.length) return null;
    const words = questionNorm.split(" ");
    const singularQuestion = words.map(singularize).join(" ");

    let best = null;
    let bestScore = 0;

    for (const col of candidateColumns) {
        const colNorm = normalizeToken(col.name);
        const colSingular = colNorm.split(" ").map(singularize).join(" ");
        let score = 0;

        if (questionNorm.includes(colNorm)) score += 100 + colNorm.length;
        else if (singularQuestion.includes(colSingular)) score += 90 + colSingular.length;
        else {
            const colTokens = colNorm.split(" ").map(singularize);
            for (const tok of colTokens) {
                if (tok.length >= 3 && singularQuestion.includes(tok)) {
                    score += 40 + tok.length;
                }
            }
        }

        const role = inferSemanticRole(col.name, col.data_type);
        const roleSynonyms = synonymsMap[role] || [];
        for (const syn of roleSynonyms) {
            if (questionNorm.includes(syn)) {
                score += 25;
                if (col.name.toLowerCase().includes(syn)) {
                    score += 35;
                }
            }
        }
        if (role === "currency_metric" && /(revenue|sales|total)/i.test(col.name) && /(revenue|sales)/i.test(questionNorm)) {
            score += 40;
        }

        if (score > bestScore) {
            bestScore = score;
            best = col;
        }
    }

    return bestScore > 0 ? best : null;
}

function extractMonthsFromQuestion(questionNorm, availableDates) {
    const matched = [];
    const tokens = questionNorm.split(" ");

    // Match explicit YYYY-MM
    const ymMatches = questionNorm.match(/\b20\d{2}-\d{2}\b/g) || [];
    for (const ym of ymMatches) {
        if (!matched.includes(ym)) matched.push(ym);
    }

    // Match month names and map to dataset year if available
    const availableMonths = [...new Set(availableDates.map((d) => d.slice(0, 7)))].sort();
    const defaultYear = availableMonths[0]?.slice(0, 4) || String(new Date().getFullYear());

    for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        const mm = MONTH_MAP[tok];
        if (!mm) continue;

        const prevTok = tokens[i - 1];
        const nextTok = tokens[i + 1];
        const explicitYear =
            (/^20\d{2}$/.test(nextTok) && nextTok) ||
            (/^20\d{2}$/.test(prevTok) && prevTok) ||
            null;

        if (explicitYear) {
            const ym = `${explicitYear}-${mm}`;
            if (!matched.includes(ym)) matched.push(ym);
        } else {
            const matchingInData = availableMonths.filter((m) => m.endsWith(`-${mm}`));
            if (matchingInData.length > 0) {
                for (const m of matchingInData) {
                    if (!matched.includes(m)) matched.push(m);
                }
            } else {
                const fallbackYm = `${defaultYear}-${mm}`;
                if (!matched.includes(fallbackYm)) matched.push(fallbackYm);
            }
        }
    }

    return matched;
}

function extractLimit(questionNorm, defaultLimit = 5) {
    const digitMatch = questionNorm.match(/\b(?:top|bottom|first|last)\s+(\d+)\b/);
    if (digitMatch) {
        return Math.min(Math.max(Number(digitMatch[1]), 1), 25);
    }
    for (const [word, num] of Object.entries(WORD_NUMBERS)) {
        if (new RegExp(`\\b(?:top|bottom|first|last)\\s+${word}\\b`).test(questionNorm)) {
            return num;
        }
    }
    if (/\b(?:highest|best|largest|biggest|most|lowest|worst|smallest|least)\b/.test(questionNorm)) {
        return 5;
    }
    return defaultLimit;
}

function detectValueFilter(questionNorm, catCols, records) {
    for (const col of catCols) {
        const distinctValues = new Set();
        for (const r of records) {
            const v = r.data?.[col.name];
            if (v !== null && v !== undefined && String(v).trim() !== "") {
                distinctValues.add(String(v).trim());
            }
        }
        // Check longer values first so multi-word entities match before single words
        const sortedVals = Array.from(distinctValues).sort((a, b) => b.length - a.length);
        for (const val of sortedVals) {
            const valNorm = normalizeToken(val);
            if (valNorm.length >= 2 && new RegExp(`\\b${valNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(questionNorm)) {
                return { column: col.name, value: val };
            }
        }
    }
    return null;
}

function parseQuestionDeterministically(question, columns, records) {
    const qNorm = normalizeToken(question);
    const numCols = columns.filter((c) => c.data_type === "number");
    const dateCols = columns.filter((c) => c.data_type === "date" || c.data_type === "datetime");
    const catCols = columns.filter((c) => c.data_type === "text" || c.data_type === "boolean");

    const defaultMetric = pickPrimaryMetricColumn(columns);
    const defaultDate = dateCols[0] || null;
    const defaultDim =
        catCols.find((c) => inferSemanticRole(c.name, "text") === "category_dimension") ||
        catCols[0] ||
        null;

    const metricSynonyms = {
        currency_metric: ["revenue", "sales", "income", "earning", "turnover", "amount", "money", "profit", "spend"],
        quantity_metric: ["quantity", "qty", "unit", "units", "volume", "items", "sold"]
    };
    const dimSynonyms = {
        entity_dimension: ["product", "products", "item", "items", "sku"],
        geography_dimension: ["city", "cities", "region", "regions", "location", "place", "market"],
        category_dimension: ["category", "categories", "segment", "segments", "type", "group"]
    };

    const matchedMetric = matchColumnInQuestion(qNorm, numCols, metricSynonyms) || defaultMetric;
    const matchedDim = matchColumnInQuestion(qNorm, catCols, dimSynonyms);
    const matchedDate = matchColumnInQuestion(qNorm, dateCols) || defaultDate;

    const availableDates = matchedDate
        ? records.map((r) => normalizeDateKey(r.data?.[matchedDate.name])).filter(Boolean)
        : [];
    const months = extractMonthsFromQuestion(qNorm, availableDates);
    const valueFilter = detectValueFilter(qNorm, catCols, records);
    const limit = extractLimit(qNorm, 5);

    const isLowest = /\b(lowest|worst|least|minimum|min|bottom|smallest)\b/.test(qNorm);
    const sort = isLowest ? "asc" : "desc";
    let aggregation = "sum";
    if (/\b(average|avg|mean)\b/.test(qNorm)) aggregation = "avg";
    else if (/\b(how many|count|number of orders|number of records)\b/.test(qNorm)) aggregation = "count";
    else if (/\b(minimum|min)\b/.test(qNorm) && !matchedDim) aggregation = "min";
    else if (/\b(maximum|max)\b/.test(qNorm) && !matchedDim) aggregation = "max";

    // Intent classification
    if (/\b(unusual|anomal|outlier|spike|drop|strange|unexpected|sudden|abnormal|change|changes)\b/.test(qNorm)) {
        return {
            intent: "anomaly_detection",
            metric: matchedMetric?.name || null,
            aggregation,
            dimension: matchedDim?.name || null,
            date_column: matchedDate?.name || null,
            months,
            filter: valueFilter,
            sort,
            limit,
            chart_type: matchedDate ? "line" : "bar"
        };
    }

    if (/\b(compare|versus|vs|difference between)\b/.test(qNorm) && months.length >= 2 && matchedDate) {
        return {
            intent: "period_comparison",
            metric: matchedMetric?.name || null,
            aggregation: aggregation === "count" ? "count" : "sum",
            dimension: matchedDim?.name || null,
            date_column: matchedDate.name,
            months: months.slice(0, 4),
            filter: valueFilter,
            sort: "asc",
            limit: 12,
            chart_type: "bar"
        };
    }

    if (/\b(trend|over time|monthly|daily|timeline|growth|trajectory)\b/.test(qNorm) && matchedDate) {
        return {
            intent: "trend",
            metric: matchedMetric?.name || null,
            aggregation,
            dimension: matchedDim?.name || null,
            date_column: matchedDate.name,
            months,
            filter: valueFilter,
            sort: "asc",
            limit: 24,
            chart_type: "line"
        };
    }

    if ((months.length === 1 || valueFilter) && !matchedDim) {
        return {
            intent: "filtered_metric",
            metric: matchedMetric?.name || null,
            aggregation,
            dimension: null,
            date_column: matchedDate?.name || null,
            months,
            filter: valueFilter,
            sort,
            limit: 10,
            chart_type: matchedDate ? "bar" : "none"
        };
    }

    if (matchedDim) {
        return {
            intent: "top_dimension",
            metric: matchedMetric?.name || null,
            aggregation,
            dimension: matchedDim.name,
            date_column: matchedDate?.name || null,
            months,
            filter: valueFilter,
            sort,
            limit,
            chart_type: "bar"
        };
    }

    if (/\b(summarize|summary|overview|profile|describe|explain)\b/.test(qNorm)) {
        return {
            intent: "summary",
            metric: matchedMetric?.name || null,
            aggregation: "sum",
            dimension: defaultDim?.name || null,
            date_column: matchedDate?.name || null,
            months,
            filter: valueFilter,
            sort: "desc",
            limit: 5,
            chart_type: defaultDim ? "bar" : "none"
        };
    }

    if (matchedMetric) {
        return {
            intent: "aggregation",
            metric: matchedMetric.name,
            aggregation,
            dimension: null,
            date_column: matchedDate?.name || null,
            months,
            filter: valueFilter,
            sort,
            limit: 10,
            chart_type: matchedDate ? "area" : "none"
        };
    }

    return {
        intent: "summary",
        metric: null,
        aggregation: "count",
        dimension: defaultDim?.name || null,
        date_column: matchedDate?.name || null,
        months: [],
        filter: valueFilter,
        sort: "desc",
        limit: 5,
        chart_type: defaultDim ? "bar" : "none"
    };
}

function validateAnalyticsPlan(rawPlan, columns) {
    const columnMap = new Map(columns.map((c) => [c.name, c]));

    const intent = VALID_INTENTS.has(rawPlan?.intent) ? rawPlan.intent : "summary";
    const aggregation = VALID_AGGS.has(rawPlan?.aggregation) ? rawPlan.aggregation : "sum";
    const sort = rawPlan?.sort === "asc" ? "asc" : "desc";
    const limit = Math.min(Math.max(Number.parseInt(rawPlan?.limit, 10) || 5, 1), 50);

    let metric = null;
    if (rawPlan?.metric) {
        if (!columnMap.has(rawPlan.metric)) {
            throw new Error(`Unauthorized or unknown metric column "${rawPlan.metric}".`);
        }
        metric = rawPlan.metric;
        if (columnMap.get(metric).data_type !== "number" && aggregation !== "count") {
            throw new Error(`Invalid metric column "${metric}": expected numeric column.`);
        }
    }

    let dimension = null;
    if (rawPlan?.dimension) {
        if (!columnMap.has(rawPlan.dimension)) {
            throw new Error(`Unauthorized or unknown grouping dimension "${rawPlan.dimension}".`);
        }
        dimension = rawPlan.dimension;
        if (!["text", "boolean"].includes(columnMap.get(dimension).data_type)) {
            throw new Error(`Invalid grouping dimension "${dimension}": expected text or boolean column.`);
        }
    }

    let dateColumn = null;
    if (rawPlan?.date_column) {
        if (!columnMap.has(rawPlan.date_column)) {
            throw new Error(`Unauthorized or unknown date column "${rawPlan.date_column}".`);
        }
        dateColumn = rawPlan.date_column;
        if (!["date", "datetime"].includes(columnMap.get(dateColumn).data_type)) {
            throw new Error(`Invalid date column "${dateColumn}".`);
        }
    }

    let filter = null;
    if (rawPlan?.filter?.column && rawPlan?.filter?.value !== undefined) {
        if (!columnMap.has(rawPlan.filter.column)) {
            throw new Error(`Unauthorized or unknown filter column "${rawPlan.filter.column}".`);
        }
        filter = {
            column: rawPlan.filter.column,
            value: String(rawPlan.filter.value).slice(0, 150)
        };
    }

    const months = Array.isArray(rawPlan?.months)
        ? rawPlan.months
              .map((m) => String(m).trim())
              .filter((m) => /^\d{4}-\d{2}$/.test(m))
              .slice(0, 12)
        : [];

    const chartType = ["bar", "line", "area", "pie", "none"].includes(rawPlan?.chart_type)
        ? rawPlan.chart_type
        : "bar";

    return {
        intent,
        metric,
        aggregation,
        dimension,
        date_column: dateColumn,
        months,
        filter,
        sort,
        limit,
        chart_type: chartType
    };
}

function buildSafeSqlPreview(datasetId, plan) {
    const params = [Number(datasetId)];
    const whereClauses = ["dataset_id = $1"];

    if (plan.filter) {
        params.push(plan.filter.column, plan.filter.value);
        whereClauses.push(`LOWER(data ->> $${params.length - 1}) = LOWER($${params.length})`);
    }
    if (plan.date_column && plan.months?.length === 1) {
        params.push(plan.date_column, `${plan.months[0]}%`);
        whereClauses.push(`(data ->> $${params.length - 1}) LIKE $${params.length}`);
    } else if (plan.date_column && plan.months?.length > 1) {
        params.push(plan.date_column, plan.months);
        whereClauses.push(`LEFT(data ->> $${params.length - 1}, 7) = ANY($${params.length})`);
    }

    const whereSql = whereClauses.join(" AND ");
    let sql = `SELECT row_number, data FROM dataset_records WHERE ${whereSql}`;

    if (plan.intent === "top_dimension" && plan.dimension) {
        const aggFn =
            plan.aggregation === "count"
                ? "COUNT(*)"
                : `${plan.aggregation.toUpperCase()}((data ->> '${plan.metric}')::numeric)`;
        sql = `SELECT data ->> '${plan.dimension}' AS dimension, ${aggFn} AS value, COUNT(*) AS records FROM dataset_records WHERE ${whereSql} GROUP BY 1 ORDER BY value ${plan.sort.toUpperCase()} LIMIT ${plan.limit}`;
    } else if ((plan.intent === "trend" || plan.intent === "period_comparison") && plan.date_column) {
        const aggFn =
            plan.aggregation === "count" || !plan.metric
                ? "COUNT(*)"
                : `${plan.aggregation.toUpperCase()}((data ->> '${plan.metric}')::numeric)`;
        sql = `SELECT LEFT(data ->> '${plan.date_column}', 7) AS month, ${aggFn} AS value, COUNT(*) AS records FROM dataset_records WHERE ${whereSql} GROUP BY 1 ORDER BY month ASC`;
    }

    return {
        read_only: true,
        sql_preview: sql,
        parameter_count: params.length
    };
}

function filterRecords(records, plan) {
    return records.filter((rec) => {
        const data = rec.data || {};
        if (plan.filter) {
            const actual = String(data[plan.filter.column] ?? "").trim().toLowerCase();
            if (actual !== String(plan.filter.value).trim().toLowerCase()) {
                return false;
            }
        }
        if (plan.months?.length > 0 && plan.date_column) {
            const dk = normalizeDateKey(data[plan.date_column]);
            if (!dk || !plan.months.includes(dk.slice(0, 7))) {
                return false;
            }
        }
        return true;
    });
}

function formatMonthReadable(ym) {
    if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
    return `${MONTH_LABELS[ym.slice(5, 7)] || ym.slice(5, 7)} ${ym.slice(0, 4)}`;
}

function executeValidatedPlan(dataset, columns, allRecords, plan) {
    const scopedRecords = filterRecords(allRecords, plan);
    const safeQuery = buildSafeSqlPreview(dataset.id, plan);
    const isCount = plan.aggregation === "count" || !plan.metric;
    const metricLabel = isCount ? "records" : plan.metric;

    // 1. ANOMALY DETECTION
    if (plan.intent === "anomaly_detection") {
        const insights = detectDatasetInsights(dataset, columns, scopedRecords);
        const anomalies = insights.anomalies || [];
        const trendChanges = insights.period_changes || [];

        let chart = null;
        if (plan.date_column && plan.metric) {
            const { trend, monthly_trend } = computeTrendSeries(
                scopedRecords,
                plan.date_column,
                plan.metric
            );
            const pts = (monthly_trend.length >= 2 ? monthly_trend : trend).map((p) => ({
                label: p.date,
                value: p.value,
                count: p.count
            }));
            if (pts.length > 0) {
                chart = {
                    type: "line",
                    title: `${plan.metric} over time`,
                    xKey: "label",
                    yKey: "value",
                    metricName: plan.metric,
                    isCount: false,
                    data: pts
                };
            }
        }

        const topSwings = [...trendChanges]
            .filter((c) => c.pct_change !== null)
            .sort((a, b) => Math.abs(b.pct_change) - Math.abs(a.pct_change));

        let answer = "";
        if (anomalies.length === 0 && topSwings.length === 0) {
            answer = `No strong statistical anomalies were detected in "${dataset.name}" across ${scopedRecords.length} record(s).`;
        } else {
            const parts = [];
            if (anomalies.length > 0) {
                parts.push(
                    `Detected ${anomalies.length} statistical anomal${anomalies.length === 1 ? "y" : "ies"}: ${anomalies.slice(0, 2).map((a) => a.summary).join(" ")}`
                );
            }
            if (topSwings.length > 0) {
                const s = topSwings[0];
                parts.push(
                    `Largest period shift: ${plan.metric} changed by ${s.pct_change >= 0 ? "+" : ""}${s.pct_change}% (${formatStat(s.delta, plan.metric)}) from ${s.from_period} to ${s.to_period}.`
                );
            }
            answer = parts.join(" ");
        }

        return {
            answer,
            plan,
            safe_query: safeQuery,
            metrics: [
                { label: "Records analyzed", value: String(scopedRecords.length) },
                { label: "Anomalies flagged", value: String(anomalies.length) },
                ...(topSwings[0]
                    ? [
                          {
                              label: "Largest period swing",
                              value: `${topSwings[0].pct_change >= 0 ? "+" : ""}${topSwings[0].pct_change}%`
                          }
                      ]
                    : [])
            ],
            chart,
            table: {
                columns: ["Type", "Column / Period", "Value", "Summary"],
                rows: anomalies.slice(0, 10).map((a) => ({
                    Type: a.type === "period_anomaly" ? `Period ${a.direction}` : `Row #${a.row_number}`,
                    "Column / Period": a.period || a.column,
                    Value: formatStat(a.value, a.column),
                    Summary: a.summary
                }))
            }
        };
    }

    // 2. PERIOD COMPARISON (e.g. Compare January and February sales)
    if (plan.intent === "period_comparison" && plan.date_column) {
        const series = computeTrendSeries(
            allRecords.filter((r) =>
                !plan.filter ||
                String(r.data?.[plan.filter.column] ?? "").trim().toLowerCase() ===
                    plan.filter.value.toLowerCase()
            ),
            plan.date_column,
            plan.metric || columns.find((c) => c.data_type === "number")?.name
        ).monthly_trend;

        const chosen = plan.months.map((ym) => {
            const found = series.find((s) => s.month === ym);
            return {
                month: ym,
                label: formatMonthReadable(ym),
                value: found ? (plan.aggregation === "avg" ? found.average : found.value) : 0,
                count: found ? found.count : 0
            };
        });

        const [first, second] = chosen;
        let answer = "";
        const metrics = chosen.map((c) => ({
            label: c.label,
            value: isCount ? formatStat(c.count, "", true) : formatStat(c.value, plan.metric)
        }));

        if (first && second) {
            const v1 = isCount ? first.count : first.value;
            const v2 = isCount ? second.count : second.value;
            const diff = v2 - v1;
            const pct = v1 !== 0 ? ((diff / Math.abs(v1)) * 100).toFixed(1) : null;
            const direction = diff > 0 ? "increased" : diff < 0 ? "decreased" : "remained flat";
            answer = `${metricLabel} ${direction} from ${formatStat(v1, plan.metric, isCount)} in ${first.label} (${first.count} record(s)) to ${formatStat(v2, plan.metric, isCount)} in ${second.label} (${second.count} record(s)) — a difference of ${diff >= 0 ? "+" : ""}${formatStat(diff, plan.metric, isCount)}${pct !== null ? ` (${diff >= 0 ? "+" : ""}${pct}%)` : ""}.`;
            metrics.push({
                label: "Change",
                value: `${diff >= 0 ? "+" : ""}${formatStat(diff, plan.metric, isCount)}${pct !== null ? ` (${pct}%)` : ""}`
            });
        } else {
            answer = `Compared ${chosen.length} period(s) for ${metricLabel}.`;
        }

        return {
            answer,
            plan,
            safe_query: safeQuery,
            metrics,
            chart: {
                type: "bar",
                title: `${metricLabel} comparison`,
                xKey: "label",
                yKey: "value",
                metricName: plan.metric,
                isCount,
                data: chosen.map((c) => ({ label: c.label, value: isCount ? c.count : c.value }))
            },
            table: {
                columns: ["Period", "Records", metricLabel],
                rows: chosen.map((c) => ({
                    Period: c.label,
                    Records: c.count,
                    [metricLabel]: formatStat(isCount ? c.count : c.value, plan.metric, isCount)
                }))
            }
        };
    }

    // 3. TOP / RANKED DIMENSION (e.g. Which product generated the highest revenue? Top 5 products? Best city?)
    if (plan.intent === "top_dimension" && plan.dimension) {
        const grouped = plan.metric
            ? computeBreakdowns(columns, scopedRecords, 50)[plan.dimension]?.[plan.metric]
            : null;

        let items = [];
        if (grouped && !isCount) {
            items = grouped.items.map((it) => ({
                label: it.dimension,
                value:
                    plan.aggregation === "avg"
                        ? it.average
                        : plan.aggregation === "min"
                          ? it.minimum
                          : plan.aggregation === "max"
                            ? it.maximum
                            : it.sum,
                sum: it.sum,
                average: it.average,
                count: it.count,
                share: it.share
            }));
        } else {
            const counts = new Map();
            let total = 0;
            for (const rec of scopedRecords) {
                const key = rec.data?.[plan.dimension];
                if (key === null || key === undefined || String(key).trim() === "") continue;
                const s = String(key);
                counts.set(s, (counts.get(s) || 0) + 1);
                total++;
            }
            items = Array.from(counts.entries()).map(([label, count]) => ({
                label,
                value: count,
                sum: count,
                average: count,
                count,
                share: total ? (count / total) * 100 : 0
            }));
        }

        items.sort((a, b) => (plan.sort === "asc" ? a.value - b.value : b.value - a.value));
        const topItems = items.slice(0, plan.limit);
        const winner = topItems[0];

        if (!winner) {
            return {
                answer: `No matching records were found for ${plan.dimension}${plan.months.length ? ` in ${plan.months.map(formatMonthReadable).join(", ")}` : ""}.`,
                plan,
                safe_query: safeQuery,
                metrics: [{ label: "Matched records", value: "0" }],
                chart: null,
                table: { columns: [], rows: [] }
            };
        }

        const scopeSuffix = [
            plan.months.length ? `in ${plan.months.map(formatMonthReadable).join(", ")}` : "",
            plan.filter ? `where ${plan.filter.column} = "${plan.filter.value}"` : ""
        ]
            .filter(Boolean)
            .join(" ");

        const aggWord =
            plan.aggregation === "avg"
                ? "average"
                : plan.aggregation === "count"
                  ? "record count"
                  : plan.sort === "asc"
                    ? "lowest"
                    : "highest";

        let answer = `"${winner.label}" ranked #1 (${aggWord} ${metricLabel}${scopeSuffix ? ` ${scopeSuffix}` : ""}) with ${formatStat(winner.value, plan.metric, isCount)} across ${winner.count} record(s) (${winner.share.toFixed(1)}% share).`;
        if (topItems.length > 1) {
            const runners = topItems
                .slice(1, 5)
                .map((it, idx) => `#${idx + 2} ${it.label} (${formatStat(it.value, plan.metric, isCount)})`)
                .join(", ");
            answer += ` Next in ranking: ${runners}.`;
        }

        return {
            answer,
            plan,
            safe_query: safeQuery,
            metrics: [
                { label: `Top ${plan.dimension}`, value: winner.label },
                { label: `${aggWord} ${metricLabel}`, value: formatStat(winner.value, plan.metric, isCount) },
                { label: "Share", value: `${winner.share.toFixed(1)}%` },
                { label: "Groups compared", value: String(items.length) }
            ],
            chart: {
                type: plan.chart_type === "none" ? "bar" : plan.chart_type,
                title: `${metricLabel} by ${plan.dimension}`,
                xKey: "label",
                yKey: "value",
                metricName: plan.metric,
                isCount,
                data: topItems.map((it) => ({ label: it.label, value: it.value }))
            },
            table: {
                columns: [plan.dimension, "Records", metricLabel, "Share %"],
                rows: topItems.map((it) => ({
                    [plan.dimension]: it.label,
                    Records: it.count,
                    [metricLabel]: formatStat(it.value, plan.metric, isCount),
                    "Share %": `${it.share.toFixed(1)}%`
                }))
            }
        };
    }

    // 4. TREND OVER TIME
    if (plan.intent === "trend" && plan.date_column && plan.metric) {
        const { trend, monthly_trend } = computeTrendSeries(
            scopedRecords,
            plan.date_column,
            plan.metric
        );
        const series = monthly_trend.length >= 2 ? monthly_trend : trend;
        if (!series.length) {
            return {
                answer: `No valid time-series points found for ${plan.metric} across ${plan.date_column}.`,
                plan,
                safe_query: safeQuery,
                metrics: [],
                chart: null,
                table: { columns: [], rows: [] }
            };
        }
        const first = series[0];
        const last = series[series.length - 1];
        const peak = [...series].sort((a, b) => b.value - a.value)[0];
        const overallDiff = last.value - first.value;
        const pct = first.value !== 0 ? ((overallDiff / Math.abs(first.value)) * 100).toFixed(1) : null;

        const answer = `Across ${series.length} ${monthly_trend.length >= 2 ? "month(s)" : "date(s)"} (${first.date} to ${last.date}), ${plan.metric} moved from ${formatStat(first.value, plan.metric)} to ${formatStat(last.value, plan.metric)}${pct !== null ? ` (${overallDiff >= 0 ? "+" : ""}${pct}%)` : ""}. Peak was ${peak.date} at ${formatStat(peak.value, plan.metric)}.`;

        return {
            answer,
            plan,
            safe_query: safeQuery,
            metrics: [
                { label: "Start", value: `${first.date}: ${formatStat(first.value, plan.metric)}` },
                { label: "Latest", value: `${last.date}: ${formatStat(last.value, plan.metric)}` },
                { label: "Peak", value: `${peak.date}: ${formatStat(peak.value, plan.metric)}` }
            ],
            chart: {
                type: "line",
                title: `${plan.metric} trend`,
                xKey: "label",
                yKey: "value",
                metricName: plan.metric,
                isCount: false,
                data: series.map((pt) => ({ label: pt.date, value: pt.value }))
            },
            table: {
                columns: ["Period", "Records", plan.metric],
                rows: series.map((pt) => ({
                    Period: pt.date,
                    Records: pt.count,
                    [plan.metric]: formatStat(pt.value, plan.metric)
                }))
            }
        };
    }

    // 5. FILTERED METRIC OR GENERAL AGGREGATION (e.g., What was the total revenue in March?)
    const summary = computeSummary(dataset.id, dataset.name, columns, scopedRecords);
    const colStats = plan.metric ? summary.columns[plan.metric] : null;
    const scopeParts = [];
    if (plan.months.length) scopeParts.push(`in ${plan.months.map(formatMonthReadable).join(", ")}`);
    if (plan.filter) scopeParts.push(`for ${plan.filter.column} "${plan.filter.value}"`);
    const scopeText = scopeParts.length ? ` ${scopeParts.join(" ")}` : "";

    let computedVal = summary.row_count;
    if (colStats && !isCount) {
        computedVal =
            plan.aggregation === "avg"
                ? colStats.average
                : plan.aggregation === "min"
                  ? colStats.minimum
                  : plan.aggregation === "max"
                    ? colStats.maximum
                    : colStats.sum;
    }

    const aggLabel =
        isCount
            ? "Record count"
            : plan.aggregation === "avg"
              ? `Average ${plan.metric}`
              : plan.aggregation === "min"
                ? `Minimum ${plan.metric}`
                : plan.aggregation === "max"
                  ? `Maximum ${plan.metric}`
                  : `Total ${plan.metric}`;

    const answer =
        scopedRecords.length === 0
            ? `No records matched${scopeText} in "${dataset.name}".`
            : `${aggLabel}${scopeText} in "${dataset.name}" is ${formatStat(computedVal, plan.metric, isCount)} across ${scopedRecords.length} record(s)${colStats && !isCount ? ` (average ${formatStat(colStats.average, plan.metric)}, range ${formatStat(colStats.minimum, plan.metric)} – ${formatStat(colStats.maximum, plan.metric)})` : ""}.`;

    let chart = null;
    if (plan.date_column && plan.metric && scopedRecords.length > 0) {
        const { trend } = computeTrendSeries(scopedRecords, plan.date_column, plan.metric);
        if (trend.length > 1) {
            chart = {
                type: "bar",
                title: `${plan.metric}${scopeText}`,
                xKey: "label",
                yKey: "value",
                metricName: plan.metric,
                isCount: false,
                data: trend.map((pt) => ({ label: pt.date, value: pt.value }))
            };
        }
    }

    return {
        answer,
        plan,
        safe_query: safeQuery,
        metrics: [
            { label: aggLabel, value: formatStat(computedVal, plan.metric, isCount) },
            { label: "Matched records", value: String(scopedRecords.length) },
            ...(colStats && !isCount
                ? [{ label: "Average", value: formatStat(colStats.average, plan.metric) }]
                : [])
        ],
        chart,
        table: {
            columns: columns.slice(0, 6).map((c) => c.name),
            rows: scopedRecords.slice(0, 12).map((rec) => {
                const row = {};
                for (const c of columns.slice(0, 6)) {
                    row[c.name] = rec.data?.[c.name] ?? "—";
                }
                return row;
            })
        }
    };
}

async function askDatasetQuestion(datasetId, organizationId, question) {
    const trimmedQuestion = String(question || "").trim();
    if (!trimmedQuestion || trimmedQuestion.length > 500) {
        throw new Error("Ask a question between 1 and 500 characters.");
    }

    const datasetResult = await pool.query(
        `SELECT id, name, description, source_type, status
         FROM datasets WHERE id = $1 AND organization_id = $2`,
        [datasetId, organizationId]
    );
    if (!datasetResult.rowCount) {
        throw new Error("Dataset not found");
    }
    const dataset = datasetResult.rows[0];

    const columnsResult = await pool.query(
        `SELECT id, name, data_type, position, nullable
         FROM dataset_columns WHERE dataset_id = $1 ORDER BY position`,
        [datasetId]
    );
    const columns = columnsResult.rows;
    if (columns.length === 0) {
        throw new Error("Dataset has no defined columns yet.");
    }

    const recordsResult = await pool.query(
        `SELECT row_number, data
         FROM dataset_records WHERE dataset_id = $1 ORDER BY row_number`,
        [datasetId]
    );
    const records = recordsResult.rows;

    // Tier 1: Optional LLM structured plan extraction (never executes raw SQL)
    let rawPlan = null;
    const llmCfg = getLlmConfig();
    if (llmCfg.configured) {
        const llmPlanText = await generateText({
            jsonMode: true,
            systemPrompt: `You translate a business analytics question into a strict JSON query plan for DataPulse.
Allowed intents: top_dimension, aggregation, period_comparison, filtered_metric, trend, anomaly_detection, summary.
Allowed aggregations: sum, avg, min, max, count.
Allowed sort: asc, desc. Allowed chart_type: bar, line, area, pie, none.
Use ONLY exact column names from the provided schema. Output JSON: { "intent", "metric", "aggregation", "dimension", "date_column", "months": ["YYYY-MM"], "filter": {"column": string, "value": string} | null, "sort", "limit", "chart_type" }.`,
            userPrompt: JSON.stringify({
                question: trimmedQuestion,
                schema: columns.map((c) => ({ name: c.name, data_type: c.data_type }))
            })
        });
        if (llmPlanText) {
            try {
                rawPlan = JSON.parse(llmPlanText);
            } catch {
                rawPlan = null;
            }
        }
    }

    let plan;
    try {
        plan = rawPlan
            ? validateAnalyticsPlan(rawPlan, columns)
            : validateAnalyticsPlan(
                  parseQuestionDeterministically(trimmedQuestion, columns, records),
                  columns
              );
    } catch {
        // If LLM emitted an invalid column/plan, fall back cleanly to deterministic parser
        plan = validateAnalyticsPlan(
            parseQuestionDeterministically(trimmedQuestion, columns, records),
            columns
        );
    }

    const result = executeValidatedPlan(dataset, columns, records, plan);

    // Optional LLM narrative polish strictly grounded in verified numbers
    if (llmCfg.configured && result.metrics.length > 0) {
        const groundedText = await generateText({
            systemPrompt:
                "You are DataPulse AI Data Analyst. Rewrite the verified analytics answer clearly and concisely in 2-3 sentences using ONLY the exact numbers, labels, and rows supplied. Never invent or extrapolate figures.",
            userPrompt: JSON.stringify({
                question: trimmedQuestion,
                verified_answer: result.answer,
                metrics: result.metrics,
                top_rows: result.table?.rows?.slice(0, 5)
            })
        });
        if (groundedText && groundedText.trim().length > 15) {
            result.answer = groundedText.trim();
        }
    }

    return {
        dataset: { id: dataset.id, name: dataset.name },
        question: trimmedQuestion,
        ai_mode: llmCfg.configured ? "llm_assisted" : "verified_engine",
        ...result
    };
}

module.exports = {
    parseQuestionDeterministically,
    validateAnalyticsPlan,
    executeValidatedPlan,
    askDatasetQuestion
};
