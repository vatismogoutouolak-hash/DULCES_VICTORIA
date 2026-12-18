#!/usr/bin/env bash
# Stage a corrected HLS rendition from a local source. Never overwrite live media.
set -euo pipefail
if [[ $# != 2 ]]; then echo "Usage: $0 <source.mp4|index.m3u8> <new-staging-directory>" >&2; exit 2; fi
source=$1; output=$2
[[ -f "$source" ]] || { echo "Missing source" >&2; exit 2; }
[[ ! -e "$output" ]] || { echo "Output exists. Choose a fresh staging directory." >&2; exit 2; }
mkdir -p "$output"
# Mild shadow lift, preserve original resolution/aspect ratio, audio and duration.
vf=${DV_VIDEO_FILTER:-"eq=gamma=1.12:brightness=0.018:contrast=1.025:saturation=1.025"}
ffmpeg -nostdin -v warning -i "$source" -map 0:v:0 -map '0:a:0?' -vf "$vf" \
  -c:v libx264 -preset medium -crf 19 -pix_fmt yuv420p -c:a aac -b:a 128k \
  -force_key_frames 'expr:gte(t,n_forced*6)' -hls_time 6 -hls_playlist_type vod \
  -hls_flags independent_segments -hls_segment_filename "$output/segment-%05d.ts" "$output/index.m3u8"
ffprobe -v error -show_entries format=duration -of default=nw=1 "$output/index.m3u8"
echo "Staged only. Review visual quality, duration and playback before promotion."
