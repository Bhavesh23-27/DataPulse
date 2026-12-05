const express = require("express");
const { authenticateToken } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");
const {
    listSources, createSource, updateSource, testSource, deleteSource,
    listAlerts, listAlertEvents, createAlert, updateAlert, evaluateAlert, deleteAlert,
    listReports, createReport, previewReport, generateReport, deleteReport,
    listAuditLogs, listUsers
} = require("../controllers/workspaceController");

const router = express.Router();
router.use(authenticateToken);

router.get("/sources", listSources);
router.post("/sources", authorizeRoles("admin", "analyst"), createSource);
router.patch("/sources/:id", authorizeRoles("admin", "analyst"), updateSource);
router.post("/sources/:id/test", authorizeRoles("admin", "analyst"), testSource);
router.delete("/sources/:id", authorizeRoles("admin", "analyst"), deleteSource);

router.get("/alerts", listAlerts);
router.get("/alerts/:id/events", listAlertEvents);
router.post("/alerts", authorizeRoles("admin", "analyst"), createAlert);
router.patch("/alerts/:id", authorizeRoles("admin", "analyst"), updateAlert);
router.post("/alerts/:id/evaluate", authorizeRoles("admin", "analyst"), evaluateAlert);
router.delete("/alerts/:id", authorizeRoles("admin", "analyst"), deleteAlert);

router.get("/reports", listReports);
router.post("/reports", authorizeRoles("admin", "analyst"), createReport);
router.get("/reports/:id/preview", previewReport);
router.get("/reports/:id/generate", generateReport);
router.delete("/reports/:id", authorizeRoles("admin", "analyst"), deleteReport);

router.get("/audit-logs", authorizeRoles("admin", "analyst"), listAuditLogs);
router.get("/users", authorizeRoles("admin"), listUsers);

module.exports = router;
