// pano.mjs / video.mjs --dry-run against a fake Twinmotion MCP server: they read the tool schema
// and warn about argument names the schema doesn't know, without restarting or exporting anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const run = (args, env) =>
  new Promise((resolve) => {
    execFile('node', args, { cwd: ROOT, env: { ...process.env, ...env }, timeout: 30000 }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, out: stdout + stderr }));
  });

test('pano.mjs and video.mjs --dry-run read the schema and flag unknown arguments', async () => {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const msg = body ? JSON.parse(body) : {};
      const reply = (result) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }));
      };
      if (msg.method === 'initialize') {
        res.setHeader('Mcp-Session-Id', 'sess-d');
        return reply({ protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'fake' } });
      }
      if (!msg.id) {
        res.writeHead(202);
        return res.end();
      }
      if (msg.method === 'tools/list') {
        return reply({
          tools: [
            { name: 'ExportImage', inputSchema: { type: 'object', properties: { mediaName: {}, outputFolder: {}, fileName: {}, format: {}, bOverwrite: {}, width: {}, height: {} }, required: ['mediaName'] } },
            { name: 'CreatePanoramaSet', inputSchema: { type: 'object', properties: { name: {}, location: {} }, required: ['name', 'location'] } },
            { name: 'ExportVideo', inputSchema: { type: 'object', properties: { mediaName: {}, outputFolder: {}, fileName: {} }, required: ['mediaName'] } },
          ],
        });
      }
      calls.push(msg.params?.name);
      reply({ isError: true, content: [{ type: 'text', text: 'dry run must not call tools' }] });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const env = { TM_MCP_URL: `http://127.0.0.1:${server.address().port}/mcp`, TM_SESSION_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tmd-')), 's.json') };
  try {
    const p = await run(['twinmotion/pano.mjs', '--dry-run', '--project', 'x.tm', '--media', 'kitchen_360', '--name', 'kitchen', '--out', os.tmpdir(), '--create', '3,-4,1.5,0'], env);
    assert.equal(p.code, 0, p.out);
    assert.match(p.out, /CreatePanoramaSet: unknown args \[positionMeters, yawDegrees\], missing required \[location\]/);
    assert.match(p.out, /ExportImage would get: .*"width":8192,"height":4096/);
    const v = await run(['twinmotion/video.mjs', '--dry-run', '--project', 'x.tm', '--media', 'exterior', '--name', '01', '--out', os.tmpdir()], env);
    assert.equal(v.code, 0, v.out);
    assert.match(v.out, /ExportVideo: unknown args \[.*width.*\]/);
    assert.deepEqual(calls, [], 'no tool was called');
  } finally {
    server.close();
  }
});
