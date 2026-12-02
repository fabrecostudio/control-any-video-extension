#!/usr/bin/env bash
# Demo videos for the store screenshots (requires ffmpeg).
set -euo pipefail
cd "$(dirname "$0")/site"
ffmpeg -loglevel error -y -f lavfi -i "gradients=s=720x900:c0=0x3e63dd:c1=0x111318:c2=0x8e4ec6:c3=0x0c0d10:c4=0xe5484d:n=5:type=circular:speed=0.008:duration=150:r=24,gblur=sigma=30" \
  -pix_fmt yuv420p -c:v libvpx-vp9 -b:v 250k -deadline realtime -cpu-used 8 portrait.webm
ffmpeg -loglevel error -y -f lavfi -i "gradients=s=1280x720:c0=0x30a46c:c1=0x111318:c2=0x3e63dd:c3=0x0c0d10:c4=0x8e4ec6:n=5:type=circular:speed=0.008:duration=300:r=24,gblur=sigma=30" \
  -pix_fmt yuv420p -c:v libvpx-vp9 -b:v 250k -deadline realtime -cpu-used 8 landscape.webm
ls -la portrait.webm landscape.webm
