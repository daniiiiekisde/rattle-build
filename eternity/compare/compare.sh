#!/usr/bin/env bash
# Compara las soluciones de `cli` con las de `reference.c` en puzles de varios tamaños.
set -uo pipefail
cd "$(dirname "$0")/.."
cli=$PWD/bazel-bin/cli/cli; work=$PWD/out/compare; mkdir -p "$work"
gcc -O3 -march=native -o "$work/reference" compare/reference.c || exit 1
sorted() { python3 -c 'import sys; n = int(sys.argv[1]); b = sys.stdin.buffer.read(); assert len(b) % n == 0
for s in sorted(b[i:i + n].hex() for i in range(0, len(b), n)): print(s)' "$1"; }
agree=0; all=0
one() { # ANCHO ALTO BORDE DENTRO SEMILLA ROMPER
  local p=$work/$1x$2-$3-$4-$5-$6; python3 compare/puzzle.py "$1" "$2" "$3" "$4" "$5" > "$p"
  # Con un lado cambiado suele quedarse sin solución.
  [ "$6" = 1 ] && python3 -c 'import sys; b = bytearray(open(sys.argv[1], "rb").read()); i = next(i for i in range(2, len(b)) if b[i]); b[i] = 1 if b[i] != 1 else 2; open(sys.argv[1], "wb").write(b)' "$p"
  local s e; s=$(date +%s%N); "$cli" < "$p" > "$p.cli"; local status=$?; e=$(date +%s%N)
  "$work/reference" < "$p" > "$p.ref" 2> "$p.note"
  all=$((all + 1)); local verdict=DISTINTO
  [ $status = 0 ] && cmp -s <(sorted $((2 * $1 * $2)) < "$p.cli") <(sorted $((2 * $1 * $2)) < "$p.ref") && verdict=igual && agree=$((agree + 1))
  echo "$1x$2 colores $3+$4 semilla $5 cambiado $6: $verdict, $(($(stat -c %s "$p.cli") / (2 * $1 * $2))) soluciones, cli $(((e - s) / 1000000)) ms, referencia: $(cat "$p.note")"
}
for seed in 1 2 3 4 5 6 7 8 9 10; do one 6 6 3 7 $seed 0; done
for seed in 1 2 3 4; do one 6 6 5 17 $seed 0; one 6 6 3 7 $seed 1; one 5 6 3 6 $seed 0; one 4 3 2 2 $seed 0; done
one 1 1 1 1 1 0; one 2 2 1 1 1 0
echo "$agree de $all iguales"
[ $agree = $all ]
