const test = require("node:test");
const assert = require("node:assert/strict");
const {
    parseCsv,
    parseJson,
    convertValue,
    validateAndTransformRows
} = require("../src/services/csvImportService");
const { matches } = require("../src/services/alertService");

test("parses CSV headers and quoted values", () => {
    assert.deepEqual(parseCsv('name,amount\n"North, region",120\n'), [
        { name: "North, region", amount: "120" }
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
