# Render lessons and crash prevention

These come from rendering a full two-story furnished house on a 24 GB Apple silicon Mac. Most of them apply on any machine.

## Keep the machine from crashing

1. **One room-only copy per room.** Copy the main Twinmotion project, strip the copy down to one room plus the landscape (`twinmotion/room-copy.mjs`), and render from the copy. Log every item and swap so you can merge them back into the main project at the end. Never run the strip on the main file.
2. **Keep the landscape in room copies.** If the strip removes the ground, sky or landscape container, the windows show a flat dark void.
3. **A fresh Twinmotion per heavy export.** Quit, wait about 30 s for memory to settle, relaunch, open the copy, export once, quit (`twinmotion/render.mjs`). GPU memory is not reliably freed between exports.
4. **Use a watchdog.** Give every export a timeout, and also stop waiting when the Twinmotion process dies or its crash reporter appears. A dying Twinmotion can still answer on its MCP port for a while, so check the process too, not just the port.
5. **Before a relaunch, make sure no Twinmotion or crash-reporter process is left.** A leftover one holds memory, and the next launch crashes.
6. **Low viewport quality while rendering.** The export uses its own settings; a light viewport leaves more memory for it.
7. **Close SketchUp (and heavy browser tabs) during renders.** They share the GPU.
8. **Render at 1920 wide, then upscale to 2560** with Lanczos. On 24 GB, 1920 peaked at about 20 GB and never crashed, while 2560 peaked at 23–26 GB and crashed at random. Extra reflection quality pushed one render to 34 GB.
9. **Resolution costs more than geometry.** Deleting 70+ far trees cut triangles from 53M to 4M and saved no memory. Cut pixels and quality settings first.
10. **Save after each step:** SketchUp after every script, Twinmotion after every room change. Keep a dated backup before big edits.
11. **One heavy job at a time.** No SketchUp export while Twinmotion renders; no two Twinmotion instances.
12. **A render queue file** (`work/QUEUE.md`, `scripts/queue.mjs`) holds one row per shot with its state, output, time and free memory. After a crash, resume from the file, not from memory.
13. **SketchUp scripts: commit, never abort.** In a long-lived SketchUp, an `abort_operation` in one script's error handler rolled back the changes of *earlier* scripts that were still in memory. Rescue with `commit_operation`, make scripts idempotent (erase and rebuild a named group), and after any error compare the model with the last save.
14. **Start SketchUp with the watcher every time.** On macOS, opening a `.skp` while SketchUp is closed starts SketchUp *without* your startup script, and queued scripts then wait forever. `sketchup/su.mjs launch` handles this.

15. **A fresh Twinmotion session per room, not just per export.** Opening one room copy after another in the same session piles up memory until a later export crashes. Quit and relaunch between rooms, even when nothing has failed yet.
16. **Merge back carefully.** Back up the main project, bring rooms back one at a time, and measure GPU memory after each (stage 11 in AGENTS.md). If the merged project gets too heavy, keep the room copies as the source for interiors instead.

## Model export and import gotchas

- **OBJ: write it in centimetres and import it at scale 1.** An OBJ written in metres and imported scaled up 100× renders fine in stills, but mirrors and glossy surfaces reflect it as black: the reflection data doesn't scale with the import. Re-export at the right units instead of scaling in the importer.
- **Twinmotion library furniture can't be exported** (to glTF, FBX or anything else). For the website model, furnish in SketchUp, or use CC0 stand-ins from 3D Warehouse or Poly Haven (no sign-in needed), placed to match the renders.
- **The web model must be in the cameras' frame.** Export from the same SketchUp model the renders came from, after merge-back, and don't move, re-center or rescale it afterwards. One wrong origin and every 360 sits in the wrong place in the 3D tour.
- **Include ceilings in the web model.** The 3D tour projects the 360s onto the model's surfaces; without a ceiling, the top of each 360 has nowhere to land.

## GPU out of memory: what it looks like and what to do

- **Symptoms:** Twinmotion quits during an export or while opening a project; a crash reporter window appears; on Mac the log shows a Metal command buffer error (out of memory); on Windows, a "GPU crashed" or "D3D device lost" dialog.
- **Do, in order:** quit everything (`node twinmotion/session.mjs quit`), wait 30 s, then retry once at the same settings. If it crashes again, drop the width (2560 → 1920 → 1600) and turn off extra reflection/GI quality. Then strip the room copy harder: far furniture, hidden objects, other floors. Log the peak memory each time (`render.mjs` writes `<name>.gpu.log`).
- **Don't** keep retrying the same settings in a loop. Two crashes in a row means something has to change.

## Light, color and exposure

- **White balance: a higher temperature gives a warmer image.** The setting is the light color the camera assumes, so raising it pushes the image warmer. Rooms facing north or east read cool or green at 5600 K; 6500–7300 K plus a small positive tint (+0.04 to +0.09) fixed them. Starting values are in `twinmotion/presets.json`.
- **Judge color on the final render.** Final real-time renders came out cooler than the quick viewport preview.
- **The path tracer needs manual exposure.** With auto exposure, path-traced interiors came out far too dark. It also needs real light sources in lamps and ceiling fixtures; glowing surfaces alone don't light a room.
- **The path tracer's denoiser may be missing** (Twinmotion on macOS). Run Intel Open Image Denoise afterwards (`scripts/denoise.mjs`). In our test the path tracer was not clearly better than a well-lit real-time render, and it took about 20 minutes per image, so real-time is the default here.
- **No bloom, lens flare or lens dirt** on interior stills: they wash out windows and add haze.
- **A white reference patch helps.** If a render has a slight cast, a curves correction measured on a surface you know is white (cabinets, trim) fixes it with ffmpeg. Fix the scene's white balance first, though.

## Materials

- **Give new geometry a matte material.** A face with no material gets the renderer's default, which can be glossy and mirror nearby objects: streaks, stripes and ghost shelves. Run `sketchup/examples/matte_default.rb` before export.
- **Mirrors and glass:** find every mirror-like material by name (they may be called Mirror, mirror_001 and so on) and check each one is used where you mean it. Shower glass: low opacity (about 0.2), low specular, zero metallic, so it doesn't reflect the window behind the camera as "a tree in the wall".
- **Opening reveals:** imported models often paint the sill, head and jambs inside the wall with the *exterior* siding material, which shows as colored strips around every window from inside. Repaint them with trim (`examples/repaint_reveals.rb`). Allow thin walls (about 0.09 m) when you search.
- **Tile scale:** imported tile textures often come in tiled far too small. Check the repeat against a known size (a 12×24 in tile) and use triplanar/world UVs where the renderer offers them.
- **Library furniture extras:** library beds and sofas can come with throw pillows, phones and gadgets attached. Delete the extras (hiding them did not always work).
- **Hot specular dots** on library items usually come from clear coat. Turn it down.

## Composition

- Camera at eye height, about 1.5 m (5 ft) above the floor. Higher looks like a security camera; lower looks like a child's view.
- Field of view 60–75°. Wider distorts the edges; narrower can't show the room.
- Show a window in most interior shots: it sells the light.
- Fill the frame: no half-empty frames and no bare walls. Add art, plants, towels, books and a throw.
- Curtains and drapes need real folds (`examples/drape_panel.rb`). Flat panels look like boards.
