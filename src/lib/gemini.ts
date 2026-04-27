// These strings come directly from your 'name' fields in the JSON
const MODEL_PRIORITY = [
  "models/gemini-2.5-flash",
  "models/gemini-3.1-flash-lite-preview", 
];

export async function callGemini(
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  
  for (const modelId of MODEL_PRIORITY) {
    try {
      // Use the modelId directly in the URL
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
        signal: AbortSignal.timeout(15000), // 15s timeout to trigger fallback faster
      });

      if (response.status === 503 || response.status === 429) {
        console.warn(`Model ${modelId} overloaded. Trying next...`);
        continue; 
      }

      const data = await response.json();
      return data.candidates[0].content.parts[0].text;

    } catch (error) {
      if (modelId === MODEL_PRIORITY[MODEL_PRIORITY.length - 1]) throw error;
      console.error(`Skipping ${modelId} due to error.`);
    }
  }
  throw new Error("Critical: All models failed.");
}