#!/bin/sh
# Preflight for macOS: checks the computer before any install or render.
# Read-only: it installs nothing, changes nothing and needs no permissions.
# Usage: sh scripts/preflight.sh        Exit 0 = OK or warnings only, 2 = a STOP item.
# Requirements used here (check the vendor pages for changes; links in docs/hardware.md):
#   SketchUp 2027: Apple silicon, macOS 15+.  Twinmotion: macOS 14.6.1+ min, 32 GB RAM min, 30 GB disk;
#   Twinmotion needs Xcode installed (since 2026.1); path tracer on Mac needs macOS 26.4+ and M3 or later.

stops=0; warns=0
ok()   { printf '  OK    %s\n' "$1"; }
warn() { printf '  WARN  %s\n' "$1"; warns=$((warns + 1)); }
stop() { printf '  STOP  %s\n' "$1"; stops=$((stops + 1)); }
ver_ge() { [ "$(printf '%s\n%s\n' "$2" "$1" | sort -t. -k1,1n -k2,2n -k3,3n | head -1)" = "$2" ]; }

if [ "$(uname -s)" != "Darwin" ]; then
  echo "This is the macOS preflight. On Windows run: powershell -ExecutionPolicy Bypass -File scripts\\preflight.ps1"
  exit 2
fi

echo "== System"
os=$(sw_vers -productVersion)
if ver_ge "$os" 15.0; then ok "macOS $os"; else stop "macOS $os: SketchUp 2027 and Homebrew need macOS 15 Sequoia or later"; fi
arch=$(uname -m)
chip=$(sysctl -n machdep.cpu.brand_string 2>/dev/null)
if [ "$arch" = "arm64" ]; then ok "Apple silicon: $chip"; else stop "Intel Mac ($chip): current SketchUp and Twinmotion need Apple silicon"; fi
case "$chip" in
  *M1*|*M2*) warn "$chip: Twinmotion's path tracer on Mac needs M3 or later; use the real-time renderer (fine for this guide)";;
esac
if ! ver_ge "$os" 26.4; then warn "macOS $os: the Twinmotion path tracer on Mac needs macOS 26.4+ (real-time rendering still works)"; fi
cores=$(sysctl -n hw.ncpu)
ok "$cores CPU cores"

echo "== Memory (Mac GPUs share system memory)"
ram_gb=$(( $(sysctl -n hw.memsize) / 1073741824 ))
if [ "$ram_gb" -lt 16 ]; then
  stop "$ram_gb GB: too little for Twinmotion. 32 GB+ recommended"
elif [ "$ram_gb" -lt 32 ]; then
  warn "$ram_gb GB: below Twinmotion's 32 GB Mac minimum. Expect GPU out-of-memory crashes at 2560 wide; render at 1920 and upscale, one room-only copy per room, close other apps (docs/lessons.md)"
elif [ "$ram_gb" -lt 64 ]; then
  ok "$ram_gb GB (works; 64 GB is Twinmotion's high-end figure)"
else
  ok "$ram_gb GB"
fi

echo "== Disk"
free_gb=$(df -g "$HOME" | awk 'NR==2 {print $4}')
if [ "$free_gb" -lt 40 ]; then stop "$free_gb GB free: need about 60 GB (apps ~40 GB with Xcode, renders and models ~10-20 GB)";
elif [ "$free_gb" -lt 60 ]; then warn "$free_gb GB free: tight; about 60 GB is comfortable"; else ok "$free_gb GB free"; fi

echo "== Tools"
if command -v brew >/dev/null 2>&1; then ok "Homebrew $(brew --version | head -1 | awk '{print $2}')"; else warn "Homebrew not found (docs/install.md step 1)"; fi
if command -v node >/dev/null 2>&1; then
  nv=$(node -v | tr -d v)
  if ver_ge "$nv" 20.19; then ok "Node.js $nv"; else warn "Node.js $nv: need 20.19+ (LTS recommended)"; fi
else warn "Node.js not found (brew install node)"; fi
for t in ffmpeg:ffmpeg oidnDenoise:open-image-denoise git:git; do
  bin=${t%%:*}; pkg=${t#*:}
  if command -v "$bin" >/dev/null 2>&1; then ok "$bin"; else warn "$bin not found (brew install $pkg)"; fi
done
for t in magick:imagemagick exiftool:exiftool; do
  bin=${t%%:*}; pkg=${t#*:}
  if command -v "$bin" >/dev/null 2>&1; then ok "$bin (optional)"; else echo "  INFO  $bin not found (optional: brew install $pkg)"; fi
done
if xcodebuild -version >/dev/null 2>&1; then ok "$(xcodebuild -version | head -1) (Twinmotion needs Xcode on Mac)";
else warn "Xcode not found: Twinmotion on Mac needs the full Xcode app from the App Store (the person installs it)"; fi

echo "== Apps"
su=$(ls -d /Applications/SketchUp\ 20*/SketchUp.app 2>/dev/null | sort | tail -1)
if [ -n "$su" ]; then ok "SketchUp: $su"; else warn "SketchUp not installed (docs/install.md)"; fi
tm=$(ls -d "/Users/Shared/Epic Games"/Twinmotion*/Twinmotion.app /Applications/Twinmotion*.app 2>/dev/null | sort | tail -1)
if [ -n "$tm" ]; then ok "Twinmotion: $tm"; else warn "Twinmotion not installed (install it from the Epic Games Launcher; docs/install.md)"; fi
port=${TM_MCP_PORT:-8100}
if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then ok "something listens on 127.0.0.1:$port (Twinmotion MCP server if Twinmotion is open)";
else echo "  INFO  Twinmotion MCP server not running on port $port (start Twinmotion and turn it on: docs/twinmotion.md)"; fi

echo "== Load right now"
if command -v memory_pressure >/dev/null 2>&1; then
  freep=$(memory_pressure 2>/dev/null | awk -F': ' '/free percentage/ {print $2}' | tr -d '%')
  [ -n "$freep" ] && { if [ "$freep" -lt 30 ]; then warn "only ${freep}% memory free now: close other apps before rendering"; else ok "${freep}% memory free"; fi; }
fi

echo
echo "Result: $stops stop, $warns warning(s)."
[ "$stops" -gt 0 ] && exit 2
exit 0
