const express = require("express");
const { getSummary, getDistribution, getTrend, getDashboard } = require("../controllers/analyticsController");
const { authenticateToken } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");

const router = express.Router();
router.use(authenticateToken);

router.get("/:id/summary", authorizeRoles("admin", "analyst", "viewer"), getSummary);
router.get("/:id/distribution/:columnName", authorizeRoles("admin", "analyst", "viewer"), getDistribution);
router.get("/:id/trend/:dateColumn/:valueColumn", authorizeRoles("admin", "analyst", "viewer"), getTrend);
router.get("/:id/dashboard", authorizeRoles("admin", "analyst", "viewer"), getDashboard);

module.exports = router;
