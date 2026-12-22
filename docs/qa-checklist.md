# QA checklist (every render, before the person sees it)

Open the render **at full size**: problems hide in thumbnails. Check every line. Any **fail** means you fix the scene and render again; don't show it as final. Record pass/fail in the queue row note.

## Color and light

- [ ] **No color cast.** Whites look white: no green, blue or yellow tint on walls, ceilings or cabinets. Compare with the white trim.
- [ ] **Exposure not washed out.** Windows can be bright, but walls next to them keep their color. No blown-out white patches on walls or floors.
- [ ] **Not too dark.** You can read the room's back corner.
- [ ] **No glare spots.** No hot white dots on furniture, fixtures or glass (lower the clear coat or specular), and no bloom halos or lens dirt.
- [ ] **Lights look plausible.** Lamps that are on glow and light their surroundings; no black lamp shades in a lit room.

## Geometry and materials

- [ ] **No gaps or holes.** No light leaking at wall/floor/ceiling joints, and no see-through walls.
- [ ] **No wrong materials.** No exterior siding inside window reveals, no default-gray or checker material, no mirror-like faces where there should be paint.
- [ ] **No odd reflections.** Glass and mirrors reflect what is really behind the camera, with no ghost objects or streaks.
- [ ] **Tiles and wood at real scale.** Plank width, tile size and grout look right next to a door or a person.
- [ ] **No floating or sunken objects,** and no furniture cutting through walls or other furniture.

## Styling and composition

- [ ] **Camera at about 1.5 m (5 ft) eye height,** with verticals vertical: walls are not leaning.
- [ ] **No half-empty frames, no bare walls.** Every wall in view has something on it: art, a mirror, a window, shelves or a plant.
- [ ] **Styled surfaces.** Counters, tables and beds look lived-in but tidy: towels in bathrooms, plants, books, a bowl, a throw.
- [ ] **Real fabric.** Curtains and drapes have folds, bedding drapes, and sofas have cushions. No flat boards.
- [ ] **Room reads right.** It's the room it claims to be, the main feature is in view (kitchen island, bed and headboard, vanity), and the doors and windows match the plan.
- [ ] **Window view.** Windows show landscape or sky, not a black or navy void.

## 360° panoramas

Check every 360 at full size **and** in the site's 360 viewer (look all the way up and down).

- [ ] 2:1 aspect ratio; no visible seams where cube faces meet; the floor and ceiling poles are clean, with no black spot.
- [ ] **Eye height** about 1.5 m (5 ft): the horizon sits on the middle line, and furniture doesn't tower or shrink.
- [ ] **No color cast:** white walls read white or warm white, not green, blue or pink. Same white balance and exposure as the room's stills.
- [ ] **No glare:** windows aren't blown to pure white, lights don't bloom or flare, no lens dirt.
- [ ] **No empty or failed props:** no grey placeholder boxes, missing textures, floating furniture, or furniture cut by a wall. Look behind the camera too: a 360 shows everything.
- [ ] The camera isn't inside or touching anything (a chair back filling the bottom, a wall inches away).
- [ ] The starting view faces something good (usually the main window or the room's feature).
- [ ] **Position:** it was taken at the sweep point written down in stage 7 (the 3D tour depends on it).

## 3D tour

Check on a desktop and a phone, with the real model and 360s (`npm run model && npm run ingest && npm run serve`).

- [ ] **Alignment:** during a glide, walls, door frames and furniture stay put; nothing swims, doubles or slides. If they move, the point positions or the model frame are off.
- [ ] Clicking the floor anywhere in a room goes to a point in that room; clicking through a doorway goes through it, never through a wall.
- [ ] Every room can be reached by clicking, and the stairs work both ways.
- [ ] The dollhouse shows each floor cleanly when cut (no ceiling slabs floating, no missing walls), and the floor plan is readable.
- [ ] The guided tour visits every stop in a sensible order, the captions are right, and any click takes control back.
- [ ] `npm run model` reports both builds under the target sizes; the first view loads in a few seconds on a phone on Wi-Fi.
- [ ] Back arrow, browser Back and Esc leave the tour, in full screen too.

## Video (extra)

- [ ] Plays start to end; no black frames, no jumps through walls, no camera inside furniture.
- [ ] Speed is calm (about 3–5 s per segment), and the eye height is steady.

## File

- [ ] The right size (2560 wide after upscale, or your chosen size) and a PNG or high-quality JPEG.
- [ ] No metadata (`node scripts/strip-exif.mjs --check <file>`).
