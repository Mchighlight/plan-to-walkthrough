# Running it as a multi-agent team

One agent can run this whole guide. But a full house (model, a dozen rooms, 360s, a video, a website) goes faster and safer with a small team of agents, each owning one area, plus a coordinator that checks every result before a human sees it. This chapter describes the setup that produced the lessons in this guide. We ran it on [Pentacle](https://github.com/HJK6/pentacle); the last section shows how to get the same effect without it.

## Roles

| Role | Owns | Does not do |
|---|---|---|
| **Coordinator** | The plan and the order of work. Checks quality against the [QA checklist](qa-checklist.md). Relays between leads and the human, and asks the human for decisions, approvals and spend. Keeps the queue honest. | Hands-on work. It doesn't model, render or edit the site, so its checks stay independent. |
| **3D/render lead** | SketchUp and Twinmotion: model, materials, furniture, lighting, room copies, stills, 360s, video segments, merge back, the web model export. | The website, deploys. |
| **Web lead** | The site: config, ingest, 360 viewer, video page, 3D walk, tests, privacy check, size gates, deploys (after the human's go). | Touching SketchUp or Twinmotion. |
| **Docs/guide lead** | Write-ups, how-tos, this kind of guide. Turns lessons into checklists. | Rendering, deploying. |
| **Advisor** (optional, hidden) | A second opinion on hard calls (hosting, budgets, risky changes) when the coordinator asks. | Talking to the human directly. |

Keep the team small. Three leads are plenty for one house; more agents mean more handoffs, not more speed.

## The loop for each room

```
render lead renders a room (stills, then its 360)
        │
        ▼
coordinator checks it at full size against the QA checklist
        │
   ┌────┴─────────────┐
 pass               fail: send back with specific fixes
   │                 ("green cast on the left wall: raise white balance to 6500 K;
   │                  curtain is a flat board: use pleated panels") ──► render lead
   ▼
web lead adds it to the site, runs tests + privacy check, deploys (if the human approved deploys)
        │
        ▼
coordinator checks it live, on desktop and phone
        │
        ▼
human is told: one short message, with the link or the images
```

A queue row is **done** only after the coordinator passes it. "Rendered" or "deployed" isn't done.

## Handoffs

- **One shared queue file** (`work/QUEUE.md`): one row per shot with state, output, time and free memory, plus the per-room log of library items and material swaps. Every lead reads it, and the owning lead writes its rows. After any crash or restart, work resumes from the file.
- **Lead-to-lead specs** for anything that crosses areas, agreed before work starts. Example: the **web model export spec** between the web lead and the render lead covers format (GLB, metres, Y-up), group names, `ROOM_*`/`SPAWN_*` markers, the 360 positions in the same frame, triangle and size budgets, texture limits and privacy rules. The render lead exports to the spec; the web lead's gates check it.
- **A work item per lead:**
  - a **spec**: the goal, acceptance criteria and an estimate (remaining hours, updated as you learn);
  - a **summary**: the current status in one line and the next action in one line.
  The coordinator reads summaries, not transcripts.
- **Report results with evidence:** file paths, test counts, peak memory and screenshots. "Done" with no proof gets sent back.

## Rules that kept it safe

1. **One GUI owner at a time.** Only the render lead touches SketchUp and Twinmotion. Two agents driving one app, or one app's GPU memory, cause crashes and lost work.
2. **The human approves spend.** No paid plan, upgrade, paid API or purchase without an explicit yes. Free tiers first.
3. **Installs are named first.** Each install is proposed with the exact command and source, then run after a yes.
4. **No credentials pass through agents.** The human signs in and accepts licenses. Agents never see, type or relay passwords or tokens.
5. **Privacy scans before anything public:** deny-term scan, secret scan and image metadata check on every build, push and deploy. Renders only; never the human's own photos or someone else's images.
6. **Fresh sessions for heavy work,** with a watchdog on every long-running job, and one heavy job per machine at a time.
7. **Questions go to the human in one place,** batched and short, with options. Leads ask the coordinator; the coordinator asks the human.

## How this maps to Pentacle

[Pentacle](https://github.com/HJK6/pentacle) runs several coding agents on one machine or across several, with their chats, terminals, questions and work history in one workspace:

- The **coordinator** is Pentacle's assistant (Zephyr), which delegates work, follows up and brings decisions back to you.
- Each **lead** is its own agent session working in its own **lane**, with its work items (spec + summary) in the shared process workspace.
- Decisions for the human go to **Questions**; you answer them from the web app or your phone.
- The **queue file** and lead-to-lead specs live in the project's work folder, which every lead can read.

See the Pentacle README for setup.

## Without Pentacle

**One harness with subagents.** In Claude Code, Codex or a similar tool, the main session acts as coordinator. It launches a subagent per task ("render the kitchen room copy per QUEUE.md row kitchen_wide; report the output path and peak memory"), checks the result against the QA checklist itself, and updates the queue. Keep GUI work in one subagent at a time.

**Separate sessions plus a shared `QUEUE.md`.** Open one terminal or session per lead in the same repo. Give each one this repo's [AGENTS.md](../AGENTS.md) plus its role from the table above. They coordinate through files only:

- `work/QUEUE.md`: shots and states;
- `work/specs/<lead>.md`: goal, acceptance criteria, estimate;
- `work/specs/<lead>-summary.md`: status and next action;
- `work/specs/web-model-export.md`: the cross-lead spec.

You act as the coordinator: read the summaries, check the renders and say pass or fail with fixes. That's slower than a dedicated coordinator agent, but it's the same loop.
