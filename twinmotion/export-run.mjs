// Shared by pano.mjs and video.mjs: schema lookup, a dry-run printer, and an export call raced
// against a watchdog (timeout, or Twinmotion dying) while peak GPU memory is logged.
import { listTools, call } from './tm.mjs';
import { alive, crashed, memWatch } from './session.mjs';

// The tool's input schema if the server lists the tool directly (2027.1 may only list the
// call_tool wrapper: then this returns null and you check the arguments by hand).
export async function schemaOf(tool) {
  const t = (await listTools()).find((x) => x.name === tool);
  return t?.inputSchema || null;
}

// Warn about argument names the schema doesn't know (catches renamed parameters early).
export function checkArgs(tool, schema, args) {
  if (!schema?.properties) {
    console.log(`note: no schema listed for ${tool}; sending ${JSON.stringify(args)} as written (UNTESTED)`);
    return;
  }
  const known = new Set(Object.keys(schema.properties));
  const unknown = Object.keys(args).filter((k) => !known.has(k));
  const missing = (schema.required || []).filter((k) => !(k in args));
  if (unknown.length || missing.length) {
    console.log(`WARNING ${tool}: unknown args [${unknown.join(', ')}], missing required [${missing.join(', ')}]. Schema properties: ${[...known].join(', ')}`);
    console.log('Fix with --args \'{"name": value}\' (merged over the defaults).');
  }
}

export async function exportWithWatchdog(tool, args, { timeoutS, memLog }) {
  const watch = memWatch(memLog);
  const t0 = Date.now();
  const exportCall = call(tool, args, { timeoutS });
  let exporting = true;
  const deathCheck = (async () => {
    while (exporting) {
      await new Promise((r) => setTimeout(r, 5000));
      if (exporting && (crashed() || !(await alive()))) {
        throw new Error('Twinmotion died during export (GPU out of memory?)');
      }
    }
  })();
  try {
    await Promise.race([exportCall, deathCheck]);
  } finally {
    exporting = false;
    exportCall.catch(() => {});
    deathCheck.catch(() => {});
  }
  const peak = watch.stop();
  return { seconds: Math.round((Date.now() - t0) / 1000), peak };
}

export async function findMediaGuid(name) {
  const all = [];
  let offset = 0;
  for (;;) {
    const r = await call('ListAllMedias', { offset, limit: 50 }, { read: true });
    all.push(...(r.items || []));
    if (!r.nextOffset || r.nextOffset <= offset) {
      break;
    }
    offset = r.nextOffset;
  }
  const hit = all.find((m) => m.name === name);
  return { guid: hit?.guid || null, all };
}
