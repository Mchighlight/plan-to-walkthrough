# AGENTS.md — runbook for coding agents

You are helping a person turn a house plan and photos into a SketchUp model, Twinmotion renders (stills, 360° panoramas, a walkthrough video) and a walkthrough website. Follow the stages in order. Each stage ends with a **done check**: do not start the next stage until it passes and the person has seen the result where the stage says so.

## Ground rules (always)

1. **Never sign in, type a password, accept a license or EULA, or buy anything for the person.** Tell them what to click and wait. This covers Trimble ID, Epic Games, Apple ID, the App Store, host accounts and payment pages.
2. **Ask before you install anything**, and show the exact command first. Prefer the official sources in [docs/install.md](docs/install.md).
3. **Ask before you grant or use OS permissions** (Accessibility, Screen Recording, Automation). Explain why ([docs/permissions.md](docs/permissions.md)), and tell the person how to revoke them at the end.
4. **The person's files stay local.** Work in `inputs/` and `work/` (both git-ignored). Upload nothing (no cloud render, no Twinmotion Cloud, no image hosts) unless the person asks. Publish the site only when the person says so.
5. **Use one long-lived app per job and save often.** Before risky edits, make a dated backup (`sketchup/examples/save_backup.rb`, or copy the `.tm` file).
6. **Resume from files, not memory.** The render queue `work/QUEUE.md` is the source of truth after any crash or restart.
7. **Run the QA checklist ([docs/qa-checklist.md](docs/qa-checklist.md)) on every render before you show it to the person.** Fix and re-render failures yourself; show only passes, plus anything that needs a design choice.
8. **Watch the machine.** Read [docs/lessons.md](docs/lessons.md) before rendering. On 24–32 GB machines, render at 1920 wide and upscale; render one room per fresh Twinmotion session; close SketchUp while Twinmotion renders.
9. **Ask when you're unsure about design.** Colors, furniture, which room comes next and camera angles are the person's choice. Offer 2–3 concrete options.

## Stage 0 — Preflight

```sh
sh scripts/preflight.sh                                   # macOS
powershell -ExecutionPolicy Bypass -File scripts\preflight.ps1   # Windows
```

- Read every STOP and WARN line to the person in plain words. On a STOP, explain what to change ([docs/hardware.md](docs/hardware.md)) and stop.
- 24 GB Mac or a 6–8 GB VRAM GPU: say up front that renders run at 1920 wide and are upscaled, and that the path tracer is not practical.
- **Done:** preflight exits 0 and the person accepts any warnings.

## Stage 1 — Inputs

1. `cp inputs/manifest.example.yaml inputs/manifest.yaml` (if it is missing).
2. Ask the person for each input in [docs/inputs.md](docs/inputs.md), in this order: **house plan**, **site plan**, **photos** (exterior and interior if possible), **house style** plus finishes and furniture wishes. Put the files under `inputs/` and fill in the manifest with them.
3. Run `npm install` once, then `npm run check-inputs`.
4. For each MISSING line, ask the person. For each DEFAULTS line, tell them the default and get an OK.
5. Read the plans yourself and write `work/plan-notes.md`: each level's rooms with rough sizes, ceiling heights, stairs, doors and windows, and the house position on the lot. Ask about anything you can't read.

- **Done:** `npm run check-inputs` exits 0, and the person has confirmed `work/plan-notes.md` (room list and sizes).

## Stage 2 — Installs and accounts

Follow [docs/install.md](docs/install.md). Install the command-line tools with Homebrew or winget once the person agrees. The person installs and signs in to SketchUp (Trimble ID) and Twinmotion (Epic Games Launcher, Epic account); on a Mac they also install Xcode from the App Store.

- Then turn on Twinmotion's MCP server ([docs/twinmotion.md](docs/twinmotion.md#turn-on-the-mcp-server)). The person clicks this in Twinmotion's preferences.
- Run the preflight again.
- **Done:** the preflight shows SketchUp, Twinmotion, Node.js 20.19+, ffmpeg and oidnDenoise as OK, and `node twinmotion/tm.mjs tools` lists Twinmotion's tools while Twinmotion is open.

## Stage 3 — Permissions (only what you need)

Read [docs/permissions.md](docs/permissions.md). The SketchUp watcher and the Twinmotion MCP server need **no** OS permissions. Ask for Accessibility, Screen Recording or Automation only if you must click or look at an app window, for example to get past a dialog. Say why, ask the person to grant it, and later remind them how to revoke it.

- **Done:** you have the permissions the plan needs and no more, and the person knows how to revoke them.

## Stage 4 — SketchUp model

Read [docs/sketchup.md](docs/sketchup.md). Start SketchUp with the watcher: `node sketchup/su.mjs launch work/model/house.skp`. Create the file from a metric or imperial template first, or ask the person to.

Build in this order, saving after each step:

1. Lot and site: the lot outline, the house footprint position (setbacks), the driveway, walks and patios, and north. Use real dimensions from the site plan.
2. Each floor: exterior walls (real thickness), interior walls, floor slabs and ceiling heights.
3. Openings: doors and windows at schedule sizes. Make sure the reveals (sill, head and jambs) get trim or wall material, not the exterior material (`examples/repaint_reveals.rb`).
4. Stairs, then the roof at the given pitch, with overhangs.
5. Built-ins: kitchen cabinets, vanities, closets and fireplace.
6. Run `examples/matte_default.rb` so no face is left unpainted.

- Keep each part in a **named group** and make scripts idempotent: erase the named group, then rebuild it. Never use `abort_operation` in queued scripts.
- After each level, export a top view and a 3D view (`model.active_view.write_image`) and show them to the person next to the plan.
- **Done:** the person confirms the plan overlay (walls, openings, stairs) and the 3D exterior views.

## Stage 5 — Materials, furniture and finishes

- Apply the finish list from the manifest: walls, floors, cabinets, counters, metals, siding, trim, roof and doors. Give curtains and drapes real folds (`examples/drape_panel.rb`), not flat boards.
- Furnish each room in the house style: in SketchUp with simple shapes, or later in Twinmotion from its library (often better). Style every surface: towels, plants, art and books. Leave no bare walls or empty counters in rendered rooms.
- **Done:** the person approves a material/furniture preview per room. A quick viewport image is enough.

## Stage 6 — Into Twinmotion: lighting and room copies

Read [docs/twinmotion.md](docs/twinmotion.md). Quit SketchUp first (`node sketchup/su.mjs quit`).

1. Import the `.skp` into a new Twinmotion project and save it as `work/twinmotion/house.tm`. This is the **main** project. Set the location and north, and a sun time that lights the front.
2. Lighting: sun and sky outside. Inside, add real lights where the lamps and ceiling fixtures are (preset values in `twinmotion/presets.json`).
3. On a machine with less than about 64 GB of memory, make a **room-only copy per room** (with 64 GB or more, the whole house usually fits in one session; see docs/hardware.md): use `node twinmotion/room-copy.mjs --main ... --copy work/twinmotion/room_<id>.tm --box '[...]'` (try `--dry-run` first). Keep the landscape so windows don't look out into a void.
4. Make every change for a room in its copy, and log each library item and material swap in `work/QUEUE.md`.

- **Done:** each room to render has a copy that opens without a crash, and its items and swaps are logged.

## Stage 7 — Cameras

