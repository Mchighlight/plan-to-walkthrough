# The 3D tour on the web

The site's 3D tour works like commercial 3D tour viewers:
- you stand at **sweep points**, where a photoreal 360° was rendered;
- you **click where you want to go**, and the view **glides** to the next point over a low-poly model of the house;
- you can pull back to a **dollhouse** view or a **floor plan**;
- a **guided tour** can walk visitors through every room on its own.

There is no free keyboard walking: visitors only stand where a 360 was rendered, so every view is a finished render.

This chapter teaches the pattern and how the sample site (`site/src/explore.js`) does it. It uses no code, assets or branding from any commercial product.

## The pieces

| Piece | What it is |
|---|---|
| Sweep point | A spot in the house with a 360° render taken there at eye height (about 1.5 m / 5 ft). |
| Model | A low-poly GLB of the house in the **same coordinates** as the render cameras. Visitors don't look at it directly while standing at a point. It is the surface the 360s are projected onto, the thing clicks hit, and what the dollhouse and floor plan show. |
| Cover | The tour opens on the dollhouse seen from outside, with a big **Play** button. Play flies you into the first point. |
| Glide | Moving from point A to point B: the camera travels from A to B, and the model is painted with A's 360 (projected from A's position) blending into B's (projected from B's), so walls and furniture stay put while you move. |
| Ring cursor | A ring that sits on whatever surface is under the pointer. Clicking glides to the sweep point **nearest that spot that you can see from where you stand**. |
| Floor circles | Markers on the floor for the points you can see from here. |
| Dollhouse | The model from outside, which you can turn. Floor buttons cut the upper floors and roof away. Clicking a point flies you into it. |
| Floor plan | A top-down view of one floor, cut just below the next floor. Click a point to go there. |
| Guided tour | **Play tour** in the bottom bar visits a route of points in order. At each stop it glides in, turns slowly and shows a caption. It has Pause, Previous and Next, and any visitor input hands control back. The route is a **data list**. |

## Controls (what visitors do)

