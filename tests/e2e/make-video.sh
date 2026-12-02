#!/usr/bin/env bash
# Generates the test videos used by the E2E pages (requires ffmpeg).
set -euo pipefail
cd "$(dirname "$0")/site"
if [[ ! -f v.webm ]]; then
  ffmpeg -loglevel error -y -f lavfi -i testsrc=size=640x360:rate=30 -f lavfi -i sine=frequency=440 -t 120 \
    -c:v libvpx-vp9 -b:v 300k -deadline realtime -cpu-used 8 -c:a libopus v.webm
fi
# Just over an hour, tiny and silent: exercises the "h" box of "Go to".
if [[ ! -f long.webm ]]; then
  ffmpeg -loglevel error -y -f lavfi -i testsrc=size=160x90:rate=1 -t 3700 \
    -c:v libvpx-vp9 -b:v 20k -deadline realtime -cpu-used 8 -g 10 long.webm
fi
ls -la v.webm long.webm
