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

timed cli-dev bazel run //cli:cli.dev; grep -v '^\(Loading\|Analyzing\|INFO\|\[\)' out/cli-dev.log | head -c 9000
timed cli bazel build //cli && bash compare/compare.sh || tail -5 out/cli.log

# Cada versión rota cambia una cosa del buscador. El contrato es el mismo.
rm -rf mutantes && mkdir mutantes
broken=()
break_it() { # NOMBRE SED
  local at=mutantes/$1; mkdir -p "$at"; cp -r tiles/. "$at/"
  sed -i "$2" "$at/src/lib.rt"
  if cmp -s tiles/src/lib.rt "$at/src/lib.rt"; then echo "$1 doesn't change anything"; exit 1; fi
  broken+=("$1")
}
break_it olvida_un_giro     's/^        all.push(Placement { piece: i, turns: 3.*$//'
break_it olvida_una_pieza   's/if fits(width, cells, clues, path, it) {/if it.piece != 7 \&\& fits(width, cells, clues, path, it) {/'
break_it para_en_la_primera 's/^            let it = choices\[at\];$/            if found.len() > 0 { return; }\n            let it = choices[at];/'
break_it no_deshace         's/^ *path.pop();$//'
break_it repite_piezas      '/^fn is_unused/,/^}/s/return false;/return true;/'
break_it no_mira_encima     's/k < width || sides.top ==/k <= width || sides.top ==/'
break_it gris_en_medio      's/if is_edge { side == 0 } else { side != 0 }/!is_edge || side == 0/'
break_it borde_inferior     's/cells - k <= width/cells - k < width/'
break_it olvida_un_bit      's/for i in 0..64usize {/for i in 0..63usize {/'
break_it salta_un_bit       's/bits >> skip >> 1/bits >> skip >> 2/'
break_it tabla_cambiada     's/let by_left = table(&choices, true)/let by_left = table(\&choices, false)/'
break_it mal_color          's/let top = &by_top\[over(/let top = \&by_top[beside(/'
break_it no_mira_pistas      's/ \&\& keeps(cells, path.len(), clues, it)$//'
break_it pista_mal_girada    's/clue.piece == it.piece \&\& clue.turns == it.turns/clue.piece == it.piece/'
break_it pista_una_casilla_antes 's/if clue.cell == k {/if clue.cell + 1 == k {/'
break_it pista_fuera_manda   's/clue.cell >= cells || clue.piece/clue.piece/'
timed mutantes bazel build --keep_going $(printf '//mutantes/%s:tiles ' "${broken[@]}")
for name in "${broken[@]}"; do
  if bazel build "//mutantes/$name:tiles" > "out/$name.log" 2>&1; then echo "$name: LA PRUEBA LO ACEPTA"
  else echo "$name: rechazado: $(grep -hE '^    goal' "out/$name.log" | cut -d: -f1 | sort -u | head -4 | tr -s ' ' | tr '\n' ';') $(grep -m2 -hE '^error' "out/$name.log" | tr '\n' ' ')"; fi
done
