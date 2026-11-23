import { readFile } from "node:fs/promises";
import { ExtractRequestOutput } from "@quotem4tic/core";
import { loadActiveConfig, resolveExtractionPromptPath } from "@quotem4tic/mcp-server/config";
import OpenAI from "openai";
import { z } from "zod";

const outputSchema = z.toJSONSchema(ExtractRequestOutput);

async function loadLlmResources() {
  const active = await loadActiveConfig();
  const promptPath = resolveExtractionPromptPath(active);
  const promptText = await readFile(promptPath, "utf8");
  // GROQ_MODEL overrides the configured model for development and model-swap experiments.
  const modelFromEnv = process.env.GROQ_MODEL?.trim();
  const model = modelFromEnv || active.llm.model;
  console.error(modelFromEnv
    ? `[quoteM4tic] Using Groq model: ${model} (overridden via GROQ_MODEL env)`
    : `[quoteM4tic] Using Groq model: ${model} (from config/active.json)`);
  return { model, promptPath, promptText };
}

// Cached for the process lifetime. Changing config/active.json requires
// a backend restart for these values to take effect. GET /api/config
// always reads fresh from disk; the mismatch between the fresh read and
// this cache is why restart is required (not optional). See the
// lifecycle comment in @quotem4tic/mcp-server/config.
let cached: ReturnType<typeof loadLlmResources> | undefined;
function getLlmResources() {
  return cached ??= loadLlmResources().catch((error: unknown) => {
    cached = undefined;
    throw error;
  });
}

export async function extractQuoteData(text: string): Promise<ExtractRequestOutput> {
  const { model, promptText } = await getLlmResources();
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey || apiKey === "inserisci_qui_la_tua_chiave") {
    throw new Error("GROQ_API_KEY mancante. Configura la chiave Groq nel file .env alla radice.");
  }

  const groq = new OpenAI({
    apiKey,
    baseURL: "https://api.groq.com/openai/v1",
    maxRetries: 0,
    timeout: 30_000,
  });
  const prompt = `${promptText}

## Modalità API

Applica le regole di estrazione. Per questa chiamata restituisci un solo oggetto JSON conforme allo schema seguente. Le istruzioni per la conversazione con l'utente, le tabelle, le conferme e le chiamate ai tool si applicano solo alla modalità chat.

${JSON.stringify(outputSchema)}`;

  const completion = await groq.chat.completions.create({
    model,
    messages: [{ role: "system", content: prompt }, { role: "user", content: text }],
    response_format: { type: "json_object" },
  });

  const content = completion.choices[0]?.message.content;
  if (!content?.trim()) throw new Error("Groq ha restituito una risposta vuota.");

  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch (error) {
    throw new Error(`JSON Groq non valido: ${error instanceof Error ? error.message : String(error)}`);
  }
  const result = ExtractRequestOutput.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map(({ path, message }) => `${path.join(".") || "risposta"}: ${message}`);
    throw new Error(`Risposta Groq non conforme a ExtractRequestOutput: ${details.join(" | ")}`);
  }
  return result.data;
}
