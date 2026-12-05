const { parse } = require("csv-parse/sync");
const pool = require("../db");

function parseCsv(csvText) {
    const records = parse(String(csvText || ""), {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true
    });

    return records;
}

async function getOwnedDataset(datasetId, organizationId) {
    const result = await pool.query(
        `SELECT id, name, source_type, status
         FROM datasets
         WHERE id = $1
           AND organization_id = $2`,
        [datasetId, organizationId]
    );
    return result.rows[0] || null;
}

async function getDatasetColumns(datasetId, organizationId) {
    const result = await pool.query(
        `SELECT id, dataset_id, name, data_type, position, nullable
         FROM dataset_columns
         WHERE dataset_id = $1
           AND EXISTS (
               SELECT 1
               FROM datasets
               WHERE datasets.id = dataset_columns.dataset_id
                 AND datasets.organization_id = $2
           )
         ORDER BY position`,
        [datasetId, organizationId]
    );

    return result.rows;
}

function convertValue(value, dataType) {
    if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) {
        return null;
    }

    switch (dataType) {
        case "text":
            return String(value);

        case "number": {
            const raw = typeof value === "string" ? value.trim() : value;
            const numberValue = Number(raw);

            if (!Number.isFinite(numberValue)) {
                throw new Error(`Invalid number value: ${value}`);
            }

            return numberValue;
        }

        case "boolean": {
            const normalizedValue = String(value).trim().toLowerCase();

            if (normalizedValue === "true") {
                return true;
            }

            if (normalizedValue === "false") {
                return false;
            }

            throw new Error(`Invalid boolean value: ${value}`);
        }

        case "date": {
            const normalizedDate = String(value).trim();
            const datePattern = /^\d{4}-\d{2}-\d{2}$/;

            if (!datePattern.test(normalizedDate)) {
                throw new Error(`Invalid date value: ${value} (expected YYYY-MM-DD)`);
            }

            const date = new Date(`${normalizedDate}T00:00:00Z`);

            if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== normalizedDate) {
                throw new Error(`Invalid date value: ${value}`);
            }

            return normalizedDate;
        }

        case "datetime": {
            const date = new Date(String(value).trim());

            if (Number.isNaN(date.getTime())) {
                throw new Error(`Invalid datetime value: ${value}`);
            }

            return date.toISOString();
        }

        default:
            throw new Error(`Unsupported data type: ${dataType}`);
    }
}

function validateAndTransformRows(rows, columns) {
    const columnMap = new Map(
        columns.map((column) => [column.name, column])
    );

    const allowedColumnNames = new Set(
        columns.map((column) => column.name)
    );

    const errors = [];
    const transformedRows = [];

    rows.forEach((row, rowIndex) => {
        const rowNumber = rowIndex + 1;
        const rowErrors = [];
        const transformedRow = {};

        for (const columnName of Object.keys(row)) {
            if (!allowedColumnNames.has(columnName)) {
                rowErrors.push(
                    `Unknown column: ${columnName}`
                );
            }
        }

        for (const column of columns) {
            const value = row[column.name];

            const emptyValue = value === undefined || value === null ||
                (typeof value === "string" && value.trim() === "");
            if (emptyValue && !column.nullable) {
                rowErrors.push(
                    `Missing required value for column: ${column.name}`
                );

                continue;
            }

            if (emptyValue) {
                transformedRow[column.name] = null;
                continue;
            }

            try {
                transformedRow[column.name] = convertValue(
                    value,
                    column.data_type
                );
            } catch (error) {
                rowErrors.push(
                    `Column ${column.name}: ${error.message}`
                );
            }
        }

        if (rowErrors.length > 0) {
            errors.push({
                row: rowNumber,
                errors: rowErrors
            });
        } else {
            transformedRows.push(transformedRow);
        }
    });

    return {
        transformedRows,
        errors
    };
}

async function validateCsvForDataset(
    csvText,
    datasetId,
    organizationId
) {
    const rows = parseCsv(csvText);

    const columns = await getDatasetColumns(
        datasetId,
        organizationId
    );

    if (columns.length === 0) {
        throw new Error(
            "Dataset does not have any columns"
        );
    }

    return validateAndTransformRows(
        rows,
        columns
    );
}

