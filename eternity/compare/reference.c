// Otro buscador, escrito aparte y sin demostrar, para comparar. Va por columnas y no por filas (o por filas,
// si se le dice `filas`), busca los lados comparando números y mira cada pista al poner la pieza. Escribe lo
// mismo que `cli`.
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
static int w, h, n, by_rows; static uint8_t p[256][4], board[256][2], s[17][17][4], used[256];
static int cell_clue[256], piece_clue[256], turns_clue[256]; static uint64_t nodes, count; static int deepest;
static void go(int k) {
    if (k > deepest) deepest = k;
    if (k == n) { fwrite(board, 2, n, stdout); count++; return; }
    int c = by_rows ? k % w : k / h, r = by_rows ? k / w : k % h, at = r * w + c;
    for (int t = 3; t >= 0; t--) for (int i = n - 1; i >= 0; i--) {
        uint8_t up = p[i][(4 - t) & 3], ri = p[i][(5 - t) & 3], dn = p[i][(6 - t) & 3], le = p[i][(7 - t) & 3];
        if (used[i]) continue;
        if (r == 0 ? up != 0 : (up == 0 || up != s[r - 1][c][2])) continue;
        if (c == 0 ? le != 0 : (le == 0 || le != s[r][c - 1][1])) continue;
        if ((dn == 0) != (r == h - 1) || (ri == 0) != (c == w - 1)) continue;
        if (cell_clue[at] >= 0 && (cell_clue[at] != i || turns_clue[at] != t)) continue;
        if (piece_clue[i] >= 0 && piece_clue[i] != at) continue;
        nodes++; s[r][c][1] = ri; s[r][c][2] = dn; board[at][0] = i; board[at][1] = t;
        used[i] = 1; go(k + 1); used[i] = 0;
    }
}
int main(int argc, char **argv) {
    by_rows = argc > 1;
    w = getchar(); h = getchar(); n = w * h; if (w > 16 || h > 16) return 2;
    if (fread(p, 4, n, stdin) != (size_t)n) return 1;
    for (int i = 0; i < 256; i++) cell_clue[i] = piece_clue[i] = -1;
    uint8_t clue[3];
    while (fread(clue, 1, 3, stdin) == 3) if (clue[0] < n) {
        if (clue[1] >= n || (cell_clue[clue[0]] >= 0 && cell_clue[clue[0]] != clue[1])) { fprintf(stderr, "pistas imposibles\n"); return 0; }
        cell_clue[clue[0]] = clue[1]; piece_clue[clue[1]] = clue[0]; turns_clue[clue[0]] = clue[2];
    }
    go(0);
    fprintf(stderr, "%llu soluciones, %llu piezas colocadas, llega a %d\n", (unsigned long long)count, (unsigned long long)nodes, deepest);
}
