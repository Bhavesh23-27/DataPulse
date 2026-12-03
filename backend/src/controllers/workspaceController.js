const pool = require("../db");

async function logActivity(req, action, entityType, entityId, details = {}) {
    try {
        await pool.query(
            `INSERT INTO audit_logs (organization_id, user_id, action, entity_type, entity_id, details)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [req.user.organizationId, req.user.userId, action, entityType, entityId || null, JSON.stringify(details)]
        );
    } catch (error) {
        // Audit logging must not turn a successful user action into a failed request.
        console.error("Audit log write failed:", error.message);
    }
}

async function listSources(req, res) {
    try {
        const result = await pool.query(
            `SELECT id, name, source_type, endpoint, description, status, created_at, updated_at
             FROM data_sources WHERE organization_id = $1 ORDER BY created_at DESC`,
            [req.user.organizationId]
        );
        res.json(result.rows);
    } catch (error) {
        console.error("List data sources failed:", error.message);
        res.status(500).json({ error: "Unable to load data sources. Apply database migration 002." });
    }
}

async function createSource(req, res) {
    try {
        const { name, source_type, endpoint, description } = req.body;
        const allowed = ["postgresql", "mysql", "rest_api", "csv", "json", "other"];
        if (!name?.trim() || !allowed.includes(source_type)) {
            return res.status(400).json({ error: "A source name and valid source_type are required." });
        }
        if (endpoint && !/^https?:\/\//i.test(endpoint) && source_type === "rest_api") {
            return res.status(400).json({ error: "REST API endpoints must use http:// or https://." });
        }
        const result = await pool.query(
            `INSERT INTO data_sources (organization_id, created_by, name, source_type, endpoint, description)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, name, source_type, endpoint, description, status, created_at`,
            [req.user.organizationId, req.user.userId, name.trim(), source_type, endpoint || null, description || null]
        );
        await logActivity(req, "created", "data_source", result.rows[0].id, { name: name.trim() });
        res.status(201).json({ source: result.rows[0] });
    } catch (error) {
        console.error("Create data source failed:", error.message);
        res.status(500).json({ error: "Unable to create data source." });
    }
}

async function deleteSource(req, res) {
    try {
        const result = await pool.query(
            "DELETE FROM data_sources WHERE id = $1 AND organization_id = $2 RETURNING id, name",
            [req.params.id, req.user.organizationId]
        );
        if (!result.rowCount) return res.status(404).json({ error: "Data source not found." });
        await logActivity(req, "deleted", "data_source", result.rows[0].id, { name: result.rows[0].name });
        res.json({ message: "Data source deleted." });
    } catch (error) {
        console.error("Delete data source failed:", error.message);
        res.status(500).json({ error: "Unable to delete data source." });
    }
}

async function listAlerts(req, res) {
    try {
        const result = await pool.query(
            `SELECT a.id, a.name, a.metric, a.operator, a.threshold, a.enabled, a.dataset_id,
                    a.created_at, d.name AS dataset_name,
                    COALESCE(events.trigger_count, 0)::int AS trigger_count,
                    events.last_triggered_at
             FROM alerts a
             LEFT JOIN datasets d ON d.id = a.dataset_id
             LEFT JOIN LATERAL (
                 SELECT COUNT(*) AS trigger_count, MAX(created_at) AS last_triggered_at
                 FROM alert_events WHERE alert_id = a.id
             ) events ON TRUE
             WHERE a.organization_id = $1 ORDER BY a.created_at DESC`,
            [req.user.organizationId]
        );
        res.json(result.rows);
    } catch (error) {
        console.error("List alerts failed:", error.message);
        res.status(500).json({ error: "Unable to load alerts. Apply database migration 002." });
    }
}

async function listAlertEvents(req, res) {
    try {
        const owned = await pool.query(
            "SELECT id FROM alerts WHERE id = $1 AND organization_id = $2",
            [req.params.id, req.user.organizationId]
        );
        if (!owned.rowCount) return res.status(404).json({ error: "Alert not found." });
        const result = await pool.query(
            `SELECT id, dataset_id, matched_count, observed_value, details, created_at
             FROM alert_events WHERE alert_id = $1 AND organization_id = $2
             ORDER BY created_at DESC LIMIT 100`,
            [req.params.id, req.user.organizationId]
        );
        return res.json(result.rows);
    } catch (error) {
        console.error("List alert events failed:", error.message);
        return res.status(500).json({ error: "Unable to load alert history." });
    }
}

async function createAlert(req, res) {
    try {
        const { name, metric, operator, threshold, dataset_id } = req.body;
        if (!name?.trim() || !metric?.trim() || ![">", ">=", "<", "<=", "="].includes(operator) || threshold === "" || !Number.isFinite(Number(threshold))) {
            return res.status(400).json({ error: "Provide a name, metric, valid operator and numeric threshold." });
        }
        if (dataset_id) {
            const owned = await pool.query("SELECT id FROM datasets WHERE id = $1 AND organization_id = $2", [dataset_id, req.user.organizationId]);
            if (!owned.rowCount) return res.status(404).json({ error: "Dataset not found in your workspace." });
            const metricColumn = await pool.query(
                "SELECT data_type FROM dataset_columns WHERE dataset_id = $1 AND name = $2",
                [dataset_id, metric.trim()]
            );
            if (!metricColumn.rowCount) return res.status(400).json({ error: "Metric must match a column in the selected dataset." });
            if (metricColumn.rows[0].data_type !== "number") return res.status(400).json({ error: "Alert metrics must use a number column." });
        }
        const result = await pool.query(
            `INSERT INTO alerts (organization_id, created_by, dataset_id, name, metric, operator, threshold)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING id, name, metric, operator, threshold, enabled, dataset_id, created_at`,
            [req.user.organizationId, req.user.userId, dataset_id || null, name.trim(), metric.trim(), operator, Number(threshold)]
        );
        await logActivity(req, "created", "alert", result.rows[0].id, { name: name.trim() });
        res.status(201).json({ alert: result.rows[0] });
    } catch (error) {
        console.error("Create alert failed:", error.message);
        res.status(500).json({ error: "Unable to create alert." });
    }
}

async function updateAlert(req, res) {
    try {
        const enabled = req.body.enabled;
        if (typeof enabled !== "boolean") return res.status(400).json({ error: "enabled must be true or false." });
        const result = await pool.query(
            `UPDATE alerts SET enabled = $1, updated_at = CURRENT_TIMESTAMP
             WHERE id = $2 AND organization_id = $3 RETURNING id, name, enabled`,
            [enabled, req.params.id, req.user.organizationId]
        );
        if (!result.rowCount) return res.status(404).json({ error: "Alert not found." });
        await logActivity(req, enabled ? "enabled" : "disabled", "alert", req.params.id);
        res.json({ alert: result.rows[0] });
    } catch (error) {
        console.error("Update alert failed:", error.message);
        res.status(500).json({ error: "Unable to update alert." });
    }
}

async function deleteAlert(req, res) {
    try {
        const result = await pool.query("DELETE FROM alerts WHERE id = $1 AND organization_id = $2 RETURNING id, name", [req.params.id, req.user.organizationId]);
        if (!result.rowCount) return res.status(404).json({ error: "Alert not found." });
        await logActivity(req, "deleted", "alert", result.rows[0].id, { name: result.rows[0].name });
        res.json({ message: "Alert deleted." });
    } catch (error) {
        console.error("Delete alert failed:", error.message);
        res.status(500).json({ error: "Unable to delete alert." });
    }
}

async function listReports(req, res) {
    try {
        const result = await pool.query(
            `SELECT r.id, r.name, r.format, r.frequency, r.dataset_id, r.last_generated_at, r.created_at,
                    d.name AS dataset_name
             FROM scheduled_reports r LEFT JOIN datasets d ON d.id = r.dataset_id
             WHERE r.organization_id = $1 ORDER BY r.created_at DESC`,
            [req.user.organizationId]
        );
        res.json(result.rows);
    } catch (error) {
        console.error("List reports failed:", error.message);
        res.status(500).json({ error: "Unable to load reports. Apply database migration 002." });
    }
}

async function createReport(req, res) {
    try {
        const { name, dataset_id, format = "json", frequency = "manual" } = req.body;
        if (!name?.trim() || !["json", "csv"].includes(format) || !["manual", "daily", "weekly", "monthly"].includes(frequency)) {
            return res.status(400).json({ error: "Provide a report name, format (json/csv), and frequency (manual/daily/weekly/monthly)." });
        }
        if (dataset_id) {
            const owned = await pool.query("SELECT id FROM datasets WHERE id = $1 AND organization_id = $2", [dataset_id, req.user.organizationId]);
            if (!owned.rowCount) return res.status(404).json({ error: "Dataset not found in your workspace." });
        }
        const result = await pool.query(
            `INSERT INTO scheduled_reports (organization_id, created_by, dataset_id, name, format, frequency)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, name, format, frequency, dataset_id, created_at`,
            [req.user.organizationId, req.user.userId, dataset_id || null, name.trim(), format, frequency]
        );
        await logActivity(req, "created", "report", result.rows[0].id, { name: name.trim() });
        res.status(201).json({ report: result.rows[0] });
    } catch (error) {
        console.error("Create report failed:", error.message);
        res.status(500).json({ error: "Unable to create report." });
    }
}

async function generateReport(req, res) {
    try {
        const reportResult = await pool.query(
            "SELECT * FROM scheduled_reports WHERE id = $1 AND organization_id = $2",
            [req.params.id, req.user.organizationId]
        );
        if (!reportResult.rowCount) return res.status(404).json({ error: "Report not found." });
        const report = reportResult.rows[0];
        if (!report.dataset_id) return res.status(400).json({ error: "Choose a dataset for this report before generating it." });
        const dataResult = await pool.query(
            `SELECT d.name AS dataset_name, r.row_number, r.data
             FROM datasets d JOIN dataset_records r ON r.dataset_id = d.id
             WHERE d.id = $1 AND d.organization_id = $2 ORDER BY r.row_number`,
            [report.dataset_id, req.user.organizationId]
        );
        if (!dataResult.rowCount) {
            const exists = await pool.query("SELECT id FROM datasets WHERE id = $1 AND organization_id = $2", [report.dataset_id, req.user.organizationId]);
            if (!exists.rowCount) return res.status(404).json({ error: "Dataset not found." });
        }
        await pool.query("UPDATE scheduled_reports SET last_generated_at = CURRENT_TIMESTAMP WHERE id = $1", [report.id]);
        await logActivity(req, "generated", "report", report.id, { format: report.format });
        if (report.format === "csv") {
            const rows = dataResult.rows.map(row => row.data || {});
            const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
            const escape = value => {
                const raw = value == null ? "" : String(value);
                return /[",\n\r]/.test(raw) ? '"' + raw.replace(/"/g, '""') + '"' : raw;
            };
            const csv = [columns.map(escape).join(","), ...rows.map(row => columns.map(column => escape(row[column])).join(","))].join("\r\n");
            res.setHeader("Content-Type", "text/csv; charset=utf-8");
            res.setHeader("Content-Disposition", 'attachment; filename="datapulse-report-' + report.id + '.csv"');
            return res.send(csv);
        }
        res.json({ report: { id: report.id, name: report.name, generated_at: new Date().toISOString() }, dataset: dataResult.rows[0]?.dataset_name || "", rows: dataResult.rows.map(row => ({ row_number: row.row_number, ...row.data })) });
    } catch (error) {
        console.error("Generate report failed:", error.message);
        res.status(500).json({ error: "Unable to generate report." });
    }
}

async function deleteReport(req, res) {
    try {
        const result = await pool.query("DELETE FROM scheduled_reports WHERE id = $1 AND organization_id = $2 RETURNING id, name", [req.params.id, req.user.organizationId]);
        if (!result.rowCount) return res.status(404).json({ error: "Report not found." });
        await logActivity(req, "deleted", "report", result.rows[0].id, { name: result.rows[0].name });
        res.json({ message: "Report deleted." });
    } catch (error) {
        console.error("Delete report failed:", error.message);
        res.status(500).json({ error: "Unable to delete report." });
    }
}

async function listAuditLogs(req, res) {
    try {
        const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 200);
        const result = await pool.query(
            `SELECT a.id, a.action, a.entity_type, a.entity_id, a.details, a.created_at, u.name AS user_name, u.email
             FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
             WHERE a.organization_id = $1 ORDER BY a.created_at DESC LIMIT $2`,
            [req.user.organizationId, limit]
        );
        res.json(result.rows);
    } catch (error) {
        console.error("List audit logs failed:", error.message);
        res.status(500).json({ error: "Unable to load audit history. Apply database migration 002." });
    }
}

async function listUsers(req, res) {
    try {
        const result = await pool.query(
            "SELECT id, name, email, role, created_at FROM users WHERE organization_id = $1 ORDER BY created_at DESC",
            [req.user.organizationId]
        );
        res.json(result.rows);
    } catch (error) {
        console.error("List users failed:", error.message);
        res.status(500).json({ error: "Unable to load workspace users." });
    }
}

module.exports = {
    listSources, createSource, deleteSource,
    listAlerts, listAlertEvents, createAlert, updateAlert, deleteAlert,
    listReports, createReport, generateReport, deleteReport,
    listAuditLogs, listUsers
};
