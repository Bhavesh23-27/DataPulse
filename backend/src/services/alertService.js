const pool = require("../db");

function matches(value, operator, threshold) {
    const number = Number(value);
    if (value === null || value === undefined || value === "" || !Number.isFinite(number)) return false;
    switch (operator) {
        case ">": return number > Number(threshold);
        case ">=": return number >= Number(threshold);
        case "<": return number < Number(threshold);
        case "<=": return number <= Number(threshold);
        case "=": return number === Number(threshold);
        default: return false;
    }
}

async function evaluateDatasetAlerts(organizationId, datasetId, records) {
    if (!Array.isArray(records) || records.length === 0) return [];
    try {
        const result = await pool.query(
            `SELECT id, name, metric, operator, threshold
             FROM alerts
             WHERE organization_id = $1 AND enabled = TRUE
               AND (dataset_id = $2 OR dataset_id IS NULL)`,
            [organizationId, datasetId]
        );
        const triggered = [];
        for (const alert of result.rows) {
            const matchesForAlert = records.filter((record) =>
                matches(record.data?.[alert.metric], alert.operator, alert.threshold)
            );
            if (matchesForAlert.length === 0) continue;
            const lastMatch = matchesForAlert[matchesForAlert.length - 1];
            await pool.query(
                `INSERT INTO alert_events
                 (organization_id, alert_id, dataset_id, matched_count, observed_value, details)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [
                    organizationId,
                    alert.id,
                    datasetId,
                    matchesForAlert.length,
                    Number(lastMatch.data[alert.metric]),
                    JSON.stringify({ row_numbers: matchesForAlert.slice(0, 100).map((record) => record.row_number) })
                ]
            );
            triggered.push({ alert_id: alert.id, name: alert.name, matched_count: matchesForAlert.length });
        }
        return triggered;
    } catch (error) {
        // An alert evaluation failure must never roll back an otherwise successful import.
        console.error("Alert evaluation failed:", error.message);
        return [];
    }
}

module.exports = { evaluateDatasetAlerts, matches };
