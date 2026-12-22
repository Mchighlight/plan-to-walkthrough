# The walkthrough website

`site/` is a static website with:
- a landing page;
- a **3D tour** like commercial 3D tour viewers: sweep points, glides, dollhouse, floor plan and a guided tour ([web-tour.md](web-tour.md));
- a 360° room viewer;
- a photo gallery;
- a video.

It works on desktop and phone (touch, gyroscope, add-to-home-screen app) and needs no server code. It's built with Vite, three.js, three-mesh-bvh and Photo Sphere Viewer (all MIT-licensed).

The landing page's **Start the tour** button opens the 3D tour at its first stop when the site has a house model, and the 360 viewer otherwise.

## Try it with demo content

```sh
cd site
npm install
npx playwright install chromium      # the tests' own browser; never your normal Chrome
npm run test:all                     # two passes (without and with the demo model), 120+ browser checks
npm run demo:model                   # demo content with the two-floor demo model (3D tour on)
npm run serve                        # http://127.0.0.1:18790/
```

The demo content is drawn by code:
- flat illustrations;
- 360s ray-cast inside a small two-floor box model (so they line up with it in the 3D tour);
- a short ffmpeg video.

It holds no photos and nothing downloaded.

## Make it yours

1. **`site/site.config.json`**: title, texts, colors, port, and the **rooms** of the 360 tour. Each room has an `id`, `name`, `floor` and `links`: the hotspots to other rooms, as `[roomId, yaw]` with yaw in degrees (0 = straight ahead when the 360 opens, positive = to the right).
2. **`site/content/sources.json`**: copy it from `content/sources.example.json`. It maps your render files to site entries. It is git-ignored, and so are your renders.
   - `stills`: `{ "src", "id", "caption", "kind": "exterior"|"interior", "hero": true }`. The hero becomes the landing image, the share preview and the app icon.
   - `panos`: `{ "src", "room", "startYaw", "links": [{ "to", "yaw" }] }`, one equirectangular 2:1 image per room.
   - `video`: `{ "src", "posterAt": seconds }`.
   - `model` (optional): `{ "src": "house.glb" }`, then `npm run model`. This turns on the 3D tour; the model must follow the export spec in [web-tour.md](web-tour.md).
   - Also set `guidedTour` in `site.config.json`: the guided tour's route as a list of `{ "room", "caption" }`.
3. **`site/.private/deny.txt`** (git-ignored): one word or phrase per line that must never appear on the site, such as your street, town, family names, builder, plan name or a personal domain.
4. Build and check:

```sh
npm run ingest     # renders -> public/media (neutral file names, every size, no metadata)
npm run model      # only if you have a GLB: splits it, compresses it, fails over budget
npm run build
npm run check      # privacy check of dist/: deny words, image/video metadata, model size caps
SKIP_DEMO=1 npm run test:all
```

## Finding hotspot directions

Open `http://127.0.0.1:18790/?edit=1#tour/<room-id>` and click where a door is: the yaw is shown so you can copy it into `links`. Set `startYaw` so each room opens facing its best side.

## What ingest does

- Stills: WebP at 640/1280/1920/3840 wide (up to the source size), plus a share image (1200×630 JPEG), a blurred placeholder and app icons from the hero.
- 360s: full (up to 8192 wide), phone (4096) and thumbnail sizes. A room without a 360 gets a labelled placeholder, so the tour always works.
- Video: H.264 at 1080p and 720p with `+faststart`, metadata removed, and a poster frame.
- Writes `public/media/site.json` (the list the pages read) and `public/manifest.webmanifest`.

## 3D tour notes

- How it works, what the model must contain, budgets and testing: [web-tour.md](web-tour.md).
- There is no free keyboard walking: visitors move between the points where 360s were rendered, so every view is a finished render.
- `?debug` exposes `window.__explore` for tests.

## Tests

`npm run test:all` runs Playwright with its bundled Chromium against the preview server, at a desktop size and a phone size, in two passes.

`npm run test` (no model) covers:
- the landing page, the 360 viewer, the room drawer and hotspots;
- always being able to leave a view: back arrow, browser Back/Forward, a direct link, Esc, full screen;
- the photo grid and lightbox, and the video page;
- missing-file fallbacks, and refresh when the page comes back into view;
- the manifest and share tags.

`npm run test:model` (with a model) covers the 3D tour; see [web-tour.md](web-tour.md#testing).

Screenshots land in `site/test-output/`.
