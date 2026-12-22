# SketchUp automation

The agent drives SketchUp by dropping Ruby scripts into a queue folder. A small watcher running **inside** SketchUp loads them. This needs no OS permissions, no keystrokes and no extensions from the Extension Warehouse.

## How it works

```
agent ── writes a1.rb ──► work/su-queue/ ──► watcher.rb (inside SketchUp, every 3 s)
      ◄── reads a1.log ──                     loads a1.rb, renames it a1.done,
                                              errors go to a1.done.err
```

- `sketchup/watcher.rb` is passed as SketchUp's Ruby startup script, so it runs when SketchUp starts.
- `sketchup/su.mjs launch <model.skp>` starts SketchUp the right way: on macOS `open -n -a SketchUp.app model.skp --args -RubyStartup watcher.rb`, on Windows `SketchUp.exe -RubyStartup watcher.rb model.skp`. It waits for the watcher to answer, and opens the model through the watcher if only the Welcome window came up.
- `node sketchup/su.mjs run script.rb` replaces `__LOG__` in the script with a log path, queues it, waits until the log's last line is `done` (or an error file appears) and prints the log.
- `node sketchup/su.mjs quit` saves and quits; `quit --no-save` quits without saving. SketchUp may then show a "save changes?" dialog that the person must answer.
- `-RubyStartup` is a long-standing SketchUp command-line option, but it isn't formally documented. If your version ignores it, open the Ruby Console (Extensions > Developer > Ruby Console) and run `load '/path/to/sketchup/watcher.rb'` once per session.

## Rules for scripts

1. Write to `__LOG__` and end the log with a line that says `done`.
2. One `start_operation` ... `commit_operation` per script. **Never `abort_operation`**: inside a long-lived SketchUp it can roll back earlier scripts' in-memory changes too.
3. **Idempotent:** build into a named group and erase the old group of that name first, so a re-run replaces instead of duplicating.
4. Save after each script that changes the model (`m.save`). Before big edits, run `examples/save_backup.rb`.
5. Use real units: `1.m`, `36.inch`, `9.feet`. SketchUp's internal unit is the inch.
6. Keep each part of the house in its own named group or tag (`walls_l1`, `openings_l1`, `roof`, `kitchen_cabinets`...), so you can hide, replace and export parts.

## Helpers in `sketchup/examples/`

| Script | What it does |
|---|---|
| `_template.rb` | The pattern to copy: log, operation, idempotent named group, save |
| `save_backup.rb` | Saves `<name>_before_<date>.skp` next to the model |
| `matte_default.rb` | Paints every face without a material with a matte white, so renders don't mirror things |
| `drape_panel.rb` | Builds a pleated curtain panel (real folds) |
| `repaint_reveals.rb` | Repaints window/door reveals that carry the exterior material |
| `list_in_box.rb` | Lists the objects inside a box, to check a room's contents |

## Modelling from the plan

1. **Scale first.** Import the plan image (File > Import, as an image), put it on the ground plane and scale it with the Tape Measure tool against a known dimension. Then check a second dimension.
2. **Walls:** draw exterior wall outlines on the plan and push them up to the ceiling height. Interior walls the same way. Keep the real thickness: about 0.15 m interior and 0.2–0.3 m exterior.
3. **Floors:** one slab group per level, with the upper level raised by ceiling height + floor thickness.
4. **Openings:** cut doors and windows at schedule sizes and sill heights; add frames and trim. Add glass as a separate face with a glass material.
5. **Stairs:** count the risers (total rise ÷ about 7.5 in / 0.19 m) and use a tread depth of about 10–11 in (0.26–0.28 m).
6. **Roof:** use the pitch from the inputs, with 12–24 in (0.3–0.6 m) overhangs.
7. **Site:** the lot outline, driveway, walks and lawn from the site plan, with the house placed by its setbacks. Set north (Window > Model Info > Geo-location, or the Solar North setting).
8. **Show the person** a top view over the plan and a 3D view after each level (`Sketchup.active_model.active_view.write_image(path)` from a script).

## Handing over to Twinmotion

- Twinmotion 2027.1 imports `.skp` directly (File > Import, or the `ImportFile` MCP tool). Re-importing after SketchUp changes updates the model, but check that items you added in Twinmotion survived.
- **Quit SketchUp before rendering** (`node sketchup/su.mjs quit`) to free GPU memory.
- For the website's 3D tour, export a GLB after merge-back: File > Export > 3D Model > glTF Binary (.glb); FBX is the fallback (convert it with Blender). Follow the export spec in [web-tour.md](web-tour.md#what-the-render-side-must-deliver): top-level groups `SHELL`, `F1`, `F2`, `EXTERIOR`, `MARKERS`; `ROOM_<id>` and `SPAWN_floor<N>` markers; ceilings included. Then run `npm run model` in `site/`.
