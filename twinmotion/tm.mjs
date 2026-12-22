// Minimal client for Twinmotion's built-in MCP server (Twinmotion 2027.1+), localhost only.
// Turn the server on in Twinmotion: Edit > Preferences > Settings > MCP Server (docs/twinmotion.md).
// Your agent can also talk to the server directly as an MCP server; this client is for scripts
// (render queue, watchdog) that must run unattended.
//
// CLI:
//   node twinmotion/tm.mjs init                      start a session (saved to work/tm-session.json)
//   node twinmotion/tm.mjs tools                     list the server's tools (read their schemas first!)
//   node twinmotion/tm.mjs call <Tool> ['<json>'] [--read]
//   node twinmotion/tm.mjs stats                     scene statistics (triangles, video memory, fps)
// Env: TM_MCP_URL (default http://127.0.0.1:8100/mcp).
//
// Tool names and arguments differ between Twinmotion versions. This client calls a tool directly
// when the server lists it, and otherwise through the generic call_tool / call_read_tool wrapper
// that 2027.1 exposes. Always check "tools" output against what you send.
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const URL_ = process.env.TM_MCP_URL || 'http://127.0.0.1:8100/mcp';
const SESSION_FILE = process.env.TM_SESSION_FILE || path.join(ROOT, 'work', 'tm-session.json');
const PROTOCOL = '2025-06-18';
let session = null;
let toolNames = null;

function headers() {
  const h = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': PROTOCOL };
  if (session) {
    h['Mcp-Session-Id'] = session;
  }
  return h;
}

// Responses can be plain JSON or a server-sent-event stream; take the last JSON-RPC message.
async function parse(res) {
  const text = await res.text();
  if ((res.headers.get('content-type') || '').includes('text/event-stream')) {
    const datas = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter(Boolean);
    return datas.length ? JSON.parse(datas[datas.length - 1]) : null;
  }
  return text ? JSON.parse(text) : null;
}

export async function rpc(method, params, timeoutS = 900) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutS * 1000);
  try {
    const res = await fetch(URL_, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ jsonrpc: '2.0', id: Math.floor(Math.random() * 1e9), method, params }),
      signal: ctrl.signal,
    });
    if (res.status === 404 && session) {
      throw new Error('session expired (Twinmotion restarted?): run init again');
    }
    const body = await parse(res);
    if (body?.error) {
      throw new Error(`${method}: ${JSON.stringify(body.error)}`);
    }
    return body?.result;
  } finally {
    clearTimeout(timer);
  }
}

export async function init() {
  session = null;
  const res = await fetch(URL_, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'plan-to-walkthrough', version: '0.1' } },
    }),
  });
  session = res.headers.get('mcp-session-id');
  await parse(res);
  await fetch(URL_, { method: 'POST', headers: headers(), body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
  fs.mkdirSync(path.dirname(SESSION_FILE), { recursive: true });
  fs.writeFileSync(SESSION_FILE, JSON.stringify({ session, url: URL_, at: new Date().toISOString() }));
  toolNames = null;
  return session;
}

function loadSession() {
  if (session) {
    return;
  }
  try {
    const s = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
    if (s.url === URL_) {
      session = s.session;
    }
  } catch {
    // no saved session
  }
}

export async function listTools() {
  loadSession();
  const out = [];
  let cursor;
  do {
    const r = await rpc('tools/list', cursor ? { cursor } : {}, 60);
    out.push(...(r?.tools || []));
    cursor = r?.nextCursor;
  } while (cursor);
  return out;
}

function unwrap(result, tool) {
  const text = (result?.content || []).map((c) => c.text || '').join('');
  if (result?.isError) {
    throw new Error(`${tool}: ${text.slice(0, 800)}`);
  }
  if (result?.structuredContent) {
    return result.structuredContent.returnValue ?? result.structuredContent;
  }
  try {
    const j = JSON.parse(text);
    return j.returnValue ?? j;
  } catch {
    return text;
  }
}

// call('ExportImage', {...}) — read=true for tools that only read (lists, stats, info).
export async function call(tool, args = {}, { read = false, timeoutS = 900 } = {}) {
  loadSession();
  if (!session) {
    await init();
  }
  if (!toolNames) {
    toolNames = new Set((await listTools()).map((t) => t.name));
  }
  let result;
  if (toolNames.has(tool)) {
    result = await rpc('tools/call', { name: tool, arguments: args }, timeoutS);
  } else {
    const wrapper = read ? 'call_read_tool' : 'call_tool';
    if (!toolNames.has(wrapper)) {
      throw new Error(`server lists neither ${tool} nor ${wrapper}; run "node twinmotion/tm.mjs tools"`);
    }
    result = await rpc('tools/call', { name: wrapper, arguments: { tool_name: tool, arguments: args } }, timeoutS);
  }
  return unwrap(result, tool);
}

// Pages through a list tool that takes offset/limit (lists often page at 50 or 100).
export async function listAll(tool, args = {}, key = null, limit = 50) {
  const out = [];
  let offset = 0;
  for (;;) {
    const r = await call(tool, { ...args, offset, limit }, { read: true });
    const items = key ? r[key] : r.items || Object.values(r).find(Array.isArray) || [];
    out.push(...items);
    if (r.nextOffset && r.nextOffset > offset) {
      offset = r.nextOffset;
    } else if (!r.nextOffset && items.length === limit) {
      offset += limit;
    } else {
      break;
    }
  }
  return out;
}

// True when something answers on the MCP port. A dying Twinmotion can still answer for a
// while, so pair this with a process check (see session.mjs alive()).
export async function reachable() {
  try {
    await fetch(URL_, { method: 'POST', headers: headers(), body: '{}', signal: AbortSignal.timeout(3000) });
    return true;
  } catch {
    return false;
  }
}

// ---------- CLI ----------
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('tm.mjs')) {
  const [cmd, a, b, ...rest] = process.argv.slice(2);
  try {
    if (cmd === 'init') {
      console.log('session', await init());
    } else if (cmd === 'tools') {
      for (const t of await listTools()) {
        console.log(`${t.name}${t.description ? ' - ' + t.description.split('\n')[0].slice(0, 120) : ''}`);
      }
    } else if (cmd === 'schema') {
      const t = (await listTools()).find((x) => x.name === a);
      console.log(JSON.stringify(t || null, null, 2));
    } else if (cmd === 'call') {
      const read = [b, ...rest].includes('--read');
      const args = b && b !== '--read' ? JSON.parse(b) : {};
      console.log(JSON.stringify(await call(a, args, { read }), null, 2));
    } else if (cmd === 'stats') {
      console.log(JSON.stringify(await call('GetSceneStatistics', {}, { read: true }), null, 2));
    } else {
      console.log('usage: tm.mjs init | tools | schema <name> | call <Tool> [json] [--read] | stats');
      process.exit(cmd ? 1 : 0);
    }
  } catch (err) {
    console.error('ERROR ' + err.message);
    process.exit(2);
  }
}
