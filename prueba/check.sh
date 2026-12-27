#!/usr/bin/env bash
# Demuestra la factura, ejecuta sus tests y comprueba que cada versión rota de mutantes/ se rechaza.
# Necesita ../rattle-src/rattle/build/rattle.
set -uo pipefail
cd "$(dirname "$0")"
mkdir -p out
timed() { local name=$1 start status=0; shift; start=$(date +%s)
  "$@" > "out/$name.log" 2>&1 || status=$?
  echo "== $name: exit $status, $(($(date +%s) - start)) s"; return $status; }

timed library bazel build @rattle//library/std || tail -40 out/library.log
timed dev bazel run //factura:factura.dev; grep -v '^\(Loading\|Analyzing\|INFO\|\[\)' out/dev.log | head -400
timed proved bazel build //factura || exit 1
tail -15 out/proved.log
timed tests bazel test //factura:factura_test; tail -30 out/tests.log

# Cada versión rota cambia una cosa del código. El contrato es el mismo.
rm -rf mutantes && mkdir mutantes
broken=()
break_it() { # NOMBRE SED
  local at=mutantes/$1; mkdir -p "$at"; cp -r factura/. "$at/"
  sed -i "$2" "$at/src/lib.rt"
  if cmp -s factura/src/lib.rt "$at/src/lib.rt"; then echo "$1 doesn't change anything"; exit 1; fi
  # El mismo código sin demostrar, para ver qué detectan los tests por sí solos.
  mkdir -p "$at/sin_prueba"; cp -r "$at/src" "$at/specs" "$at/sin_prueba/"
  sed 's/^    \(crate = .*\|deps = .*\)$/    \1\n    proved = False,/' factura/BUILD.bazel > "$at/sin_prueba/BUILD.bazel"
  broken+=("$1")
}
break_it truncar          's/ + 50) / + 0) /'
break_it medio_baja       's/ + 50) / + 49) /'
break_it sin_cantidad     's/line.price as u64 \* line.quantity as u64/line.price as u64/'
break_it tipo_cambiado    's/Rate::SuperReduced => 4/Rate::SuperReduced => 10/'
break_it desbordamiento   's/amount > LIMIT - base/base + amount > LIMIT/'
break_it limite           's/amount > LIMIT - base/amount >= LIMIT - base/'

for name in "${broken[@]}"; do
  timed "mutante-$name" bazel build "//mutantes/$name:factura" && echo "   PASA LA PRUEBA"
  grep -E '^error|^    goal' "out/mutante-$name.log" | head -4
  timed "mutante-$name-tests" bazel test "//mutantes/$name/sin_prueba:factura_test"
  grep -E 'FAILED|PASSED|error' "out/mutante-$name-tests.log" | head -6
done
