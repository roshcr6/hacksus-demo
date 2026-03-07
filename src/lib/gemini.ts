/**
 * Google Gemini API client — used as a cloud fallback when local Ollama
 * models fail to produce valid proposal content.
 *
 * Requires GEMINI_API_KEY in environment variables.
 */

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = "gemini-2.0-flash";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export interface GeminiMessage {
  role: "user" | "model";
  parts: { text: string }[];
}

/**
 * Call the Gemini generateContent API and return the text response.
 */
export async function geminiChat(opts: {
  systemInstruction?: string;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<string> {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const { messages, temperature = 0.5, maxOutputTokens = 4096, systemInstruction } = opts;

  // Convert messages to Gemini format — system messages go into systemInstruction
  const systemParts: string[] = [];
  const contents: GeminiMessage[] = [];

  for (const msg of messages) {
    if (msg.role === "system") {
      systemParts.push(msg.content);
    } else {
      contents.push({
        role: msg.role === "assistant" ? "model" : "user",
        parts: [{ text: msg.content }],
      });
    }
  }

  const allSystemText = systemInstruction
    ? `${systemInstruction}\n\n${systemParts.join("\n\n")}`
    : systemParts.join("\n\n");

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens,
      responseMimeType: "application/json",
    },
  };

  if (allSystemText.trim()) {
    body.systemInstruction = { parts: [{ text: allSystemText }] };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000); // 2 min timeout

  try {
    const res = await fetch(`${GEMINI_URL}?key=${GEMINI_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "unknown error");
      throw new Error(`Gemini request failed (${res.status}): ${errText}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Call Gemini and parse the response as JSON.
 * Strips markdown fences and attempts repair on malformed output.
 */
export async function geminiChatJSON<T = unknown>(opts: {
  systemInstruction?: string;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<T> {
  const raw = await geminiChat(opts);

  // Strip markdown fences
  let cleaned = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();

  // Extract JSON object from surrounding text
  if (!cleaned.startsWith("{") && !cleaned.startsWith("[")) {
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    if (objMatch) cleaned = objMatch[0];
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Remove trailing commas and retry
    cleaned = cleaned.replace(/,\s*([\]}])/g, "$1");
    return JSON.parse(cleaned) as T;
  }
}

/**
 * Check whether the Gemini API key is configured.
 */
export function isGeminiAvailable(): boolean {
  return GEMINI_API_KEY.length > 0;
}