- **Look:** drag (mouse or finger). The wheel zooms in and out.
- **Move:** click or tap a floor or wall spot; the ring shows where. Click a floor circle to go straight to that point.
- **Keys:** Left/Right turn, Up/Down step to the next point ahead or behind, Esc leaves.
- **Views:** 360 / Dollhouse / Floor plan buttons in the top bar. Floor buttons (All, Floor 1, Floor 2...) appear in the dollhouse and floor plan.
- **Guided tour:** ▶ Play tour, ❚❚ Pause, ‹ Previous, › Next. Any drag, click, wheel or key gives control back; Play carries on from the current stop.
- **Leaving:** the back arrow, browser Back and Esc always leave, in full screen too. The tests check this.
- **Reduced motion** (the operating system's setting): cross-fades instead of glides, and no automatic look-around.

## What the render side must deliver

This is the contract between whoever renders (stages 4-10 in [AGENTS.md](../AGENTS.md)) and whoever builds the site. Agree on it before rendering.

1. **The model file** (GLB, or FBX converted through Blender). Export it from SketchUp **after merge-back**, in the same state as the renders. Requirements:
   - **Same frame as the cameras:** metres, Y-up, the same origin, floor 1 finished floor at y = 0. This is the one thing that has to be exact; everything else is forgiving.
   - Ceilings included (the projection needs them).
   - Doors in the same open/closed state as in the renders, and furniture in the same place.
   - Top-level groups (the model step splits the file on these):
     - `SHELL`: walls, floors, ceilings, stairs, roof
     - `F1`, `F2`, ...: furniture and fittings per floor
     - `EXTERIOR` / `SITE`: ground, trees, driveway
     - `MARKERS`: the empties below
   - Markers (empties / zero-size groups):
     - `ROOM_<room id>`: where that room's 360 was taken. The marker's -Z axis points at the centre column of the 360.
     - `SPAWN_floor<N>`: a point on each floor for the floor buttons.
   - Furniture: Twinmotion library furniture **can't be exported**. For the web model, use the SketchUp furniture or CC0 stand-ins (3D Warehouse or Poly Haven, no sign-in needed). See [lessons.md](lessons.md).
2. **One 360 per point**, rendered from that exact position:
   - an equirectangular image at 8192 × 4096 (6144 × 3072 if the render app is unstable at 8K);
   - no people and no text;
   - a scene that matches the model file.
3. **Pilot first:** the model plus the first 3-4 points (porch, entry, living room). Load them in the site and check the alignment (does the glide hold walls in place?) **before** rendering the rest.

### Where to put points

- About one point every 1.5-1.8 m (5-6 ft) of open floor.
- One at each doorway, and on the stairs (bottom, landing, top), so every point can see the next one.
- At least one in each closet and powder room, and two in small baths.
- A typical two-story house needs 40-70 points. The sample uses one point per room to stay small; see "More than one point per room" below.

## The model step (`npm run model`)

`site/scripts/model.mjs` turns the export into web files:

- **Split:**
  - `shell` (SHELL + MARKERS) loads first;
  - `f1`, `f2`, ... and `exterior` load next.
  - A model without these groups becomes one part.
- **Geometry:** dedup, prune, weld, then meshopt compression with quantization.
- **Textures:** WebP, at most 2048 px on desktop and 1024 px on phones.
- **Phone copy:** simplified toward the phone triangle budget (meshopt simplifier).
- **Privacy:** removes extras, generator tags and texture file names, and renames any name that matches the deny list.
- **Budgets** (in `site.config.json` → `model.budgets`):

  | | Target | Cap (fails the build) | Triangles | Texture max |
  |---|---|---|---|---|
  | Phone | 10 MB | 15 MB | 250k | 1024 |
  | Desktop | 25 MB | 40 MB | 1M | 2048 |

  The privacy check runs the same size caps again before every deploy (`npm run check`), so an over-budget model can't ship.
- **Too heavy?** Decimate it first with headless Blender: `site/scripts/blender-decimate.py`. Its header shows the command line. Trees and furniture take most of the triangles; the shell rarely needs simplifying.
- **KTX2 textures** (optional, later): smaller GPU memory on phones. Add a KTX2 encoder step once the WebP version works; the viewer already has the KTX2 loader.
- **Baked lighting** (optional phase 2): the 360s are already photoreal, so lighting only matters for the dollhouse and the cover. Bake ambient occlusion or light maps in Blender when the plain look is not good enough.

## 360 sizes and page weight

- **Serve two or three sizes per point:**
  - about 2K wide for first paint, glides and phones on slow networks;
  - 4K for phones;
  - 8K (or cube faces of 2048 px) for desktop, loaded only after you stop.
- **Prefetch only the neighbours' smallest size**, never the whole house.
- **Rough weights:**
  - first view: about 3-4 MB on a phone and about 6 MB on desktop;
  - each move: 0.5-2 MB;
  - a full guided tour of about 60 points: about 40 MB on a phone and about 120 MB on desktop. That's fine on Wi-Fi, so say so on the cover.
- The sample serves the 360 viewer's two sizes (`full`, `mobile`). Cube faces and tiles are a later step.

## How the sample builds it

- **Sweeps:** rooms in `site.config.json` that have a ready 360 **and** a `ROOM_<id>` marker in the model.
- **Projection:**
  - while at a point, every model surface is drawn with a shader that looks up the 360 by direction from the point's position;
  - during a glide, it blends from A's 360 to B's;
  - a large sphere behind everything takes the same lookup for the sky and the far ground.
- **Click to go** (`sweepFor` in `explore.js`):
  1. Ray-cast the pointer onto the model.
  2. Sort the points by distance to the hit (other floors count three times as far).
  3. Take the first one with a clear line of sight from the current point, ray-cast against the model.
  4. With nothing in sight, nothing happens.
- **Floor circles:** recomputed at each arrival for the points in sight.
- **Dollhouse and floor plan:** clipping planes cut the model at the chosen floor. The floor plan uses an orthographic camera.
- **Fast ray tests:** a BVH (three-mesh-bvh) on every mesh, so the ring can follow the pointer on a 1M-triangle model.
- **Guided tour route** (`site.config.json`):

  ```json
  "guidedTour": {
    "dwell": 7,
    "turn": 70,
    "route": [
      { "room": "front-porch", "caption": "Welcome. This is the front of the house." },
      { "room": "living", "caption": "The living room, just inside the front door." },
      { "room": "bedroom-1", "caption": "Bedroom 1 at the back of the house.", "dwell": 9 }
    ]
  }
  ```

  - A new stop is one line.
  - Stops whose room has no point yet are skipped.
  - Without `guidedTour`, Play visits every point in room order.
  - At the end the tour pulls back to the dollhouse.

### More than one point per room

For a real house, list the points in a file next to the model, for example `points.json`:

```json
{ "points": [ { "id": "p012", "room": "living", "floor": 1, "pos": [4.21, 1.52, 7.80], "yaw": 90, "src": "360/p012.jpg" } ] }
```

- `pos` is the camera position in the model's frame.
- `yaw` is the heading of the 360's centre column (0 = -Z, positive = turning right).
- The route then lists points instead of rooms.

The viewer code doesn't change: `sweeps` becomes this list instead of one entry per room.

## Testing

`npm run test:all` runs two passes:
1. the demo without a model;
2. the demo with a small two-floor model whose 360s were ray-cast from that same model, so they line up exactly.

Pass 2 (`site/scripts/shots-model.mjs`, desktop and phone) checks:
- Start opens the tour at the first stop;
- the ring follows the pointer;
- clicking the floor glides to the right point, and only to points in sight;
- the guided tour plays, looks around, moves on by itself, and handles Next / Previous and hand-back;
- dollhouse, floor cut-away, floor plan, and back to 360;
- back arrow, browser Back/Forward, direct link, Esc and full screen all leave;
- no page errors.

With your own model the click points differ: run with `DEMO_MODEL=0` to skip those checks, then click through by hand. The QA list is in [qa-checklist.md](qa-checklist.md#3d-tour).
