// node construir.js SALIDA   Mete el núcleo y la factura en pagina.html, que así funciona sola.
'use strict';
const fs = require('fs'), path = require('path'), { read, words } = require('./explicar.js');
const at = path.join(__dirname, '../prueba/factura');
const quoted = s => JSON.stringify(s).replace(/</g, '\\u003c');
const code = read(path.join(at, 'src'), '.rt').replace(/\n#\[cfg\(test\)\][\s\S]*$/, '\n');
const put = { '/*NUCLEO*/': fs.readFileSync(path.join(__dirname, 'nucleo.js'), 'utf8'), "/*CODE*/''": quoted(code), "/*SPECS*/''": quoted(read(path.join(at, 'specs'), '.antt')), '/*WORDS*/{}': quoted(words(at)) };
let page = fs.readFileSync(path.join(__dirname, 'pagina.html'), 'utf8');
for (const [k, v] of Object.entries(put)) page = page.replace(k, () => v);
fs.writeFileSync(process.argv[2], page);
