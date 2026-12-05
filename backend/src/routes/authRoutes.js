const express = require("express");
const {
    login,
    register,
    getAuthProviders,
    googleAuth,
    getCurrentUser
} = require("../controllers/authController");
const { authenticateToken } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/providers", getAuthProviders);
router.post("/login", login);
router.post("/register", register);
router.post("/google", googleAuth);

router.get("/me", authenticateToken, getCurrentUser);

module.exports = router;