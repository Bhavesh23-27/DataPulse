const pool = require("../db");

async function createDataset(req, res) {
    try {
        const { name, description, source_type } = req.body;
        const organizationId = req.user.organizationId;
        const createdBy = req.user.userId;

        const trimmedName = typeof name === "string" ? name.trim() : "";
        if (!trimmedName || trimmedName.length > 150 || !["csv", "json", "api"].includes(source_type)) {
            return res.status(400).json({
                error: "A dataset name (up to 150 characters) and valid source_type (csv, json or api) are required"
            });
        }

        const result = await pool.query(
            `INSERT INTO datasets
            (organization_id, created_by, name, description, source_type, status)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id, organization_id, created_by, name,
                      description, source_type, status, created_at`,
            [
                organizationId,
                createdBy,
                trimmedName,
                description ? String(description).trim() : null,
                source_type,
                "pending"
            ]
        );

        res.status(201).json({
            message: "Dataset created successfully",
            dataset: result.rows[0]
        });
    } catch (error) {
        console.error("Failed to create dataset:", error.message);

        res.status(500).json({
            error: "Failed to create dataset"
        });
    }
}

async function getDatasets(req, res) {
    try {
        const organizationId = req.user.organizationId;

        const result = await pool.query(
            `SELECT id, organization_id, created_by, name,
                    description, source_type, status, created_at
             FROM datasets
             WHERE organization_id = $1
             ORDER BY id`,
            [organizationId]
        );

        res.json(result.rows);
    } catch (error) {
        console.error("Failed to fetch datasets:", error.message);

        res.status(500).json({
            error: "Failed to fetch datasets"
        });
    }
}

async function getDatasetById(req, res) {
    try {
        const datasetId = req.params.id;
        const organizationId = req.user.organizationId;

        const result = await pool.query(
            `SELECT id, organization_id, created_by, name,
                    description, source_type, status, created_at
             FROM datasets
             WHERE id = $1
               AND organization_id = $2`,
            [datasetId, organizationId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Dataset not found"
            });
        }

        res.json({
            dataset: result.rows[0]
        });
    } catch (error) {
        console.error("Failed to fetch dataset:", error.message);

        res.status(500).json({
            error: "Failed to fetch dataset"
        });
    }
}

async function getDatasetRecords(req, res) {
    try {
        const datasetId = req.params.id;
        const organizationId = req.user.organizationId;

        const datasetResult = await pool.query(
            `SELECT id, name, description, source_type, status, created_at
             FROM datasets
             WHERE id = $1
               AND organization_id = $2`,
            [datasetId, organizationId]
        );

        if (datasetResult.rows.length === 0) {
            return res.status(404).json({
                error: "Dataset not found"
            });
        }

        const recordsResult = await pool.query(
            `SELECT id, row_number, data
             FROM dataset_records
             WHERE dataset_id = $1
             ORDER BY row_number`,
            [datasetId]
        );

        res.status(200).json({
            dataset: datasetResult.rows[0],
            records: recordsResult.rows,
            total_records: recordsResult.rows.length
        });
    } catch (error) {
        console.error(
            "Failed to fetch dataset records:",
            error.message
        );

        res.status(500).json({
            error: "Failed to fetch dataset records"
        });
    }
}

async function updateDataset(req, res) {
    try {
        const datasetId = req.params.id;
        const organizationId = req.user.organizationId;

        const { name, description, source_type, status } = req.body;
        const trimmedName = typeof name === "string" ? name.trim() : "";
        if (!trimmedName || trimmedName.length > 150 ||
            !["csv", "json", "api"].includes(source_type) ||
            !["pending", "processing", "ready", "failed"].includes(status)) {
            return res.status(400).json({
                error: "Valid name, source_type and status are required"
            });
        }

        const result = await pool.query(
            `UPDATE datasets
             SET name = $1,
                 description = $2,
                 source_type = $3,
                 status = $4
             WHERE id = $5
               AND organization_id = $6
             RETURNING id, organization_id, created_by, name,
                       description, source_type, status, created_at`,
            [
                trimmedName,
                description ? String(description).trim() : null,
                source_type,
                status,
                datasetId,
                organizationId
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Dataset not found"
            });
        }

        res.json({
            message: "Dataset updated successfully",
            dataset: result.rows[0]
        });
    } catch (error) {
        console.error("Failed to update dataset:", error.message);

        res.status(500).json({
            error: "Failed to update dataset"
        });
    }
}

async function deleteDataset(req, res) {
    try {
        const datasetId = req.params.id;
        const organizationId = req.user.organizationId;

        const result = await pool.query(
            `DELETE FROM datasets
             WHERE id = $1
               AND organization_id = $2
             RETURNING id, name`,
            [datasetId, organizationId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Dataset not found"
            });
        }

        res.json({
            message: "Dataset deleted successfully",
            dataset: result.rows[0]
        });
    } catch (error) {
        console.error("Failed to delete dataset:", error.message);

        res.status(500).json({
            error: "Failed to delete dataset"
        });
    }
}

module.exports = {
    createDataset,
    getDatasets,
    getDatasetById,
    getDatasetRecords,
    updateDataset,
    deleteDataset
};