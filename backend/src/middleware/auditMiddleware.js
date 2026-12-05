const pool = require("../db");

function auditAction(action, entityType) {
    return (req, res, next) => {
        res.on("finish", () => {
            if (res.statusCode < 200 || res.statusCode >= 300 || !req.user) return;
            const details = {
                method: req.method,
                path: req.baseUrl + req.path,
                status: res.statusCode,
                ...(req.auditDetails && typeof req.auditDetails === "object" ? req.auditDetails : {})
            };
            pool.query(
                `INSERT INTO audit_logs (organization_id, user_id, action, entity_type, entity_id, details)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [
                    req.user.organizationId,
                    req.user.userId,
                    action,
                    entityType,
                    req.auditEntityId || req.params.recordId || req.params.columnId || req.params.id || null,
                    JSON.stringify(details)
                ]
            ).catch((error) => console.error("Audit event could not be stored:", error.message));
        });
        next();
    };
}

module.exports = { auditAction };
