#!/usr/bin/env bash
# Generates the 2-minute test video used by the E2E pages (requires ffmpeg).
set -euo pipefail
cd "$(dirname "$0")/site"
ffmpeg -loglevel error -y -f lavfi -i testsrc=size=640x360:rate=30 -f lavfi -i sine=frequency=440 -t 120 \
  -c:v libvpx-vp9 -b:v 300k -deadline realtime -cpu-used 8 -c:a libopus v.webm
