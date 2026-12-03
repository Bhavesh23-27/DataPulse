const pool = require("../db");

function auditAction(action, entityType) {
    return (req, res, next) => {
        res.on("finish", () => {
            if (res.statusCode < 200 || res.statusCode >= 300 || !req.user) return;
            pool.query(
                `INSERT INTO audit_logs (organization_id, user_id, action, entity_type, entity_id, details)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [
                    req.user.organizationId,
                    req.user.userId,
                    action,
                    entityType,
                    req.params.recordId || req.params.columnId || req.params.id || null,
                    JSON.stringify({ method: req.method, path: req.baseUrl + req.path, status: res.statusCode })
                ]
            ).catch((error) => console.error("Audit event could not be stored:", error.message));
        });
        next();
    };
}

module.exports = { auditAction };
