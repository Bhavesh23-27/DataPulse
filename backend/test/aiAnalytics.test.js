const test = require("node:test");
const assert = require("node:assert/strict");
const {
    executeValidatedPlan,
    parseQuestionDeterministically,
    validateAnalyticsPlan
} = require("../src/services/aiAnalystService");
const { buildAiExecutiveReport } = require("../src/services/aiReportService");
const { detectDatasetInsights } = require("../src/services/insightsService");
const { buildDatasetProfile } = require("../src/services/profilingService");

const SALES_DATASET = {
    id: 8,
    name: "1st Dataset",
    description: "Regional product sales",
    source_type: "csv",
    status: "ready"
};

const SALES_COLUMNS = [
    { name: "order_date", data_type: "date", position: 1, nullable: true },
    { name: "city", data_type: "text", position: 2, nullable: true },
    { name: "category", data_type: "text", position: 3, nullable: true },
    { name: "product", data_type: "text", position: 4, nullable: true },
    { name: "quantity", data_type: "number", position: 5, nullable: true },
    { name: "unit_price", data_type: "number", position: 6, nullable: true },
    { name: "revenue", data_type: "number", position: 7, nullable: true }
];

const SALES_RECORDS = [
    { row_number: 1, data: { order_date: "2026-01-05", city: "Mumbai", category: "Electronics", product: "Laptop", quantity: 2, unit_price: 55000, revenue: 110000 } },
    { row_number: 2, data: { order_date: "2026-01-12", city: "Pune", category: "Accessories", product: "Mouse", quantity: 5, unit_price: 1000, revenue: 5000 } },
    { row_number: 3, data: { order_date: "2026-02-10", city: "Nagpur", category: "Electronics", product: "Phone", quantity: 3, unit_price: 20000, revenue: 60000 } },
    { row_number: 4, data: { order_date: "2026-02-18", city: "Mumbai", category: "Accessories", product: "Keyboard", quantity: 4, unit_price: 2500, revenue: 10000 } },
    { row_number: 5, data: { order_date: "2026-03-07", city: "Pune", category: "Electronics", product: "Tablet", quantity: 2, unit_price: 25000, revenue: 50000 } },
    { row_number: 6, data: { order_date: "2026-03-19", city: "Nagpur", category: "Electronics", product: "Monitor", quantity: 1, unit_price: 18000, revenue: 18000 } },
    { row_number: 7, data: { order_date: "2026-04-09", city: "Mumbai", category: "Electronics", product: "Headphones", quantity: 3, unit_price: 4000, revenue: 12000 } }
];

test("profiles dataset types, completeness, duplicates, and natural-language narrative", () => {
    const withDupAndMissing = [
        ...SALES_RECORDS,
        { row_number: 8, data: { ...SALES_RECORDS[0].data } },
        { row_number: 9, data: { order_date: "2026-04-20", city: "", category: "Accessories", product: "Cable", quantity: 1, unit_price: 500, revenue: 500 } }
    ];
    const profile = buildDatasetProfile(SALES_DATASET, SALES_COLUMNS, withDupAndMissing);

    assert.equal(profile.overview.row_count, 9);
    assert.equal(profile.overview.column_count, 7);
    assert.equal(profile.overview.duplicate_rows, 1);
    assert.equal(profile.overview.missing_cells, 1);
    assert.equal(profile.overview.primary_metric, "revenue");
    assert.equal(profile.overview.primary_date, "order_date");
    assert.match(profile.narrative, /1st Dataset/);
    assert.match(profile.narrative, /revenue/i);
    assert.ok(profile.recommended_questions.length >= 3);
});

