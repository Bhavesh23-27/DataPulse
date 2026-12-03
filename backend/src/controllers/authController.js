const pool = require("../db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

async function login(req, res) {
    try {
        const email = String(req.body.email || "").trim().toLowerCase();
        const { password } = req.body;
        if (!email || typeof password !== "string" || !password) {
            return res.status(400).json({ error: "Email and password are required" });
        }
        if (!process.env.JWT_SECRET) {
            return res.status(503).json({ error: "Authentication is not configured on this server." });
        }

        const result = await pool.query(
            `SELECT id, organization_id, name, email, password_hash, role
             FROM users WHERE LOWER(email) = $1`,
            [email]
        );
        if (!result.rowCount) return res.status(401).json({ error: "Invalid email or password" });

        const user = result.rows[0];
        const passwordMatch = await bcrypt.compare(password, user.password_hash);
        if (!passwordMatch) return res.status(401).json({ error: "Invalid email or password" });

        const token = jwt.sign(
            { userId: user.id, organizationId: user.organization_id, role: user.role },
            process.env.JWT_SECRET,
            { expiresIn: "8h", issuer: "datapulse", audience: "datapulse-client" }
        );
        return res.json({
            message: "Login successful",
            token,
            user: {
                id: user.id,
                organization_id: user.organization_id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });
    } catch (error) {
        console.error("Login failed:", error.message);
        return res.status(500).json({ error: "Login failed" });
    }
}

async function getCurrentUser(req, res) {
    try {
        const result = await pool.query(
            `SELECT id, organization_id, name, email, role, created_at
             FROM users WHERE id = $1 AND organization_id = $2`,
            [req.user.userId, req.user.organizationId]
        );
        if (!result.rowCount) return res.status(404).json({ error: "User not found" });
        return res.json({ user: result.rows[0] });
    } catch (error) {
        console.error("Failed to fetch current user:", error.message);
        return res.status(500).json({ error: "Failed to fetch current user" });
    }
}

module.exports = { login, getCurrentUser };
