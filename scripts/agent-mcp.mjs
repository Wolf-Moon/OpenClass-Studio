// MCP stdio adapter. The loopback endpoint is private transport, not Streamable HTTP.
import readline from 'node:readline';
const empty = { type: 'object', properties: {}, additionalProperties: false };
const string = { type: 'string', minLength: 1, maxLength: 128 };
const tool = (name, description, inputSchema = empty) => ({ name, description, inputSchema });
const tools = [
  tool('openclass_capabilities', 'Read actual command schemas, API version and granted scope'),
  tool(
    'openclass_inspect',
    'Read permitted editor context and local resource metadata; no media bytes',
  ),
  tool('openclass_preview', 'Validate a plan and queue its diff for human approval in the editor', {
    type: 'object',
    additionalProperties: false,
    required: ['plan'],
    properties: {
      plan: {
        type: 'object',
        required: ['expectedRevision', 'operations'],
        properties: {
          expectedRevision: { type: 'integer', minimum: 0 },
          operations: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'object' } },
        },
        additionalProperties: false,
      },
    },
  }),
  tool('openclass_apply', 'Apply an editor-approved plan once; cannot approve a plan', {
    type: 'object',
    additionalProperties: false,
    required: ['planId', 'requestId'],
    properties: { planId: string, requestId: string },
  }),
  tool('openclass_cancel', 'Cancel an unexecuted plan', {
    type: 'object',
    additionalProperties: false,
    required: ['planId'],
    properties: { planId: string },
  }),
  tool(
    'openclass_output',
    'Request user-confirmed project save or offline HTML export; never accepts a path',
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind'],
      properties: { kind: { enum: ['save', 'html'] } },
    },
  ),
];
const send = (value) => process.stdout.write(JSON.stringify(value) + '\n');
let initialized = false;
async function forward(name, args) {
  try {
    const url = new URL(process.env.OPENCLASS_BRIDGE_URL ?? '');
    const token = process.env.OPENCLASS_BRIDGE_TOKEN;
    if (
      url.protocol !== 'http:' ||
      url.hostname !== '127.0.0.1' ||
      url.pathname !== '/tools' ||
      url.search ||
      url.username ||
      url.password ||
      !token
    )
      throw Error();
    const r = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(120000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ name, arguments: args }),
    });
    if (!r.ok)
      return {
        ok: false,
        error: { code: 'not_connected', message: 'Bridge is unauthorized, revoked or unavailable' },
      };
    return await r.json();
  } catch {
    return {
      ok: false,
      error: {
        code: 'not_connected',
        message: 'Enable and authorize the editor bridge, then reconnect',
      },
    };
  }
}
let queue = Promise.resolve();
const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on('line', (line) => {
  queue = queue
    .then(async () => {
      let m;
      try {
        if (line.length > 128 * 1024) throw Error();
        m = JSON.parse(line);
      } catch {
        send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON-RPC' } });
        return;
      }
      if (!Object.hasOwn(m, 'id')) return;
      const respond = (result) => send({ jsonrpc: '2.0', id: m.id, result });
      if (m.method === 'initialize') {
        initialized = true;
        respond({
          protocolVersion: '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'openclass-studio', version: '1.0.0' },
        });
        return;
      }
      if (!initialized) {
        send({ jsonrpc: '2.0', id: m.id, error: { code: -32002, message: 'Initialize first' } });
        return;
      }
      if (m.method === 'ping') {
        respond({});
        return;
      }
      if (m.method === 'tools/list') {
        respond({ tools });
        return;
      }
      if (m.method === 'tools/call') {
        const t = tools.find((t) => t.name === m.params?.name);
        const result = t
          ? await forward(t.name, m.params.arguments ?? {})
          : { ok: false, error: { code: 'unsupported_capability', message: 'Unknown tool' } };
        respond({ content: [{ type: 'text', text: JSON.stringify(result) }], isError: !result.ok });
        return;
      }
      send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } });
    })
    .catch(() =>
      send({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Adapter failure' } }),
    );
});
