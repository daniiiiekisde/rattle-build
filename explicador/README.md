# Explicador de contratos

Traduce a español el contrato de una función de Rattle, con reglas fijas y sin IA. No demuestra nada.

- `node explicar.js CARPETA [FUNCIÓN]`: escribe la explicación en Markdown. `CARPETA` tiene `src/` y `specs/`, y puede tener `palabras.json` con nombres en español.
- `node construir.js SALIDA.html`: crea la página para probar el contrato de la factura con datos.
- `node pruebas.js [CARPETA_DE_RATTLE]`: ejecuta las pruebas y, con una copia de Rattle, mide cuántas de sus cláusulas entiende.
