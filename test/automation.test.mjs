// Plumbing tests for the Twinmotion MCP client (against a fake local server) and the SketchUp
// queue runner (against a fake watcher). They prove the protocol handling, not the apps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

test('tm.mjs: session, tool list, direct call, wrapped call, SSE replies, tool errors', async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const msg = body ? JSON.parse(body) : {};
      seen.push({ method: msg.method, session: req.headers['mcp-session-id'], params: msg.params });
      const reply = (result, sse = false) => {
        const payload = JSON.stringify({ jsonrpc: '2.0', id: msg.id, result });
        if (sse) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.end(`event: message\ndata: ${payload}\n\n`);
        } else {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(payload);
        }
      };
      if (msg.method === 'initialize') {
        res.setHeader('Mcp-Session-Id', 'sess-1');
        return reply({ protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'fake' } });
      }
      if (!msg.id) {
        res.writeHead(202);
        return res.end();
      }
      if (msg.method === 'tools/list') {
        return reply({ tools: [{ name: 'call_tool' }, { name: 'call_read_tool' }, { name: 'Ping' }] }, true);
      }
      if (msg.method === 'tools/call') {
        const { name, arguments: args } = msg.params;
        if (name === 'Ping') {
          return reply({ content: [{ type: 'text', text: JSON.stringify({ returnValue: 'pong' }) }] });
        }
        if (name === 'call_read_tool' && args.tool_name === 'GetSceneStatistics') {
          return reply({ content: [{ type: 'text', text: JSON.stringify({ returnValue: { triangleCount: 5 } }) }] }, true);
        }
        if (name === 'call_tool' && args.tool_name === 'ExportImage') {
          return reply({ isError: true, content: [{ type: 'text', text: 'no media named x' }] });
        }
      }
      reply({ content: [{ type: 'text', text: 'unknown' }], isError: true });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  process.env.TM_MCP_URL = `http://127.0.0.1:${port}/mcp`;
  process.env.TM_SESSION_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-')), 'session.json');
  try {
    const tm = await import('../twinmotion/tm.mjs');
    assert.equal(await tm.init(), 'sess-1');
    assert.equal(await tm.call('Ping'), 'pong');
    assert.deepEqual(await tm.call('GetSceneStatistics', {}, { read: true }), { triangleCount: 5 });
    await assert.rejects(tm.call('ExportImage', { mediaName: 'x' }), /no media named x/);
    assert.ok(seen.filter((s) => s.method === 'tools/call').every((s) => s.session === 'sess-1'), 'session header sent');
    const wrapped = seen.find((s) => s.params?.name === 'call_read_tool');
    assert.equal(wrapped.params.arguments.tool_name, 'GetSceneStatistics');
    assert.equal(await tm.reachable(), true);
  } finally {
    server.close();
  }
});

test('su.mjs run: queues the script with __LOG__ replaced and reads the result', async () => {
  const q = fs.mkdtempSync(path.join(os.tmpdir(), 'suq-'));
  // Fake watcher: like watcher.rb, picks up *.rb, renames to .done, "runs" it by writing the log.
  fs.writeFileSync(path.join(q, 'watcher.alive'), String(Math.floor(Date.now() / 1000)));
  const fake = setInterval(() => {
    fs.writeFileSync(path.join(q, 'watcher.alive'), String(Math.floor(Date.now() / 1000)));
    for (const f of fs.readdirSync(q).filter((x) => x.endsWith('.rb'))) {
      const src = fs.readFileSync(path.join(q, f), 'utf8');
      fs.renameSync(path.join(q, f), path.join(q, f.replace(/\.rb$/, '.done')));
      const log = src.match(/File\.open\('([^']+)'/)[1];
      if (src.includes('raise')) {
        fs.writeFileSync(path.join(q, f.replace(/\.rb$/, '.done.err')), 'RuntimeError: boom');
      } else {
        fs.writeFileSync(log, 'built 6 faces\ndone\n');
      }
    }
  }, 200);
  const script = path.join(q, '..', `s-${process.pid}.rb.txt`);
  const run = (code) =>
    new Promise((resolve) => {
      fs.writeFileSync(script, code);
      const p = spawn('node', [path.join(ROOT, 'sketchup', 'su.mjs'), 'run', script, '--timeout', '20'], { env: { ...process.env, SU_QUEUE: q } });
      let out = '';
      p.stdout.on('data', (d) => (out += d));
      p.on('close', (status) => resolve({ status, out }));
    });
  try {
    let r = await run("log = File.open('__LOG__', 'w')\nlog.puts 'x'\n");
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /OK\nbuilt 6 faces\ndone/);
    const queued = fs.readFileSync(path.join(q, 'a1.done'), 'utf8');
    assert.ok(!queued.includes('__LOG__') && queued.includes(path.join(q, 'a1.log').replaceAll('\\', '/')));
    r = await run("log = File.open('__LOG__', 'w')\nraise 'boom'\n");
    assert.equal(r.status, 1);
    assert.match(r.out, /FAILED[\s\S]*boom/);
  } finally {
    clearInterval(fake);
    fs.rmSync(script, { force: true });
  }
});
