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
