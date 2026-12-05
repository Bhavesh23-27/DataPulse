const pool = require("../db");

function normalizeDateKey(rawValue) {
    if (rawValue === null || rawValue === undefined) return null;
    const str = String(rawValue).trim();
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        return str.slice(0, 10);
    }
    const parsed = new Date(str);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString().slice(0, 10);
}

function computeSummary(datasetId, datasetName, columns, records) {
    const summary = {
        dataset_id: datasetId,
        dataset_name: datasetName,
        row_count: records.length,
        columns: {},
        date_ranges: {}
    };

    for (const column of columns) {
        if (column.data_type === "number") {
            const values = records
                .map((record) => record.data?.[column.name])
                .filter(
                    (value) =>
                        value !== null &&
                        value !== undefined &&
                        value !== "" &&
                        Number.isFinite(Number(value))
                )
                .map(Number);

            if (values.length === 0) {
                summary.columns[column.name] = {
                    count: 0,
                    sum: 0,
                    average: 0,
                    minimum: null,
                    maximum: null
                };
                continue;
            }

            const sum = values.reduce((total, value) => total + value, 0);
            summary.columns[column.name] = {
                count: values.length,
                sum,
                average: sum / values.length,
                minimum: Math.min(...values),
                maximum: Math.max(...values)
            };
        } else if (column.data_type === "date" || column.data_type === "datetime") {
            const dates = records
                .map((record) => normalizeDateKey(record.data?.[column.name]))
                .filter(Boolean)
                .sort();
            summary.date_ranges[column.name] = {
                count: dates.length,
                min_date: dates.length ? dates[0] : null,
                max_date: dates.length ? dates[dates.length - 1] : null
            };
        }
    }

    return summary;
}

function computeDistributions(columns, records) {
    const distributions = {};

    for (const column of columns) {
        if (column.data_type !== "text" && column.data_type !== "boolean") {
            continue;
        }

        const counts = {};
        let total = 0;

        for (const record of records) {
            const value = record.data?.[column.name];
            if (value === null || value === undefined || value === "") {
                continue;
            }
            const key = String(value);
            counts[key] = (counts[key] || 0) + 1;
            total++;
        }

        const values = Object.entries(counts)
            .map(([value, count]) => ({
                value,
                count,
                percentage: total === 0 ? 0 : (count / total) * 100
            }))
            .sort((a, b) => b.count - a.count);

        distributions[column.name] = {
            total,
            distinct_count: values.length,
            values
        };
    }

    return distributions;
}

function computeTrendSeries(records, dateColumnName, valueColumnName) {
    const dailyBuckets = new Map();
    const monthlyBuckets = new Map();

    for (const record of records) {
        const dateKey = normalizeDateKey(record.data?.[dateColumnName]);
        const rawValue = record.data?.[valueColumnName];

        if (
            !dateKey ||
            rawValue === null ||
            rawValue === undefined ||
            rawValue === "" ||
            !Number.isFinite(Number(rawValue))
        ) {
            continue;
        }

        const numericValue = Number(rawValue);
        const dayEntry = dailyBuckets.get(dateKey) || { date: dateKey, value: 0, count: 0 };
        dayEntry.value += numericValue;
        dayEntry.count += 1;
        dailyBuckets.set(dateKey, dayEntry);

        const monthKey = dateKey.slice(0, 7);
        const monthEntry = monthlyBuckets.get(monthKey) || { month: monthKey, date: monthKey, value: 0, count: 0 };
        monthEntry.value += numericValue;
        monthEntry.count += 1;
        monthlyBuckets.set(monthKey, monthEntry);
    }

    const trend = Array.from(dailyBuckets.values())
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((entry) => ({
            date: entry.date,
            value: entry.value,
            average: entry.count ? entry.value / entry.count : 0,
            count: entry.count
        }));

    const monthly_trend = Array.from(monthlyBuckets.values())
        .sort((a, b) => a.month.localeCompare(b.month))
        .map((entry) => ({
            month: entry.month,
            date: entry.month,
            value: entry.value,
            average: entry.count ? entry.value / entry.count : 0,
            count: entry.count
        }));

    return { trend, monthly_trend };
}

