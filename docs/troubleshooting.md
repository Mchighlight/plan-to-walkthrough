# Troubleshooting

## SketchUp

| Problem | Fix |
|---|---|
| Scripts sit in `work/su-queue/` and never run | SketchUp was started without the watcher. Quit it and run `node sketchup/su.mjs launch <model.skp>`. Or open the Ruby Console (Extensions > Developer) and run `load '<repo>/sketchup/watcher.rb'`. |
| `su.mjs status` says the watcher was last seen minutes ago | A modal dialog is open (license, save, update): the person closes it. Or SketchUp is busy with a long script; wait. |
| Changes from earlier scripts vanished | A script used `abort_operation`. Reopen the last save, re-run the idempotent build scripts, and switch to commit-on-error ([sketchup.md](sketchup.md)). |
| Re-running a script duplicated geometry | Make it idempotent: erase the named group first ([examples/_template.rb](../sketchup/examples/_template.rb)). |
| Colored strips around windows from inside | The reveals carry the exterior material: run `examples/repaint_reveals.rb`. |
| Orbiting is slow | Turn off shadows and fog, hide the landscape tag, and use fewer high-poly components. |

## Twinmotion

| Problem | Fix |
|---|---|
| `tm.mjs tools` can't connect | Twinmotion isn't running, or its MCP server is off (Preferences > Settings > MCP Server). Check the port (default 8100; set `TM_MCP_URL`). |
| "session expired" | Twinmotion restarted. Run `node twinmotion/tm.mjs init`. |
| Twinmotion crashes on export or while opening a project | GPU out of memory: see [lessons.md](lessons.md#gpu-out-of-memory-what-it-looks-like-and-what-to-do). Use one fresh session per export, render at 1920 wide, use a room-only copy, and close SketchUp. |
| Relaunch crashes right away | A leftover Twinmotion or crash-reporter process. Run `node twinmotion/session.mjs quit`, wait 30 s, then try again. |
| The port answers but nothing works | A dying instance can still answer. Check `node twinmotion/session.mjs alive`, which checks the process too. |
| A tool name or argument is rejected | Versions differ: run `node twinmotion/tm.mjs schema <Tool>` and adapt. |
| Export says it can't write to the folder | Twinmotion asks before writing outside Documents/Desktop/Downloads/the project folder: answer the prompt, or export under Documents. |
| Windows look out into a black/navy void | The room copy lost the landscape: rebuild the copy and keep top-level Landscape/containers. |
| Stripes or ghost objects on walls | Unpainted faces got a glossy default material: `examples/matte_default.rb`, then re-import. |
| Path-traced image is almost black | Set manual exposure (`render.mjs --path-tracer --bias ...`) and add real lights in the lamps. |
| Path-traced image is noisy, and the denoiser does nothing (Mac) | `node scripts/denoise.mjs in.png out.png` (Open Image Denoise). |
| Green or blue cast | Raise the white balance temperature (higher = warmer) and add a small positive tint. Judge on the final render. |
| Panorama has seams or a twisted ceiling | Wrong face orientation: use `scripts/cube2equi.mjs` with `--rot-up` / `--rot-down`. |

## Site

| Problem | Fix |
|---|---|
| `npm run build` says site.json is missing | Run `npm run ingest` (or `npm run demo`) first. |
| `npm run ingest` says there's no source map | Copy `content/sources.example.json` to `content/sources.json` and point it at your renders. |
| Port 18790 is in use | `PORT=18791 npm run serve`, or change `port` in `site.config.json`. |
| Playwright can't find a browser | `npx playwright install chromium`. |
| The 3D tour tests fail with your own model | The click-to-glide checks use the demo model's layout. Run `DEMO_MODEL=0 npm run test:model` and click through by hand. |
| 3D tour: walls swim or double during a glide | The 360 positions and the model don't match. Check the model's frame (metres, Y-up, same origin as the renders) and the `ROOM_` marker positions against the stage 7 point list. |
| 3D tour: a click goes nowhere | No sweep point is in sight from where you stand (a wall is in the way). Add a point at the doorway. |
| `npm run model` fails "OVER BUDGET" | Decimate heavy meshes first (`site/scripts/blender-decimate.py`), drop far trees and small props, or raise the budget in `site.config.json` on purpose. |
| Twinmotion furniture is missing from the web model | Library furniture can't be exported. Use SketchUp or CC0 stand-ins ([lessons.md](lessons.md#model-export-and-import-gotchas)). |
| Mirrors render black after an OBJ import | The OBJ was scaled on import. Re-export it in centimetres and import at scale 1. |
| `npm run check` fails | It found a deny word or image metadata in `dist/`. Fix the caption or file, then re-run ingest and build. |
| The site is blank on GitHub Pages | Use the built `dist/` contents, not the source. Paths are relative, so any sub-folder works. |

## General

| Problem | Fix |
|---|---|
| The agent wants to type your password | Stop it. You sign in yourself ([must-do-yourself.md](must-do-yourself.md)). |
| The disk is filling up | Delete old room copies and backups in `work/` once their renders are `done`. Renders are about 5–15 MB each as PNG. |
| A keystroke landed in the wrong app | Don't use GUI keystrokes for automation. Use the watcher and MCP routes, and revoke Accessibility when done. |
