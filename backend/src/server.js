require("dotenv").config();

const express = require("express");
const cors = require("cors");

const organizationRoutes = require("./routes/organizationRoutes");
const userRoutes = require("./routes/userRoutes");
const authRoutes = require("./routes/authRoutes");
const datasetRoutes = require("./routes/datasetRoutes");
const datasetColumnRoutes = require("./routes/datasetColumnRoutes");
const datasetRecordRoutes = require("./routes/datasetRecordRoutes");
const importRoutes = require("./routes/importRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const aiRoutes = require("./routes/aiRoutes");
const { getAiStatus } = require("./controllers/aiController");
const { authenticateToken } = require("./middleware/authMiddleware");
const workspaceRoutes = require("./routes/workspaceRoutes");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

app.disable("x-powered-by");
app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("Origin is not allowed by CORS"));
    },
    credentials: true
}));
app.use(express.json({ limit: "2mb" }));

app.get("/", (req, res) => res.json({
    message: "DataPulse API is running",
    status: "ok"
}));
app.get("/health", (req, res) => res.json({ status: "ok", service: "datapulse-api" }));

app.use("/api/organizations", organizationRoutes);
app.use("/api/users", userRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/datasets", datasetRoutes);
app.use("/api/datasets", datasetColumnRoutes);
app.use("/api/datasets", datasetRecordRoutes);
app.use("/api/datasets", importRoutes);
app.use("/api/datasets", analyticsRoutes);
app.get("/api/ai/status", authenticateToken, getAiStatus);
app.use("/api/datasets", aiRoutes);
app.use("/api/workspace", workspaceRoutes);

app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || (err.name === "MulterError" ? 400 : 500);
    if (status >= 500) console.error("Unhandled API error:", err.message);
    return res.status(status).json({
        error: status >= 500 ? "An unexpected server error occurred." : err.message
    });
});

if (require.main === module) {
    app.listen(PORT, () => console.log(`DataPulse API running on port ${PORT}`));
}

module.exports = app;
