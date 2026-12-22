# Install

The agent can run the command-line installs for you once you agree. The steps marked **YOU** need the person: an account, a sign-in, a license or an app store. Agents never type passwords or accept license terms for you.

## macOS (Apple silicon)

| # | What | How | Who |
|---|---|---|---|
| 1 | Homebrew (package manager) | `/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"` ([brew.sh](https://brew.sh), [docs](https://docs.brew.sh/Installation)). It asks for your Mac password. | **YOU** type the password |
| 2 | Node.js LTS, ffmpeg, Open Image Denoise, git | `brew install node ffmpeg open-image-denoise git` | agent |
| 3 | Optional tools | `brew install imagemagick exiftool gitleaks` | agent |
| 4 | Xcode (Twinmotion needs it on Mac) | Install Xcode from the App Store, open it once and accept its license. | **YOU** |
| 5 | SketchUp Pro | Download from [sketchup.com](https://sketchup.trimble.com/en/products/sketchup-pro/trial) (7-day trial) or `brew install --cask sketchup`. Sign in with a Trimble ID when it opens. | **YOU** sign in / license |
| 6 | Epic Games Launcher | Download from [epicgames.com](https://store.epicgames.com/download) or `brew install --cask epic-games`. Sign in with an Epic Games account. | **YOU** sign in |
| 7 | Twinmotion | In the Launcher: Unreal Engine > Twinmotion > Install. Accept the license (read the [terms](https://www.twinmotion.com/license)). | **YOU** accept |
| 8 | Twinmotion MCP server | In Twinmotion: Edit > Preferences > Settings > MCP Server > on, plus "Start automatically" ([docs](https://dev.epicgames.com/documentation/twinmotion/twinmotion-mcp)). | **YOU** click |
| 9 | Helper scripts | `npm install` in the repo root, then in `site/`: `npm install && npx playwright install chromium` | agent |

## Windows 11 (NVIDIA)

| # | What | How | Who |
|---|---|---|---|
| 1 | winget | Built into Windows 11 ("App Installer" in the Microsoft Store if it is missing). | – |
| 2 | Node.js LTS, ffmpeg, git | `winget install OpenJS.NodeJS.LTS Gyan.FFmpeg Git.Git` | agent (Windows may ask **YOU** to allow each installer) |
| 3 | Open Image Denoise | Download the Windows zip from [github.com/RenderKit/oidn/releases](https://github.com/RenderKit/oidn/releases), unzip it to e.g. `C:\Tools\oidn`, and add its `bin` folder to PATH. | agent (with your OK) |
| 4 | Optional tools | `winget install ImageMagick.ImageMagick OliverBetz.ExifTool Gitleaks.Gitleaks` | agent |
| 5 | NVIDIA driver | Current Studio or Game Ready driver from [nvidia.com](https://www.nvidia.com/Download/index.aspx). | **YOU** (admin prompt) |
| 6 | SketchUp Pro | `winget install Trimble.SketchUp.2027`, or download the trial. Sign in with a Trimble ID. | **YOU** sign in / license |
| 7 | Epic Games Launcher + Twinmotion | `winget install EpicGames.EpicGamesLauncher`, sign in, then install Twinmotion from the Launcher. | **YOU** sign in / accept |
| 8 | Twinmotion MCP server | Same as step 8 above. | **YOU** click |
| 9 | Helper scripts | Same as step 9 above. | agent |

If PowerShell refuses to run the preflight script, run it as `powershell -ExecutionPolicy Bypass -File scripts\preflight.ps1`. That one command bypasses the policy without changing any system setting.

## Optional: SketchUp to Twinmotion live link

Twinmotion 2027.1 imports `.skp` files directly (File > Import), and that is what this guide uses. Epic also offers a Datasmith exporter plugin for SketchUp with "Direct Link" sync ([workflow](https://dev.epicgames.com/documentation/twinmotion/datasmith-direct-link-workflow-in-twinmotion), [Windows install](https://dev.epicgames.com/documentation/twinmotion/installing-the-datasmith-plugin-for-sketchup-pro-on-windows)). It is handy for live edits, but not needed.

## Versions this guide was written against

SketchUp 2027.0, Twinmotion 2027.1, Node.js 22–26 LTS, ffmpeg 7–9, Open Image Denoise 2.x, on macOS 26–27 and Windows 11. Newer versions usually work; Twinmotion's MCP tool names may change, so list them first (`node twinmotion/tm.mjs tools`).
