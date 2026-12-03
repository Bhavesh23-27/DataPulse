const jwt = require("jsonwebtoken");

function authenticateToken(req, res, next) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        return res.status(503).json({ error: "Authentication is not configured on this server." });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Authentication token required" });
    }

    const token = authHeader.slice(7).trim();
    if (!token) return res.status(401).json({ error: "Authentication token required" });

    try {
        req.user = jwt.verify(token, secret, { issuer: "datapulse", audience: "datapulse-client" });
        if (!req.user.userId || !req.user.organizationId || !req.user.role) {
            return res.status(401).json({ error: "Invalid authentication token" });
        }
        return next();
    } catch (error) {
        return res.status(401).json({ error: "Invalid or expired token" });
    }
}

module.exports = { authenticateToken };
