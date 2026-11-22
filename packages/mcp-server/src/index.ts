#!/usr/bin/env node
import { startServer } from "./server.js";

try {
  await startServer();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
