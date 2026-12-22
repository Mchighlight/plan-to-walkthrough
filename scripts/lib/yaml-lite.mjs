// A small YAML subset reader for inputs/manifest.yaml: nested maps (2-space indents),
// "- item" lists of scalars, quoted or plain scalars, true/false/numbers, # comments.
// No anchors, flow style or multi-line strings. Throws with a line number on anything else.

function scalar(raw) {
  let v = raw.trim();
  if (v.startsWith('"') || v.startsWith("'")) {
    const q = v[0];
    const end = v.indexOf(q, 1);
    if (end < 0) {
      throw new Error('unclosed quote');
    }
    return v.slice(1, end);
  }
  v = v.replace(/\s+#.*$/, '').trim();
  if (v === '' || v === '~' || v === 'null') {
    return null;
  }
  if (v === 'true') {
    return true;
  }
  if (v === 'false') {
    return false;
  }
  if (/^-?\d+(\.\d+)?$/.test(v)) {
    return Number(v);
  }
  return v;
}

export function parseYamlLite(text) {
  const lines = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (/^\s*(#.*)?$/.test(line)) {
      return;
    }
    if (/\t/.test(line.match(/^\s*/)[0])) {
      throw new Error(`line ${i + 1}: use spaces, not tabs`);
    }
    lines.push({ n: i + 1, indent: line.match(/^ */)[0].length, text: line.trim() });
  });
  let pos = 0;

  function block(indent) {
    if (pos >= lines.length) {
      return null;
    }
    if (lines[pos].text.startsWith('- ') || lines[pos].text === '-') {
      const list = [];
      while (pos < lines.length && lines[pos].indent === indent && lines[pos].text.startsWith('-')) {
        const l = lines[pos];
        list.push(scalar(l.text.slice(1)));
        pos++;
      }
      return list;
    }
    const map = {};
    while (pos < lines.length && lines[pos].indent === indent) {
      const l = lines[pos];
      const m = l.text.match(/^([A-Za-z0-9_.\-]+):(.*)$/);
      if (!m) {
        throw new Error(`line ${l.n}: expected "key: value"`);
      }
      pos++;
      const rest = m[2].replace(/^\s+#.*$/, '').trim();
      if (rest === '') {
        if (pos < lines.length && lines[pos].indent > indent) {
          map[m[1]] = block(lines[pos].indent);
        } else if (pos < lines.length && lines[pos].indent === indent && lines[pos].text.startsWith('-')) {
          map[m[1]] = block(indent); // list at the same indent as its key
        } else {
          map[m[1]] = null;
        }
      } else {
        map[m[1]] = scalar(rest);
      }
    }
    if (pos < lines.length && lines[pos].indent > indent) {
      throw new Error(`line ${lines[pos].n}: unexpected indent`);
    }
    return map;
  }

  const out = block(0);
  if (pos < lines.length) {
    throw new Error(`line ${lines[pos].n}: could not read`);
  }
  return out || {};
}
