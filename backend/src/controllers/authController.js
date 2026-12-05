const pool = require("../db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

function signAuthToken(user) {
    return jwt.sign(
        { userId: user.id, organizationId: user.organization_id, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: "8h", issuer: "datapulse", audience: "datapulse-client" }
    );
}

function formatUserResponse(user) {
    return {
        id: user.id,
        organization_id: user.organization_id,
        name: user.name,
        email: user.email,
        role: user.role
    };
}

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

        const token = signAuthToken(user);
        return res.json({
            message: "Login successful",
            token,
            user: formatUserResponse(user)
        });
    } catch (error) {
        console.error("Login failed:", error.message);
        return res.status(500).json({ error: "Login failed" });
    }
}

async function register(req, res) {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = req.body.password;
    const organizationName = String(req.body.organization_name || req.body.organizationName || "").trim() || `${name}'s Workspace`;

    if (!name || name.length > 100) {
        return res.status(400).json({ error: "Full name is required (up to 100 characters)." });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
        return res.status(400).json({ error: "A valid email address is required." });
    }
    if (typeof password !== "string" || password.length < 8) {
        return res.status(400).json({ error: "Password must be at least 8 characters long." });
    }
    if (!process.env.JWT_SECRET) {
        return res.status(503).json({ error: "Authentication is not configured on this server." });
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const existing = await client.query("SELECT id FROM users WHERE LOWER(email) = $1", [email]);
        if (existing.rowCount) {
            await client.query("ROLLBACK");
            return res.status(409).json({ error: "An account with this email already exists. Please log in." });
        }

        const orgResult = await client.query(
            "INSERT INTO organizations (name) VALUES ($1) RETURNING id",
            [organizationName.slice(0, 150)]
        );
        const organizationId = orgResult.rows[0].id;
        const passwordHash = await bcrypt.hash(password, 12);

        const userResult = await client.query(
            `INSERT INTO users (organization_id, name, email, password_hash, role)
             VALUES ($1, $2, $3, $4, 'admin')
             RETURNING id, organization_id, name, email, role`,
            [organizationId, name, email, passwordHash]
        );
        const user = userResult.rows[0];

        await client.query(
            `INSERT INTO audit_logs (organization_id, user_id, action, entity_type, entity_id, details)
             VALUES ($1, $2, 'registered', 'user', $2, $3)`,
            [organizationId, user.id, JSON.stringify({ organization_name: organizationName.slice(0, 150) })]
        );

        await client.query("COMMIT");

        const token = signAuthToken(user);
        return res.status(201).json({
            message: "Account created successfully",
            token,
            user: formatUserResponse(user)
        });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Registration failed:", error.message);
        return res.status(500).json({ error: "Unable to create account." });
    } finally {
        client.release();
    }
}

async function getAuthProviders(req, res) {
    const googleClientId = process.env.GOOGLE_CLIENT_ID || "";
    return res.json({
        google: Boolean(googleClientId),
        google_client_id: googleClientId || null
    });
}

async function googleAuth(req, res) {
    const googleClientId = process.env.GOOGLE_CLIENT_ID;
    if (!googleClientId) {
        return res.status(501).json({
            error: "Google Sign-In is not configured on this server. Set GOOGLE_CLIENT_ID in backend/.env."
        });
    }
    if (!process.env.JWT_SECRET) {
        return res.status(503).json({ error: "Authentication is not configured on this server." });
    }

    const credential = req.body?.credential;
    if (!credential || typeof credential !== "string") {
        return res.status(400).json({ error: "Google ID credential token is required." });
    }

    try {
        const verifyRes = await fetch(
            `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
        );
        if (!verifyRes.ok) {
            return res.status(401).json({ error: "Invalid Google authentication token." });
        }
        const payload = await verifyRes.json();
        if (payload.aud !== googleClientId || payload.email_verified !== "true" || !payload.email) {
            return res.status(401).json({ error: "Google token verification failed." });
        }

        const email = String(payload.email).trim().toLowerCase();
        const name = String(payload.name || email.split("@")[0]).trim().slice(0, 100);

        const existing = await pool.query(
            `SELECT id, organization_id, name, email, role
             FROM users WHERE LOWER(email) = $1`,
            [email]
        );

        let user;
        if (existing.rowCount > 0) {
            user = existing.rows[0];
        } else {
            const client = await pool.connect();
            try {
                await client.query("BEGIN");
                const orgName = `${name}'s Workspace`.slice(0, 150);
                const orgRes = await client.query(
                    "INSERT INTO organizations (name) VALUES ($1) RETURNING id",
                    [orgName]
                );
                const randomSecretHash = await bcrypt.hash(
                    `${email}:${Date.now()}:${Math.random()}`,
                    10
                );
                const userRes = await client.query(
                    `INSERT INTO users (organization_id, name, email, password_hash, role)
                     VALUES ($1, $2, $3, $4, 'admin')
                     RETURNING id, organization_id, name, email, role`,
                    [orgRes.rows[0].id, name, email, randomSecretHash]
                );
                user = userRes.rows[0];
                await client.query(
                    `INSERT INTO audit_logs (organization_id, user_id, action, entity_type, entity_id, details)
                     VALUES ($1, $2, 'registered_google', 'user', $2, $3)`,
                    [user.organization_id, user.id, JSON.stringify({ provider: "google" })]
                );
                await client.query("COMMIT");
            } catch (err) {
                await client.query("ROLLBACK").catch(() => {});
                throw err;
            } finally {
                client.release();
            }
        }

        const token = signAuthToken(user);
        return res.json({
            message: "Google sign-in successful",
            token,
            user: formatUserResponse(user)
        });
    } catch (error) {
        console.error("Google auth failed:", error.message);
        return res.status(500).json({ error: "Google authentication failed." });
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

module.exports = { login, register, getAuthProviders, googleAuth, getCurrentUser };
