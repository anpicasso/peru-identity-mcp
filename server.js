#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const definitions = [
  ["lookup_dni", "Look up a Peruvian national identity document (DNI).", "dni", 8, "dni/info"],
  ["lookup_ruc", "Look up a Peruvian taxpayer or business (RUC).", "ruc", 11, "ruc/info"],
  ["lookup_ruc_establishments", "List establishments registered under a RUC.", "ruc", 11, "ruc/anexo"],
  ["lookup_ruc_representatives", "List legal representatives registered under a RUC.", "ruc", 11, "ruc/representante"],
  ["lookup_foreigner_card", "Look up a Peruvian foreign resident card (CEE).", "cee", null, "cee/info"],
];

const failure = (text) => ({ isError: true, content: [{ type: "text", text }] });

export function createServer(apiKey, request = fetch) {
  if (typeof apiKey !== "string" || !/^[A-Za-z0-9._~+/-]+=*$/.test(apiKey)) {
    throw new Error("Set FACTILIZA_API_KEY to a valid bare bearer token (without the Bearer prefix).");
  }
  const server = new McpServer({ name: "factiliza-query-mcp", version: "0.1.1" });
  for (const [name, description, field, length, path] of definitions) {
    // ponytail: the provider does not specify a CEE length; cap digits at 20 without padding.
    const pattern = length ? new RegExp(`^[0-9]{${length}}$`) : /^[0-9]{1,20}$/;
    const schema = z.object({
      [field]: z.string().regex(pattern, length ? `Use exactly ${length} digits.` : "Use 1 to 20 digits.")
        .describe("Document number as a string. Preserve leading zeros; do not trim or pad."),
    }).strict();
    server.registerTool(name, {
      description: `${description} Read-only, but may consume paid API quota. Only query records you are authorized to access.`,
      inputSchema: schema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async (input, extra) => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) return failure("Invalid document number or unexpected arguments.");
      try {
        // ponytail: fixed HTTPS origin, no redirects or retries; avoid credential leaks and duplicate charges.
        const response = await request(`https://api.factiliza.com/v1/${path}/${parsed.data[field]}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
          redirect: "error",
          signal: AbortSignal.any([AbortSignal.timeout(20_000), extra.signal]),
        });
        if (!response.ok) {
          await response.body?.cancel();
          const hint = response.status === 401 || response.status === 403 ? "Check the API key and plan permissions."
            : response.status === 429 ? "Rate limit or quota reached; retry later manually."
            : "Check the document number and provider availability.";
          return failure(`Factiliza returned HTTP ${response.status}. ${hint}`);
        }
        const data = await response.json();
        if (!data || typeof data !== "object" || Array.isArray(data)) {
          return failure("Factiliza returned an unexpected JSON response.");
        }
        if (data.success === false || Number(data.status) >= 400) {
          return failure("Factiliza rejected the query. Check the document number, API plan, and quota.");
        }
        // Preserve the upstream schema; never return a reflected credential, even on success.
        const text = JSON.stringify(data).replaceAll(apiKey, "[REDACTED]");
        return { content: [{ type: "text", text }], structuredContent: JSON.parse(text) };
      } catch {
        // Do not forward upstream bodies, URLs, exception messages, or credentials on errors.
        return failure("Factiliza request failed, timed out, was cancelled, or returned invalid JSON. No automatic retry was made.");
      }
    });
  }
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    // ponytail: one private file fallback; parse only the key, never execute or import its environment.
    const apiKey = process.env.FACTILIZA_API_KEY ?? parseEnv(
      readFileSync(join(homedir(), ".config/factiliza-query-mcp/credentials.env"), "utf8"),
    ).FACTILIZA_API_KEY;
    const server = createServer(apiKey);
    await server.connect(new StdioServerTransport());
  } catch {
    console.error("Unable to start factiliza-query-mcp. Set FACTILIZA_API_KEY in the environment or ~/.config/factiliza-query-mcp/credentials.env to a valid bare bearer token.");
    process.exitCode = 1;
  }
}
