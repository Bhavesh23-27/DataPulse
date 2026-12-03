const express = require("express");

const {
    createRecord,
    getRecords,
    getRecordById,
    updateRecord,
    deleteRecord
} = require("../controllers/datasetRecordController");

const {
    authenticateToken
} = require("../middleware/authMiddleware");

const {
    authorizeRoles
} = require("../middleware/roleMiddleware");
const { auditAction } = require("../middleware/auditMiddleware");

const router = express.Router();

router.use(authenticateToken);

router.post(
    "/:id/records",
    authorizeRoles("admin", "analyst"),
    auditAction("created", "dataset_record"),
    createRecord
);

router.get(
    "/:id/records",
    authorizeRoles("admin", "analyst", "viewer"),
    getRecords
);

router.get(
    "/:id/records/:recordId",
    authorizeRoles("admin", "analyst", "viewer"),
    getRecordById
);

router.put(
    "/:id/records/:recordId",
    authorizeRoles("admin", "analyst"),
    auditAction("updated", "dataset_record"),
    updateRecord
);

router.delete(
    "/:id/records/:recordId",
    authorizeRoles("admin", "analyst"),
    auditAction("deleted", "dataset_record"),
    deleteRecord
);

module.exports = router;