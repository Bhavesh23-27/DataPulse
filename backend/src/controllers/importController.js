const {
    parseCsv,
    parseJson,
    validateAndTransformRows,
    getOwnedDataset,
    getDatasetColumns,
    analyzeDuplicates,
    insertRecords
} = require("../services/csvImportService");
const { evaluateDatasetAlerts } = require("../services/alertService");

function parseUploadedRows(file) {
    const fileName = String(file.originalname || "").toLowerCase();
    if (!fileName.endsWith(".csv") && !fileName.endsWith(".json")) {
        const err = new Error("Only CSV and JSON files are supported.");
        err.status = 400;
        throw err;
    }
    const fileContent = file.buffer.toString("utf-8");
    if (fileName.endsWith(".csv")) {
        return parseCsv(fileContent);
    }
    return parseJson(fileContent);
}

async function previewImportData(req, res) {
    try {
        const datasetId = req.params.id;
        const organizationId = req.user.organizationId;

        if (!/^\d+$/.test(String(datasetId))) {
            return res.status(400).json({ error: "Invalid dataset ID" });
        }

        const dataset = await getOwnedDataset(datasetId, organizationId);
        if (!dataset) {
            return res.status(404).json({ error: "Dataset not found" });
        }

        if (!req.file) {
            return res.status(400).json({ error: "CSV or JSON file is required" });
        }

        const rows = parseUploadedRows(req.file);
        const columns = await getDatasetColumns(datasetId, organizationId);
        const fileHeaders = [...new Set(rows.flatMap((row) => Object.keys(row || {})))];
        const schemaNames = columns.map((c) => c.name);
        const unknownColumns = fileHeaders.filter((h) => !schemaNames.includes(h));
        const missingRequiredColumns = columns
            .filter((c) => !c.nullable && !fileHeaders.includes(c.name))
            .map((c) => c.name);
        const missingOptionalColumns = columns
            .filter((c) => c.nullable && !fileHeaders.includes(c.name))
            .map((c) => c.name);

        if (columns.length === 0) {
            return res.status(200).json({
                valid: false,
                has_schema: false,
                message: "This dataset does not have columns yet. Define columns before importing.",
                total_rows: rows.length,
                file_headers: fileHeaders,
                schema_columns: [],
                unknown_columns: fileHeaders,
                missing_required_columns: [],
                missing_optional_columns: [],
                valid_count: 0,
                error_count: rows.length,
                duplicate_count: 0,
                errors: [],
                preview_rows: rows.slice(0, 10)
            });
        }

        const validationResult = validateAndTransformRows(rows, columns);
        const duplicateSummary = await analyzeDuplicates(datasetId, validationResult.transformedRows);

        return res.status(200).json({
            valid: validationResult.errors.length === 0 && validationResult.transformedRows.length > 0,
            has_schema: true,
            total_rows: rows.length,
            file_headers: fileHeaders,
            schema_columns: columns,
            unknown_columns: unknownColumns,
            missing_required_columns: missingRequiredColumns,
            missing_optional_columns: missingOptionalColumns,
            valid_count: validationResult.transformedRows.length,
            error_count: validationResult.errors.length,
            duplicate_count: duplicateSummary.duplicateCount,
            existing_duplicates: duplicateSummary.existingDuplicates,
            intra_file_duplicates: duplicateSummary.intraFileDuplicates,
            errors: validationResult.errors.slice(0, 25),
            preview_rows: (validationResult.errors.length === 0 ? validationResult.transformedRows : rows).slice(0, 10)
        });
    } catch (error) {
        console.error("Import preview failed:", error.message);
        const isInputError =
            error.status === 400 ||
            error.name === "CsvError" ||
            error instanceof SyntaxError ||
            /JSON data|Each JSON item|Invalid record|Only CSV and JSON/i.test(error.message || "");
        return res.status(isInputError ? 400 : 500).json({
            error: error.message || "Unable to preview file."
        });
    }
}

async function importData(req, res) {
    try {
        const datasetId = req.params.id;
        const organizationId = req.user.organizationId;

        if (!/^\d+$/.test(String(datasetId))) {
            return res.status(400).json({ error: "Invalid dataset ID" });
        }

        const dataset = await getOwnedDataset(datasetId, organizationId);
        if (!dataset) {
            return res.status(404).json({ error: "Dataset not found" });
        }

        if (!req.file) {
            return res.status(400).json({
                error: "CSV or JSON file is required"
            });
        }

        const rows = parseUploadedRows(req.file);

        const columns = await getDatasetColumns(
            datasetId,
            organizationId
        );
        if (columns.length === 0) {
            return res.status(400).json({ error: "Create dataset columns before importing data." });
        }

        const validationResult = validateAndTransformRows(
            rows,
            columns
        );

        if (validationResult.errors.length > 0) {
            return res.status(400).json({
                error: "File validation failed",
                errors: validationResult.errors
            });
        }

        if (validationResult.transformedRows.length === 0) {
            return res.status(400).json({
                error: "File does not contain any data rows"
            });
        }

        const skipDuplicates =
            req.body?.skip_duplicates === "true" ||
            req.body?.skip_duplicates === true ||
            req.query?.skip_duplicates === "true";

        const { insertedRecords, skippedDuplicates } = await insertRecords(
            datasetId,
            validationResult.transformedRows,
            { skipDuplicates, returnDetails: true }
        );

        const triggeredAlerts = await evaluateDatasetAlerts(
            organizationId,
            datasetId,
            insertedRecords
        );

        req.auditDetails = {
            file_name: req.file.originalname,
            imported_count: insertedRecords.length,
            skipped_duplicates: skippedDuplicates
        };

        return res.status(201).json({
            message:
                skippedDuplicates > 0 && insertedRecords.length === 0
                    ? `All ${skippedDuplicates} rows matched existing records and were skipped.`
                    : "File imported successfully",
            imported_count: insertedRecords.length,
            skipped_duplicates: skippedDuplicates,
            triggered_alerts: triggeredAlerts,
            records: insertedRecords
        });
    } catch (error) {
        console.error("Data import failed:", error.message);

        const isInputError =
            error.status === 400 ||
            error.name === "CsvError" ||
            error instanceof SyntaxError ||
            /JSON data|Each JSON item|Invalid record|Only CSV and JSON/i.test(error.message || "");
        return res.status(isInputError ? 400 : 500).json({
            error: error.message || "Unable to import file."
        });
    }
}

module.exports = {
    importData,
    previewImportData
};