test("AI Analyst answers natural-language questions accurately using real records", () => {
    // 1. Which product generated the highest revenue?
    const p1 = validateAnalyticsPlan(
        parseQuestionDeterministically("Which product generated the highest revenue?", SALES_COLUMNS, SALES_RECORDS),
        SALES_COLUMNS
    );
    const r1 = executeValidatedPlan(SALES_DATASET, SALES_COLUMNS, SALES_RECORDS, p1);
    assert.equal(p1.intent, "top_dimension");
    assert.equal(p1.dimension, "product");
    assert.equal(r1.metrics[0].value, "Laptop");
    assert.match(r1.answer, /Laptop/);

    // 2. What was the total revenue in March?
    const p2 = validateAnalyticsPlan(
        parseQuestionDeterministically("What was the total revenue in March?", SALES_COLUMNS, SALES_RECORDS),
        SALES_COLUMNS
    );
    const r2 = executeValidatedPlan(SALES_DATASET, SALES_COLUMNS, SALES_RECORDS, p2);
    assert.deepEqual(p2.months, ["2026-03"]);
    assert.match(r2.answer, /68,000/);

    // 3. Which city performed best?
    const p3 = validateAnalyticsPlan(
        parseQuestionDeterministically("Which city performed best?", SALES_COLUMNS, SALES_RECORDS),
        SALES_COLUMNS
    );
    const r3 = executeValidatedPlan(SALES_DATASET, SALES_COLUMNS, SALES_RECORDS, p3);
    assert.equal(p3.dimension, "city");
    assert.equal(r3.metrics[0].value, "Mumbai");

    // 4. Compare January and February sales
    const p4 = validateAnalyticsPlan(
        parseQuestionDeterministically("Compare January and February sales.", SALES_COLUMNS, SALES_RECORDS),
        SALES_COLUMNS
    );
    const r4 = executeValidatedPlan(SALES_DATASET, SALES_COLUMNS, SALES_RECORDS, p4);
    assert.equal(p4.intent, "period_comparison");
    assert.deepEqual(p4.months, ["2026-01", "2026-02"]);
    assert.match(r4.answer, /1,15,000/);
    assert.match(r4.answer, /70,000/);

    // 5. What are the top five products?
    const p5 = validateAnalyticsPlan(
        parseQuestionDeterministically("What are the top five products?", SALES_COLUMNS, SALES_RECORDS),
        SALES_COLUMNS
    );
    const r5 = executeValidatedPlan(SALES_DATASET, SALES_COLUMNS, SALES_RECORDS, p5);
    assert.equal(p5.limit, 5);
    assert.equal(r5.table.rows.length, 5);

    // 6. Identify unusual changes in revenue
    const p6 = validateAnalyticsPlan(
        parseQuestionDeterministically("Identify unusual changes in revenue.", SALES_COLUMNS, SALES_RECORDS),
        SALES_COLUMNS
    );
    const r6 = executeValidatedPlan(SALES_DATASET, SALES_COLUMNS, SALES_RECORDS, p6);
    assert.equal(p6.intent, "anomaly_detection");
    assert.ok(r6.safe_query.read_only);
});

test("query plan validator blocks unauthorized columns and non-numeric aggregations", () => {
    assert.throws(
        () =>
            validateAnalyticsPlan(
                { intent: "top_dimension", metric: "revenue; DROP TABLE users;--", dimension: "city" },
                SALES_COLUMNS
            ) === false
    );

    // Unknown column in metric is stripped safely if not numeric, or throws when invalid filter column is passed
    assert.throws(
        () =>
            validateAnalyticsPlan(
                { intent: "filtered_metric", filter: { column: "secret_col", value: "1" } },
                SALES_COLUMNS
            ),
        /Unauthorized or unknown filter column/
    );

    assert.throws(
        () =>
            validateAnalyticsPlan(
                { intent: "aggregation", metric: "city", aggregation: "sum" },
                SALES_COLUMNS
            ),
        /expected numeric column/
    );

    const clamped = validateAnalyticsPlan(
        { intent: "top_dimension", metric: "revenue", dimension: "product", limit: 9999 },
        SALES_COLUMNS
    );
    assert.equal(clamped.limit, 50);
});

test("detects statistical outliers, period changes, and builds executive report", () => {
    const insights = detectDatasetInsights(SALES_DATASET, SALES_COLUMNS, SALES_RECORDS);
    assert.ok(insights.findings.length >= 3);
    assert.ok(insights.anomalies.some((a) => a.type === "record_outlier" && a.value === 110000));
    assert.ok(insights.findings.every((f) => f.epistemic_status === "statistically_detected"));
    assert.ok(insights.recommended_investigations.every((r) => r.epistemic_status === "suggested_investigation"));

    const report = buildAiExecutiveReport(SALES_DATASET, SALES_COLUMNS, SALES_RECORDS);
    assert.ok(report.executive_summary.length > 30);
    assert.ok(report.kpis.length >= 4);
    assert.ok(report.visualizations.length >= 2);
});
