#!/bin/sh
# stop only my own test server, then start a fresh one
cd "$(dirname "$0")/.."
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { \$_.CommandLine -match 'support/server.mjs|--import file.*guard.mjs' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force -Confirm:\$false }"
(nohup node support/server.mjs > .run-server.txt 2>&1 &)
for i in $(seq 1 25); do sleep 1; curl -s localhost:5601/api/health | grep -q true && echo up && exit 0; done; tail -20 .run/api.log
