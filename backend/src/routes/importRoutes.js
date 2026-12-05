const express = require("express");

const { importData, previewImportData } = require("../controllers/importController");
const { authenticateToken } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");
const upload = require("../middleware/uploadMiddleware");
const { auditAction } = require("../middleware/auditMiddleware");

const router = express.Router();

router.use(authenticateToken);

router.post(
    "/:id/import/preview",
    authorizeRoles("admin", "analyst"),
    upload.single("file"),
    previewImportData
);

router.post(
    "/:id/import",
    authorizeRoles("admin", "analyst"),
    upload.single("file"),
    auditAction("imported", "dataset"),
    importData
);

module.exports = router;