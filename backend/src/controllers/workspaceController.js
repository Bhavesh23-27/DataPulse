const pool = require("../db");
const { computeSummary } = require("../services/analyticsService");
const { matches } = require("../services/alertService");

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

function isBlockedMetadataHost(urlString) {
    try {
        const parsed = new URL(urlString);
        const host = parsed.hostname.toLowerCase();
        return (
            host === "169.254.169.254" ||
            host === "metadata.google.internal" ||
            host.startsWith("169.254.")
        );
    } catch {
        return true;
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

async function updateSource(req, res) {
    try {
        const { status, endpoint, description, name } = req.body;
        const allowedStatuses = ["connected", "disconnected", "error"];
        if (status !== undefined && !allowedStatuses.includes(status)) {
            return res.status(400).json({ error: "Status must be connected, disconnected, or error." });
        }
        const existing = await pool.query(
            "SELECT * FROM data_sources WHERE id = $1 AND organization_id = $2",
            [req.params.id, req.user.organizationId]
        );
        if (!existing.rowCount) return res.status(404).json({ error: "Data source not found." });

        const current = existing.rows[0];
        const nextName = name !== undefined ? String(name).trim() : current.name;
        if (!nextName) return res.status(400).json({ error: "Source name cannot be empty." });

        const result = await pool.query(
            `UPDATE data_sources
             SET name = $1,
                 endpoint = $2,
                 description = $3,
                 status = $4,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $5 AND organization_id = $6
             RETURNING id, name, source_type, endpoint, description, status, created_at, updated_at`,
            [
                nextName,
                endpoint !== undefined ? (endpoint ? String(endpoint).trim() : null) : current.endpoint,
                description !== undefined ? (description ? String(description).trim() : null) : current.description,
                status !== undefined ? status : current.status,
                req.params.id,
                req.user.organizationId
            ]
        );
        await logActivity(req, "updated", "data_source", result.rows[0].id, { status: result.rows[0].status });
        return res.json({ source: result.rows[0] });
    } catch (error) {
        console.error("Update data source failed:", error.message);
        return res.status(500).json({ error: "Unable to update data source." });
    }
}

async function testSource(req, res) {
    try {
        const existing = await pool.query(
            "SELECT * FROM data_sources WHERE id = $1 AND organization_id = $2",
            [req.params.id, req.user.organizationId]
        );
        if (!existing.rowCount) return res.status(404).json({ error: "Data source not found." });
        const source = existing.rows[0];

        if (source.source_type !== "rest_api") {
            return res.json({
                tested: false,
                metadata_only: true,
                status: source.status,
                message: `Connection metadata saved for ${source.source_type.replace("_", " ")}. Direct server-side connector execution is not enabled for this source type yet.`,
                source
            });
        }

        if (!source.endpoint || !/^https?:\/\//i.test(source.endpoint) || isBlockedMetadataHost(source.endpoint)) {
            const updated = await pool.query(
                `UPDATE data_sources SET status = 'error', updated_at = CURRENT_TIMESTAMP
                 WHERE id = $1 AND organization_id = $2
                 RETURNING id, name, source_type, endpoint, description, status, created_at, updated_at`,
                [source.id, req.user.organizationId]
            );
            return res.status(400).json({
                tested: true,
                reachable: false,
                error: "A valid public http:// or https:// endpoint is required to test a REST API source.",
                source: updated.rows[0]
            });
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const startedAt = Date.now();
        let reachable = false;
        let httpStatus = null;
        let detailMessage = "";

        try {
            const response = await fetch(source.endpoint, {
                method: "GET",
                signal: controller.signal,
                headers: { Accept: "application/json, text/plain, */*" }
            });
            httpStatus = response.status;
            reachable = response.ok;
            detailMessage = reachable
                ? `Endpoint responded with HTTP ${response.status} in ${Date.now() - startedAt} ms.`
                : `Endpoint returned HTTP ${response.status}.`;
        } catch (fetchErr) {
            detailMessage = fetchErr.name === "AbortError"
                ? "Connection timed out after 5 seconds."
                : `Connection failed: ${fetchErr.message}`;
        } finally {
            clearTimeout(timeout);
        }

        const nextStatus = reachable ? "connected" : "error";
        const updated = await pool.query(
            `UPDATE data_sources SET status = $1, updated_at = CURRENT_TIMESTAMP
             WHERE id = $2 AND organization_id = $3
             RETURNING id, name, source_type, endpoint, description, status, created_at, updated_at`,
            [nextStatus, source.id, req.user.organizationId]
        );
        await logActivity(req, "tested", "data_source", source.id, { reachable, http_status: httpStatus, status: nextStatus });

        return res.json({
            tested: true,
            reachable,
            http_status: httpStatus,
            status: nextStatus,
            message: detailMessage,
            source: updated.rows[0]
        });
    } catch (error) {
        console.error("Test data source failed:", error.message);
        return res.status(500).json({ error: "Unable to test data source." });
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

async function evaluateAlert(req, res) {
    try {
        const alertResult = await pool.query(
            "SELECT * FROM alerts WHERE id = $1 AND organization_id = $2",
            [req.params.id, req.user.organizationId]
        );
        if (!alertResult.rowCount) return res.status(404).json({ error: "Alert not found." });
        const alert = alertResult.rows[0];

        const datasetsResult = alert.dataset_id
            ? await pool.query(
                "SELECT id, name FROM datasets WHERE id = $1 AND organization_id = $2",
                [alert.dataset_id, req.user.organizationId]
            )
            : await pool.query(
                "SELECT id, name FROM datasets WHERE organization_id = $1 ORDER BY id",
                [req.user.organizationId]
            );

        let totalMatches = 0;
        const triggeredEvents = [];

        for (const ds of datasetsResult.rows) {
            const recordsResult = await pool.query(
                "SELECT row_number, data FROM dataset_records WHERE dataset_id = $1 ORDER BY row_number",
                [ds.id]
            );
            const matchedRows = recordsResult.rows.filter((record) =>
                matches(record.data?.[alert.metric], alert.operator, alert.threshold)
            );
            if (matchedRows.length === 0) continue;

            totalMatches += matchedRows.length;
            const lastMatch = matchedRows[matchedRows.length - 1];
            const inserted = await pool.query(
                `INSERT INTO alert_events
                 (organization_id, alert_id, dataset_id, matched_count, observed_value, details)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 RETURNING id, dataset_id, matched_count, observed_value, details, created_at`,
                [
                    req.user.organizationId,
                    alert.id,
                    ds.id,
                    matchedRows.length,
                    Number(lastMatch.data[alert.metric]),
                    JSON.stringify({
                        source: "manual_evaluation",
                        dataset_name: ds.name,
                        row_numbers: matchedRows.slice(0, 100).map((r) => r.row_number)
                    })
                ]
            );
            triggeredEvents.push({ ...inserted.rows[0], dataset_name: ds.name });
        }

        await logActivity(req, "evaluated", "alert", alert.id, {
            evaluated_datasets: datasetsResult.rows.length,
            matched_count: totalMatches
        });

        return res.json({
            alert_id: alert.id,
            evaluated_datasets: datasetsResult.rows.length,
            matched_count: totalMatches,
            triggered: triggeredEvents.length > 0,
            events: triggeredEvents,
            message:
                totalMatches > 0
                    ? `Alert matched ${totalMatches} record(s) across ${triggeredEvents.length} dataset(s).`
                    : `No records currently match ${alert.metric} ${alert.operator} ${alert.threshold}.`
        });
    } catch (error) {
        console.error("Evaluate alert failed:", error.message);
        return res.status(500).json({ error: "Unable to evaluate alert rule." });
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

async function buildReportPayload(report, organizationId) {
    const datasetResult = await pool.query(
        "SELECT id, name, description, source_type, status FROM datasets WHERE id = $1 AND organization_id = $2",
        [report.dataset_id, organizationId]
    );
    if (!datasetResult.rowCount) {
        return null;
    }
    const dataset = datasetResult.rows[0];
    const columnsResult = await pool.query(
        "SELECT name, data_type, position, nullable FROM dataset_columns WHERE dataset_id = $1 ORDER BY position",
        [dataset.id]
    );
    const dataResult = await pool.query(
        "SELECT row_number, data FROM dataset_records WHERE dataset_id = $1 ORDER BY row_number",
        [dataset.id]
    );
    const summary = computeSummary(dataset.id, dataset.name, columnsResult.rows, dataResult.rows);
    return {
        dataset,
        columns: columnsResult.rows,
        summary,
        rows: dataResult.rows
    };
}

async function previewReport(req, res) {
    try {
        const reportResult = await pool.query(
            "SELECT * FROM scheduled_reports WHERE id = $1 AND organization_id = $2",
            [req.params.id, req.user.organizationId]
        );
        if (!reportResult.rowCount) return res.status(404).json({ error: "Report not found." });
        const report = reportResult.rows[0];
        if (!report.dataset_id) return res.status(400).json({ error: "Choose a dataset for this report before previewing it." });

        const payload = await buildReportPayload(report, req.user.organizationId);
        if (!payload) return res.status(404).json({ error: "Dataset not found." });

        return res.json({
            report: {
                id: report.id,
                name: report.name,
                format: report.format,
                frequency: report.frequency,
                last_generated_at: report.last_generated_at
            },
            dataset: payload.dataset.name,
            columns: payload.columns,
            summary: payload.summary,
            total_rows: payload.rows.length,
            rows: payload.rows.slice(0, 50).map((row) => ({ row_number: row.row_number, ...row.data }))
        });
    } catch (error) {
        console.error("Preview report failed:", error.message);
        return res.status(500).json({ error: "Unable to preview report." });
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

        const payload = await buildReportPayload(report, req.user.organizationId);
        if (!payload) return res.status(404).json({ error: "Dataset not found." });

        await pool.query("UPDATE scheduled_reports SET last_generated_at = CURRENT_TIMESTAMP WHERE id = $1", [report.id]);
        await logActivity(req, "generated", "report", report.id, { format: report.format, rows: payload.rows.length });
        if (report.format === "csv") {
            const rows = payload.rows.map(row => row.data || {});
            const columns = payload.columns.length
                ? payload.columns.map(c => c.name)
                : [...new Set(rows.flatMap(row => Object.keys(row)))];
            const escape = value => {
                const raw = value == null ? "" : String(value);
                return /[",\n\r]/.test(raw) ? '"' + raw.replace(/"/g, '""') + '"' : raw;
            };
            const csv = [columns.map(escape).join(","), ...rows.map(row => columns.map(column => escape(row[column])).join(","))].join("\r\n");
            res.setHeader("Content-Type", "text/csv; charset=utf-8");
            res.setHeader("Content-Disposition", 'attachment; filename="datapulse-report-' + report.id + '.csv"');
            return res.send(csv);
        }
        res.json({
            report: { id: report.id, name: report.name, generated_at: new Date().toISOString() },
            dataset: payload.dataset.name,
            summary: payload.summary,
            rows: payload.rows.map(row => ({ row_number: row.row_number, ...row.data }))
        });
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
    listSources, createSource, updateSource, testSource, deleteSource,
    listAlerts, listAlertEvents, createAlert, updateAlert, evaluateAlert, deleteAlert,
    listReports, createReport, previewReport, generateReport, deleteReport,
    listAuditLogs, listUsers
};