function computeBreakdowns(columns, records, limit = 25) {
    const categoricalColumns = columns.filter(
        (column) => column.data_type === "text" || column.data_type === "boolean"
    );
    const numericColumns = columns.filter(
        (column) => column.data_type === "number"
    );

    const breakdowns = {};

    for (const dimCol of categoricalColumns) {
        breakdowns[dimCol.name] = {};

        for (const numCol of numericColumns) {
            const groups = new Map();
            let grandTotal = 0;

            for (const record of records) {
                const rawDim = record.data?.[dimCol.name];
                const rawVal = record.data?.[numCol.name];

                if (
                    rawDim === null ||
                    rawDim === undefined ||
                    rawDim === "" ||
                    rawVal === null ||
                    rawVal === undefined ||
                    rawVal === "" ||
                    !Number.isFinite(Number(rawVal))
                ) {
                    continue;
                }

                const dimKey = String(rawDim);
                const val = Number(rawVal);
                grandTotal += val;

                const bucket = groups.get(dimKey) || {
                    dimension: dimKey,
                    sum: 0,
                    count: 0,
                    minimum: val,
                    maximum: val
                };
                bucket.sum += val;
                bucket.count += 1;
                if (val < bucket.minimum) bucket.minimum = val;
                if (val > bucket.maximum) bucket.maximum = val;
                groups.set(dimKey, bucket);
            }

            const allItems = Array.from(groups.values())
                .map((bucket) => ({
                    dimension: bucket.dimension,
                    sum: bucket.sum,
                    average: bucket.count ? bucket.sum / bucket.count : 0,
                    count: bucket.count,
                    minimum: bucket.minimum,
                    maximum: bucket.maximum,
                    share: grandTotal !== 0 ? (bucket.sum / grandTotal) * 100 : 0
                }))
                .sort((a, b) => b.sum - a.sum);

            breakdowns[dimCol.name][numCol.name] = {
                dimension_column: dimCol.name,
                value_column: numCol.name,
                distinct_count: allItems.length,
                total_sum: grandTotal,
                items: allItems.slice(0, limit)
            };
        }
    }

    return breakdowns;
}

function buildDashboardPayload(dataset, columns, records) {
    const summary = computeSummary(dataset.id, dataset.name, columns, records);
    const distributions = computeDistributions(columns, records);
    const breakdowns = computeBreakdowns(columns, records);

    const dateColumns = columns.filter(
        (column) => column.data_type === "date" || column.data_type === "datetime"
    );
    const numberColumns = columns.filter(
        (column) => column.data_type === "number"
    );

    const trends = {};

    for (const dateColumn of dateColumns) {
        for (const numberColumn of numberColumns) {
            const { trend, monthly_trend } = computeTrendSeries(
                records,
                dateColumn.name,
                numberColumn.name
            );

            trends[`${dateColumn.name}:${numberColumn.name}`] = {
                date_column: dateColumn.name,
                value_column: numberColumn.name,
                total: trend.length,
                trend,
                monthly_trend
            };
        }
    }

    return {
        dataset,
        columns,
        summary,
        distributions,
        trends,
        breakdowns
    };
}

async function getDatasetSummary(datasetId, organizationId) {
    const datasetResult = await pool.query(
        `SELECT id, name
         FROM datasets
         WHERE id = $1
           AND organization_id = $2`,
        [datasetId, organizationId]
    );

    if (datasetResult.rows.length === 0) {
        throw new Error("Dataset not found");
    }

    const columnsResult = await pool.query(
        `SELECT name, data_type
         FROM dataset_columns
         WHERE dataset_id = $1
         ORDER BY position`,
        [datasetId]
    );

    const recordsResult = await pool.query(
        `SELECT data
         FROM dataset_records
         WHERE dataset_id = $1
         ORDER BY row_number`,
        [datasetId]
    );

    return computeSummary(
        datasetId,
        datasetResult.rows[0].name,
        columnsResult.rows,
        recordsResult.rows
    );
}

