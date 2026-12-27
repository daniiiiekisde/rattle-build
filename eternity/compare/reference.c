// Otro buscador, escrito aparte y sin demostrar, para comparar. Va por columnas y no por filas, busca los
// lados comparando números y apunta las piezas usadas en una máscara. Escribe lo mismo que `cli`.
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
static int w, h, n; static uint8_t p[256][4], board[256][2]; static uint8_t s[17][17][4]; static uint64_t nodes, count;
static void go(int c, int r, uint64_t used) {
    if (c == w) { fwrite(board, 2, n, stdout); count++; return; }
    int c2 = r + 1 == h ? c + 1 : c, r2 = r + 1 == h ? 0 : r + 1;
    for (int t = 3; t >= 0; t--) for (int i = n - 1; i >= 0; i--) {
        uint8_t up = p[i][(4 - t) & 3], ri = p[i][(5 - t) & 3], dn = p[i][(6 - t) & 3], le = p[i][(7 - t) & 3];
        if (used >> i & 1) continue;
        if (r == 0 ? up != 0 : (up == 0 || up != s[r - 1][c][2])) continue;
        if (c == 0 ? le != 0 : (le == 0 || le != s[r][c - 1][1])) continue;
        if ((dn == 0) != (r == h - 1) || (ri == 0) != (c == w - 1)) continue;
        nodes++; s[r][c][1] = ri; s[r][c][2] = dn; board[r * w + c][0] = i; board[r * w + c][1] = t;
        go(c2, r2, used | 1ull << i);
    }
}
int main(void) {
    w = getchar(); h = getchar(); n = w * h; if (n > 64) return 2;
    if (fread(p, 4, n, stdin) != (size_t)n) return 1;
    go(0, 0, 0); fprintf(stderr, "%llu soluciones, %llu piezas colocadas\n", (unsigned long long)count, (unsigned long long)nodes);
}
