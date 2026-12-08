import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createServer } from "./server.js";

// Synthetic fixtures only: these checks do not contact Factiliza or use personal data.
const token = "synthetic-test-token";
const cases = [
  ["lookup_dni", "dni", "00000001", "dni/info"],
  ["lookup_ruc", "ruc", "20000000001", "ruc/info"],
  ["lookup_ruc_establishments", "ruc", "20000000001", "ruc/anexo"],
  ["lookup_ruc_representatives", "ruc", "20000000001", "ruc/representante"],
  ["lookup_foreigner_card", "cee", "000000001", "cee/info"],
  ["lookup_driver_license", "dni", "00000001", "licencia/info"],
];

async function connect(t, request) {
  const server = createServer(token, request);
  const client = new Client({ name: "test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  t.after(async () => { await client.close(); await server.close(); });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

test("all seven tools: discovery, bearer header, exact routes, and JSON results", async (t) => {
  const calls = [];
  const body = { status: 200, success: true, data: { synthetic: true } };
  const client = await connect(t, async (url, options) => {
    calls.push(url);
    assert.equal(options.method, "GET");
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.equal(options.headers.Accept, "application/json");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json(body);
  });
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [...cases.map(([name]) => name), "lookup_vehicle"].sort());
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.equal(JSON.stringify(tool).includes(token), false);
  }
  for (const [name, field, number, path] of cases) {
    const result = await client.callTool({ name, arguments: { [field]: number } });
    assert.ok(!result.isError);
    assert.deepEqual(result.structuredContent, body);
    assert.deepEqual(JSON.parse(result.content[0].text), body);
    assert.equal(calls.at(-1), `https://api.factiliza.com/v1/${path}/${number}`);
  }
  assert.equal(calls.length, 6);
});

test("invalid input is rejected before any request, without normalization", async (t) => {
  let calls = 0;
  const client = await connect(t, async () => { calls++; throw new Error("must not run"); });
  for (const [name, field, number] of cases) {
    for (const invalid of ["", " 12345678", "12345678 ", "../secret", "１２３４５６７８", 12345678, "1".repeat(21)]) {
      const result = await client.callTool({ name, arguments: { [field]: invalid } });
      assert.equal(result.isError, true);
    }
    assert.equal((await client.callTool({ name, arguments: { [field]: number, apiKey: token } })).isError, true);
    assert.equal((await client.callTool({ name, arguments: {} })).isError, true);
  }
  assert.equal(calls, 0);
});

test("HTTP, API, timeout, redirect, and malformed-body errors are safe and never retried", async (t) => {
  let calls = 0;
  let respond;
  const client = await connect(t, async () => { calls++; return respond(); });
  const failures = [
    ...[400, 401, 403, 404, 429, 500, 302].map((status) => () => new Response(token, { status })),
    () => Response.json({ success: false, message: token }),
    () => Response.json({ status: 400, message: token }),
    () => new Response(`not JSON ${token}`),
    () => Response.json(null),
    () => Response.json([]),
    () => { throw new DOMException(token, "TimeoutError"); },
    () => { throw new Error(`redirect blocked ${token}`); },
  ];
  for (const next of failures) {
    respond = next;
    const before = calls;
    const result = await client.callTool({ name: "lookup_dni", arguments: { dni: "00000001" } });
    assert.equal(result.isError, true);
    assert.equal(JSON.stringify(result).includes(token), false);
    assert.equal(calls, before + 1);
  }
  respond = () => Response.json({ status: 200, data: { reflected: token } });
  const result = await client.callTool({ name: "lookup_dni", arguments: { dni: "00000001" } });
  assert.equal(result.structuredContent.data.reflected, "[REDACTED]");
  assert.equal(JSON.stringify(result).includes(token), false);
});

test("vehicle combines both routes and preserves partial results without retries", async (t) => {
  let statuses;
  let calls;
  const client = await connect(t, async (url, options) => {
    calls.push(url);
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    const status = statuses[url.includes("/soat/") ? 1 : 0];
    if (status === "timeout") throw new DOMException(token, "TimeoutError");
    if (status === "invalid") return new Response(token);
    return status === 200 ? Response.json({ status: 200, data: { synthetic: true } })
      : new Response(token, { status });
  });
  for (statuses of [[200, 200], [200, 403], [404, 200], [500, 429], ["timeout", 200], [200, "invalid"]]) {
    calls = [];
    const result = await client.callTool({ name: "lookup_vehicle", arguments: { plate: "AAA-001" } });
    const [vehicleOK, soatOK] = statuses.map((status) => status === 200);
    assert.equal(result.isError, !(vehicleOK && soatOK));
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    const { success, partial, data } = result.structuredContent;
    assert.equal(success, vehicleOK && soatOK);
    assert.equal(partial, vehicleOK !== soatOK);
    assert.equal(data.plate, "AAA-001");
    for (const [part, ok] of [[data.vehicle, vehicleOK], [data.soat, soatOK]]) {
      assert.equal(part.success, ok);
      if (ok) assert.deepEqual(part.response, { status: 200, data: { synthetic: true } });
      else assert.equal(typeof part.error, "string");
    }
    assert.equal(JSON.stringify(result).includes(token), false);
    assert.deepEqual(calls, [
      "https://api.factiliza.com/v1/placa/info/AAA-001",
      "https://api.factiliza.com/v1/placa/soat/AAA-001",
    ]);
  }
});

test("vehicle rejects invalid inputs before either paid request", async (t) => {
  let calls = 0;
  const client = await connect(t, async () => { calls++; throw new Error("must not run"); });
  for (const plate of ["", "abc123", " ABC123", "ABC123 ", "ABC/123", "../secret", "-ABC123", "ABC123-", "A--B", "A".repeat(13), "ＡBC123", 123456]) {
    assert.equal((await client.callTool({ name: "lookup_vehicle", arguments: { plate } })).isError, true);
  }
  for (const input of [{}, { plate: "ABC123", extra: true }]) {
    assert.equal((await client.callTool({ name: "lookup_vehicle", arguments: input })).isError, true);
  }
  assert.equal(calls, 0);
});

test("credentials are required; actual stdio process initializes and lists tools", async (t) => {
  for (const key of [undefined, "", "Bearer secret", " secret", "secret\n", "secret\r\ninjected: value"]) {
    assert.throws(() => createServer(key), /FACTILIZA_API_KEY/);
  }
  const home = mkdtempSync(join(tmpdir(), "factiliza-test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.FACTILIZA_API_KEY;
  const missing = spawnSync(process.execPath, ["server.js"], { env, encoding: "utf8", timeout: 5000 });
  assert.equal(missing.status, 1);
  assert.equal(missing.stdout, "");
  assert.match(missing.stderr, /FACTILIZA_API_KEY/);
  const directory = join(home, ".config/factiliza-query-mcp");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  writeFileSync(join(directory, "credentials.env"), `FACTILIZA_API_KEY=${token}\n`, { mode: 0o600 });
  const invalidOverride = spawnSync(process.execPath, ["server.js"], {
    env: { ...env, FACTILIZA_API_KEY: "" }, encoding: "utf8", timeout: 5000,
  });
  assert.equal(invalidOverride.status, 1, "An explicitly invalid env key must not fall back to the file");
  const fileClient = new Client({ name: "file-credential-test", version: "1.0.0" });
  t.after(() => fileClient.close());
  await fileClient.connect(new StdioClientTransport({
    command: process.execPath, args: ["server.js"], env, stderr: "pipe",
  }));
  assert.equal((await fileClient.listTools()).tools.length, 7);
  const client = new Client({ name: "stdio-test", version: "1.0.0" });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ["server.js"], env: { FACTILIZA_API_KEY: token }, stderr: "pipe",
  }));
  assert.equal((await client.listTools()).tools.length, 7);
});
