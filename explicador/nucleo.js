// Lee los contratos de un crate de Rattle, los explica en español y los evalúa con datos concretos.
// Solo usa reglas fijas. Lo que no reconoce lo marca y lo deja como está escrito, sin adivinar.
(function (root) {
'use strict';

// ---- Lectura de AnTT

const LEVELS = [['→'], ['⊎'], ['×'], ['≡', '≢', '<', '≤', '>', '≥'], ['||'], ['&&'], ['∷', '++'], ['+', '-'], ['*', '/', '%'], ['^']];
const RIGHT = new Set(['→', '⊎', '×', '∷', '++', '||', '&&', '^']);
const OPS = new Set(LEVELS.flat());

function tokens(text) {
  const out = [];
  const re = /\s+|--[^\n]*|[()[\]{},;]|[^\s()[\]{},;]+/gu;
  for (const [it] of text.matchAll(re)) if (it.trim() && !it.startsWith('--')) out.push(it);
  return out;
}

function parse(text) {
  const ts = tokens(text);
  let at = 0;
  const fail = why => { throw new Error(why); };
  const take = it => ts[at] === it ? ts[at++] : fail(`esperaba ${it} y hay ${ts[at] ?? 'el final'}`);

  function binder(after) { // (x y : T) → o (x : T) ×
    if (ts[at] !== '(') return null;
    let i = at + 1; const names = [];
    while (ts[i] && /^[\p{L}_][^:]*$/u.test(ts[i]) && !OPS.has(ts[i])) names.push(ts[i++]);
    if (!names.length || ts[i] !== ':') return null;
    let depth = 1; const type = [];
    for (i++; i < ts.length; i++) {
      if (ts[i] === '(') depth++;
      if (ts[i] === ')' && --depth === 0) break;
      type.push(ts[i]);
    }
    if (ts[i + 1] !== after) return null;
    at = i + 2;
    return { names, type: type.join(' ') };
  }
  function level(n) {
    if (n === 0 || n === 2) {
      const b = binder(n ? '×' : '→');
      if (b) return { k: n ? 'some' : 'all', ...b, body: level(n) };
    }
    if (n === LEVELS.length) return apply();
    let left = level(n + 1);
    while (LEVELS[n].includes(ts[at])) {
      const op = ts[at++];
      const right = level(RIGHT.has(op) ? n : n + 1);
      left = { k: 'op', op, a: left, b: right };
      if (RIGHT.has(op)) break;
    }
    return left;
  }
  function apply() {
    const f = atom(), args = [];
    if (!f) fail(ts[at] ? `no reconozco «${ts[at]}» aquí` : 'falta algo al final');
    for (let a; (a = atom()); ) args.push(a);
    return args.length ? { k: 'app', f, args } : f;
  }
  function atom() {
    const t = ts[at];
    if (t === undefined || OPS.has(t) || [')', ']', '}', ',', ';', '{', '=', ':'].includes(t)) return null;
    if (t === '(') {
      at++;
      const items = [level(0)];
      while (ts[at] === ',') { at++; items.push(level(0)); }
      take(')');
      return items.length > 1 ? { k: 'tuple', items } : items[0];
    }
    if (t === '[') {
      at++;
      const items = [];
      while (ts[at] !== ']') { items.push(level(0)); if (ts[at] === ',') at++; else break; }
      take(']');
      return { k: 'list', items };
    }
    if (/^(0x[\da-fA-F_]+|\d[\d_]*)$/.test(t)) { at++; return { k: 'num', v: BigInt(t.replace(/_/g, '')) }; }
    if (!/^[\p{L}_¬][^\s]*$/u.test(t) || /^[λ∥◌∃∀]/u.test(t) || t.endsWith('.')) fail(`no conozco la notación «${t}»`);
    at++;
    return { k: 'name', n: t };
  }
  const tree = level(0);
  if (at < ts.length) fail(`no reconozco «${ts[at]}» aquí`);
  return tree;
}

// Las definiciones de specs/: cada una con su comentario, su tipo y sus ecuaciones.
function readSpecs(text) {
  const defs = {};
  let note = [], current = null;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (/^--/.test(line)) { note.push(line.replace(/^--\s?/, '')); current = null; continue; }
    if (!line.trim()) { note = []; continue; }
    while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) line += '\n' + lines[++i];
    const head = line.match(/^(?:(?:abbrev|unfoldable|pub)\s+)+([^\s:{]+)(?:\s*\{[^}]*\})*\s*:\s*([\s\S]+)$/);
    if (head) {
      current = head[1];
      defs[current] = { name: current, note: note.join(' '), type: head[2].trim(), rules: [], text: line };
      note = [];
      continue;
    }
    const eq = line.indexOf(' =');
    if (current && line.startsWith(current + ' ') && eq > 0) {
      const def = defs[current];
      def.text += '\n' + line;
      try {
        const left = parse(line.slice(0, eq));
        def.rules.push({ patterns: left.args ?? [], body: parse(line.slice(eq + 2)) });
      } catch (e) { def.broken = e.message; }
    } else current = null;
  }
  for (const def of Object.values(defs)) def.isClaim = /Type(\s+\S+)?$/.test(def.type);
  return defs;
}

