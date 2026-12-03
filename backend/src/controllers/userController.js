const pool = require("../db");
const bcrypt = require("bcrypt");

async function createUser(req, res) {
    try {
        const name = String(req.body.name || "").trim();
        const email = String(req.body.email || "").trim().toLowerCase();
        const password = req.body.password;
        const role = req.body.role || "viewer";
        const allowedRoles = ["admin", "analyst", "viewer"];

        if (!name || !email || typeof password !== "string" || password.length < 8) {
            return res.status(400).json({ error: "Name, valid email and a password of at least 8 characters are required." });
        }
        if (!allowedRoles.includes(role)) return res.status(400).json({ error: "Role must be admin, analyst or viewer." });

        const existingUser = await pool.query("SELECT id FROM users WHERE LOWER(email) = $1", [email]);
        if (existingUser.rowCount) return res.status(409).json({ error: "Email already registered" });

        const passwordHash = await bcrypt.hash(password, 12);
        const result = await pool.query(
            `INSERT INTO users (organization_id, name, email, password_hash, role)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, organization_id, name, email, role, created_at`,
            [req.user.organizationId, name, email, passwordHash, role]
        );
        return res.status(201).json({ message: "User created successfully", user: result.rows[0] });
    } catch (error) {
        console.error("Failed to create user:", error.message);
        return res.status(500).json({ error: "Failed to create user" });
    }
}

async function getUsers(req, res) {
    try {
        const result = await pool.query(
            `SELECT id, name, email, role, created_at
             FROM users WHERE organization_id = $1 ORDER BY created_at DESC`,
            [req.user.organizationId]
        );
        return res.json(result.rows);
    } catch (error) {
        console.error("Failed to fetch users:", error.message);
        return res.status(500).json({ error: "Failed to fetch users" });
    }
}

module.exports = { createUser, getUsers };
