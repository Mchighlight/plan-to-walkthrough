# Hardware

Twinmotion sets the hardware bar; SketchUp and the website need much less. Check the vendors' pages before you buy anything, because their figures change with each release:

- Twinmotion: [hardware and software specifications](https://dev.epicgames.com/documentation/twinmotion/hardware-and-software-specifications-for-twinmotion)
- SketchUp: [system requirements](https://help.sketchup.com/en/sketchup/system-requirements)

## Summary

| | Minimum that works | Recommended | Comfortable |
|---|---|---|---|
| **Mac** | Apple silicon M1/M2 with 24 GB (careful settings, see below) | M3 Pro/Max or newer with **32–36 GB** | M3 Max or newer with 64 GB+ |
| **Windows** | Windows 11, NVIDIA RTX with 8 GB VRAM, 16 GB RAM | NVIDIA RTX with **12 GB+ VRAM**, 32 GB RAM | NVIDIA RTX with 16–24 GB VRAM, 64 GB RAM |
| **CPU** | 6 performance cores | 8–12 cores, fast single-thread | 12+ cores |
| **Free disk** | 40 GB | 60 GB SSD | 100 GB+ SSD |
| **Display** | 1920×1080 | 2560×1440 | 4K |

## What the vendors say (late 2026)

**Twinmotion**
- Windows minimum: Windows 10 1909+ or Windows 11, a GPU with 6 GB VRAM, 16 GB RAM and 30 GB of disk (SSD recommended). The high-end figures are 12 GB VRAM and 64 GB RAM. The path tracer wants 8 GB+ VRAM. Intel Arc GPUs are not officially supported.
- macOS minimum: macOS Sonoma 14.6.1, an M1/M2 chip, **32 GB of memory** and 30 GB of disk. The high-end figure is an M3 Max or better with 64 GB. Xcode must be installed. Mac has no VR, and Lumen uses software ray tracing only.
- Path tracer on Mac (Twinmotion 2027.1): experimental. It needs macOS Tahoe 26.4+ and an M3 or later, and its denoiser is not available on macOS. Use `scripts/denoise.mjs` (Intel Open Image Denoise) instead.

**SketchUp 2027**
- Windows: Windows 11 is required, plus 8 GB RAM, a 2 GHz+ CPU and a discrete GPU (8 GB+ VRAM recommended for PBR materials and ambient occlusion). 6 GB of disk.
- macOS: macOS 15, 26 or 27, on Apple silicon only (Intel Macs are not supported from 2027.0). 6 GB of disk.

## Our measured numbers (Apple silicon, 24 GB unified memory)

On a Mac the GPU shares system memory, so "GPU memory" and "RAM" are one pool. These figures come from one real project (a furnished two-story family house with landscaping), rendered with Twinmotion's real-time renderer:

| What | Peak memory | Result |
|---|---|---|
| Opening the whole furnished house | about 15 GB | OK |
| One room-only copy, still at **1920** wide | **about 20 GB** | OK, every time |
| One room-only copy, still at **2560** wide | 23–26 GB | **Crashed** at random (GPU out of memory) |
| Extra Lumen reflection quality on top of 1920 | about 34 GB | Crashed |
| Path tracer at 1920, 1024 samples | about 20.5 GB | OK, about 20 minutes per image |
| Viewport quality set to Low before export | saved about 0.6 GB | Small but free |
| Deleting 70+ distant trees (53M -> 4M triangles) | no change | Geometry was not the problem; render targets were |

What we learned:

- **Recommend 32 GB+.** On 24 GB everything works, but only with care, and a crash can happen while just opening a project.
- **Render at 1920, then upscale to 2560** with Lanczos (`scripts/upscale.mjs`; `twinmotion/render.mjs` does it for you). At web sizes you can't tell the difference, and it avoids the out-of-memory crash.
- Resolution drives memory far more than triangle count, so cut pixels and render quality before you delete geometry.
- **Close SketchUp and browsers** while Twinmotion renders. Both use GPU memory.
- Windows with a dedicated GPU behaves differently: VRAM is separate from RAM, so watch `nvidia-smi` (`node twinmotion/session.mjs mem`). The same habits apply: one heavy export per session, render at 1920 and upscale when VRAM is 8 GB or less.

## Disk budget

| Item | Size |
|---|---|
| SketchUp | about 6 GB |
| Twinmotion + Epic Games Launcher | 20–30 GB |
| Xcode (Mac, required by Twinmotion) | about 15 GB |
| Homebrew/winget tools (Node, ffmpeg, OIDN) | about 2 GB |
| Model, project, room copies and backups | 2–10 GB |
| Renders (stills, 360s, video) | 2–5 GB |
| Website build | 0.2–1 GB |
