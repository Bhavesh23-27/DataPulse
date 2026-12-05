const test = require("node:test");
const assert = require("node:assert/strict");
const {
    parseCsv,
    parseJson,
    convertValue,
    validateAndTransformRows
} = require("../src/services/csvImportService");
const { matches } = require("../src/services/alertService");
const { buildDashboardPayload } = require("../src/services/analyticsService");

test("parses CSV headers and quoted values", () => {
    assert.deepEqual(parseCsv('name,amount\n"North, region",120\n'), [
        { name: "North, region", amount: "120" }
    ]);
});

test("strips UTF-8 BOM from CSV and JSON files", () => {
    assert.deepEqual(parseCsv("\uFEFForder_date,revenue\n2026-01-05,1250\n"), [
        { order_date: "2026-01-05", revenue: "1250" }
    ]);
    assert.deepEqual(parseJson('\uFEFF[{"order_date":"2026-01-05","revenue":1250}]'), [
        { order_date: "2026-01-05", revenue: 1250 }
    ]);
});

test("parses only arrays of JSON objects", () => {
    assert.deepEqual(parseJson('[{"name":"A"}]'), [{ name: "A" }]);
    assert.throws(() => parseJson('{"name":"A"}'), /array of objects/);
    assert.throws(() => parseJson('[1]'), /Each JSON item must be an object/);
});

test("converts supported primitive values", () => {
    assert.equal(convertValue("42.5", "number"), 42.5);
    assert.equal(convertValue("TRUE", "boolean"), true);
    assert.equal(convertValue("false", "boolean"), false);
    assert.equal(convertValue("2026-12-03", "date"), "2026-12-03");
    assert.equal(convertValue("   ", "text"), null);
});

test("rejects invalid numeric, boolean and calendar values", () => {
    assert.throws(() => convertValue("many", "number"), /Invalid number/);
    assert.throws(() => convertValue("yes", "boolean"), /Invalid boolean/);
    assert.throws(() => convertValue("2026-02-31", "date"), /Invalid date/);
});

test("validates required columns and rejects unknown fields", () => {
    const columns = [
        { name: "name", data_type: "text", nullable: false },
        { name: "amount", data_type: "number", nullable: false },
        { name: "active", data_type: "boolean", nullable: true }
    ];
    const result = validateAndTransformRows([
        { name: "A", amount: "12", active: "true" },
        { name: "B", amount: "bad" },
        { name: "C", amount: "10", unexpected: "x" }
    ], columns);

    assert.equal(result.transformedRows.length, 1);
    assert.deepEqual(result.transformedRows[0], { name: "A", amount: 12, active: true });
    assert.equal(result.errors.length, 2);
    assert.match(result.errors[0].errors.join(" "), /Invalid number/);
    assert.match(result.errors[1].errors.join(" "), /Unknown column/);
});

test("reports missing non-nullable values", () => {
    const result = validateAndTransformRows([{ label: "   " }], [
        { name: "label", data_type: "text", nullable: false }
    ]);
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0].errors[0], /required/);
});

test("evaluates numeric alert operators safely", () => {
    assert.equal(matches(12, ">", 10), true);
    assert.equal(matches(10, ">=", 10), true);
    assert.equal(matches(9, "<", 10), true);
    assert.equal(matches(10, "=", 10), true);
    assert.equal(matches("not numeric", ">", 10), false);
    assert.equal(matches(null, ">", 0), false);
});

test("builds dynamic dashboard analytics with aggregated trends and breakdowns", () => {
    const dataset = { id: 8, name: "1st Dataset", source_type: "csv", status: "ready" };
    const columns = [
        { name: "order_date", data_type: "date", position: 1, nullable: true },
        { name: "city", data_type: "text", position: 2, nullable: true },
        { name: "category", data_type: "text", position: 3, nullable: true },
        { name: "product", data_type: "text", position: 4, nullable: true },
        { name: "quantity", data_type: "number", position: 5, nullable: true },
        { name: "revenue", data_type: "number", position: 6, nullable: true }
    ];
    const records = [
        { data: { order_date: "2026-01-10", city: "Pune", category: "Electronics", product: "Laptop", quantity: 2, revenue: 120000 } },
        { data: { order_date: "2026-01-10", city: "Mumbai", category: "Furniture", product: "Desk", quantity: 1, revenue: 15000 } },
        { data: { order_date: "2026-02-14", city: "Pune", category: "Electronics", product: "Mouse", quantity: 5, revenue: 5000 } }
    ];

    const payload = buildDashboardPayload(dataset, columns, records);
    assert.equal(payload.summary.row_count, 3);
    assert.equal(payload.summary.columns.revenue.sum, 140000);
    assert.equal(payload.summary.columns.quantity.sum, 8);
    assert.equal(payload.summary.date_ranges.order_date.min_date, "2026-01-10");
    assert.equal(payload.summary.date_ranges.order_date.max_date, "2026-02-14");

    const revTrend = payload.trends["order_date:revenue"];
    assert.equal(revTrend.trend.length, 2);
    assert.equal(revTrend.trend[0].date, "2026-01-10");
    assert.equal(revTrend.trend[0].value, 135000);
    assert.equal(revTrend.monthly_trend.length, 2);
    assert.equal(revTrend.monthly_trend[0].month, "2026-01");
    assert.equal(revTrend.monthly_trend[0].value, 135000);

    const byCity = payload.breakdowns.city.revenue;
    assert.equal(byCity.items[0].dimension, "Pune");
    assert.equal(byCity.items[0].sum, 125000);
    assert.equal(byCity.items[1].dimension, "Mumbai");
    assert.equal(byCity.items[1].sum, 15000);
});
