// node pruebas.js [CARPETA_RATTLE]   Comprueba el explicador con la factura y, si se da, con los contratos de Rattle.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const X = require('./nucleo.js'), { read, report } = require('./explicar.js');
const at = path.join(__dirname, '../prueba/factura');
const code = read(path.join(at, 'src'), '.rt'), specs = read(path.join(at, 'specs'), '.antt');
const crate = X.readCrate(code, specs), fn = c => c.fns.find(f => f.name === 'bill');
const PERCENT = { General: 21n, Reduced: 10n, SuperReduced: 4n }, LIMIT = 10n ** 12n;

// Lo que hace el código de verdad, y las seis versiones rotas que ya rechazó Rattle.
function bill(lines, rate, broken = '') {
  let base = 0n;
  for (const l of lines) {
    const amount = broken === 'sin_cantidad' ? l.price : l.price * l.quantity;
    const over = broken === 'desbordamiento' ? (base + amount) % 2n ** 64n > LIMIT : broken === 'limite' ? amount >= LIMIT - base : amount > LIMIT - base;
    if (over) return { tag: 'None' };
    base = (base + amount) % 2n ** 64n;
  }
  const percent = broken === 'tipo_cambiado' && rate === 'SuperReduced' ? 10n : PERCENT[rate];
  const vat = (base * percent + (broken === 'truncar' ? 0n : broken === 'medio_baja' ? 49n : 50n)) / 100n;
  return { tag: 'Some', v: { base, vat, total: base + vat } };
}
const env = (lines, rate, broken) => ({ lines, rate: { tag: rate }, result: bill(lines, rate, broken) });
const line = (price, quantity) => ({ price: BigInt(price), quantity: BigInt(quantity) });

let seed = 7;
const random = n => (seed = (seed * 48271) % 2147483647) % n;
const huge = [line(4294967295, 200), line(1000000, 3), line(4294967295, 4294967295)];
const cases = [[[], 'General'], [[line(2895, 1)], 'Reduced'], [[line(1000000, 1000000)], 'General'], [[line(1000000000, 1000), line(0, 1)], 'General'],
  [[line(4294967295, 201), line(4294967295, 4294967295)], 'General'], [huge, 'General']];
for (let i = 0; i < 3000; i++)
  cases.push([Array.from({ length: random(6) }, () => line(random(i % 3 ? 5000 : 4294967296), random(i % 3 ? 20 : 4000))), ['General', 'Reduced', 'SuperReduced'][random(3)]]);

let some = 0;
for (const [lines, rate] of cases) {
  const e = env(lines, rate);
  assert.strictEqual(X.accepts(crate, fn(crate), e), true, 'el contrato acepta lo que hace el código');
  assert.deepStrictEqual(X.others(crate, fn(crate), e), [], 'y ningún otro resultado cercano');
  some += e.result.tag === 'Some';
}
console.log(`Factura: ${cases.length} casos aceptados (${some} con total, ${cases.length - some} rechazos), sin otro resultado posible cerca.`);
for (const broken of ['truncar', 'medio_baja', 'sin_cantidad', 'tipo_cambiado', 'desbordamiento', 'limite']) {
  const caught = cases.filter(([l, r]) => X.accepts(crate, fn(crate), env(l, r, broken)) === false).length;
  assert(caught > 0, broken);
  console.log(`Versión rota ${broken}: el contrato rechaza ${caught} casos.`);
}

// Contratos flojos: cada cambio debe dar un aviso o dejar pasar otros resultados.
const weak = {
  'sin la parte de arriba del redondeo': [code, specs.replace(' × (base * percent + 50 < 100 * vat + 100)', '')],
  'sin decir nada del total': [code, specs.replace(' × (it.total ≡ it.base + it.vat)', '')],
  'sin decir cuándo se rechaza': [code.replace(/^.*ensures refused.*\n/m, ''), specs],
  'sin promesas': [code.replace(/^.*ensures (done|refused).*\n/gm, ''), specs],
};
const sample = env([line(1250, 2), line(395, 1)], 'Reduced');
for (const [name, [c, s]] of Object.entries(weak)) {
  assert(c !== code || s !== specs, name);
  const it = X.readCrate(c, s), notes = X.warnings(it, fn(it)).filter(w => w.level === 'alto').map(w => w.text), more = X.others(it, fn(it), sample);
  assert(notes.length || more.length, name);
  console.log(`Contrato ${name}: ${notes.length} avisos, ${more.length} resultados más aceptados. ${notes[0] ?? ''}`);
}
assert.deepStrictEqual(X.warnings(crate, fn(crate)), []);
{
  const it = X.readCrate(...weak['sin decir nada del total']);
  assert(X.warnings(it, fn(it)).some(w => w.text.includes('`total`')), 'avisa del campo que falta');
}
assert(!report(at).includes('No sé') && !report(at).includes('Sin explicar'));
assert.strictEqual(X.evaluate(crate, X.parse('2 + 3 * 4 ≡ 14'), {}), true);
assert.strictEqual(X.evaluate(crate, X.parse('10 - 3 - 2 ≡ 5'), {}), true);
assert.strictEqual(X.evaluate(crate, X.parse('3 - 5 ≡ 0'), {}), true);
assert.throws(() => X.parse('a ≡ ◌+◌ b'));

if (process.argv[2]) {
  const total = { todo: 0, parte: 0, nada: 0 }, why = {};
  const roots = [];
  const find = d => fs.readdirSync(d, { withFileTypes: true }).forEach(f => { if (!f.isDirectory()) return; if (f.name === 'src') roots.push(d); else find(path.join(d, f.name)); });
  for (const d of ['tests/programs', 'examples']) find(path.join(process.argv[2], d));
  for (const d of roots) {
    const it = X.readCrate(read(path.join(d, 'src'), '.rt'), read(path.join(d, 'specs'), '.antt'));
    for (const f of it.fns) for (const c of f.clauses.filter(c => ['requires', 'ensures'].includes(c.kind))) {
      if (!c.tree) { total.nada++; why[c.error] = (why[c.error] ?? 0) + 1; continue; }
      const unsure = X.explainer(it, f).claim(c.tree).unsure;
      total[unsure.length ? 'parte' : 'todo']++;
      X.warnings(it, f); X.reach(it, [c.tree]).forEach(n => X.explainDef(it, n));
    }
  }
  const all = total.todo + total.parte + total.nada;
  console.log(`Contratos de Rattle: ${roots.length} crates, ${all} cláusulas. Explicadas enteras ${total.todo}, en parte ${total.parte}, no reconocidas ${total.nada}.`);
  console.log(Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 8));
}
console.log('Todo correcto.');
