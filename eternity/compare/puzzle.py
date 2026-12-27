#!/usr/bin/env python3
"""Fabrica un puzle: puzzle.py ANCHO ALTO COLORES_BORDE COLORES_DENTRO SEMILLA [FILAS PISTAS] > fichero.

Un byte para el ancho, otro para el alto y cuatro por pieza (arriba, derecha, abajo, izquierda; 0 es gris).
Después, tres por pista: casilla, pieza y cuartos de vuelta en el sentido de las agujas del reloj. Las pistas son
las FILAS de arriba del tablero resuelto y otras PISTAS casillas al azar.
Parte de un tablero resuelto, así que hay al menos una solución, y baraja y gira las piezas.
"""
import random, sys
w, h, edge, inner, seed, rows, extra = map(int, (sys.argv[1:] + [0, 0])[:7])
pick = random.Random(seed)
def color(on_rim): return pick.randint(1, edge) if on_rim else pick.randint(edge + 1, edge + inner)
right = {(r, c): 0 if c == w - 1 else color(r in (0, h - 1)) for r in range(h) for c in range(w)}
down = {(r, c): 0 if r == h - 1 else color(c in (0, w - 1)) for r in range(h) for c in range(w)}
pieces = [[down.get((r - 1, c), 0), right[r, c], down[r, c], right.get((r, c - 1), 0)] for r in range(h) for c in range(w)]
cells = list(range(w * h))
pick.shuffle(cells)  # la pieza `i` va en la casilla `cells[i]`
pieces = [pieces[cell] for cell in cells]
clues = []
fixed = set(range(rows * w)) | set(random.Random(seed).sample(range(w * h), extra))
for number, piece in enumerate(pieces):
    turns = pick.randrange(4)
    piece[:] = piece[-turns:] + piece[:-turns] if turns else piece
    if cells[number] in fixed: clues += [cells[number], number, -turns % 4]
sys.stdout.buffer.write(bytes([w, h] + sum(pieces, []) + clues))
