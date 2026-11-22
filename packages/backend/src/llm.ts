import { readFile } from "node:fs/promises";
import { ExtractRequestOutput } from "@preventivo-nitida/core";
import OpenAI from "openai";
import { z } from "zod";

const defaultModel = "llama-3.3-70b-versatile";
const promptPath = new URL("../../mcp-server/prompts/extract.md", import.meta.url);
const outputSchema = z.toJSONSchema(ExtractRequestOutput);

export async function extractQuoteData(text: string): Promise<ExtractRequestOutput> {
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
  const instructions = await readFile(promptPath, "utf8");
  const prompt = `${instructions}

## Modalità API

Applica le regole di estrazione. Per questa chiamata restituisci un solo oggetto JSON conforme allo schema seguente. Le istruzioni per la conversazione con l'utente, le tabelle, le conferme e le chiamate ai tool si applicano solo alla modalità chat.

${JSON.stringify(outputSchema)}`;

  const completion = await groq.chat.completions.create({
    model: process.env.GROQ_MODEL?.trim() || defaultModel,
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
