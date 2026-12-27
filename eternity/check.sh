#!/usr/bin/env bash
# Demuestra el buscador. Necesita ../rattle-src/rattle/build/rattle.
set -uo pipefail
cd "$(dirname "$0")"
mkdir -p out
timed() { local name=$1 start status=0; shift; start=$(date +%s)
  "$@" > "out/$name.log" 2>&1 || status=$?
  echo "== $name: exit $status, $(($(date +%s) - start)) s"; return $status; }

timed library bazel build @rattle//library/std || tail -40 out/library.log
timed dev bazel run //tiles:tiles.dev; grep -v '^\(Loading\|Analyzing\|INFO\|\[\)' out/dev.log | head -c 60000
timed proved bazel build //tiles || { tail -5 out/proved.log; exit 1; }