// ---- Lectura de Rattle

function closing(text, from, open = '{', close = '}') {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    if (text[i] === open) depth++;
    if (text[i] === close && --depth === 0) return i;
  }
  return -1;
}

function readCode(source) {
  // Sin tests, y con los comentarios que no documentan nada en blanco.
  let text = source.replace(/^[ \t]*\/\/(?![/!]).*$/gm, '');
  for (let m; (m = text.match(/#\[cfg\(test\)\]\s*(?:pub\s+)?mod\s+\w+\s*\{/)); ) {
    const end = closing(text, m.index + m[0].length - 1);
    text = text.slice(0, m.index) + text.slice(end < 0 ? text.length : end + 1);
  }
  const docs = at => {
    const above = text.slice(0, at).split('\n').slice(0, -1), out = { doc: [], attrs: [] };
    while (above.length && /^\s*(\/\/\/|#\[)/.test(above.at(-1))) {
      const line = above.pop().trim();
      if (line.startsWith('///')) out.doc.unshift(line.slice(3).trim()); else out.attrs.push(line);
    }
    return { doc: out.doc.join(' '), attrs: out.attrs };
  };
  const consts = {}, structs = {}, enums = {}, fns = [];
  for (const m of text.matchAll(/^[ \t]*(?:pub(?:\([^)]*\))?\s+)?const\s+(\w+)\s*:\s*[^=]+=\s*(0x[\da-fA-F_]+|\d[\d_]*)\s*;/gm))
    consts[m[1]] = { value: BigInt(m[2].replace(/_/g, '')), ...docs(m.index + 1) };
  for (const m of text.matchAll(/\bstruct\s+(\w+)[^;{(]*\{([^}]*)\}/g))
    structs[m[1]] = [...m[2].matchAll(/^\s*(?:pub(?:\([^)]*\))?\s+)?(\w+)\s*:\s*([^,\n]+)/gm)].map(f => ({ name: f[1], type: f[2].trim() }));
  for (const m of text.matchAll(/\benum\s+(\w+)[^{]*\{([^}]*)\}/g))
    enums[m[1]] = [...m[2].matchAll(/^\s*(\w+)/gm)].map(f => f[1]);
  const allTotal = /#!\[total\]/.test(text);
  for (const m of text.matchAll(/^([ \t]*)(?:pub(?:\([^)]*\))?\s+)?(?:const\s+)?(?:unsafe\s+)?fn\s+(\w+)/gm)) {
    const open = text.indexOf('(', m.index + m[0].length), end = closing(text, open, '(', ')');
    if (open < 0 || end < 0) continue;
    const params = text.slice(open + 1, end).split(/,(?![^<(\[]*[>)\]])/).map(p => p.trim()).filter(Boolean)
      .map(p => /^&?(mut\s+|'\w+\s+)*self\b/.test(p) ? { name: 'self', type: p } : { name: p.split(':')[0].replace(/^mut\s+/, '').trim(), type: p.slice(p.indexOf(':') + 1).trim() });
    const fn = { name: m[2], params, clauses: [], ...docs(m.index + 1) };
    let at = end + 1;
    const until = text.slice(at).search(/[{;]|\b(requires|ensures|where|always|total_if|panics_only_if)\b/);
    fn.returns = text.slice(at, at + Math.max(until, 0)).replace(/^\s*->\s*/, '').trim();
    at += Math.max(until, 0);
    for (let c; (c = /^\s*(requires|ensures|always|total_if|panics_only_if)(?:\s+([\w-]+))?(?:\s+([\w-]+))?\s*\{/.exec(text.slice(at))); ) {
      const from = at + c[0].length - 1, to = closing(text, from);
      if (to < 0) break;
      fn.clauses.push({ kind: c[1], name: c[2] ?? '', text: text.slice(from + 1, to).trim() });
      at = to + 1;
    }
    fn.total = (allTotal && !fn.attrs.includes('#[partial]')) || fn.attrs.includes('#[total]');
    fns.push(fn);
  }
  return { consts, structs, enums, fns };
}

// `words` son nombres en español escritos por una persona. No se comprueban.
function readCrate(code, specs, words = {}) {
  const crate = readCode(code);
  crate.words = words;
  crate.defs = readSpecs(specs);
  for (const fn of crate.fns) for (const c of fn.clauses) {
    try { c.tree = parse(c.text); } catch (e) { c.error = e.message; }
  }
  return crate;
}

// ---- Explicación. Cada frase es { text, items?, unsure? }.

const bare = n => n.replace(/^(specs|types|types\.\w+)\./, '');
const word = (crate, n) => Object.hasOwn(crate.words, n) ? crate.words[n] : `\`${n}\``;
const hasWord = (crate, n) => Object.hasOwn(crate.words, n);
const of = s => s.startsWith('el ') ? `del ${s.slice(3)}` : `de ${s}`;
const number = v => v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const KNOWN = {
  length: a => `la longitud de ${a}`, min: (a, b) => `el menor de ${a} y ${b}`, max: (a, b) => `el mayor de ${a} y ${b}`,
  take: (n, l) => `los primeros ${n} elementos de ${l}`, drop: (n, l) => `${l} sin sus primeros ${n} elementos`,
  Some: a => `un valor, ${a}`, suc: a => `${a} + 1`, reverse: l => `${l} al revés`,
  'get_elem?': (l, i) => `el elemento ${i} de ${l}`,
};

function substitute(tree, map) {
  if (!tree || typeof tree !== 'object') return tree;
  if (tree.k === 'name') {
    const [head, ...rest] = tree.n.split('.');
    if (!Object.hasOwn(map, head)) return tree;
    if (!rest.length) return map[head];
    return map[head].k === 'name' ? { k: 'name', n: [map[head].n, ...rest].join('.') } : { k: 'field', of: map[head], path: rest };
  }
  if (tree.k === 'num') return tree;
  if (tree.k === 'all' || tree.k === 'some') map = Object.fromEntries(Object.entries(map).filter(([n]) => !tree.names.includes(n)));
  return Object.fromEntries(Object.entries(tree).map(([k, v]) =>
    [k, k === 'names' || k === 'path' ? v : Array.isArray(v) ? v.map(x => substitute(x, map)) : substitute(v, map)]));
}

// Una definición de una sola ecuación con variables se puede desplegar donde se usa.
function unfold(crate, tree) {
  const name = tree.k === 'app' ? tree.f.n : tree.n;
  const def = name && Object.hasOwn(crate.defs, bare(name)) && crate.defs[bare(name)], args = tree.args ?? [];
  if (!def || !def.isClaim || def.broken || def.rules.length !== 1) return null;
  const { patterns, body } = def.rules[0];
  if (patterns.length !== args.length || patterns.some(p => p.k !== 'name' || /^[A-Z]/.test(p.n))) return null;
  return { def, body: substitute(body, Object.fromEntries(patterns.map((p, i) => [p.n, args[i]]))) };
}

function explainer(crate, fn) {
  const params = new Set(fn ? fn.params.map(p => p.name) : []);
  let unsure = [];
  const used = new Set();

  // «la base del resultado», o solo «la base» si ningún argumento se llama igual.
  function part(path, whose, isResult) {
    const text = word(crate, path.join('.'));
    return isResult && path.length === 1 && hasWord(crate, path[0]) && !params.has(path[0]) ? text : `${text} ${whose}`;
  }
  function name(n, bound) {
    const [head, ...rest] = n.split('.');
    if (bound[head]) return rest.length ? part(rest, bound[head].of, bound[head].isResult) : bound[head].whole;
    if (head === 'result') return rest.length ? part(rest, 'del resultado', true) : 'el resultado';
    if (params.has(head)) {
      const when = rest[0] === 'old' ? ' antes de la llamada' : rest[0] === 'new' ? ' después de la llamada' : '';
      const fields = rest.filter(r => !['now', 'old', 'new'].includes(r));
      return (fields.length ? `${word(crate, fields.join('.'))} ${of(word(crate, head))}` : word(crate, head)) + when;
    }
    const short = bare(n);
    if (Object.hasOwn(crate.consts, short)) { used.add(short); return `${word(crate, short)} (${number(crate.consts[short].value)})`; }
    if (Object.hasOwn(crate.defs, short)) { used.add(short); return word(crate, short); }
    if (Object.values(crate.enums).flat().includes(short)) return word(crate, short);
    if (n === 'None') return 'nada (`None`)';
    if (n === 'true') return 'verdadero';
    if (n === 'false') return 'falso';
    if (bound['*']) return `\`${n}\``;
    unsure.push(n);
    return `\`${n}\``;
  }
  // `tight`: va dentro de otra cuenta y necesita paréntesis.
  function value(t, bound, tight) {
    const wrap = s => tight ? `(${s})` : s;
    switch (t.k) {
      case 'num': return number(t.v);
      case 'name': return name(t.n, bound);
      case 'field': return `${word(crate, t.path.join('.'))} ${of(value(t.of, bound, true))}`;
      case 'list': return t.items.length ? `la lista [${t.items.map(i => value(i, bound)).join(', ')}]` : 'la lista vacía';
      case 'tuple': return `(${t.items.map(i => value(i, bound)).join(', ')})`;
      case 'app': {
        const f = t.f.n, args = t.args.map(a => value(a, bound, true));
        if (f && Object.hasOwn(KNOWN, f) && KNOWN[f].length === args.length) return wrap(KNOWN[f](...args));
        if (f === 'cond' && args.length === 3) return wrap(`${args[1]} si ${args[0]}, y si no ${args[2]}`);
        if (f === 'ltb' || f === 'leb') return wrap(`${args[0]} ${f === 'ltb' ? '<' : '≤'} ${args[1]}`);
        return `${f ? name(f, bound) : value(t.f, bound, true)}(${t.args.map(a => value(a, bound)).join(', ')})`;
      }
      case 'op': {
        const sign = { '*': '×', '/': '÷', '%': 'mod', '+': '+', '-': '−', '^': '^', '++': 'seguido de', '∷': 'seguido de', '&&': 'y', '||': 'o' }[t.op];
        if (!sign) break;
        const inner = (x, side) => x.k === 'op' && !(rank(x.op) > rank(t.op) || (x.op === t.op && side === 'a')) ? value(x, bound, true) : value(x, bound);
        return wrap(`${inner(t.a, 'a')} ${sign} ${inner(t.b, 'b')}`);
      }
    }
    unsure.push(show(t));
    return `\`${show(t)}\``;
  }
  const rank = op => LEVELS.findIndex(l => l.includes(op));

  // Cada frase lleva su cláusula, para poder comprobarla con datos.
  function claim(t, bound) { const it = phrase(t, bound); it.tree ??= t; return it; }
  function phrase(t, bound) {
    if (t.k === 'all') {
      const next = { ...bound };
      // (it : T) → result ≡ Some it → P
      const b = t.body;
      if (t.names.length === 1 && isSome(b.a, t.names[0]) && b.op === '→') {
        next[t.names[0]] = { whole: 'el valor devuelto', of: 'del resultado', isResult: true };
        return nest('Si devuelve un valor', claim(b.b, next));
      }
      for (const n of t.names) next[n] = { whole: `\`${n}\``, of: `de \`${n}\`` };
      return nest(`Para cualquier ${t.names.map(n => `\`${n}\``).join(', ')}`, claim(t.body, next));
    }
    if (t.k === 'some') {
      const next = { ...bound };
      for (const n of t.names) next[n] = { whole: `\`${n}\``, of: `de \`${n}\`` };
      const inner = claim(t.body, next);
      return { text: `Existe ${t.names.map(n => `\`${n}\``).join(', ')} tal que:`, items: inner.text === 'Se cumple todo esto:' ? inner.items : [inner] };
    }
    if (t.k === 'op') {
      if (t.op === '×') return { text: 'Se cumple todo esto:', items: parts(t, '×').map(p => claim(p, bound)) };
      if (t.op === '⊎') return { text: 'Se cumple al menos una de estas:', items: parts(t, '⊎').map(p => claim(p, bound)) };
      if (t.op === '→') {
        if (t.a.op === '≡' && t.a.a.n === 'result' && t.a.b.n === 'None') return nest('Si no devuelve nada (`None`)', claim(t.b, bound));
        const c = claim(t.a, bound);
        return nest('Si ' + lower(c.text), claim(t.b, bound), c.items);
      }
      const word = { '≡': 'es igual a', '≢': 'es distinto de', '<': 'es menor que', '≤': 'es como mucho', '>': 'es mayor que', '≥': 'es como mínimo' }[t.op];
      if (word) return { text: upper(`${value(t.a, bound)} ${word} ${value(t.b, bound)}`) };
    }
    if (t.n === '⊤') return { text: 'Siempre (no promete nada)' };
    if (t.n === '⊥') return { text: 'Nunca' };
    if (t.k === 'app' && t.f.n === '¬') { const c = claim(t.args[0], bound); return { text: 'No se cumple que ' + lower(c.text), items: c.items }; }
    const open = unfold(crate, t);
    if (open) {
      used.add(open.def.name);
      const inner = claim(open.body, bound);
      return { text: `Se cumple \`${open.def.name}\`, que significa:`, items: inner.text === 'Se cumple todo esto:' ? inner.items : [inner], def: open.def.name };
    }
    const known = t.f?.n ?? t.n;
    if (known && Object.hasOwn(crate.defs, bare(known)) && !(crate.defs[bare(known)].broken)) return { text: `Se cumple ${value(t, bound)}` };
    const said = value(t, bound);
    unsure.push(known ?? show(t));
    return { text: `Se cumple ${said}` };
  }
  return {
    claim: tree => { unsure = []; const it = claim(tree, {}); it.unsure = [...new Set(unsure)]; return it; },
    value: (tree, bound) => { unsure = []; const text = value(tree, bound); return { text, unsure: [...new Set(unsure)] }; },
    inner: claim, used,
  };
}
const isSome = (t, n) => t?.op === '≡' && t.a.n === 'result' && t.b.k === 'app' && t.b.f.n === 'Some' && t.b.args.length === 1 && t.b.args[0].n === n;
const parts = (t, op) => t.op === op ? [...parts(t.a, op), ...parts(t.b, op)] : [t];
const upper = s => s[0].toUpperCase() + s.slice(1);
const lower = s => /^(IVA|[A-Z]{2})/.test(s) ? s : s[0].toLowerCase() + s.slice(1);
const nest = (when, it, conditions) => conditions
  ? { text: when, items: [...conditions, { text: 'entonces: ' + lower(it.text), items: it.items }] }
  : { text: `${when}: ${lower(it.text)}`, items: it.items, def: it.def };

function show(t) {
  switch (t.k) {
    case 'num': return t.v.toString();
    case 'name': return t.n;
    case 'field': return `${show(t.of)}.${t.path.join('.')}`;
    case 'list': return `[ ${t.items.map(show).join(', ')} ]`;
    case 'tuple': return `(${t.items.map(show).join(', ')})`;
    case 'app': return [t.f, ...t.args].map(x => ['op', 'app', 'all', 'some'].includes(x.k) ? `(${show(x)})` : show(x)).join(' ');
    case 'op': return [t.a, t.b].map(x => ['op', 'all', 'some'].includes(x.k) ? `(${show(x)})` : show(x)).join(` ${t.op} `);
    case 'all': case 'some': return `(${t.names.join(' ')} : ${t.type}) ${t.k === 'all' ? '→' : '×'} ${show(t.body)}`;
  }
}

function explainDef(crate, name) {
  const def = crate.defs[name];
  if (def.broken) return { name, note: def.note, text: def.text, rules: [], unsure: [def.broken] };
  const unsure = [];
  const rules = def.rules.map(rule => {
    const bound = { '*': true }, ex = explainer(crate, null);
    const told = p => p.k === 'name' ? word(crate, p.n) : `\`${show(p)}\``;
    const pattern = p => {
      if (p.k === 'num') return number(p.v);
      if (p.k === 'list' && !p.items.length) return 'una lista vacía';
      if (p.op === '∷') { [p.a, p.b].forEach(bind); return `una lista que empieza por ${told(p.a)} y sigue con ${told(p.b)}`; }
      bind(p);
      return p.n === '_' ? 'cualquier cosa' : told(p);
    };
    const bind = p => { if (p.k === 'name' && !/^[A-Z]/.test(p.n)) bound[p.n] = { whole: word(crate, p.n), of: of(word(crate, p.n)) }; };
    const given = rule.patterns.map(pattern);
    delete bound['*'];
    const head = upper(word(crate, name)) + (given.length ? ` de ${given.join(' y ')}` : '');
    if (def.isClaim) { const it = ex.inner(rule.body, bound); return { text: `${head} significa:`, items: it.text === 'Se cumple todo esto:' ? it.items : [it] }; }
    const it = ex.value(rule.body, bound);
    unsure.push(...it.unsure);
    return { text: `${head} es ${it.text}` };
  });
  return { name, note: def.note, text: def.text, rules, unsure };
}

// Todas las definiciones a las que se llega desde una función.
function reach(crate, trees, locals = []) {
  const seen = new Set();
  const walk = (t, own) => {
    if (!t || typeof t !== 'object') return;
    if (Array.isArray(t)) return t.forEach(x => walk(x, own));
    if (t.k === 'name') {
      const n = bare(t.n);
      if (own.has(t.n.split('.')[0]) || !Object.hasOwn(crate.defs, n) || seen.has(n)) return;
      seen.add(n);
      for (const r of crate.defs[n].rules) walk(r.body, new Set(r.patterns.flatMap(variables)));
      return;
    }
    if (t.k === 'all' || t.k === 'some') own = new Set([...own, ...t.names]);
    for (const [k, v] of Object.entries(t)) if (k !== 'names') walk(v, own);
  };
  walk(trees, new Set(locals));
  return [...seen];
}
const variables = p => p.k === 'name' ? (/^[A-Z]/.test(p.n) ? [] : [p.n]) : p.k === 'op' ? [p.a, p.b].flatMap(variables) : p.k === 'app' ? p.args.flatMap(variables) : [];

function mentions(crate, trees) { // los nombres con puntos, con las definiciones desplegadas
  const out = new Set();
  const walk = t => {
    if (!t || typeof t !== 'object') return;
    if (Array.isArray(t)) return t.forEach(walk);
    if (t.k === 'name') { out.add(t.n); return; }
    const open = t.k === 'app' && unfold(crate, t);
    if (open) return walk(open.body);
    if (t.op === '≡' && t.a.n === 'result' && t.b.n === 'None') { out.add('result.None'); return; } // no fija ningún campo
    if (t.k === 'all' && isSome(t.body?.a, t.names[0])) return walk(substitute(t.body.b, { [t.names[0]]: { k: 'name', n: 'result' } }));
    Object.values(t).forEach(walk);
  };
  walk(trees);
  return out;
}

function warnings(crate, fn) {
  const out = [], ensures = fn.clauses.filter(c => c.kind === 'ensures');
  const add = (level, text) => out.push({ level, text });
  if (!ensures.length) add('alto', 'No promete nada sobre lo que devuelve.');
  if (!fn.total) add('medio', 'No lleva `#[total]`: puede no terminar o abortar.');
  if (ensures.length && ensures.every(c => c.tree)) {
    const named = [...mentions(crate, ensures.map(c => c.tree))];
    const has = (n, field) => named.some(x => x === (field ? `${n}.${field}` : n) || x.startsWith(field ? `${n}.${field}.` : `${n}.`)) || (field && named.includes(n));
    const type = (fn.returns.match(/^(?:Option<)?(\w+)>?$/) ?? [])[1];
    if (fn.returns && !has('result')) add('alto', 'Ninguna promesa habla del resultado.');
    else for (const f of crate.structs[type] ?? []) if (!has('result', f.name)) add('alto', `No dice nada ${of(word(crate, f.name))}${hasWord(crate, f.name) ? '' : ' del resultado'}: podría ser cualquier valor.`);
    for (const p of fn.params) if (!has(p.name)) add('medio', `No menciona ${hasWord(crate, p.name) ? '' : 'el argumento '}${word(crate, p.name)}.`);
    if (/^Option</.test(fn.returns) && !/None/.test(ensures.map(c => c.text).join())) add('alto', 'No dice cuándo devuelve `None`: podría hacerlo siempre.');
  }
  for (const c of ensures) {
    if (c.tree?.n === '⊤') add('alto', 'Una promesa es siempre cierta, así que no dice nada.');
    for (const m of c.text.matchAll(/\b(?:Some|Ok|Err)\s+([A-Z][A-Z_\d]+)\b[^|]*↦/g)) add('alto', `\`${m[0].replace(/\s*↦/, '')}\` acepta cualquier valor: ahí \`${m[1]}\` es una variable nueva, no la constante.`);
  }
  return out;
}

// ---- Evaluación con datos concretos

class Unknown extends Error {}

function evaluate(crate, tree, env) {
  let fuel = 200000;
  const BUILTIN = {
    length: l => BigInt(l.length), min: (a, b) => a < b ? a : b, max: (a, b) => a > b ? a : b, suc: a => a + 1n,
    ltb: (a, b) => a < b, leb: (a, b) => a <= b, eqb: (a, b) => same(a, b), Some: v => ({ tag: 'Some', v }),
    take: (n, l) => l.slice(0, Number(n)), drop: (n, l) => l.slice(Number(n)), reverse: l => [...l].reverse(),
  };
  const same = (a, b) => key(a) === key(b);
  const field = (v, path) => path.reduce((x, f) => {
    if (['now', 'old', 'new'].includes(f) && !(x && typeof x === 'object' && Object.hasOwn(x, f))) return x;
    if (x === null || typeof x !== 'object' || !Object.hasOwn(x, f)) throw new Unknown(f);
    return x[f];
  }, v);
  const isLocal = (e, n) => Object.hasOwn(e, n);
  function name(n, e) {
    const [head, ...rest] = n.split('.');
    if (isLocal(e, head)) return field(e[head], rest);
    const short = bare(n);
    if (Object.hasOwn(crate.consts, short)) return crate.consts[short].value;
    if (Object.hasOwn(crate.defs, short)) return call(short, []);
    if (n === 'true' || n === 'false') return n === 'true';
    if (n === 'None') return { tag: 'None' };
    if (n === '⊤' || n === '⊥') return n === '⊤';
    if (Object.values(crate.enums).flat().includes(short)) return { tag: short };
    throw new Unknown(n);
  }
  function match(p, v, e) {
    if (p.k === 'num') return v === p.v;
    if (p.k === 'list' && !p.items.length) return Array.isArray(v) && !v.length;
    if (p.op === '∷') return Array.isArray(v) && v.length > 0 && match(p.a, v[0], e) && match(p.b, v.slice(1), e);
    if (p.k === 'app' && p.f.n === 'suc') return v > 0n && match(p.args[0], v - 1n, e);
    if (p.k === 'name') {
      if (/^[A-Z]/.test(p.n)) return v?.tag === p.n;
      if (p.n !== '_') e[p.n] = v;
      return true;
    }
    throw new Unknown(show(p));
  }
  function call(n, args) {
    if (--fuel < 0) throw new Unknown('demasiados pasos');
    const def = crate.defs[n];
    if (def.broken || !def.rules.length) throw new Unknown(n);
    for (const rule of def.rules) {
      if (rule.patterns.length !== args.length) throw new Unknown(n);
      const e = {};
      if (rule.patterns.every((p, i) => match(p, args[i], e))) return go(rule.body, e);
    }
    throw new Unknown(n);
  }
  function go(t, e) {
    if (--fuel < 0) throw new Unknown('demasiados pasos');
    switch (t.k) {
      case 'num': return t.v;
      case 'name': return name(t.n, e);
      case 'field': return field(go(t.of, e), t.path);
      case 'list': case 'tuple': return t.items.map(i => go(i, e));
      case 'app': {
        const f = t.f.n;
        if (f === '¬') return !go(t.args[0], e);
        if (f === 'cond' && t.args.length === 3) return go(t.args[go(t.args[0], e) ? 1 : 2], e);
        const args = t.args.map(a => go(a, e));
        if (f && Object.hasOwn(crate.defs, bare(f))) return call(bare(f), args);
        if (f && Object.hasOwn(BUILTIN, f) && BUILTIN[f].length === args.length) return BUILTIN[f](...args);
        throw new Unknown(f ?? show(t));
      }
      case 'all': {
        const b = t.body;
        if (t.names.length === 1 && b.op === '→' && isSome(b.a, t.names[0])) {
          const r = go({ k: 'name', n: 'result' }, e);
          return r.tag === 'Some' ? go(b.b, { ...e, [t.names[0]]: r.v }) : true;
        }
        throw new Unknown('para cualquier ' + t.names.join(' '));
      }
      case 'op': {
        const { op } = t;
        if (op === '→') return !go(t.a, e) || go(t.b, e);
        if (op === '×' || op === '&&') return go(t.a, e) && go(t.b, e);
        if (op === '⊎' || op === '||') return go(t.a, e) || go(t.b, e);
        const a = go(t.a, e), b = go(t.b, e);
        switch (op) {
          case '≡': return same(a, b);
          case '≢': return !same(a, b);
          case '∷': return [a, ...b];
          case '++': return [...a, ...b];
        }
        if (typeof a !== 'bigint' || typeof b !== 'bigint') throw new Unknown(op);
        switch (op) {
          case '<': return a < b;
          case '≤': return a <= b;
          case '>': return a > b;
          case '≥': return a >= b;
          case '+': return a + b;
          case '-': return a > b ? a - b : 0n; // en ℕ la resta se para en 0
          case '*': return a * b;
          case '/': if (!b) throw new Unknown('división por 0'); return a / b;
          case '%': if (!b) throw new Unknown('división por 0'); return a % b;
          case '^': if (b > 4096n) throw new Unknown('^'); return a ** b;
        }
      }
    }
    throw new Unknown(show(t));
  }
  return go(tree, env);
}
const key = v => JSON.stringify(v, (_, x) => typeof x === 'bigint' ? `${x}n` : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x);

// true, false, o null si no se sabe calcular.
function holds(crate, tree, env) {
  try { return tree ? evaluate(crate, tree, env) === true : null; }
  catch (e) { if (e instanceof Unknown || e instanceof TypeError || e instanceof RangeError) return null; throw e; }
}

const accepts = (crate, fn, env) => {
  const all = fn.clauses.filter(c => c.kind === 'ensures').map(c => holds(crate, c.tree, env));
  return all.includes(false) ? false : all.includes(null) ? null : true;
};

// Cambia cada número del resultado, y Some por None, y mira qué otros resultados acepta el contrato.
function others(crate, fn, env, steps = [1n, 2n, 10n, 1000n]) {
  const found = [];
  const some = env.result?.tag === 'Some', value = some ? env.result.v : env.result;
  const attempt = (v, what) => { if (accepts(crate, fn, { ...env, result: v }) === true) found.push(what); };
  const put = v => some ? { tag: 'Some', v } : v;
  const near = (old, set, field) => {
    for (const s of steps) for (const v of [old + s, old - s]) if (v >= 0n) attempt(put(set(v)), { field, value: v });
  };
  if (typeof value === 'bigint') near(value, v => v, null);
  else if (value && typeof value === 'object' && !Array.isArray(value)) {
    const fields = Object.keys(value).filter(f => typeof value[f] === 'bigint');
    for (const f of fields) near(value[f], v => ({ ...value, [f]: v }), f);
    // Dos campos a la vez, por si uno se calcula a partir del otro.
    for (const f of fields) for (const g of fields) if (f < g) for (const s of steps) for (const [x, y] of [[s, s], [-s, -s], [s, -s], [-s, s]]) {
      const both = { ...value, [f]: value[f] + x, [g]: value[g] + y };
      if (both[f] >= 0n && both[g] >= 0n) attempt(put(both), { field: f, value: both[f], also: { field: g, value: both[g] } });
    }
  }
  if (some) attempt({ tag: 'None' }, { field: null, value: null });
  return found;
}

const api = { word, parse, readSpecs, readCrate, explainer, explainDef, reach, warnings, evaluate, holds, accepts, others, number, show };
if (typeof module !== 'undefined') module.exports = api; else root.Explicador = api;
})(globalThis);
