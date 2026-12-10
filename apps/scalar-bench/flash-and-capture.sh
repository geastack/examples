#!/bin/zsh
# Build + flash scalar-bench to a board, then read the suite from the flash's
# own restart (no GEADEV reboot: after an OTA flash that boots the previous
# slot). The environment passes through to `gea flash`: GEA_AUTO_INT32=1 for the
# compiler, GEA_COMPILER_DIR and friends to build against local checkouts.
# capture.py needs pyserial: set IDF_PYTHON to ESP-IDF's python env if the
# system python3 lacks it.
#   apps/scalar-bench/flash-and-capture.sh <board-alias> <log-name>
set -e
ALIAS="${1}"; LOG="${2}"; APP="${3:-scalar-bench}"
# The examples project: apps/scalar-bench/ -> ../..
PROJECT_DIR="$(cd "$(dirname "${0}")/../.." && pwd)"
cd "${PROJECT_DIR}"
mkdir -p .gea
gea flash --board "${ALIAS}" --app "${APP}" > ".gea/${LOG}.log" 2>&1 || { tail -30 ".gea/${LOG}.log"; exit 1; }
grep -E "Installed|binary size|text.*data.*bss" ".gea/${LOG}.log" || true
sleep 3
PORT=""
for i in 1 2 3 4 5 6 7 8; do
  PORT=$(gea boards discover --json 2>/dev/null | python3 -I -c 'import sys,json; d=json.load(sys.stdin); d=d if isinstance(d,list) else d.get("devices",d.get("boards",[])); print(next((x.get("port") or x.get("path") for x in d if (x.get("alias") or x.get("name"))==sys.argv[1]),""))' "${ALIAS}" 2>/dev/null || true)
  [ -n "${PORT}" ] && [ -e "${PORT}" ] && break
  sleep 1
done
"${IDF_PYTHON:-python3}" -I "${PROJECT_DIR}/apps/scalar-bench/scripts/capture.py" "${PORT}" 120 --no-reboot
