const express = require("express");
const {
    askQuestion,
    getExecutiveReport,
    getInsights,
    getProfile
} = require("../controllers/aiController");
const { auditAction } = require("../middleware/auditMiddleware");
const { authenticateToken } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");

const router = express.Router();
router.use(authenticateToken);

router.get("/:id/profile", authorizeRoles("admin", "analyst", "viewer"), getProfile);
router.get("/:id/insights", authorizeRoles("admin", "analyst", "viewer"), getInsights);
router.get("/:id/ai-report", authorizeRoles("admin", "analyst", "viewer"), getExecutiveReport);
router.post(
    "/:id/ask",
    authorizeRoles("admin", "analyst", "viewer"),
    auditAction("asked_ai", "dataset"),
    askQuestion
);

module.exports = router;
