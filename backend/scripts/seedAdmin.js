require("dotenv").config();
const bcrypt = require("bcrypt");
const pool = require("../src/db");

async function seedAdmin() {
    const name = String(process.env.ADMIN_NAME || "").trim();
    const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    const organizationName = String(process.env.ORGANIZATION_NAME || "DataPulse Workspace").trim();

    if (!name || !email || !password || password.length < 12) {
        throw new Error("Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters) in backend/.env.");
    }
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const existing = await client.query("SELECT id FROM users WHERE LOWER(email) = $1", [email]);
        if (existing.rowCount) throw new Error("An account with ADMIN_EMAIL already exists. No changes were made.");

        const organization = await client.query(
            "INSERT INTO organizations (name) VALUES ($1) RETURNING id",
            [organizationName]
        );
        const passwordHash = await bcrypt.hash(password, 12);
        const user = await client.query(
            `INSERT INTO users (organization_id, name, email, password_hash, role)
             VALUES ($1, $2, $3, $4, 'admin')
             RETURNING id, name, email, role`,
            [organization.rows[0].id, name, email, passwordHash]
        );
        await client.query("COMMIT");
        console.log("Created DataPulse administrator:", user.rows[0]);
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
        await pool.end();
    }
}

seedAdmin().catch((error) => {
    console.error("Administrator setup failed:", error.message);
    process.exitCode = 1;
    pool.end().catch(() => {});
});