function canonicalRowKey(row) {
    const keys = Object.keys(row || {}).sort();
    const sorted = {};
    for (const key of keys) {
        sorted[key] = row[key];
    }
    return JSON.stringify(sorted);
}

async function analyzeDuplicates(datasetId, transformedRows) {
    if (!transformedRows.length) {
        return { uniqueRows: [], duplicateCount: 0, intraFileDuplicates: 0, existingDuplicates: 0 };
    }
    const existingResult = await pool.query(
        "SELECT data FROM dataset_records WHERE dataset_id = $1",
        [datasetId]
    );
    const existingKeys = new Set(existingResult.rows.map((r) => canonicalRowKey(r.data)));
    const seenKeys = new Set();
    const uniqueRows = [];
    let existingDuplicates = 0;
    let intraFileDuplicates = 0;

    for (const row of transformedRows) {
        const key = canonicalRowKey(row);
        if (existingKeys.has(key)) {
            existingDuplicates++;
            continue;
        }
        if (seenKeys.has(key)) {
            intraFileDuplicates++;
            continue;
        }
        seenKeys.add(key);
        uniqueRows.push(row);
    }

    return {
        uniqueRows,
        duplicateCount: existingDuplicates + intraFileDuplicates,
        existingDuplicates,
        intraFileDuplicates
    };
}

async function insertRecords(
    datasetId,
    transformedRows,
    options = {}
) {
    const { skipDuplicates = false, returnDetails = false } = options;
    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        // Serialize imports per dataset so concurrent uploads cannot reuse row numbers.
        await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [datasetId]);

        let rowsToInsert = transformedRows;
        let skippedDuplicates = 0;

        if (skipDuplicates) {
            const existingDataResult = await client.query(
                "SELECT data FROM dataset_records WHERE dataset_id = $1",
                [datasetId]
            );
            const seenKeys = new Set(existingDataResult.rows.map((r) => canonicalRowKey(r.data)));
            rowsToInsert = [];
            for (const row of transformedRows) {
                const key = canonicalRowKey(row);
                if (seenKeys.has(key)) {
                    skippedDuplicates++;
                    continue;
                }
                seenKeys.add(key);
                rowsToInsert.push(row);
            }
        }

        const existingRecordsResult = await client.query(
            `SELECT COALESCE(MAX(row_number), 0) AS max_row_number
             FROM dataset_records
             WHERE dataset_id = $1`,
            [datasetId]
        );

        let nextRowNumber =
            Number(existingRecordsResult.rows[0].max_row_number) + 1;

        const insertedRecords = [];

        for (const row of rowsToInsert) {
            const result = await client.query(
                `INSERT INTO dataset_records
                (dataset_id, data, row_number)
                VALUES ($1, $2::jsonb, $3)
                RETURNING id, dataset_id, data, row_number, created_at`,
                [
                    datasetId,
                    JSON.stringify(row),
                    nextRowNumber
                ]
            );

            insertedRecords.push(result.rows[0]);

            nextRowNumber++;
        }

        if (insertedRecords.length > 0) {
            await client.query("UPDATE datasets SET status = 'ready' WHERE id = $1", [datasetId]);
        }
        await client.query("COMMIT");

        if (returnDetails) {
            return { insertedRecords, skippedDuplicates };
        }
        return insertedRecords;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

function parseJson(jsonText) {
    const cleanText = String(jsonText || "").replace(/^\uFEFF/, "").trim();
    const data = JSON.parse(cleanText);

    if (!Array.isArray(data)) {
        throw new Error("JSON data must be an array of objects");
    }

    if (data.length === 0) {
        throw new Error("JSON data cannot be empty");
    }

    for (const row of data) {
        if (typeof row !== "object" || row === null || Array.isArray(row)) {
            throw new Error("Each JSON item must be an object");
        }
    }

    return data;
}

module.exports = {
    parseCsv,
    parseJson,
    getOwnedDataset,
    getDatasetColumns,
    convertValue,
    validateAndTransformRows,
    validateCsvForDataset,
    analyzeDuplicates,
    canonicalRowKey,
    insertRecords
};