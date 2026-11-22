import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  type CalculateQuoteInput,
  CalculateQuoteOutput,
  type RenderQuoteInput,
  RenderQuoteOutput,
} from "@preventivo-nitida/core";
import { z } from "zod";

const entry = fileURLToPath(new URL("../../mcp-server/dist/index.js", import.meta.url));

export async function connectMcp() {
  const executable = await stat(entry, { throwIfNoEntry: false });
  if (!executable?.isFile()) {
    throw new Error(`MCP server non raggiungibile: ${entry} mancante. Esegui pnpm build.`);
  }

  const client = new Client({ name: "preventivo-nitida-backend", version: "0.1.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    stderr: "pipe",
  });
  let stderr = "";
  transport.stderr?.on("data", (chunk: Buffer) => {
    stderr = (stderr + chunk.toString("utf8")).slice(-4096);
  });
  try {
    await client.connect(transport, { timeout: 10_000 });
  } catch (error) {
    await client.close();
    const details = stderr.trim() || (error instanceof Error ? error.message : String(error));
    throw new Error(`MCP server non raggiungibile: ${details}`, { cause: error });
  }

  async function callTool<T>(name: string, args: Record<string, unknown>, output: z.ZodType<T>): Promise<T> {
    if (!client.transport) throw new Error("MCP server non raggiungibile: connessione chiusa.");

    let response;
    try {
      response = await client.callTool({ name, arguments: args }, undefined, { timeout: 45_000 });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`MCP server non raggiungibile durante ${name}: ${detail}`, { cause: error });
    }

    // Le risposte di dominio con ok:false hanno structuredContent anche quando isError è true.
    const parsed = output.safeParse(response.structuredContent);
    if (parsed.success) return parsed.data;
    const message = Array.isArray(response.content)
      ? response.content.find((item) => item.type === "text")?.text
      : undefined;
    if (response.isError && message) throw new Error(`${name}: ${message}`);
    throw new Error(`Risposta MCP non conforme per ${name}: ${parsed.error.message}`);
  }

  return {
    calculateQuote: (input: CalculateQuoteInput): Promise<CalculateQuoteOutput> =>
      callTool("calculate_quote", input, CalculateQuoteOutput),
    renderQuote: (input: RenderQuoteInput): Promise<RenderQuoteOutput> =>
      callTool("render_quote", input, RenderQuoteOutput),
    close: () => client.close(),
  };
}

export type QuoteMcpClient = Awaited<ReturnType<typeof connectMcp>>;
