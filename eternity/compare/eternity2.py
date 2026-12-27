#!/usr/bin/env python3
"""El Eternity II de verdad, en el formato de puzzle.py: eternity2.py CARPETA FILAS > fichero.

Las 256 piezas y las 5 pistas oficiales, y además como pistas las FILAS de arriba de nuestro tablero de 462.
Cada pista son tres bytes: casilla, pieza y cuartos de vuelta en el sentido de las agujas del reloj.
"""
import csv, sys
folder, rows = sys.argv[1], int(sys.argv[2])
def read(name): return [[int(x.strip() or 0) for x in r] for r in csv.reader(l for l in open(f"{folder}/{name}") if l[0] != "#" and l.strip())]
out = [16, 16]
for number, right, bottom, left, top in read("piezas.csv")[1:]: out += [top, right, bottom, left]
clues = read("pistas.csv") + [c for c in read("tablero_462.csv") if c[0] < rows]
for row, column, piece, turns in clues: out += [16 * row + column, piece - 1, turns]
sys.stdout.buffer.write(bytes(out))
