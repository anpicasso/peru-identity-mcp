import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// Explicit opt-in: each supplied record can consume paid provider quota.
const checks = [
  ["lookup_dni", "dni", process.env.FACTILIZA_TEST_DNI],
  ["lookup_ruc", "ruc", process.env.FACTILIZA_TEST_RUC],
  ["lookup_ruc_establishments", "ruc", process.env.FACTILIZA_TEST_RUC],
  ["lookup_ruc_representatives", "ruc", process.env.FACTILIZA_TEST_RUC],
  ["lookup_foreigner_card", "cee", process.env.FACTILIZA_TEST_CEE],
  ["lookup_driver_license", "dni", process.env.FACTILIZA_TEST_LICENSE_DNI],
  ["lookup_vehicle", "plate", process.env.FACTILIZA_TEST_PLATE],
  ["lookup_soat", "plate", process.env.FACTILIZA_TEST_SOAT_PLATE],
].filter(([, , value]) => value !== undefined);
if (!process.env.FACTILIZA_API_KEY || checks.length === 0) {
  console.error("Set FACTILIZA_API_KEY and at least one authorized FACTILIZA_TEST_DNI, FACTILIZA_TEST_RUC, FACTILIZA_TEST_CEE, FACTILIZA_TEST_LICENSE_DNI, FACTILIZA_TEST_PLATE, or FACTILIZA_TEST_SOAT_PLATE. No requests made.");
  process.exitCode = 1;
} else {
  const client = new Client({ name: "factiliza-live-check", version: "1.0.0" });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL("server.js", import.meta.url))],
      env: { FACTILIZA_API_KEY: process.env.FACTILIZA_API_KEY },
      stderr: "pipe",
    }));
    assert.equal((await client.listTools()).tools.length, 8);
    for (const [name, field, value] of checks) {
      const result = await client.callTool({ name, arguments: { [field]: value } });
      if (result.isError) {
        console.error(`${name}: FAILED (response suppressed to protect personal data).`);
        process.exitCode = 1;
      } else {
        assert.ok(result.structuredContent && "data" in result.structuredContent);
        console.log(`${name}: OK (response data not logged).`);
      }
    }
  } catch {
    console.error("Live check failed; details suppressed to protect credentials and personal data.");
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}
