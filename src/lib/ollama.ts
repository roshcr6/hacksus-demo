/**
 * Ollama LLM client — wraps the Ollama REST API (OpenAI-compatible).
 *
 * Model → Agent mapping:
 *   Llama 3     → Document Analysis, RFP Writing/Expansion, Quality Assurance
 *   Mistral     → Requirement Extraction, Structured JSON outputs
 *   Phi         → Template Selection, Classification, Fast decisions
 *   Code Llama  → Template Formatting, Structured document manipulation
 */

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";

/* ─── Model constants ─── */
export const MODEL = {
  LLAMA3: "llama3",
  MISTRAL: "mistral",
  PHI: "phi",
  CODELLAMA: "codellama",
} as const;

export type OllamaModel = (typeof MODEL)[keyof typeof MODEL];

/* ─── Agent → Model mapping ─── */
export const AGENT_MODEL = {
  /** Document analysis, RFP writing, quality assurance, proposal generation */
  DOCUMENT_ANALYSIS: MODEL.LLAMA3,
  /** Requirement extraction, text→JSON, parsing */
  REQUIREMENT_EXTRACTION: MODEL.LLAMA3,
  /** Template selection, classification, fast routing */
  TEMPLATE_SELECTION: MODEL.PHI,
  /** Template formatting, structured document manipulation */
  TEMPLATE_FORMATTING: MODEL.CODELLAMA,
  /** RFP writing & expansion */
  RFP_WRITING: MODEL.LLAMA3,
  /** Quality assurance review / critique */
  QUALITY_ASSURANCE: MODEL.LLAMA3,
} as const;

/* ─── Chat completion interface ─── */
export interface OllamaMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface OllamaChoice {
  message: { role: string; content: string };
}

interface OllamaChatResponse {
  choices: OllamaChoice[];
}

export interface ChatCompletionOptions {
  model: OllamaModel;
  messages: OllamaMessage[];
  temperature?: number;
  max_tokens?: number;
}

/**
 * Call Ollama's OpenAI-compatible /v1/chat/completions endpoint.
 * Falls back to llama3 if the requested model is not available.
 */
export async function ollamaChat(opts: ChatCompletionOptions): Promise<string> {
  const { model, messages, temperature = 0.5, max_tokens = 2048 } = opts;

  // Scale timeout based on max_tokens: ~60ms per token, minimum 180s, maximum 5400s (90 min)
  const timeoutMs = Math.min(5_400_000, Math.max(180_000, max_tokens * 60));

  const tryModel = async (m: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${OLLAMA_BASE_URL}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: m,
          messages,
          temperature,
          max_tokens,
          stream: false,
        }),
        signal: controller.signal,
      });
      return res;
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await tryModel(model);

  // If model not found, fall back to llama3
  if (!res.ok && res.status === 404 && model !== MODEL.LLAMA3) {
    console.warn(`Model '${model}' not found, falling back to '${MODEL.LLAMA3}'`);
    res = await tryModel(MODEL.LLAMA3);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "unknown error");
    throw new Error(`Ollama request failed (${res.status}): ${errText}`);
  }

  const data: OllamaChatResponse = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

/**
 * Attempt to repair common LLM JSON malformations and parse.
 * Returns null if all repair strategies fail.
 */
function repairAndParseJSON<T>(raw: string): T | null {
  // Strip markdown fences
  let cleaned = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();

  // Extract JSON from surrounding prose
  if (!cleaned.startsWith("{") && !cleaned.startsWith("[")) {
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    const arrMatch = cleaned.match(/\[[\s\S]*\]/);
    if (objMatch) cleaned = objMatch[0];
    else if (arrMatch) cleaned = arrMatch[0];
  }

  // Try direct parse first
  try { return JSON.parse(cleaned) as T; } catch { /* continue */ }

  let repaired = cleaned;

  // Remove single-line comments (// ...) — only outside strings
  repaired = repaired.replace(/\/\/[^\n"]*$/gm, "");

  // Fix unquoted keys:  { key: "value" } → { "key": "value" }
  repaired = repaired.replace(/([{,]\s*)([a-zA-Z_]\w*)\s*:/g, '$1"$2":');

  // Fix single-quoted strings → double quotes (careful with apostrophes)
  repaired = repaired.replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, '"$1"');

  // Remove trailing commas before } or ]
  repaired = repaired.replace(/,\s*([\]}])/g, "$1");

  // Fix newlines inside string values (replace literal newlines with \n)
  repaired = repaired.replace(/"([^"]*)\n([^"]*)"/g, (match) => {
    return match.replace(/\n/g, "\\n");
  });

  // Balance braces/brackets for truncated output
  let braces = 0, brackets = 0, inStr = false, esc = false;
  for (const ch of repaired) {
    if (esc) { esc = false; continue; }
    if (ch === "\\") { esc = true; continue; }
    if (ch === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (ch === "{") braces++;
    else if (ch === "}") braces--;
    else if (ch === "[") brackets++;
    else if (ch === "]") brackets--;
  }

  // If we're inside an unclosed string (odd quote count), close it
  if (inStr) repaired += '"';

  // Close unclosed brackets/braces
  while (brackets > 0) { repaired += "]"; brackets--; }
  while (braces > 0) { repaired += "}"; braces--; }

  // Remove trailing commas again after brace-closing
  repaired = repaired.replace(/,\s*([\]}])/g, "$1");

  try { return JSON.parse(repaired) as T; } catch { /* continue */ }

  // Aggressive: strip everything before first { and after last }
  const firstBrace = repaired.indexOf("{");
  const lastBrace = repaired.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const stripped = repaired.substring(firstBrace, lastBrace + 1);
    try { return JSON.parse(stripped) as T; } catch { /* continue */ }
    
    // Ultra-aggressive: remove control characters
    const ultraClean = stripped.replace(/[\x00-\x1f\x7f]/g, (ch) => ch === "\n" || ch === "\r" || ch === "\t" ? ch : "");
    try { return JSON.parse(ultraClean) as T; } catch { /* continue */ }
  }

  return null;
}

/**
 * Convenience: call ollamaChat and parse the response as JSON.
 * Strips markdown code fences, repairs common LLM JSON issues,
 * and extracts JSON from surrounding prose.
 * On first parse failure, retries the LLM call once with a stricter prompt.
 */
export async function ollamaChatJSON<T = unknown>(opts: ChatCompletionOptions): Promise<T> {
  const raw = await ollamaChat(opts);

  const result = repairAndParseJSON<T>(raw);
  if (result !== null) return result;

  // Retry once with a stricter system prompt appended
  console.warn("ollamaChatJSON: first attempt failed, retrying with stricter prompt...");
  const retryMessages = [
    ...opts.messages,
    { role: "user" as const, content: "Your previous response was not valid JSON. Please respond with ONLY a valid JSON object. No text before or after it. No markdown code fences. Ensure all property names are double-quoted and all strings are properly escaped." },
  ];
  const retryRaw = await ollamaChat({ ...opts, messages: retryMessages });
  const retryResult = repairAndParseJSON<T>(retryRaw);
  if (retryResult !== null) return retryResult;

  throw new Error(
    `Failed to parse LLM JSON after retry.\nRaw (first 500 chars): ${raw.substring(0, 500)}`
  );
}
