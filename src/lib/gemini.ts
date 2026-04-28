// These strings come directly from your 'name' fields in the JSON
const MODEL_PRIORITY = [
  // ⚡ Fast + cheap (primary)
  "models/gemini-2.5-flash",
  "models/gemini-2.0-flash",
  "models/gemini-1.5-pro",
  "models/gemini-2.5-pro",
  "models/gemini-3.1-flash-lite-preview",
  "models/gemini-3.0-pro-preview",
];

export async function callGemini(
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;

  for (const modelId of MODEL_PRIORITY) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/${modelId}:generateContent?key=${apiKey}`;

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(25000),
      });

      const raw = await response.text();

      // Handle HTTP-level errors first
      if (!response.ok) {
        console.error(`HTTP Error (${modelId}):`, raw);

        if (response.status === 503 || response.status === 429) {
          console.warn(`Model ${modelId} overloaded. Trying next...`);
          continue;
        }

        throw new Error(`Gemini HTTP error: ${response.status}`);
      }

      let data;
      try {
        data = JSON.parse(raw);
      } catch (e) {
        console.error("Invalid JSON from Gemini:", raw);
        throw new Error("Invalid JSON response");
      }

      // Handle API-level errors
      if (data?.error) {
        console.error(`Gemini API Error (${modelId}):`, data.error);
        continue;
      }

      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!text) {
        console.error(`Unexpected response format (${modelId}):`, data);
        continue; // try next model instead of crashing
      }

      return text;

    } catch (error) {
      console.error(`Skipping ${modelId} due to error:`, error);

      if (modelId === MODEL_PRIORITY[MODEL_PRIORITY.length - 1]) {
        throw error;
      }
    }
  }

  throw new Error("Critical: All models failed.");
}