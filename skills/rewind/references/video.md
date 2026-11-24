# Video

A 30-second vertical video (1080×1920, 30 fps, H.264) built from the same `rewind.json` as the page: intro, card reveal, character sheet, numbers, heatmap, outro. The Remotion project is in `video/`; the class characters come from `template/sprites.js`, the same file the page uses.

1. `node scripts/video.mjs`. On first use it installs `video/` dependencies (about 200 MB; Remotion brings its own ffmpeg and headless Chrome), then renders `<out>/rewind.mp4` in about a minute.
2. Check it: `ffprobe -v error -show_entries format=duration -of csv=p=0 <out>/rewind.mp4` prints `30.000000`. With ffmpeg on the machine, pull a strip of frames and look at it:
   `ffmpeg -i <out>/rewind.mp4 -vf "select='eq(n\,150)+eq(n\,320)+eq(n\,520)+eq(n\,720)',scale=270:-1,tile=4x1" -frames:v 1 -fps_mode passthrough <out>/video-frames.png`
3. A long epithet is the usual cause of overflow in the reveal scene; shorten it in `insights.json`, rebuild, render again.

Remotion is free for individuals and companies of up to 3 people; larger companies need a [Remotion company license](https://www.remotion.dev/license).

To preview while editing scenes: `pnpm studio` in `video/`, with `rewind.json` pasted as props.
