import { readFile, stat } from "node:fs/promises";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ToolSchema,
  type Prompt,
  type PromptMessage,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { CalculateQuoteInput, RenderQuoteInput } from "@quotem4tic/core";
import { z } from "zod";
import { calculateQuote } from "./calculate-quote.js";
import { getLibreOfficePath } from "./libreoffice-locator.js";
import { loadActiveConfig, requireBranding, resolveExtractionPromptPath, resolveWorkbookPath } from "@quotem4tic/core/config";
import { renderQuote } from "./render-quote.js";

const extractPrompt: Prompt = {
  name: "extract_request",
  description: "Estrae i dati di una richiesta di preventivo dal testo del cliente.",
  arguments: [{
    name: "testoCliente",
    description: "Testo della richiesta. Puoi anche incollarlo nel messaggio successivo.",
    required: false,
  }],
};

export async function startServer(): Promise<void> {
  getLibreOfficePath();
  const active = await loadActiveConfig();
  const branding = requireBranding(active);
  const workbookPath = resolveWorkbookPath(active);
  await stat(workbookPath).catch(() => {
    throw new Error("Workbook non trovato: " + workbookPath + ". Verifica config/active.json.");
  });

  const calculateTool: Tool = {
    name: "calculate_quote",
    description: `Calcola un preventivo per ${branding.company}. Restituisce i valori calcolati da Excel. Non usare mai per calcolare a mente: affidati sempre a questo tool.`,
    inputSchema: ToolSchema.shape.inputSchema.parse(z.toJSONSchema(CalculateQuoteInput, { io: "input" })),
  };

  const renderTool: Tool = {
    name: "render_quote",
    description: `Genera il PDF del preventivo ${branding.company}. Usa solo dopo aver chiamato calculate_quote e aver ottenuto un risultato valido.`,
    inputSchema: ToolSchema.shape.inputSchema.parse(z.toJSONSchema(RenderQuoteInput, { io: "input" })),
  };

  const server = new Server(
    { name: "quotem4tic", version: "0.1.0" },
    { capabilities: { tools: {}, prompts: {} } },
  );
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: [extractPrompt] }));
  server.setRequestHandler(GetPromptRequestSchema, async ({ params }) => {
    if (params.name !== extractPrompt.name) {
      throw new McpError(ErrorCode.InvalidParams, `Prompt sconosciuto: ${params.name}`);
    }

    const active = await loadActiveConfig();
    const promptPath = resolveExtractionPromptPath(active);
    const extractInstructions = await readFile(promptPath, "utf8");
    const messages: PromptMessage[] = [
      { role: "user", content: { type: "text", text: extractInstructions } },
    ];
    const customerText = params.arguments?.testoCliente;
    if (customerText?.trim()) {
      messages.push({
        role: "user",
        content: { type: "text", text: JSON.stringify({ testoCliente: customerText }) },
      });
    }
    return { description: extractPrompt.description, messages };
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [calculateTool, renderTool] }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    if (params.name !== calculateTool.name && params.name !== renderTool.name) {
      throw new McpError(ErrorCode.InvalidParams, `Tool sconosciuto: ${params.name}`);
    }

    try {
      // I tool validano gli argomenti MCP prima di usarli.
      const result = params.name === calculateTool.name
        ? await calculateQuote(params.arguments as CalculateQuoteInput)
        : await renderQuote(params.arguments as RenderQuoteInput);
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
        structuredContent: result,
        isError: !result.ok,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: message }], isError: true };
    }
  });

  await server.connect(new StdioServerTransport());
}
