import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { connectMcp } from "./mcp-client.js";
import { createApp } from "./server.js";

config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)), quiet: true });

async function startBackend(): Promise<void> {
  const mcp = await connectMcp();
  const server = createApp(mcp).listen(3000, "127.0.0.1");
  try {
    await once(server, "listening");
  } catch (error) {
    await mcp.close();
    throw error;
  }

  function stopBackend() {
    server.close();
    void mcp.close().catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
  }
  process.once("SIGINT", stopBackend);
  process.once("SIGTERM", stopBackend);
  console.log("Backend pronto su http://127.0.0.1:3000");
}

try {
  await startBackend();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
