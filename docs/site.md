# The walkthrough website

`site/` is a static website: a landing page, a 360° room tour, a 3D walk mode, a photo gallery and a video. It works on desktop and phone (touch, joystick, gyroscope, add-to-home-screen app) and needs no server code. It's built with Vite, three.js and Photo Sphere Viewer (all MIT-licensed).

## Try it with demo content

```sh
cd site
npm install
npx playwright install chromium      # the tests' own browser; never your normal Chrome
npm run test:all                     # demo content -> build -> privacy check -> 60+ browser checks
npm run serve                        # http://127.0.0.1:18790/
```

The demo content is drawn by code: flat illustrations, ray-cast box rooms for the 360s, a short ffmpeg video and a box GLB. It holds no photos and nothing downloaded.

## Make it yours

1. **`site/site.config.json`**: title, texts, colors, port, and the **rooms** of the 360 tour. Each room has an `id`, `name`, `floor` and `links`: the hotspots to other rooms, as `[roomId, yaw]` with yaw in degrees (0 = straight ahead when the 360 opens, positive = to the right).
2. **`site/content/sources.json`**: copy it from `content/sources.example.json`. It maps your render files to site entries. It is git-ignored, and so are your renders.
   - `stills`: `{ "src", "id", "caption", "kind": "exterior"|"interior", "hero": true }`. The hero becomes the landing image, the share preview and the app icon.
   - `panos`: `{ "src", "room", "startYaw", "links": [{ "to", "yaw" }] }`, one equirectangular 2:1 image per room.
   - `video`: `{ "src", "posterAt": seconds }`.
   - `model` (optional): `{ "src": "house.glb", "spawn": { "x", "y", "z", "yaw" } }`, then `npm run model`. Without it, walk mode shows a simple preview house.
3. **`site/.private/deny.txt`** (git-ignored): one word or phrase per line that must never appear on the site, such as your street, town, family names, builder, plan name or a personal domain.
4. Build and check:

```sh
npm run ingest     # renders -> public/media (neutral file names, every size, no metadata)
npm run model      # only if you have a GLB
npm run build
npm run check      # privacy check of dist/: deny words, image/video metadata
SKIP_DEMO=1 npm run test:all
```

## Finding hotspot directions

Open `http://127.0.0.1:18790/?edit=1#tour/<room-id>` and click where a door is: the yaw is shown so you can copy it into `links`. Set `startYaw` so each room opens facing its best side.

## What ingest does

- Stills: WebP at 640/1280/1920/3840 wide (up to the source size), plus a share image (1200×630 JPEG), a blurred placeholder and app icons from the hero.
- 360s: full (up to 8192 wide), phone (4096) and thumbnail sizes. A room without a 360 gets a labelled placeholder, so the tour always works.
- Video: H.264 at 1080p and 720p with `+faststart`, metadata removed, and a poster frame.
- Writes `public/media/site.json` (the list the pages read) and `public/manifest.webmanifest`.

## Walk mode notes

- Meshes whose names contain door, tree, plant, curtain or lamp don't block walking, so a closed door can be walked through.
- `?debug` exposes `window.__walk` for tests. `G` toggles ghost mode (walk through walls; Q/E down/up).
- Keep the GLB small: `npm run model` compresses geometry (meshopt) and textures (WebP, 2048 desktop / 1024 phone) and scrubs names and extras.

## Tests

`npm run test` runs Playwright with its bundled Chromium against the preview server, at a desktop size and a phone size. It covers the landing page, opening the tour, the room drawer, hotspots, walking and wall collision, stairs, always being able to leave walk mode (back arrow, browser Back, Esc, full screen), the photo grid and lightbox, the video page, missing-file fallbacks, refresh when the page comes back into view, and the manifest and share tags. Screenshots land in `site/test-output/`.