- **Stills:** one or two per room. The camera stands at eye height, about **1.5 m (5 ft)** above the floor. Pick a lens around 24–28 mm equivalent, or a 60–75° field of view. Show the room's best wall plus a window. No camera inside a wall.
- **Sweep points** (the 360s for the website's 3D tour, [docs/web-tour.md](docs/web-tour.md)): at eye height, at least one in the middle of each room; for a full tour, about one every 1.5–1.8 m plus doorways and the stairs (bottom, landing, top). Write each point down as `id, room, x, y, z, heading` in metres in the model's frame: the website needs the exact same positions.
- **Video path:** from the front door through the main rooms, planned as **segments** (outside, then one per room or pair of rooms), about 3–5 s per camera move and 60–120 s in all.
- **Done:** the person approves a low-resolution preview of each camera and the list of sweep points.

## Stage 8 — Render queue

```sh
node scripts/queue.mjs init
node scripts/queue.mjs add kitchen_wide "room copy room_kitchen.tm, media kitchen_wide"
node twinmotion/render.mjs --project work/twinmotion/room_kitchen.tm --media kitchen_wide \
  --out work/renders --name kitchen_wide --shot kitchen_wide --wb 5600 --bias 1.0
```

- Run one render per fresh session (`render.mjs` does this). Use the real-time renderer by default; the path tracer needs a big GPU (Windows, 8 GB+ VRAM) or macOS 26.4+ on an M3 or later, plus manual exposure and `scripts/denoise.mjs` on Mac.
- After a crash: run the QA check on what landed, read the GPU memory log, then lower the width or simplify the room copy (docs/lessons.md) and requeue.
- **Done:** every queue row is `landed` or `parked` with a reason.

## Stage 9 — QA

Apply [docs/qa-checklist.md](docs/qa-checklist.md) to every landed render at full size. Fix the scene and re-render failures; set the row to `done` only when it passes. Then show the person the passes, room by room.

- **Done:** the person approves the stills, and every queue row is `done`, `parked` or `cancelled`.

## Stage 10 — 360° panoramas (per room, right after its stills pass)

Do a room's 360s while its room copy is still set up and its stills have just passed QA; don't save them all for the end.

```sh
node twinmotion/pano.mjs --dry-run --project work/twinmotion/room_kitchen.tm --media kitchen_360 \
  --out work/renders/360 --name kitchen --create 3.0,-4.0,1.5,0     # read the schema warnings first
node twinmotion/pano.mjs --project work/twinmotion/room_kitchen.tm --media kitchen_360 \
  --out work/renders/360 --name kitchen --shot kitchen_360 --create 3.0,-4.0,1.5,0 --wb 5600 --bias 1.0
```

- `pano.mjs` is **untested against a live Twinmotion** (argument names are best guesses; it reads the tool schema first and tells you what to fix with `--args`). It uses the same fresh session, watchdog and memory log as the stills. The camera position must be the sweep point from stage 7, the same one the website uses. `--create` takes Twinmotion's frame (Z up); check the axis mapping with one test point first.
- Render at 8192 × 4096 if the machine holds it (6144 × 3072 otherwise; 4096 × 2048 is the floor). Same white balance and exposure as the room's stills.
- If six cube faces come out instead of one 2:1 image, stitch them with `scripts/cube2equi.mjs`.
- Run the **360 QA list** ([docs/qa-checklist.md](docs/qa-checklist.md#360-panoramas)): eye height about 5 ft, no color cast, no glare or blown windows, no seam or black pole, no empty or failed props.
- Check it in the site's 360 viewer (`npm run ingest && npm run dev`, open the room) before moving on.
- **Done:** a passing 360 for every sweep point of the room, looked at in the viewer.

## Stage 11 — Merge back

The room copies hold the finished rooms. The main project needs them too, for the exterior video and for the web model.

1. **Back up** the main `.tm` and `.skp` first (dated copies in `work/backup/`).
2. Bring each room's changes (library items, material swaps from `work/QUEUE.md`) into the main project, a room at a time, saving after each.
3. **Measure** after each room: `node twinmotion/session.mjs memwatch` while it loads and settles. If peak GPU memory gets close to the machine's limit (docs/hardware.md), stop merging.
4. **Fallback:** if the merged main project crashes or no longer loads, keep the main project as the exterior-only scene and use the room copies for everything inside (stills, 360s and the interior video segments). Write down which one is the source of truth for each room in `work/QUEUE.md`.
5. Export the **web model** from the merged SketchUp model (or the main model plus room copies): glTF from SketchUp, FBX as a fallback, following the export spec in [docs/web-tour.md](docs/web-tour.md#what-the-render-side-must-deliver). Twinmotion library furniture can't be exported: stand in SketchUp or CC0 furniture.

- **Done:** the main project opens without a crash (or the fallback is written down), the backup exists, and the web model GLB is exported.
- On a machine with 64 GB or more, you may not need room copies or this stage at all (docs/hardware.md).

## Stage 12 — Video (in segments)

```sh
node twinmotion/video.mjs --dry-run --project work/twinmotion/house.tm --media exterior --out work/renders/video --name 01_exterior
node twinmotion/video.mjs --project work/twinmotion/house.tm --media exterior --out work/renders/video --name 01_exterior
node twinmotion/video.mjs --project work/twinmotion/room_living.tm --media living --out work/renders/video --name 02_living
node scripts/join-video.mjs --out work/renders/video/walkthrough.mp4 --min 60 --max 120 work/renders/video/0*.mp4
```

- 1920 × 1080, 30 fps. The exterior segment comes from the main project; each interior from its room copy (lighter, so it doesn't crash).
- `video.mjs` is **untested against a live Twinmotion** (same schema-first checks as `pano.mjs`).
- `join-video.mjs` scales and pads every segment to the same size and frame rate, cross-fades between them, drops audio and metadata, and checks the total length (60–120 s).
- **Done:** the joined video plays from start to end with no black frames or jumps, and the person approves it.

## Stage 13 — Site build

Read [docs/site.md](docs/site.md).

```sh
cd site && npm install && npx playwright install chromium
npm run test:all            # demo content: proves the toolchain works on this machine
# then edit site.config.json (title, colors, rooms) and content/sources.json (your renders)
npm run ingest && npm run build && npm run check && npm run serve
# with the web model from stage 11 (listed as "model" in content/sources.json):
npm run model && npm run ingest      # splits it, compresses it, enforces the size budgets
```

- The 3D tour needs the model **and** the 360s at the same positions. Load the pilot (model + first 3–4 points) and check the glide holds walls in place before rendering every point ([docs/web-tour.md](docs/web-tour.md)).
- Edit the guided tour route in `site.config.json` (`guidedTour.route`) with the person.

- Put the person's own words (street, town, family names, builder and plan name) in `site/.private/deny.txt` so `npm run check` blocks them.
- **Done:** `npm run check` passes and `SKIP_DEMO=1 npm run test:all` passes. The person has clicked through the local site on desktop and phone (same Wi-Fi: `npm run serve -- --host 0.0.0.0`, only if they agree).

## Stage 14 — Deploy (only when the person says so)

Follow [docs/deploy.md](docs/deploy.md). The person creates the host account and logs in (`npx vercel login`, `npx wrangler login` or GitHub). You run the build and the deploy command and give them the URL. Check that the URL does not contain their name or address.

- **Done:** the live URL loads on desktop and phone, and the person has it.

## Finish

- Tell the person which OS permissions to revoke ([docs/permissions.md](docs/permissions.md#revoke-when-done)).
- Leave `work/QUEUE.md`, the main `.skp` and `.tm` files, and a short `work/README.md` saying what is where.
- Anything that needs the person: [docs/must-do-yourself.md](docs/must-do-yourself.md). Problems: [docs/troubleshooting.md](docs/troubleshooting.md).
