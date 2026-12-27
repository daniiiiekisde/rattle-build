#!/usr/bin/env node
// node explicar.js CARPETA [FUNCIÓN]   Explica los contratos de un crate de Rattle en Markdown.
'use strict';
const fs = require('fs'), path = require('path'), X = require('./nucleo.js');

function files(at, ext) {
  if (!fs.existsSync(at)) return [];
  return fs.readdirSync(at, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)
    .flatMap(f => f.isDirectory() ? files(path.join(at, f.name), ext) : f.name.endsWith(ext) && !f.name.startsWith('ForTests') ? [path.join(at, f.name)] : []);
}
const read = (at, ext) => files(at, ext).map(f => fs.readFileSync(f, 'utf8')).join('\n\n');
// Nombres en español para los del código, si alguien los ha escrito.
const words = at => { const f = path.join(at, 'palabras.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; };
const list = (items, pad = '') => items.map(i => `${pad}- ${i.text}\n${i.items ? list(i.items, pad + '  ') : ''}`).join('');

function report(folder, only) {
  const crate = X.readCrate(read(path.join(folder, 'src'), '.rt'), read(path.join(folder, 'specs'), '.antt'), words(folder));
  let out = '';
  for (const fn of crate.fns) {
    if (only ? fn.name !== only : !fn.clauses.length) continue;
    const ex = X.explainer(crate, fn);
    out += `## \`${fn.name}\`\n\n`;
    if (fn.doc) out += `> ${fn.doc}\n> (Comentario del autor. Rattle no lo comprueba.)\n\n`;
    for (const [kind, title] of [['requires', 'Exige a quien la llama'], ['ensures', 'Promete']]) {
      const mine = fn.clauses.filter(c => c.kind === kind);
      if (!mine.length) continue;
      out += `**${title}:**\n\n`;
      for (const c of mine) {
        if (!c.tree) { out += `- No sé traducir esto (${c.error}): \`${c.text.replace(/\s+/g, ' ')}\`\n`; continue; }
        const it = ex.claim(c.tree);
        out += list([it]);
        if (it.unsure.length) out += `  - Sin explicar: ${it.unsure.map(u => `\`${u}\``).join(', ')}\n`;
      }
      out += '\n';
    }
    if (fn.total) out += 'Además, siempre termina y no aborta (`#[total]`).\n\n';
    const notes = X.warnings(crate, fn);
    if (notes.length) out += `**Avisos:**\n\n${notes.map(n => `- ${n.text}`).join('\n')}\n\n`;
    const terms = X.reach(crate, fn.clauses.map(c => c.tree), fn.params.map(p => p.name)).filter(n => !crate.defs[n].isClaim || crate.defs[n].rules.length !== 1).map(n => X.explainDef(crate, n));
    if (terms.length) out += `**Palabras que usa:**\n\n${terms.map(w => list(w.rules)).join('')}\n`;
  }
  return out;
}
module.exports = { read, words, report };
if (require.main === module) {
  const [folder, only] = process.argv.slice(2);
  if (!folder) { console.error('Uso: node explicar.js CARPETA [FUNCIÓN]'); process.exit(2); }
  console.log(report(folder, only));
}
