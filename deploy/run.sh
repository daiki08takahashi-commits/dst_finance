#!/usr/bin/env bash
# Starts every part inside the container. If one stops, all stop, and the host starts a fresh container.
set -euo pipefail
cd "$(dirname "$0")/.."

# the disk arrives owned by root: hand it to a user with no other rights, then carry on as that user
if [ "$(id -u)" = 0 ] && id dst >/dev/null 2>&1; then
  mkdir -p "$DST_DATA"
  chown -R dst "$DST_DATA"
  exec setpriv --reuid=dst --regid="$(id -g dst)" --init-groups env HOME=/home/dst bash deploy/run.sh
fi

# a new secret at every start, so that only these programs can talk to each other
DST_INTERNAL_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
export DST_INTERNAL_TOKEN
# small limits, so that everything fits in 512 MB
export DOTNET_gcServer=0 DOTNET_GCHeapHardLimit=0x4000000

java -Xmx64m -XX:+UseSerialGC -cp backend/java/build Reports &
dotnet "${DST_CSHARP:-backend/csharp/out/Business.dll}" &
(cd backend/python && exec python3 -m uvicorn dst.app:app --host 0.0.0.0 --port "$PORT" --log-level warning) &
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
trap 'exit 0' TERM INT
wait -n
