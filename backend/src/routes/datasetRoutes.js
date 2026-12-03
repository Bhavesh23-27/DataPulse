const express = require("express");

const {
    createDataset,
    getDatasets,
    getDatasetById,
    updateDataset,
    deleteDataset
} = require("../controllers/datasetController");

const { authenticateToken } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");
const { auditAction } = require("../middleware/auditMiddleware");

const router = express.Router();

router.use(authenticateToken);

router.post(
    "/",
    authorizeRoles("admin", "analyst"),
    auditAction("created", "dataset"),
    createDataset
);

router.get(
    "/",
    authorizeRoles("admin", "analyst", "viewer"),
    getDatasets
);

router.get(
    "/:id",
    authorizeRoles("admin", "analyst", "viewer"),
    getDatasetById
);

router.put(
    "/:id",
    authorizeRoles("admin", "analyst"),
    auditAction("updated", "dataset"),
    updateDataset
);

router.delete(
    "/:id",
    authorizeRoles("admin", "analyst"),
    auditAction("deleted", "dataset"),
    deleteDataset
);

module.exports = router;