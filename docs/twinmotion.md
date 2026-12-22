# Twinmotion automation

Twinmotion 2027.1 has a **built-in MCP server**. An agent can open projects, import files, place library assets, change materials and lights, create cameras, and export images, panoramas and videos, all without clicking in the UI. Official docs: [Twinmotion MCP](https://dev.epicgames.com/documentation/twinmotion/twinmotion-mcp).

## Turn on the MCP server

The person does this once:

1. Open Twinmotion.
2. **Edit > Preferences > Settings > MCP Server** (Ctrl+P / Cmd+, opens Preferences).
3. Turn it on and tick **Start automatically**. The status should read *Running on port 8100*.

The server listens on `localhost` only (default `http://127.0.0.1:8100/mcp`; the port can be changed: set `TM_MCP_URL` to match). Twinmotion asks before it saves to a folder other than Documents, Desktop, Downloads or the project folder. To switch it off: same setting, off. If it doesn't start, look for `LogTwinmotionMCP` lines in Twinmotion's log.

## Two ways to use it

**A. Add it to your agent as an MCP server** (interactive work: placing furniture, swapping materials, setting cameras). For example, in Claude Code:

```sh
claude mcp add --transport http twinmotion http://127.0.0.1:8100/mcp
```

Other harnesses have an equivalent "add HTTP MCP server" setting.

**B. The scripts in `twinmotion/`** (unattended jobs: render queue, watchdog, room copies). They use `twinmotion/tm.mjs`, a small client with no dependencies:

```sh
node twinmotion/tm.mjs init                 # start a session
node twinmotion/tm.mjs tools                # what this Twinmotion version offers
node twinmotion/tm.mjs schema <tool>        # one tool's input schema
node twinmotion/tm.mjs call GetSceneStatistics '{}' --read
```

Twinmotion 2027.1 exposes its many tools through two generic tools, `call_tool` (changes things) and `call_read_tool` (reads only), each taking `{ "tool_name": ..., "arguments": ... }`. `tm.mjs` uses that wrapper automatically when a tool isn't listed directly. **Tool names and arguments can change between versions: read the schema before you rely on one.**

Tools the scripts here use (2027.1): `OpenProject`, `SaveProject`, `ImportFile`, `ListSceneObjects`, `GetResourceInfo`, `DeleteObjects`, `GetSceneStatistics`, `SetRenderQuality`, `ListAllMedias`, `CreateImage`, `SetImageSettings`, `SetEnvironmentParameters`, `ExportImage`. Others that are useful: `SearchAssets`, `PlaceAsset`, `SetObjectTransforms`, `SetVisibility`, `ListSceneMaterials`, `ListObjectMaterials`, `ApplyMaterial`, `ReplaceMaterial`, `SetMaterialParameters`, `SetMaterialTextures`, `SetLightParameters`, `SetTimeAndLocation`, `CreatePanoramaSet`, `GetPanoramaSet`, `CreateVideo`, `AddVideoPart`, `AddCameraKeyframe`, `SetCameraKeyframe`, `SetVideoPartSettings`, `ExportVideo`.

## Scripts

| Script | What it does |
|---|---|
| `tm.mjs` | MCP client: session, tool list and schema, call, paging helper |
| `session.mjs` | `restart <project.tm>` (quit, settle, relaunch in background, wait for the server, open), `quit`, `alive` (process + no crash reporter + server answers), `mem` (GPU memory) |
| `room-copy.mjs` | Copies the main project and strips the copy to one room box, keeping the landscape and nearby trees. Use `--dry-run` first. |
| `render.mjs` | One still per fresh session: low viewport, exposure/white balance/no bloom on the camera, export at 1920 with a watchdog, GPU memory log, quit, Lanczos upscale, queue update |
| `presets.json` | Starting white balance, tint and exposure values per room type, plus light values |

## Coordinates and units

- Twinmotion works in metres (`...Meters` arguments). SketchUp uses inches internally; a `.skp` import converts.
- An imported model's axes may not match SketchUp's (one horizontal axis can be flipped). Place one test object at a known corner and check before you place many.
- OBJ files you write yourself may import in centimetres (scale 100), so check the size after import. Write vertex normals (`vn`) in OBJ files: without them, poles and degenerate faces can render as glowing artifacts.

## Panoramas (360°)

- Create a panorama set with one point per room, at eye height (about 1.5 m) near the middle of the room. Export it as an equirectangular 2:1 image if your version offers that.
- If you get six cube faces instead, stitch them into an equirectangular image (`node scripts/cube2equi.mjs`; see its header for the face order) and check the seams.
- Use the room's still settings (white balance, exposure, no bloom) on the panorama too.

## Video

- Build the path from cameras (keyframes) through the main rooms, about 3–5 s per segment, at eye height and a steady walking speed.
- Export at 1920×1080, 30 fps. The whole-house project is heavy, so export the video in its own fresh session with nothing else running.

## Library assets

- Free Twinmotion library assets download when they're first placed (`PlaceAsset`), with no sign-in prompt beyond the Epic account Twinmotion already uses. Search offline first (`SearchAssets` with online search off).
- Remove extras that come with some assets (throw pillows, phones and gadgets) by deleting their parts.
- Log every placed item (name, position, rotation, scale) per room in `work/QUEUE.md`, so you can merge them back into the main project.
