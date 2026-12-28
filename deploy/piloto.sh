#!/bin/sh
set -eu
cd -- "$(dirname -- "$0")/.."
exec docker compose -p insp-piloto -f compose.yaml -f deploy/compose.piloto.yaml "$@"
