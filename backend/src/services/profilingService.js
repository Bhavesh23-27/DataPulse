const pool = require("../db");
const { normalizeDateKey } = require("./analyticsService");
const { canonicalRowKey } = require("./csvImportService");
const { generateText, getLlmConfig } = require("./llmClient");

function pickPrimaryMetricColumn(columns) {
    const numCols = columns.filter((c) => c.data_type === "number");
    const priorityPatterns = [
        /^revenue$/i,
        /^total_?revenue$/i,
        /^sales$/i,
        /^total_?sales$/i,
        /(revenue|sales)/i,
        /(amount|income|profit|turnover|earnings|gmv)/i,
        /(total|spend|budget|cost)/i
    ];
    for (const pattern of priorityPatterns) {
        const found = numCols.find((c) => pattern.test(c.name));
        if (found) return found;
    }
    return numCols.find((c) => !/price|rate|id$/i.test(c.name)) || numCols[0] || null;
}

function inferSemanticRole(colName, dataType) {
    const name = String(colName || "").toLowerCase();
    if (dataType === "date" || dataType === "datetime") return "date_dimension";
    if (dataType === "number") {
        if (/(revenue|sales|amount|price|cost|profit|income|spend|budget|margin|subtotal|gmv|arr|mrr|turnover)/.test(name)) {
            return "currency_metric";
        }
        if (/(qty|quantity|units|volume|count|items|orders)/.test(name)) {
            return "quantity_metric";
        }
        return "numeric_metric";
    }
    if (dataType === "boolean") return "boolean_flag";
    if (/(category|segment|department|group|type|class)/.test(name)) return "category_dimension";
    if (/(city|region|state|country|location|branch|store|market)/.test(name)) return "geography_dimension";
    if (/(product|item|sku|service|plan|title)/.test(name)) return "entity_dimension";
    return "text_dimension";
}

function computeMedian(sortedNums) {
    if (!sortedNums.length) return null;
    const mid = Math.floor(sortedNums.length / 2);
    return sortedNums.length % 2 === 0
        ? (sortedNums[mid - 1] + sortedNums[mid]) / 2
        : sortedNums[mid];
}

function computeStdDev(nums, mean) {
    if (nums.length < 2) return 0;
    const variance =
        nums.reduce((acc, val) => acc + (val - mean) ** 2, 0) / nums.length;
    return Math.sqrt(variance);
}

function countOutliers(nums, mean, stdDev) {
    if (nums.length < 4 || stdDev === 0) return 0;
    return nums.filter((v) => Math.abs((v - mean) / stdDev) >= 2).length;
}

