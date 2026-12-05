const { askDatasetQuestion } = require("../services/aiAnalystService");
const { generateAiReport } = require("../services/aiReportService");
const { getDatasetInsights } = require("../services/insightsService");
const { getLlmConfig } = require("../services/llmClient");
const { getDatasetProfile } = require("../services/profilingService");

function isValidId(id) {
    return /^\d+$/.test(String(id)) && Number(id) > 0;
}

async function getAiStatus(req, res) {
    const cfg = getLlmConfig();
    return res.json({
        configured: cfg.configured,
        provider: cfg.provider,
        model: cfg.model,
        mode: cfg.configured ? "llm_assisted" : "verified_engine"
    });
}

async function getProfile(req, res) {
    try {
        if (!isValidId(req.params.id)) {
            return res.status(400).json({ error: "Invalid dataset ID" });
        }
        const profile = await getDatasetProfile(req.params.id, req.user.organizationId);
        return res.json(profile);
    } catch (error) {
        if (error.message === "Dataset not found") {
            return res.status(404).json({ error: "Dataset not found" });
        }
        console.error("AI profile failed:", error.message);
        return res.status(500).json({ error: "Unable to profile dataset" });
    }
}

async function getInsights(req, res) {
    try {
        if (!isValidId(req.params.id)) {
            return res.status(400).json({ error: "Invalid dataset ID" });
        }
        const insights = await getDatasetInsights(req.params.id, req.user.organizationId);
        return res.json(insights);
    } catch (error) {
        if (error.message === "Dataset not found") {
            return res.status(404).json({ error: "Dataset not found" });
        }
        console.error("AI insights failed:", error.message);
        return res.status(500).json({ error: "Unable to generate dataset insights" });
    }
}

async function askQuestion(req, res) {
    try {
        if (!isValidId(req.params.id)) {
            return res.status(400).json({ error: "Invalid dataset ID" });
        }
        const question = req.body?.question;
        const response = await askDatasetQuestion(
            req.params.id,
            req.user.organizationId,
            question
        );
        req.auditEntityId = req.params.id;
        req.auditDetails = {
            intent: response.plan?.intent,
            question_length: String(question || "").trim().length
        };
        return res.json(response);
    } catch (error) {
        if (error.message === "Dataset not found") {
            return res.status(404).json({ error: "Dataset not found" });
        }
        if (
            /Ask a question|Dataset has no defined columns|Invalid/i.test(error.message || "")
        ) {
            return res.status(400).json({ error: error.message });
        }
        console.error("AI ask failed:", error.message);
        return res.status(500).json({ error: "Unable to answer dataset question" });
    }
}

async function getExecutiveReport(req, res) {
    try {
        if (!isValidId(req.params.id)) {
            return res.status(400).json({ error: "Invalid dataset ID" });
        }
        const report = await generateAiReport(req.params.id, req.user.organizationId);
        return res.json(report);
    } catch (error) {
        if (error.message === "Dataset not found") {
            return res.status(404).json({ error: "Dataset not found" });
        }
        console.error("AI executive report failed:", error.message);
        return res.status(500).json({ error: "Unable to generate AI executive report" });
    }
}

module.exports = {
    getAiStatus,
    getProfile,
    getInsights,
    askQuestion,
    getExecutiveReport
};
