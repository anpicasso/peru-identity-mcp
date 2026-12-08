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
  ["lookup_vehicle", "plate", "AAA-001", "placa/info"],
  ["lookup_soat", "plate", "AAA-001", "placa/soat"],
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

test("eight GET tools: discovery, bearer header, exact routes, and JSON results", async (t) => {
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
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [...cases.map(([name]) => name), "lookup_sunat_cpe"].sort());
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
  assert.equal(calls.length, 8);
});

const cpeInput = {
  issuer_ruc: "20000000001", document_type: "03", series: "B001",
  number: "00000001", issue_date: "29/02/2024", total: "10.50",
};

test("CPE preserves exact POST fields, responses, and safe single-request failures", async (t) => {
  const calls = [];
  let respond = () => Response.json({ status: 200, data: { comprobante_estado_descripcion: "ACEPTADO", reflected: token } });
  const client = await connect(t, async (url, options) => {
    calls.push({ url, options });
    return respond();
  });
  const result = await client.callTool({ name: "lookup_sunat_cpe", arguments: cpeInput });
  assert.equal(result.isError, false);
  assert.deepEqual(result.structuredContent, { status: 200, data: { comprobante_estado_descripcion: "ACEPTADO", reflected: "[REDACTED]" } });
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  assert.equal(calls.length, 1);
  for (const next of [
    ...[400, 401, 403, 429, 500, 302].map((status) => () => new Response(token, { status })),
    () => Response.json({ success: false, message: token }),
    () => Response.json({ status: 400, message: token }),
    () => Response.json(null), () => Response.json([]), () => new Response(token),
    () => { throw new DOMException(token, "TimeoutError"); },
    () => { throw new DOMException(token, "AbortError"); },
  ]) {
    respond = next;
    const before = calls.length;
    const failure = await client.callTool({ name: "lookup_sunat_cpe", arguments: cpeInput });
    assert.equal(failure.isError, true);
    assert.equal(JSON.stringify(failure).includes(token), false);
    assert.equal(calls.length, before + 1);
  }
  // Check outside the request callback so production error handling cannot swallow assertions.
  for (const { url, options } of calls) {
    assert.equal(url, "https://api.factiliza.com/v1/sunat/cpe");
    assert.equal(options.method, "POST");
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.equal(options.headers.Accept, "application/json");
    assert.equal(options.headers["Content-Type"], "application/json");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    assert.deepEqual(JSON.parse(options.body), {
      ruc_emisor: cpeInput.issuer_ruc, codigo_tipo_documento: "03", serie_documento: "B001",
      numero_documento: "00000001", fecha_emision: "29/02/2024", total: "10.50",
    });
  }
});

test("CPE rejects malformed identifiers, dates, amounts, and extra/missing fields before billing", async (t) => {
  let calls = 0;
  const client = await connect(t, async () => { calls++; return Response.json({ status: 200 }); });
  for (const [field, values] of Object.entries({
    issuer_ruc: ["2000000000", " 20000000001", "２０００００００００１", 20000000001],
    document_type: ["3", "003", " 03", 3],
    series: ["b001", "B01", "B0001", " B01", "../x"],
    number: ["0", "000", "123456789", "-1", "1.0", 1],
    issue_date: ["01/01/0000", "29/02/2025", "29/02/1900", "31/04/2026", "00/12/2026", "01/13/2026", "7/12/2026", "2026-12-07", "07/12/2026 "],
    total: ["-1", "10.501", "1e1", "NaN", "Infinity", "10,50", "S/10.50", "10.50 ", "1".repeat(19), 10.50],
  })) {
    for (const value of ["", null, ...values]) {
      assert.equal((await client.callTool({ name: "lookup_sunat_cpe", arguments: { ...cpeInput, [field]: value } })).isError, true);
    }
    const missing = { ...cpeInput };
    delete missing[field];
    assert.equal((await client.callTool({ name: "lookup_sunat_cpe", arguments: missing })).isError, true);
  }
  assert.equal((await client.callTool({ name: "lookup_sunat_cpe", arguments: { ...cpeInput, extra: true } })).isError, true);
  assert.equal(calls, 0);
  for (const issue_date of ["29/02/2000", "07/12/2026"]) {
    assert.equal((await client.callTool({ name: "lookup_sunat_cpe", arguments: { ...cpeInput, issue_date, total: "0.00" } })).isError, false);
  }
  assert.equal(calls, 2);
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

test("vehicle and SOAT make independent requests, preserve JSON, and never retry failures", async (t) => {
  const calls = [];
  let status = 200;
  const body = { status: 200, success: true, data: { synthetic: true, reflected: token } };
  const client = await connect(t, async (url) => {
    calls.push(url);
    if (status === "timeout") throw new DOMException(token, "TimeoutError");
    if (status === "invalid") return new Response(token);
    return status === 200 ? Response.json(body) : new Response(token, { status });
  });
  for (const [name, path] of [["lookup_vehicle", "placa/info"], ["lookup_soat", "placa/soat"]]) {
    for (status of [200, 403, 404, 429, 500, "timeout", "invalid"]) {
      calls.length = 0;
      const result = await client.callTool({ name, arguments: { plate: "AAA-001" } });
      assert.equal(result.isError, status !== 200);
      assert.equal(JSON.stringify(result).includes(token), false);
      if (status === 200) {
        assert.deepEqual(result.structuredContent, {
          status: 200, success: true, data: { synthetic: true, reflected: "[REDACTED]" },
        });
        assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
      }
      assert.deepEqual(calls, [`https://api.factiliza.com/v1/${path}/AAA-001`]);
    }
  }
});

test("vehicle and SOAT reject invalid inputs before any paid request", async (t) => {
  let calls = 0;
  const client = await connect(t, async () => { calls++; throw new Error("must not run"); });
  for (const name of ["lookup_vehicle", "lookup_soat"]) {
    for (const plate of ["", "abc123", " ABC123", "ABC123 ", "ABC/123", "../secret", "-ABC123", "ABC123-", "A--B", "A".repeat(13), "ＡBC123", 123456]) {
      assert.equal((await client.callTool({ name, arguments: { plate } })).isError, true);
    }
    for (const input of [{}, { plate: "ABC123", extra: true }]) {
      assert.equal((await client.callTool({ name, arguments: input })).isError, true);
    }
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
  assert.equal((await fileClient.listTools()).tools.length, 9);
  const client = new Client({ name: "stdio-test", version: "1.0.0" });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ["server.js"], env: { FACTILIZA_API_KEY: token }, stderr: "pipe",
  }));
  assert.equal((await client.listTools()).tools.length, 9);
});