function formatReadableValue(value, role) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return "N/A";
    const num = Number(value);
    if (role === "currency_metric") {
        return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    }
    return num.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function buildDatasetProfile(dataset, columns, records) {
    const rowCount = records.length;
    const colCount = columns.length;
    const totalCells = rowCount * colCount;

    let missingCells = 0;
    const seenRows = new Set();
    let duplicateRows = 0;

    for (const record of records) {
        const key = canonicalRowKey(record.data || {});
        if (seenRows.has(key)) {
            duplicateRows++;
        } else {
            seenRows.add(key);
        }
    }

    const columnProfiles = columns.map((col) => {
        const role = inferSemanticRole(col.name, col.data_type);
        const nonNullValues = [];
        let missingCount = 0;

        for (const record of records) {
            const raw = record.data?.[col.name];
            const isEmpty =
                raw === null ||
                raw === undefined ||
                (typeof raw === "string" && raw.trim() === "");
            if (isEmpty) {
                missingCount++;
            } else {
                nonNullValues.push(raw);
            }
        }

        missingCells += missingCount;
        const distinctMap = new Map();
        for (const v of nonNullValues) {
            const k = String(v);
            distinctMap.set(k, (distinctMap.get(k) || 0) + 1);
        }

        const topValues = Array.from(distinctMap.entries())
            .map(([value, count]) => ({
                value,
                count,
                percentage: nonNullValues.length ? (count / nonNullValues.length) * 100 : 0
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 6);

        const base = {
            name: col.name,
            data_type: col.data_type,
            semantic_role: role,
            nullable: col.nullable,
            non_null_count: nonNullValues.length,
            missing_count: missingCount,
            missing_percentage: rowCount ? Number(((missingCount / rowCount) * 100).toFixed(1)) : 0,
            distinct_count: distinctMap.size,
            top_values: topValues
        };

        if (col.data_type === "number") {
            const nums = nonNullValues
                .map(Number)
                .filter((n) => Number.isFinite(n))
                .sort((a, b) => a - b);
            const sum = nums.reduce((a, b) => a + b, 0);
            const avg = nums.length ? sum / nums.length : 0;
            const stdDev = computeStdDev(nums, avg);
            base.stats = {
                count: nums.length,
                sum,
                average: avg,
                median: computeMedian(nums),
                std_dev: stdDev,
                minimum: nums.length ? nums[0] : null,
                maximum: nums.length ? nums[nums.length - 1] : null,
                outlier_count: countOutliers(nums, avg, stdDev)
            };
        } else if (col.data_type === "date" || col.data_type === "datetime") {
            const dates = nonNullValues.map(normalizeDateKey).filter(Boolean).sort();
            const minDate = dates.length ? dates[0] : null;
            const maxDate = dates.length ? dates[dates.length - 1] : null;
            const spanDays =
                minDate && maxDate
                    ? Math.round((new Date(maxDate) - new Date(minDate)) / 86_400_000)
                    : 0;
            base.date_stats = {
                min_date: minDate,
                max_date: maxDate,
                span_days: spanDays,
                distinct_dates: new Set(dates).size
            };
        }

        return base;
    });

    const completenessPct = totalCells
        ? Number((((totalCells - missingCells) / totalCells) * 100).toFixed(1))
        : 100;

    // Health score: start at 100, subtract penalty for missingness and duplicate ratio
    const duplicatePct = rowCount ? (duplicateRows / rowCount) * 100 : 0;
    const healthScore = rowCount === 0
        ? (colCount > 0 ? 50 : 20)
        : Math.max(0, Math.round(completenessPct - Math.min(25, duplicatePct * 0.5)));

    const dateCols = columnProfiles.filter((c) => c.semantic_role === "date_dimension");
    const metricCols = columnProfiles.filter((c) => c.data_type === "number");
    const dimCols = columnProfiles.filter(
        (c) => c.data_type === "text" || c.data_type === "boolean"
    );

    const primaryMetric = pickPrimaryMetricColumn(columnProfiles);
    const primaryQuantity = metricCols.find((c) => c.semantic_role === "quantity_metric");
    const primaryDate = dateCols[0] || null;

    // Deterministic, strictly evidence-based natural-language explanation
    const summaryParts = [];
    if (rowCount === 0) {
        summaryParts.push(
            `"${dataset.name}" has ${colCount} defined column(s) (${columns.map((c) => `${c.name}: ${c.data_type}`).join(", ") || "none yet"}) and 0 imported records.`
        );
    } else {
        const domainHint =
            primaryMetric?.semantic_role === "currency_metric"
                ? "business sales / financial transaction"
                : dateCols.length && metricCols.length
                  ? "time-series metrics"
                  : "structured tabular";
        let intro = `"${dataset.name}" is a ${domainHint} dataset with ${rowCount} record(s) across ${colCount} column(s)`;
        if (primaryDate?.date_stats?.min_date && primaryDate?.date_stats?.max_date) {
            intro += `, spanning ${primaryDate.date_stats.min_date} to ${primaryDate.date_stats.max_date} (${primaryDate.date_stats.span_days} days)`;
        }
        intro += ".";
        summaryParts.push(intro);

        if (primaryMetric?.stats) {
            let metricLine = `Its primary metric "${primaryMetric.name}" totals ${formatReadableValue(primaryMetric.stats.sum, primaryMetric.semantic_role)} (average ${formatReadableValue(primaryMetric.stats.average, primaryMetric.semantic_role)}, range ${formatReadableValue(primaryMetric.stats.minimum, primaryMetric.semantic_role)} to ${formatReadableValue(primaryMetric.stats.maximum, primaryMetric.semantic_role)}).`;
            if (primaryQuantity?.stats) {
                metricLine += ` "${primaryQuantity.name}" totals ${formatReadableValue(primaryQuantity.stats.sum, primaryQuantity.semantic_role)}.`;
            }
            summaryParts.push(metricLine);
        }

        if (dimCols.length > 0) {
            const dimSummary = dimCols
                .slice(0, 3)
                .map((d) => {
                    const top = d.top_values[0];
                    return top
                        ? `"${d.name}" (${d.distinct_count} unique, led by "${top.value}" at ${top.count} rows)`
                        : `"${d.name}" (${d.distinct_count} unique)`;
                })
                .join("; ");
            summaryParts.push(`Key categorical dimensions: ${dimSummary}.`);
        }

        const qualityNote =
            missingCells === 0 && duplicateRows === 0
                ? `Data quality is clean: 100% completeness with 0 missing values and 0 duplicate records.`
                : `Data quality: ${completenessPct}% completeness (${missingCells} missing cell(s)) and ${duplicateRows} duplicate row(s).`;
        summaryParts.push(qualityNote);
    }

    const recommendedQuestions = buildSuggestedQuestions(columnProfiles);

    return {
        dataset: {
            id: dataset.id,
            name: dataset.name,
            description: dataset.description,
            source_type: dataset.source_type,
            status: dataset.status
        },
        overview: {
            row_count: rowCount,
            column_count: colCount,
            missing_cells: missingCells,
            completeness_percentage: completenessPct,
            duplicate_rows: duplicateRows,
            health_score: healthScore,
            date_columns: dateCols.map((c) => c.name),
            numeric_columns: metricCols.map((c) => c.name),
            categorical_columns: dimCols.map((c) => c.name),
            primary_metric: primaryMetric?.name || null,
            primary_date: primaryDate?.name || null
        },
        columns: columnProfiles,
        narrative: summaryParts.join(" "),
        recommended_questions: recommendedQuestions,
        ai_mode: getLlmConfig().configured ? "llm_assisted" : "verified_engine"
    };
}

function buildSuggestedQuestions(columnProfiles) {
    const questions = [];
    const primaryMetric = pickPrimaryMetricColumn(columnProfiles);
    const dims = columnProfiles.filter(
        (c) => c.data_type === "text" || c.data_type === "boolean"
    );
    const dateCol = columnProfiles.find((c) => c.semantic_role === "date_dimension");

    const entityDim =
        dims.find((d) => d.semantic_role === "entity_dimension") || dims[0];
    const geoDim = dims.find((d) => d.semantic_role === "geography_dimension");
    const catDim = dims.find((d) => d.semantic_role === "category_dimension");

    if (primaryMetric && entityDim) {
        questions.push(`Which ${entityDim.name} generated the highest ${primaryMetric.name}?`);
        questions.push(`What are the top 5 ${entityDim.name}s by ${primaryMetric.name}?`);
    }
    if (primaryMetric && geoDim) {
        questions.push(`Which ${geoDim.name} performed best?`);
    } else if (primaryMetric && catDim) {
        questions.push(`Compare ${primaryMetric.name} across ${catDim.name}`);
    }
    if (primaryMetric && dateCol?.date_stats?.min_date && dateCol?.date_stats?.max_date) {
        const months = getDistinctMonthsFromDates(
            dateCol.date_stats.min_date,
            dateCol.date_stats.max_date
        );
        if (months.length >= 2) {
            questions.push(`Compare ${months[0]} and ${months[1]} ${primaryMetric.name}`);
        }
        if (months.length >= 1) {
            const latestMonthName = monthNumberToName(months[months.length - 1].slice(5, 7));
            questions.push(`What was the total ${primaryMetric.name} in ${latestMonthName}?`);
        }
        questions.push(`Identify unusual changes in ${primaryMetric.name}`);
    }
    if (!primaryMetric && dims[0]) {
        questions.push(`What is the distribution of ${dims[0].name}?`);
    }
    if (questions.length === 0) {
        questions.push("Summarize this dataset");
    }
    return questions.slice(0, 6);
}

function monthNumberToName(mm) {
    const names = {
        "01": "January", "02": "February", "03": "March", "04": "April",
        "05": "May", "06": "June", "07": "July", "08": "August",
        "09": "September", "10": "October", "11": "November", "12": "December"
    };
    return names[mm] || mm;
}

function getDistinctMonthsFromDates(minDate, maxDate) {
    const start = new Date(`${minDate}T00:00:00Z`);
    const end = new Date(`${maxDate}T00:00:00Z`);
    const out = [];
    const cur = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    while (cur <= end && out.length < 12) {
        out.push(cur.toISOString().slice(0, 7));
        cur.setUTCMonth(cur.getUTCMonth() + 1);
    }
    return out;
}

async function getDatasetProfile(datasetId, organizationId) {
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

    const profile = buildDatasetProfile(
        datasetResult.rows[0],
        columnsResult.rows,
        recordsResult.rows
    );

    // Optional LLM narrative polish strictly grounded in computed profile
    if (getLlmConfig().configured && profile.overview.row_count > 0) {
        const llmNarrative = await generateText({
            systemPrompt:
                "You are DataPulse AI Data Profiler. Write a clear 3-4 sentence plain-English explanation of this dataset using ONLY the verified statistics provided. Never invent numbers, columns, or claims.",
            userPrompt: JSON.stringify({
                dataset: profile.dataset,
                overview: profile.overview,
                columns: profile.columns.map((c) => ({
                    name: c.name,
                    type: c.data_type,
                    role: c.semantic_role,
                    missing: c.missing_count,
                    distinct: c.distinct_count,
                    stats: c.stats,
                    date_stats: c.date_stats,
                    top_values: c.top_values.slice(0, 3)
                }))
            })
        });
        if (llmNarrative && llmNarrative.trim().length > 20) {
            profile.narrative = llmNarrative.trim();
        }
    }

    return profile;
}

module.exports = {
    inferSemanticRole,
    pickPrimaryMetricColumn,
    buildDatasetProfile,
    getDatasetProfile
};