async function getColumnDistribution(datasetId, organizationId, columnName) {
    const datasetResult = await pool.query(
        `SELECT id
         FROM datasets
         WHERE id = $1
           AND organization_id = $2`,
        [datasetId, organizationId]
    );

    if (datasetResult.rows.length === 0) {
        throw new Error("Dataset not found");
    }

    const columnResult = await pool.query(
        `SELECT name, data_type
         FROM dataset_columns
         WHERE dataset_id = $1
           AND name = $2`,
        [datasetId, columnName]
    );

    if (columnResult.rows.length === 0) {
        throw new Error("Column not found");
    }

    if (
        columnResult.rows[0].data_type !== "text" &&
        columnResult.rows[0].data_type !== "boolean"
    ) {
        throw new Error(
            "Distribution is only available for text and boolean columns"
        );
    }

    const recordsResult = await pool.query(
        `SELECT data
         FROM dataset_records
         WHERE dataset_id = $1
         ORDER BY row_number`,
        [datasetId]
    );

    const dist = computeDistributions(columnResult.rows, recordsResult.rows)[columnName];

    return {
        dataset_id: datasetId,
        column: columnName,
        total: dist.total,
        distribution: dist.values
    };
}

async function getColumnTrend(
    datasetId,
    organizationId,
    dateColumnName,
    valueColumnName,
    granularity = "day"
) {
    const datasetResult = await pool.query(
        `SELECT id
         FROM datasets
         WHERE id = $1
           AND organization_id = $2`,
        [datasetId, organizationId]
    );

    if (datasetResult.rows.length === 0) {
        throw new Error("Dataset not found");
    }

    const columnsResult = await pool.query(
        `SELECT name, data_type
         FROM dataset_columns
         WHERE dataset_id = $1
           AND name IN ($2, $3)`,
        [datasetId, dateColumnName, valueColumnName]
    );

    const dateColumn = columnsResult.rows.find(
        (column) => column.name === dateColumnName
    );

    const valueColumn = columnsResult.rows.find(
        (column) => column.name === valueColumnName
    );

    if (!dateColumn) {
        throw new Error("Date column not found");
    }

    if (!valueColumn) {
        throw new Error("Value column not found");
    }

    if (
        dateColumn.data_type !== "date" &&
        dateColumn.data_type !== "datetime"
    ) {
        throw new Error(
            "Trend date column must be a date or datetime column"
        );
    }

    if (valueColumn.data_type !== "number") {
        throw new Error(
            "Trend value column must be a number column"
        );
    }

    const recordsResult = await pool.query(
        `SELECT data
         FROM dataset_records
         WHERE dataset_id = $1
         ORDER BY row_number`,
        [datasetId]
    );

    const { trend, monthly_trend } = computeTrendSeries(
        recordsResult.rows,
        dateColumnName,
        valueColumnName
    );

    const selectedSeries = granularity === "month" ? monthly_trend : trend;

    return {
        dataset_id: datasetId,
        date_column: dateColumnName,
        value_column: valueColumnName,
        granularity,
        total: selectedSeries.length,
        trend: selectedSeries,
        monthly_trend
    };
}

async function getDashboardData(datasetId, organizationId) {
    const datasetResult = await pool.query(
        `SELECT id, name, description, source_type, status, created_at
         FROM datasets
         WHERE id = $1
           AND organization_id = $2`,
        [datasetId, organizationId]
    );

    if (datasetResult.rows.length === 0) {
        throw new Error("Dataset not found");
    }

    const columnsResult = await pool.query(
        `SELECT name, data_type, position, nullable
         FROM dataset_columns
         WHERE dataset_id = $1
         ORDER BY position`,
        [datasetId]
    );

    const recordsResult = await pool.query(
        `SELECT data
         FROM dataset_records
         WHERE dataset_id = $1
         ORDER BY row_number`,
        [datasetId]
    );

    return buildDashboardPayload(
        datasetResult.rows[0],
        columnsResult.rows,
        recordsResult.rows
    );
}

module.exports = {
    getDatasetSummary,
    getColumnDistribution,
    getColumnTrend,
    getDashboardData,
    normalizeDateKey,
    computeSummary,
    computeDistributions,
    computeTrendSeries,
    computeBreakdowns,
    buildDashboardPayload
};