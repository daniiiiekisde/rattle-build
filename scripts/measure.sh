#!/usr/bin/env bash
# Bootstraps Rattle at a pinned commit and records memory, time and disk. Results go to out/.
# With RUN set, it measures that command instead, to test this script.
set -euo pipefail

commit=3237c1496bb7566637d2bacf51c67d8c984d4e56
# Independent builds of this commit published this hash.
expected=f33002fbf311d44a0c1d4df229dbcbed5bdb06e401a992fb12f615fdc35747e0
interval=${INTERVAL:-5}
out=$PWD/out
src=${SRC:-$HOME/rattle-src}
mkdir -p "$out"
export JOBS=${JOBS:-4} JOB_MEMORY=${JOB_MEMORY:-2}

if [ -z "${RUN:-}" ]; then
  grep -qw avx2 /proc/cpuinfo || { echo "This machine has no AVX2" >&2; exit 1; }
  git init -q "$src"
  git -C "$src" fetch -q --depth 1 https://github.com/anthropics/rattle.git "$commit"
  git -C "$src" checkout -q --detach FETCH_HEAD
  (cd "$src/antt" && rustup target add x86_64-unknown-linux-musl)
  RUN="$src/rattle/bootstrap.sh"
fi

# One line per sample, in MiB: seconds, anonymous memory, memory in use, swap in use, disk in use, largest process.
sample() {
  local start=$1
  while :; do
    awk -v t=$(($(date +%s) - start)) \
      -v disk="$(df --output=used -k "$HOME" | tail -1)" \
      -v largest="$(ps -eo rss= --sort=-rss | awk 'NR == 1')" '
      { m[$1] = $2 }
      END { printf "%d,%d,%d,%d,%d,%d\n", t, m["AnonPages:"] / 1024, (m["MemTotal:"] - m["MemAvailable:"]) / 1024,
              (m["SwapTotal:"] - m["SwapFree:"]) / 1024, disk / 1024, largest / 1024 }' /proc/meminfo
    sleep "$interval"
  done
}

start=$(date +%s)
echo "seconds,anon_mib,used_mib,swap_mib,disk_mib,largest_process_mib" > "$out/samples.csv"
sample "$start" >> "$out/samples.csv" &
sampler=$!
trap 'kill $sampler 2>/dev/null || true' EXIT

status=0
timeout --kill-after=2m "${TIME_LIMIT:-335m}" bash -c "$RUN" 2>&1 |
  while IFS= read -r line; do printf '%(%H:%M:%S)T %6d %s\n' -1 $(($(date +%s) - start)) "$line"; done |
  tee "$out/build.log" || status=$?
seconds=$(($(date +%s) - start))
kill "$sampler" 2>/dev/null || true

hash=none
if [ "$status" = 0 ] && [ -f "$src/rattle/build/rattle" ]; then
  install "$src/rattle/build/rattle" "$out/rattle"
  cp "$src/LICENSE" "$src/NOTICE" "$out/"
  hash=$(sha256sum "$out/rattle" | cut -d' ' -f1)
fi

{
  echo "## Rattle build"
  echo
  echo "| Measure | Value |"
  echo "| --- | --- |"
  echo "| Exit status | $status (124 means the time limit) |"
  echo "| Time | $((seconds / 3600)) h $((seconds % 3600 / 60)) min ($seconds s) |"
  awk -F, 'NR == 2 { a = $2; d = $5 }
    NR > 1 { for (i = 2; i <= 6; i++) if ($i > max[i]) max[i] = $i }
    END {
      printf "| Peak anonymous memory | %.2f GiB (%.2f GiB before the build) |\n", max[2] / 1024, a / 1024
      printf "| Peak memory in use | %.2f GiB |\n", max[3] / 1024
      printf "| Peak swap in use | %.2f GiB |\n", max[4] / 1024
      printf "| Largest process | %.2f GiB |\n", max[6] / 1024
      printf "| Peak disk added | %.1f GiB |\n", (max[5] - d) / 1024 }' "$out/samples.csv"
  echo "| Machine | $(nproc) CPUs, $(awk '/^MemTotal/ { printf "%.1f", $2 / 1048576 }' /proc/meminfo) GiB,$(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2-) |"
  echo "| Settings | JOBS=$JOBS JOB_MEMORY=$JOB_MEMORY |"
  echo "| SHA-256 | $hash |"
  echo "| Matches the published hash | $([ "$hash" = "$expected" ] && echo yes || echo no) |"
  echo
  echo "Stages, with the second each one started at:"
  echo
  grep -E ' Stage [0-9]$' "$out/build.log" | awk '{ print "- " $3 " " $4 ": " $2 " s" }' || true
} | tee "$out/summary.md" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
cat "$out/summary.md"
exit "$status"
