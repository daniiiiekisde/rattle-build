#!/usr/bin/env bash
# Compara las soluciones de `cli` con las de `reference.c` en puzles de varios tamaños.
set -uo pipefail
cd "$(dirname "$0")/.."
cli=$PWD/bazel-bin/cli/cli; work=$PWD/out/compare; mkdir -p "$work"
gcc -O3 -march=native -o "$work/reference" compare/reference.c || exit 1
sorted() { python3 -c 'import sys; n = int(sys.argv[1]); b = sys.stdin.buffer.read(); assert len(b) % n == 0
for s in sorted(b[i:i + n].hex() for i in range(0, len(b), n)): print(s)' "$1"; }
agree=0; all=0
both() { # NOMBRE ANCHO*ALTO ORDEN
  local p=$work/$1 s e; s=$(date +%s%N); "$cli" < "$p" > "$p.cli"; local status=$?; e=$(date +%s%N)
  "$work/reference" ${3:-} < "$p" > "$p.ref" 2> "$p.note"; local ref=$?
  all=$((all + 1)); local verdict=DISTINTO
  [ $status = 0 ] && [ $ref = 0 ] && cmp -s <(sorted $((2 * $2)) < "$p.cli") <(sorted $((2 * $2)) < "$p.ref") && verdict=igual && agree=$((agree + 1))
  echo "$1: $verdict, $(($(stat -c %s "$p.cli") / (2 * $2))) soluciones, cli $(((e - s) / 1000000)) ms, referencia: $(cat "$p.note")"
}
one() { # ANCHO ALTO BORDE DENTRO SEMILLA ROMPER
  local name=$1x$2-$3-$4-$5-$6; local p=$work/$name; python3 compare/puzzle.py "$1" "$2" "$3" "$4" "$5" > "$p"
  # Con un lado cambiado suele quedarse sin solución.
  [ "$6" = 1 ] && python3 -c 'import sys; b = bytearray(open(sys.argv[1], "rb").read()); i = next(i for i in range(2, len(b)) if b[i]); b[i] = 1 if b[i] != 1 else 2; open(sys.argv[1], "wb").write(b)' "$p"
  both "$name" $(($1 * $2))
}
clued() { # ANCHO ALTO BORDE DENTRO SEMILLA FILAS PISTAS ORDEN
  local name=$1x$2-$3-$4-$5-filas$6-pistas$7; python3 compare/puzzle.py "$1" "$2" "$3" "$4" "$5" "$6" "$7" > "$work/$name"
  both "$name" $(($1 * $2)) ${8:-}
}
for seed in 1 2 3 4 5 6 7 8 9 10; do one 6 6 3 7 $seed 0; done
for seed in 1 2 3 4; do one 6 6 5 17 $seed 0; one 6 6 3 7 $seed 1; one 5 6 3 6 $seed 0; one 4 3 2 2 $seed 0; done
one 1 1 1 1 1 0; one 2 2 1 1 1 0
# Con pistas.
for seed in 1 2 3 4 5 6; do clued 6 6 3 7 $seed 0 $((seed % 4 + 1)); clued 5 6 3 6 $seed 1 2; done
for seed in 1 2 3; do clued 12 12 5 17 $seed 7 3 filas; clued 16 16 5 17 $seed 9 5 filas; clued 16 16 5 17 $seed 8 5 filas; done
# El Eternity II de verdad, con las 5 pistas y las filas de arriba de nuestro tablero de 462 ya puestas.
for rows in 13 12 11 10 9 8 7; do
  python3 compare/eternity2.py compare/eternity2 $rows > "$work/eternity2-filas$rows"; both eternity2-filas$rows 256 filas
done
# Con 6 filas el otro programa tarda demasiado, así que va solo el demostrado.
python3 compare/eternity2.py compare/eternity2 6 > "$work/seis"; start=$(date +%s)
timeout 900 "$cli" < "$work/seis" > "$work/seis.cli"; echo "eternity2-filas6: solo cli, exit $?, $(stat -c %s "$work/seis.cli") bytes, $(($(date +%s) - start)) s"
echo "$agree de $all iguales"
[ $agree = $all ]
