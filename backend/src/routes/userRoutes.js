const express = require("express");
const { createUser, getUsers } = require("../controllers/userController");
const { authenticateToken } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");
const { auditAction } = require("../middleware/auditMiddleware");

const router = express.Router();
router.use(authenticateToken);
router.get("/", authorizeRoles("admin"), getUsers);
router.post("/", authorizeRoles("admin"), auditAction("created", "user"), createUser);

module.exports = router;
