# plan-to-walkthrough

Turn a house plan and a few photos into:

- a **SketchUp model** of the house and lot,
- **Twinmotion renders**: room-by-room stills, 360° panoramas and a walkthrough video,
- a **walkthrough website** that works on desktop and phone and is ready for a free host. It has:
  - a 3D tour like commercial tour viewers (click to glide between 360s, dollhouse, floor plan, guided tour);
  - a 360° room viewer, a photo gallery and the video.

You can follow the steps by hand, or clone this repo and let a coding agent (Claude Code, Codex, Cursor or similar) run them with you. The agent reads [AGENTS.md](AGENTS.md), checks your computer, tells you what to gather and install, walks you through the permissions, and then runs each stage. It stops and asks you whenever something needs you, such as a sign-in, a license or a design choice.

## The pipeline

```
 house plan ─┐
 site plan  ─┤                 ┌─ stills (each room) ─┐
 photos     ─┼─► SketchUp ─► Twinmotion ─┼─ 360° panoramas ──────┼─► website ─► free host
 style      ─┘    model        renders   └─ walkthrough video ──┘   (gallery, tour,
                                                                     video, 3D tour)
```

| Stage | What happens | Hands-on time | Machine time |
|---|---|---|---|
| 0. Preflight + installs | Check the computer, install the tools, grant permissions | 30–60 min | 30–90 min of downloads |
| 1. Inputs | Gather the plans, photos and style list ([docs/inputs.md](docs/inputs.md)) | 30–60 min | – |
| 2. Model | Walls, floors, roof, openings, stairs, lot in SketchUp | 1–3 h of review | 2–8 h with an agent |
| 3. Materials + furniture | Finishes, colors, furniture per room | 1–2 h of review | 2–6 h |
| 4. Lighting + cameras | Sun, interior lights, one or two cameras per room | 30 min | 1–2 h |
| 5. Renders | Stills, then each room's 360s, then the video in segments; quality check on each | 1–2 h of review | 15–40 min per room, plus about 20–40 min per 360 at 8K |
| 6. Merge back + web model | Bring the rooms back into the main project, export the web model | 30 min | 1–2 h |
| 7. Site | Build, test, preview locally | 15 min | 10 min |
| 8. Deploy | Put it on a free host (optional) | 15 min | 5 min |

The times are rough figures for a 3–4 bedroom house on a 32 GB computer. A first run takes longer: most of it goes into getting the model right and reviewing renders, not into rendering.

## What it costs

| Tool | Cost | Notes |
|---|---|---|
| SketchUp Pro (desktop) | Paid subscription, with a free trial | The 7-day trial needs no card. Pro is about USD 33 a month, billed yearly; students and educators pay less. The free web version cannot export the formats this pipeline needs. [Plans](https://sketchup.trimble.com/en/plans-and-pricing) · [Trial](https://sketchup.trimble.com/en/products/sketchup-pro/trial) |
| Twinmotion | Free for many people | Free for individuals, for students and educators, and for companies with up to USD 1M annual gross revenue. Others pay per seat per year. The free version has no watermark and no resolution limit. Check the current terms before you use the renders commercially. [License](https://www.twinmotion.com/license) · [FAQ](https://www.twinmotion.com/faq) |
| Node.js, ffmpeg, Open Image Denoise, ImageMagick | Free, open source | Installed with Homebrew (Mac) or winget (Windows). |
| The website | Free | Built here. Vercel Hobby, Cloudflare Pages and GitHub Pages all have free tiers ([docs/deploy.md](docs/deploy.md)). |
| A coding agent | Depends on the agent | Optional; you can follow the docs by hand. |

Prices and license terms change: read the linked vendor pages before you buy or publish. This repo does not resell anything and has no affiliation with Trimble, Epic Games or any host.

## What you need

- **A computer that can run Twinmotion.** That means an Apple silicon Mac with **32 GB+** of memory, or a Windows 11 PC with an NVIDIA GPU (8 GB+ of VRAM, 12 GB+ is better) and 32 GB+ of RAM. 24 GB works only if you stick to careful settings. See [docs/hardware.md](docs/hardware.md).
- **About 60 GB of free disk space**: apps, the model, the renders and the site.
- **Your inputs:** house plan, site plan, photos and a house style. See [docs/inputs.md](docs/inputs.md) and fill in [inputs/manifest.example.yaml](inputs/manifest.example.yaml).
- **Accounts you create yourself:** a Trimble ID for SketchUp and an Epic Games account for Twinmotion. Optionally, a host account to publish the site.

## Quick start

```sh
git clone <this repo> && cd plan-to-walkthrough
sh scripts/preflight.sh            # macOS   (Windows: powershell -File scripts\preflight.ps1)
npm install                        # helper scripts (needs Node.js 20.19+)
cp inputs/manifest.example.yaml inputs/manifest.yaml   # then fill it in
npm run check-inputs
```

To see the website with demo content first (no SketchUp or Twinmotion needed):

```sh
cd site && npm install && npx playwright install chromium
npm run demo && npm run build && npm run serve     # http://127.0.0.1:18790/
```

With a coding agent, open the repo and say: *"Read AGENTS.md and walk me through it."*

## What's in this repo

| Path | What it is |
|---|---|
| [AGENTS.md](AGENTS.md) | The runbook an agent follows, stage by stage, with a done check for each |
| [docs/](docs/) | [Hardware](docs/hardware.md), [install](docs/install.md), [permissions](docs/permissions.md), [inputs](docs/inputs.md), [render lessons](docs/lessons.md), [QA checklist](docs/qa-checklist.md), [SketchUp automation](docs/sketchup.md), [Twinmotion automation](docs/twinmotion.md), [site](docs/site.md), [3D tour](docs/web-tour.md), [deploy](docs/deploy.md), [running it with a team of agents](docs/multi-agent-team.md), [what you do yourself](docs/must-do-yourself.md), [troubleshooting](docs/troubleshooting.md) |
| [inputs/](inputs/) | The input checklist template. Your own files go here and stay out of git. |
| [scripts/](scripts/) | Preflight, input check, render queue, upscale, denoise, cube faces to 360, video join, EXIF strip, privacy scan |
| [sketchup/](sketchup/) | A script watcher for SketchUp plus Ruby helpers |
| [twinmotion/](twinmotion/) | A small client for Twinmotion's local MCP server, plus render helpers (fresh session per render, watchdog, memory log), 360 and video export |
| [site/](site/) | The walkthrough website template: config file, demo content generator (with a demo model), model step, Playwright tests |

## Running it with a team of agents

One agent can do all of this. A small team can go faster where the work allows it:
- a coordinator who reviews and never does hands-on work;
- a 3D/render lead who owns the render app;
- a web lead and a docs lead;
- one room at a time through model → render → QA, with "done" only when the coordinator passes it.

Rendering speed is set by the GPU, not by the number of agents. [docs/multi-agent-team.md](docs/multi-agent-team.md) explains:
- the roles and the per-room loop;
- the handoffs (specs with acceptance checks, a shared queue);
- the safety rules;
- how to run it with an orchestrator such as [Pentacle](https://github.com/HJK6/pentacle) or with plain terminals.

## Privacy

Your plans, photos and renders stay on your computer. The `inputs/`, `work/` and `site/content/` folders are git-ignored. `npm run privacy-scan` checks for words you list (street, family name, builder and so on) and for image metadata before you publish anything. The site build strips EXIF/GPS data from every image and video.

## License

Not yet chosen; a license file will be added before this repo goes public.
