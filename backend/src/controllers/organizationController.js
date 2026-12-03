const pool = require("../db");

async function getOrganizations(req, res) {
    try {
        const result = await pool.query(
            "SELECT id, name, created_at FROM organizations WHERE id = $1 ORDER BY id",
            [req.user.organizationId]
        );

        res.json(result.rows);
    } catch (error) {
        console.error("Failed to fetch organizations:", error.message);

        res.status(500).json({
            error: "Failed to fetch organizations"
        });
    }
}

module.exports = {
    getOrganizations
};