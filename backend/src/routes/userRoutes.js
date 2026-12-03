const express = require("express");
const { createUser, getUsers } = require("../controllers/userController");
const { authenticateToken } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");

const router = express.Router();
router.use(authenticateToken);
router.get("/", authorizeRoles("admin"), getUsers);
router.post("/", authorizeRoles("admin"), createUser);

module.exports = router;
