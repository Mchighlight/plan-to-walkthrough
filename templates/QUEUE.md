# Render queue

Resume from this file after any crash, never from memory. One row per shot (still, 360 or video).
States: pending / rendering / landed (rendered, waiting for QA) / done (passed QA) / failed / parked / cancelled.
"mem free" is the free memory when the row changed; it shows when the machine is near its limit.
Update rows with `node scripts/queue.mjs set <shot> <state> [output] [note]`.

| shot | state | output | updated | mem free | note |
|---|---|---|---|---|---|

## Room copies and swaps (log every one, for the merge back into the main project)

Per room: which room-only copy file, every library item placed (name, position, rotation, scale),
every material swap (from -> to), camera (eye, target, field of view), white balance and exposure.

## Main-model changes still to make

Things found during room renders that must also go into the main SketchUp model or Twinmotion project.
