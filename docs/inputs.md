# Inputs

Gather these before modelling starts. List them in `inputs/manifest.yaml` (copy it from `inputs/manifest.example.yaml`) and run `npm run check-inputs`. The agent asks for anything **required** that is missing. For optional items, it tells you which default it will use.

| Input | Required? | What exactly | If it is missing |
|---|---|---|---|
| **House plan** | **Required** | A floor plan for **each level** (PDF or a clear photo or scan), with a scale ("1/4 in = 1 ft") or written dimensions. | The agent stops and asks. It can't guess the layout. |
| Elevations | Optional | Front, back and side views: window heights, roof shape, siding. | Taken from the house style and your photos. |
| Roof pitch | Optional | e.g. 8/12, or degrees. | 6/12 (about 27°). |
| Ceiling heights | Optional | Per level. | 9 ft (2.7 m) on the first floor, 8 ft (2.4 m) above. |
| Window/door schedule | Optional | Sizes and types. | Read off the plan, or standard sizes: doors 36×80 in, windows 36×60 in. |
| **Site plan** | **Required** | The lot shape and size, where the house sits (setbacks), driveway, walks and patios, and a **north arrow**. A survey, a plat or a dimensioned sketch is fine. | The agent asks. With no north arrow, it assumes the front faces south and asks you to confirm. |
| **Photos: exterior** | Optional, strongly recommended | Each side of the house (front, back, left, right), or of the empty lot if it isn't built yet. Daylight, whole wall in frame. | The look comes from the house style and finish list only. |
| **Photos: interior** | Optional | Each room, if it is built: two opposite corners per room. | Rooms are furnished from the style list. |
| Inspiration photos | Optional | If it isn't built yet: pictures of looks you like. Use only your own photos, or ones you are allowed to use. | – |
| **House style** | **Required** | One phrase: coastal, modern farmhouse, craftsman, Mediterranean, mid-century modern, colonial, contemporary... | The agent asks. |
| Finish and color list | Optional | Siding, trim, roof, front door, interior walls, floors, cabinets, counters, metals. | The agent proposes a list from the style and gets your OK before rendering. |
| Furniture wishes | Optional | Free text, one line per room is fine. | Simple furniture in the house style. |
| Rooms to render | Optional | Which rooms get stills and 360s. | Every room on the plan. |

## Tips

- **Phone photos of a printed plan** work if they're straight-on, sharp and show the scale bar. Scans are better.
- **Measure one known thing** (a 36 in door, a 10 ft wall) on each sheet so the agent can check the scale.
- **Photos are private:** they stay in `inputs/` (git-ignored) and are only used as reference. They never go onto the website; the site shows only your renders.
- **Don't put your address on anything** that goes into the site. Add your street, town and family names to `site/.private/deny.txt`, so the privacy check catches them.

## Example `inputs/` layout

```
inputs/
  manifest.yaml
  plans/level-1.pdf
  plans/level-2.pdf
  plans/site-plan.pdf
  plans/elevations.pdf          (optional)
  photos/exterior/front.jpg ... (optional)
  photos/interior/kitchen-1.jpg (optional)
  photos/inspiration/...        (optional)
```
