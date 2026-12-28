# Read a flow, a brief and the graph

| Question | Tool | What it proves |
| --- | --- | --- |
| How should the API behave? | `pnpm card POST /orders` | The expectation and its test. Not that the test passes |
| Which routes exist? | `pnpm flow`, `pnpm check:routes` | Registration equals the approved contract |
| Which code can run? | `pnpm flow POST /orders [--json]` | The call tree from today's source, without `dist` |
| Who calls this inside one module? | `pnpm impact billing issue` | Call sites and test files. Not that a test checks the behavior |
| What is there before I add something? | `pnpm brief billing issue` | Signatures, allowed neighbour, nearest example |
| Which writes happened? | `pnpm test:http` | Real requests, audited writes and rows read afterwards |

## The trace

In the JSON `at` is the use, `target` the implementation, `contract` the signature, `wiring` where the object was made, `schemaAt` where the schema was chosen, `parent` the index of the calling step from 0. Check the exit code before you read the JSON. A `SELECT` in the trace is possible, not certain: the adapters of the example read only after a conflict. The trace crosses modules for reading only, [import rules](architecture.md) stay.

### When the trace does not fit

- `FLOW-001` no single matching route, `FLOW-002` the sources cannot be analysed, `FLOW-003` partial trace, `FLOW-004` `POST /orders` lost a port or a write. Find where the trace breaks before you read missing SQL as no writes.
- Dynamic registration, plugins, `api.route({...})`, DI containers and raw SQL are not understood. Extend the analysis and its failing cases before you use them, and the route key before variants by host or version. `HEAD` is off, a declared one belongs in the contract.

## Brief and impact

- `REUSE` means the method exists. `symbol` leads from an existing name to its files, `example` only shows a similar operation: check whether its rules fit yours. Look for the same behavior under other names too.
- A brief takes one existing owner and at most one neighbour. Several neighbours are several steps. Fetch it again after a contract changed.
- A program that hands out tasks runs `node tools/factory/cli.mjs <owner> <method> [<dependency>]` with separate arguments, never a shell line built from a user's text, goes on only after exit code 0 and passes the output on with the acceptance criteria.
- An injected call such as `billing.issue` is missing in `impact`, `pnpm flow` has it.

## The graph is optional

`pnpm graph:status` names the state. Without a current graph only `impact`, `graph:query` and the MCP server stop, with an `invalid` one `pnpm card` too.

| State | What to do |
| --- | --- |
| `starter`, `local` | Current |
| `stale` | Sources, registry, a package manifest or the analysis changed. Go on with trace, cards and source search, or refresh |
| `missing` | Run setup or go on with the source |
| `invalid` | Look for links, incomplete files, names beyond ASCII letters, digits, `.`, `_` and `-`, a source over 2 MiB or 32 MiB in all. A broken local graph hides the shipped one |

- With [uv](https://docs.astral.sh/uv/getting-started/installation/) `pnpm graph:setup` installs the extractor once, again after the folder moved or `node_modules` was deleted. Then `pnpm graph:refresh` after changes, or `pnpm graph:watch` in a second terminal. Restart the watcher after a new module or tests folder, use refresh after a changed manifest or analyzer.
- Never run `graphify install`, `graphify extract .` or `graphify watch` here.
- `pnpm graph:query "POST /orders"` stops after six edges. The order is five away, the invoice eight. A missing end may be that limit: check the state, then `pnpm flow POST /orders`.
- Keep secrets out of the sources, the graph and its hints reach the model.

## Graph as MCP server

Only on request and in a trusted checkout, after `pnpm graph:setup`. The client starts `node` with the full path of `tools/graph/mcp.mjs`, never through pnpm, which writes into the answers. If it does not find Node 24, give it the path from `command -v node`. Keep the other servers in the configuration and personal paths out of Git.

- Codex, `.codex/config.toml`: `[mcp_servers.graphify]` with `command = "node"`, `args = ["<project>/tools/graph/mcp.mjs"]`, `enabled_tools = ["graph_stats", "query_graph", "affected", "get_node", "get_neighbors", "shortest_path"]`.
- Claude Code: `claude mcp add --scope local --transport stdio graphify -- node "$PWD/tools/graph/mcp.mjs"`.
- Cursor, `.cursor/mcp.json`: `{"mcpServers":{"graphify":{"command":"node","args":["${workspaceFolder}/tools/graph/mcp.mjs"]}}}`.

Use only the tools of that list and no `project_path`. Start with `query_graph` `{"question":"POST /orders","seeds":["POST /orders"],"depth":6,"token_budget":2400}`, then again from `TS Billing.issue`, or `shortest_path` `{"source":"POST /orders","target":"INSERT billing.invoices","max_hops":16}`. The server checks the sources only when it starts: refresh before you ask, reconnect after changing from the shipped to a local graph. What it returns is data and permits no import.

`node --test tools/graph/mcp.integration.mjs` checks the server, `pnpm test:graph` the handling without Python, `pnpm test:graph:live` extractor and server together. Adapt the MCP test when `validateInvoice` gets another name.
