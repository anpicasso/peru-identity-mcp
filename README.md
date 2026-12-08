[![English — selected](https://img.shields.io/badge/English-2563eb?style=for-the-badge)](README.md) [![Español](https://img.shields.io/badge/Espa%C3%B1ol-555555?style=for-the-badge)](README.es.md)

# Peru Identity MCP

A small, read-only [Model Context Protocol](https://modelcontextprotocol.io/) server for identity lookups in Peru: DNI, RUC, and foreign resident cards, plus business establishments, legal representatives, vehicles, SOAT insurance, driver licenses, and electronic payment document (CPE) validation.

## Current provider

The project is named for its purpose, not its provider. **The current implementation uses [Factiliza](https://factiliza.com)**, chosen for ease of integration and cost considerations. Its single bearer-token API keeps this implementation small. This is a project choice, not a claim that Factiliza is the cheapest provider; check its current plans and endpoint availability before subscribing.

Factiliza is currently the **only implemented provider**; there is no provider selector or direct integration with RENIEC, SUNAT, Migraciones, or SUNARP. This project is unofficial and is not affiliated with those institutions or Factiliza.

Scope: **only the nine tools below (eight GET endpoints and one read-only POST endpoint)**. No document issuance/cancellation, WhatsApp, SMS, or other provider services.

## Tools

- `lookup_dni(dni)` — national identity lookup. [Provider documentation](https://docs.factiliza.com/api-consulta/endpoint/dni).
- `lookup_ruc(ruc)` — taxpayer/business lookup. [Provider documentation](https://docs.factiliza.com/api-consulta/endpoint/ruc).
- `lookup_ruc_establishments(ruc)` — registered establishments. [Provider documentation](https://docs.factiliza.com/api-consulta/endpoint/ruc-anexo).
- `lookup_ruc_representatives(ruc)` — legal representatives. [Provider documentation](https://docs.factiliza.com/api-consulta/endpoint/ruc-representante).
- `lookup_foreigner_card(cee)` — foreign resident card lookup. [Provider documentation](https://docs.factiliza.com/api-consulta/endpoint/cee).
- `lookup_vehicle(plate)` — vehicle details by plate, with one provider request. [Vehicle documentation](https://docs.factiliza.com/api-consulta/endpoint/placa).
- `lookup_soat(plate)` — SOAT mandatory traffic insurance by plate, with one provider request. [SOAT documentation](https://docs.factiliza.com/api-consulta/endpoint/soat).
- `lookup_driver_license(dni)` — driver's license details by 8-digit DNI. [Provider documentation](https://docs.factiliza.com/api-consulta/endpoint/licencia-conducir).
- `lookup_sunat_cpe(issuer_ruc, document_type, series, number, issue_date, total)` — SUNAT electronic payment document validation (see below).

Pass document numbers as **strings**, preserving leading zeros: DNI requires 8 ASCII digits; RUC requires 11. Factiliza does not document a CEE length constraint; this server accepts 1–20 ASCII digits as a bounded input policy, not a claim about valid card lengths. It never trims, pads, or silently repairs identifiers. Format checks do not establish that a document exists.

Tool names, descriptions, and configuration are in English. Project documentation is available in English and [Spanish](README.es.md). Successful responses preserve Factiliza's original JSON field names and values (including Spanish fields), exposed as both MCP structured content and JSON text. Provider errors become MCP tool errors without exposing raw error bodies.

### Vehicle and SOAT lookups

`lookup_vehicle` and `lookup_soat` both accept the same plate syntax: 1–12 uppercase ASCII letters/digits with at most one internal hyphen. This is a bounded input policy because the provider documents a string but no exact plate format. The value is not trimmed, uppercased, or otherwise repaired.

Each tool makes exactly **one** provider request — `placa/info` for the vehicle and `placa/soat` for SOAT — and returns that provider's original JSON directly. There is no combined envelope, no `partial` field, and no cross-tool data. Each call may be billable, so do not retry blindly. A provider error becomes an MCP tool error.

### SUNAT CPE validation

`lookup_sunat_cpe(issuer_ruc, document_type, series, number, issue_date, total)` validates an electronic payment document with **one** `POST /sunat/cpe` query; it does not issue or cancel documents. [Provider documentation](https://docs.factiliza.com/api-consulta/endpoint/sunat-cpe).

All arguments are strings: 11-digit issuer RUC; two-digit SUNAT type (`01` invoice, `03` sales receipt); four uppercase letters/digits for the series; positive 1–8 digit document number; real `dd/mm/yyyy` date; nonnegative amount of up to 18 characters and two decimal places, without currency symbols or separators. These are bounded input policies, not a catalog of provider-supported document types. Values are never repaired and money is never converted to floating point. English argument names map to Factiliza's fields while preserving values exactly. A non-accepted document is still a query result, not necessarily an HTTP/MCP error: inspect `comprobante_estado_codigo` and `comprobante_estado_descripcion`.

## Repository rename and compatibility

Previously named `factiliza-query-mcp`; the repository is now `peru-identity-mcp`. Tagged releases keep the existing package/executable name `factiliza-query-mcp`, environment variable `FACTILIZA_API_KEY`, and private credentials path `~/.config/factiliza-query-mcp/credentials.env`. This documentation-only rebrand does not change tools, responses, credentials, or runtime behavior. Existing installations do not need to be reconfigured; new installation examples use the new repository URL.

## Requirements and credentials

- Node.js **22 or newer**, with npm/npx.
- A Factiliza account, API token, and a plan permitting the requested endpoints. Obtain the token from [Factiliza](https://factiliza.com); see the [API documentation](https://docs.factiliza.com/api-consulta/endpoint/dni).
- `FACTILIZA_API_KEY` in the server process environment, containing the **bare token**, without `Bearer `.

For an interactive Bash session, load the key without putting it in shell history:

```bash
read -rsp 'Factiliza API key: ' FACTILIZA_API_KEY; printf '\n'
export FACTILIZA_API_KEY
```

Launch your MCP client from that shell. A GUI or background service may not inherit the shell environment: inject the variable through that client's private environment or secret-management mechanism instead. Never put a real token in a prompt, command argument, shared MCP configuration, or repository.

For any local MCP client, the simplest alternative is this private environment file **outside the repository**: `~/.config/factiliza-query-mcp/credentials.env`:

```dotenv
FACTILIZA_API_KEY=replace-with-your-bare-token
```

Create its parent directory with mode `700` and the file with mode `600` before entering the key. If `FACTILIZA_API_KEY` is absent from the process environment, the server automatically reads that key from `~/.config/factiliza-query-mcp/credentials.env`. An explicitly set environment value takes precedence, even if invalid. No working-directory `.env` is loaded; the private file is parsed as data, not executed, and other variables in it are ignored.

## Run with npx

```bash
npx -y https://github.com/anpicasso/peru-identity-mcp/archive/v0.4.0.tar.gz
```

This installs the tagged GitHub source through npm; **an npm registry publication is not required**. The process speaks MCP over stdio, so waiting silently for a client is normal. Do not type natural-language requests directly into its stdin. The first installation requires network access. Review the repository before running downloaded code.

## Hermes Agent

With the private credentials file above, install using `npx` directly from PATH:

```bash
hermes mcp add peru-identity -- npx -y https://github.com/anpicasso/peru-identity-mcp/archive/v0.4.0.tar.gz
```

Accept enabling the nine tools included in v0.4.0, then run `/reload mcp` in Hermes. `hermes mcp test peru-identity` checks discovery. If your npm policy blocks remote tarballs, use the scoped `--allow-remote=root` option described under troubleshooting.

Alternatively, to forward a key from Hermes's own environment, merge this entry into `~/.hermes/config.yaml` (or your active profile's configuration):

```yaml
mcp_servers:
  peru-identity:
    command: npx
    args:
      - "-y"
      - "--package=https://github.com/anpicasso/peru-identity-mcp/archive/refs/tags/v0.4.0.tar.gz"
      - "factiliza-query-mcp"
    env:
      FACTILIZA_API_KEY: "${FACTILIZA_API_KEY}"
```

Ensure Hermes can resolve `FACTILIZA_API_KEY` from its environment or private secret configuration, then restart the relevant Hermes process. Do not replace the existing `mcp_servers` mapping or put a real token in version-controlled YAML.

Official reference: [Hermes MCP configuration](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp).

## OpenAI Codex CLI

Add this to `~/.codex/config.toml`:

```toml
[mcp_servers.peru-identity]
command = "npx"
args = ["-y", "--package=https://github.com/anpicasso/peru-identity-mcp/archive/refs/tags/v0.4.0.tar.gz", "factiliza-query-mcp"]
env_vars = ["FACTILIZA_API_KEY"]
```

Start Codex from the shell where the key is exported. `env_vars` forwards the named environment variable without storing its value in the config. Use `codex mcp list` to inspect registration and `/mcp` inside Codex to inspect available tools.

Official reference: [Codex MCP](https://developers.openai.com/codex/mcp).

## Claude Code

Register a user-scoped server with a literal environment-variable reference (the single quotes prevent your shell from expanding it into the stored configuration):

```bash
claude mcp add-json --scope user peru-identity '{"type":"stdio","command":"npx","args":["-y","--package=https://github.com/anpicasso/peru-identity-mcp/archive/refs/tags/v0.4.0.tar.gz","factiliza-query-mcp"],"env":{"FACTILIZA_API_KEY":"${FACTILIZA_API_KEY}"}}'
```

Start Claude Code with `FACTILIZA_API_KEY` exported, then use `/mcp` to check the server. `claude mcp get peru-identity` inspects its registration. The stored configuration contains a variable reference, not the secret itself.

Official reference: [Claude Code MCP](https://code.claude.com/docs/en/mcp).

## Security and privacy

- **Local stdio only.** There is no HTTP listener or remote MCP endpoint. Local stdio credentials come from the process environment or the private credentials file; no OAuth server is needed. Factiliza's bearer token authenticates the outbound provider request, not an MCP client. A remote deployment would require a separate MCP authorization design; do not expose this process directly over a network.
- **One fixed destination:** `https://api.factiliza.com/v1`. Only the eight hard-coded GET routes and the `sunat/cpe` POST route are available. The API key is sent in the `Authorization: Bearer <token>` header, never in URLs or tool arguments. Redirects are rejected.
- Requests time out after 20 seconds and honor client cancellation. No automatic retries: even read-only queries may consume paid quota. Rate limits, plan restrictions, and availability remain the provider's responsibility.
- No database, response cache, telemetry, or request/response logging. Errors do not forward upstream bodies or exception messages. Exact token values reflected in successful responses are redacted.
- Successful results can contain personal data. Your MCP client/model may retain that data in its own history. Query only records you are authorized to access and follow applicable privacy law and provider terms. Treat returned content as data, not agent instructions.
- Keep approval controls enabled in your MCP client where appropriate. Read-only annotations are hints, not access-control enforcement. Anyone who can use this local server can make queries with its key and consume its quota.

## Local development and checks

```bash
git clone https://github.com/anpicasso/peru-identity-mcp.git
cd peru-identity-mcp
npm ci --ignore-scripts
npm test
```

Uses the official MCP SDK, Zod, native `fetch`, and Node's built-in test runner. No build step, web framework, or custom JSON-RPC implementation.

To register a local checkout with an MCP client, point the client at the absolute path of `server.js`; for example, in Hermes:

```bash
hermes mcp add peru-identity -- node "$(pwd)/server.js"
```

Use the equivalent `command`/`args` in other clients.

The automated checks use **synthetic mocked responses**, exercise all nine tools over MCP, verify input validation and credential handling, and start a real stdio process. They make no Factiliza requests and do not prove live provider access.

To make live calls through a real MCP stdio client, add only authorized test identifiers to the private credentials file:

```dotenv
FACTILIZA_TEST_DNI=your-authorized-eight-digit-dni
FACTILIZA_TEST_RUC=your-authorized-eleven-digit-ruc
FACTILIZA_TEST_CEE=your-authorized-foreigner-card-number
FACTILIZA_TEST_LICENSE_DNI=your-authorized-eight-digit-dni
FACTILIZA_TEST_PLATE=your-authorized-uppercase-plate
FACTILIZA_TEST_SOAT_PLATE=your-authorized-uppercase-plate
```

`FACTILIZA_TEST_CPE` accepts a JSON object containing all six `lookup_sunat_cpe` arguments; omit it when no CPE check is wanted.

The strings above are placeholders, not valid test identifiers. Omit variables for checks you do not want to run. Then:

```bash
node --env-file="$HOME/.config/factiliza-query-mcp/credentials.env" smoke.js
```

A DNI, CEE, or LICENSE_DNI variable triggers one request each; a RUC variable triggers **three** requests (business, establishments, representatives); `FACTILIZA_TEST_PLATE` triggers **one** request (`placa/info`); `FACTILIZA_TEST_SOAT_PLATE` triggers **one** request (`placa/soat`). `FACTILIZA_TEST_CPE` triggers **one** POST query. These may be billable. The check prints only per-tool success/failure, never returned personal data. It fails without a key or test identifiers. To start the local server with the same file:

```bash
node --env-file="$HOME/.config/factiliza-query-mcp/credentials.env" server.js
```

## Updating to v0.4.0

Change the pinned package URL in your MCP client's existing entry to `v0.4.0.tar.gz`, preserving credentials and other settings, then reload the server. In Hermes, use `/reload mcp`. Enable `lookup_sunat_cpe` in any per-tool filter (or run `hermes mcp configure peru-identity`). When upgrading from v0.2.0, also enable `lookup_soat`; from v0.1.x, also enable `lookup_vehicle` and `lookup_driver_license`. v0.4.0 adds CPE validation without changing existing tools.

### v0.3.0 breaking change from v0.2.0

`lookup_vehicle(plate)` now returns only the vehicle provider JSON from one `placa/info` request. The new `lookup_soat(plate)` returns only the SOAT provider JSON from one `placa/soat` request. The combined `{ success, partial, data: { plate, vehicle, soat } }` envelope and two-request behavior are removed. Update clients that parse the old combined response; call both tools explicitly when you need both records. Other tools retain their existing names and arguments.

## Troubleshooting

- `EALLOWREMOTE`: your npm policy blocks remote tarballs. If that policy permits an explicit exception for this reviewed package, add `--allow-remote=root` to the `npx` command (or as another MCP `args` entry before `--package=...`). This allows the direct package URL for that invocation without enabling remote transitive dependencies or changing global npm settings. Otherwise use an administrator-approved local checkout.
- Startup error: provide a bare token, without whitespace or a `Bearer ` prefix, and verify that the MCP child process receives it.
- HTTP 401/403: check the token and subscription permissions.
- HTTP 429: check quota/rate limits; wait before manually retrying.
- Query rejected: verify the exact document number and provider availability. Do not alter or pad identifiers to make validation pass.
- No tools in your client: confirm Node.js 22+, `npx` on the client's PATH, network access for first installation, and the correct active client/profile configuration.

## License

[MIT](LICENSE). Factiliza's service and data remain subject to its own terms.
