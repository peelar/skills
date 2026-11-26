# Video

A 30-second vertical video (1080×1920, 30 fps, H.264) built from the same `rewind.json` as the page: intro, card reveal, character sheet, numbers, heatmap, outro. The Remotion project is in `video/`; the class portrait comes from `template/art/`, the same file the page uses.

1. `node scripts/video.mjs`. On first use it installs `video/` dependencies (about 200 MB; Remotion brings its own ffmpeg and headless Chrome), then renders `<out>/rewind.mp4` in about a minute.
2. Check it: `ffprobe -v error -show_entries format=duration -of csv=p=0 <out>/rewind.mp4` prints `30.000000`. With ffmpeg on the machine, pull the last settled frame of each scene (intro, reveal, character sheet, numbers, heatmap, outro) and look at the strip. Earlier frames catch counters and bars mid-animation.
   `ffmpeg -i <out>/rewind.mp4 -vf "select='eq(n\,80)+eq(n\,290)+eq(n\,470)+eq(n\,680)+eq(n\,800)+eq(n\,895)',scale=270:-1,tile=6x1" -frames:v 1 -fps_mode passthrough <out>/video-frames.png`
   The frame numbers sit just before each scene start in `video/src/Rewind.jsx` (`S`); update both together.
3. Every scene renders and no text overflows.

To preview while editing scenes: `pnpm studio` in `video/`, with `rewind.json` pasted as props.
