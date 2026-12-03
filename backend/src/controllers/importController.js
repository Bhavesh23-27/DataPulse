const {
    parseCsv,
    parseJson,
    validateAndTransformRows,
    getDatasetColumns,
    insertRecords
} = require("../services/csvImportService");
const { evaluateDatasetAlerts } = require("../services/alertService");

async function importData(req, res) {
    try {
        const datasetId = req.params.id;
        const organizationId = req.user.organizationId;

        if (!req.file) {
            return res.status(400).json({
                error: "CSV or JSON file is required"
            });
        }

        const fileName = req.file.originalname.toLowerCase();
        if (!fileName.endsWith(".csv") && !fileName.endsWith(".json")) {
            return res.status(400).json({ error: "Only CSV and JSON files are supported." });
        }
        const fileContent = req.file.buffer.toString("utf-8");

        let rows;

        if (fileName.endsWith(".csv")) {
            rows = parseCsv(fileContent);
        } else if (fileName.endsWith(".json")) {
            rows = parseJson(fileContent);
        } else {
            return res.status(400).json({
                error: "Only CSV and JSON files are supported"
            });
        }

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

        const insertedRecords = await insertRecords(
            datasetId,
            validationResult.transformedRows
        );
        const triggeredAlerts = await evaluateDatasetAlerts(
            organizationId,
            datasetId,
            insertedRecords
        );

        return res.status(201).json({
            message: "File imported successfully",
            imported_count: insertedRecords.length,
            triggered_alerts: triggeredAlerts,
            records: insertedRecords
        });
    } catch (error) {
        console.error("Data import failed:", error.message);

        const isInputError = error.name === "CsvError" || error instanceof SyntaxError || /JSON data|Each JSON item|Invalid record/i.test(error.message || "");
        return res.status(isInputError ? 400 : 500).json({
            error: error.message || "Unable to import file."
        });
    }
}

module.exports = {
    importData
};