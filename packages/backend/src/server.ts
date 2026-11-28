import { execFile } from "node:child_process";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import cors from "cors";
import express, { type ErrorRequestHandler, type Express } from "express";
import { CalculateQuoteInput, RenderQuoteInput } from "@quotem4tic/core";
import { loadActiveConfig, loadExtractionSchema, resolveOutputDirectory, resolveWorkbookPath } from "@quotem4tic/core/config";
import { z } from "zod";
import { extractQuoteData } from "./llm.js";
import type { QuoteMcpClient } from "./mcp-client.js";

const ExtractInput = z.object({ text: z.string().trim().min(1, "Il testo è obbligatorio.") });
const webapp = fileURLToPath(new URL("../../webapp/dist/", import.meta.url));
const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
const launch = promisify(execFile);

async function getArchiveDir(): Promise<string> {
  const active = await loadActiveConfig();
  return resolveOutputDirectory(active);
}

export function createApp(mcp: QuoteMcpClient): Express {
  const app = express();
  app.use(cors({ origin: localOrigin }));
  app.use(express.json());

  app.post("/api/extract", async (request, response) => {
    const { text } = ExtractInput.parse(request.body);
    response.json(await extractQuoteData(text));
  });

  app.post("/api/calculate", async (request, response) => {
    const input = CalculateQuoteInput.parse(request.body);
    response.json(await mcp.calculateQuote(input));
  });

  app.post("/api/render", async (request, response) => {
    const input = RenderQuoteInput.parse(request.body);
    response.json(await mcp.renderQuote(input));
  });

  app.post("/api/open/workbook", async (request, response) => {
    const origin = request.get("origin");
    if (origin && !localOrigin.test(origin)) {
      response.status(403).json({ ok: false, error: "Apri il file dalla web app locale." });
      return;
    }
    const active = await loadActiveConfig();
    const workbookPath = resolveWorkbookPath(active);
    const file = await lstat(workbookPath).catch(() => null);
    if (!file?.isFile()) {
      response.status(404).json({ ok: false, error: "File Excel non trovato." });
      return;
    }
    try {
      if (process.platform === "win32") {
        await launch("powershell.exe", [
          "-NoProfile", "-NonInteractive", "-Command", "Start-Process -FilePath $env:QUOTEM4TIC_WORKBOOK -ErrorAction Stop",
        ], { env: { ...process.env, QUOTEM4TIC_WORKBOOK: workbookPath }, windowsHide: true });
      } else {
        await launch(process.platform === "darwin" ? "open" : "xdg-open", [workbookPath]);
      }
      response.json({ ok: true });
    } catch {
      response.status(500).json({ ok: false, error: "Non riesco ad aprire il file Excel. Riprova tra poco." });
    }
  });

  app.get("/api/config", async (_req, res) => {
    try {
      const active = await loadActiveConfig();
      const schema = await loadExtractionSchema(active);
      res.json({ active, schema });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  app.get("/api/files/:filename", async (request, response, next) => {
    const { filename } = request.params;
    if (!/^[\p{L}\p{N} _.-]+\.pdf$/iu.test(filename) || filename.includes("..")) {
      response.status(400).json({ error: "Nome del PDF non valido." });
      return;
    }

    const archive = await getArchiveDir();
    const file = await lstat(join(archive, filename)).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!file?.isFile()) {
      response.status(404).json({ error: "PDF non trovato." });
      return;
    }
    response.download(filename, filename, { root: archive }, (error) => {
      if (error) next(error);
    });
  });

  app.use("/api", (_request, response) => {
    response.status(404).json({ error: "Richiesta non trovata." });
  });
  app.use(express.static(webapp));
  app.get("/{*page}", (request, response, next) => {
    if (!request.accepts("html")) return next();
    response.sendFile("index.html", { root: webapp }, (error) => {
      if (error) next(error);
    });
  });

  const handleError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
    if (response.headersSent) return next(error);
    if (error instanceof z.ZodError) {
      const details = error.issues.map(({ path, message }) => `${path.join(".") || "body"}: ${message}`);
      response.status(400).json({ error: details.join(" | ") });
      return;
    }
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof Error && "status" in error && error.status === 404) {
      response.status(404).json({ error: "File non trovato." });
      return;
    }
    if (error instanceof SyntaxError && "status" in error && error.status === 400) {
      response.status(400).json({ error: `JSON della richiesta non valido: ${message}` });
      return;
    }
    const apiKey = process.env.GROQ_API_KEY?.trim();
    response.status(500).json({ error: apiKey ? message.replaceAll(apiKey, "[chiave rimossa]") : message });
  };
  app.use(handleError);

  return app;
}
