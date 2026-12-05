// Optional LLM client (Google Gemini or OpenAI REST API via native fetch).
// Never executes SQL or computes numbers; only assists with NLU intent parsing
// into a strict JSON query plan and narrating verified backend calculations.

function getLlmConfig() {
    if (process.env.GEMINI_API_KEY) {
        return {
            configured: true,
            provider: "gemini",
            model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
            apiKey: process.env.GEMINI_API_KEY
        };
    }
    if (process.env.OPENAI_API_KEY) {
        return {
            configured: true,
            provider: "openai",
            model: process.env.OPENAI_MODEL || "gpt-4o-mini",
            apiKey: process.env.OPENAI_API_KEY
        };
    }
    return { configured: false, provider: null, model: null, apiKey: null };
}

async function generateText({ systemPrompt, userPrompt, jsonMode = false, timeoutMs = 8000 }) {
    const cfg = getLlmConfig();
    if (!cfg.configured) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        if (cfg.provider === "gemini") {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
            const body = {
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: [{ role: "user", parts: [{ text: userPrompt }] }],
                generationConfig: {
                    temperature: 0.1,
                    ...(jsonMode ? { responseMimeType: "application/json" } : {})
                }
            };
            const response = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
                signal: controller.signal
            });
            if (!response.ok) return null;
            const data = await response.json();
            return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
        }

        if (cfg.provider === "openai") {
            const response = await fetch("https://api.openai.com/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${cfg.apiKey}`
                },
                body: JSON.stringify({
                    model: cfg.model,
                    temperature: 0.1,
                    ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: userPrompt }
                    ]
                }),
                signal: controller.signal
            });
            if (!response.ok) return null;
            const data = await response.json();
            return data?.choices?.[0]?.message?.content || null;
        }
        return null;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

module.exports = { getLlmConfig, generateText };
