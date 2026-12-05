const pool = require("../db");

function parsePositiveId(rawId) {
    if (typeof rawId === "number" && Number.isInteger(rawId) && rawId > 0) return String(rawId);
    if (typeof rawId === "string" && /^\d+$/.test(rawId) && Number(rawId) > 0) return rawId;
    return null;
}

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

        req.auditEntityId = result.rows[0].id;
        req.auditDetails = { name: trimmedName, source_type };

        res.status(201).json({
            message: "Dataset created successfully",
            dataset: {
                ...result.rows[0],
                record_count: 0,
                column_count: 0
            }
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
            `SELECT d.id, d.organization_id, d.created_by, d.name,
                    d.description, d.source_type, d.status, d.created_at,
                    COALESCE(r.record_count, 0)::int AS record_count,
                    COALESCE(c.column_count, 0)::int AS column_count
             FROM datasets d
             LEFT JOIN (
                 SELECT dataset_id, COUNT(*) AS record_count
                 FROM dataset_records
                 GROUP BY dataset_id
             ) r ON r.dataset_id = d.id
             LEFT JOIN (
                 SELECT dataset_id, COUNT(*) AS column_count
                 FROM dataset_columns
                 GROUP BY dataset_id
             ) c ON c.dataset_id = d.id
             WHERE d.organization_id = $1
             ORDER BY d.id`,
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
        const datasetId = parsePositiveId(req.params.id);
        if (!datasetId) {
            return res.status(400).json({ error: "Invalid dataset ID" });
        }
        const organizationId = req.user.organizationId;

        const result = await pool.query(
            `SELECT d.id, d.organization_id, d.created_by, d.name,
                    d.description, d.source_type, d.status, d.created_at,
                    (SELECT COUNT(*) FROM dataset_records WHERE dataset_id = d.id)::int AS record_count,
                    (SELECT COUNT(*) FROM dataset_columns WHERE dataset_id = d.id)::int AS column_count
             FROM datasets d
             WHERE d.id = $1
               AND d.organization_id = $2`,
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