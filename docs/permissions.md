# Permissions

Most of this pipeline needs **no special OS permission**:

| Step | How the agent drives it | Permission needed |
|---|---|---|
| SketchUp modelling | Ruby scripts through `sketchup/watcher.rb`, which runs inside SketchUp | none |
| Twinmotion scenes and renders | Twinmotion's own MCP server on `127.0.0.1` | none (you switch the server on in Twinmotion) |
| Image, video and site work | Node.js, ffmpeg and Playwright's own Chromium | none |
| Starting and quitting apps | `open` (Mac) / process start (Windows) | none |

The permissions below are only for clicking in, typing into or looking at an app window: for example, to get past a dialog the scripts can't reach, or to take a screenshot of the Twinmotion viewport. Grant them only when the agent explains why and you agree, and **revoke them when you're done**.

## macOS

macOS grants these per app: the app that runs your agent, such as Terminal, iTerm, VS Code, Cursor or the Claude desktop app. Settings are in **System Settings > Privacy & Security**.

| Permission | Why the agent would need it | Grant |
|---|---|---|
| **Accessibility** | Click buttons or send keystrokes to another app (System Events, `cliclick`, GUI scripting). Needed only if a dialog blocks the scripts. | Privacy & Security > Accessibility > turn on your terminal/agent app (or add it with +). [Apple guide](https://support.apple.com/guide/mac-help/allow-accessibility-apps-to-access-your-mac-mh43185/mac) |
| **Screen & System Audio Recording** | Take screenshots of app windows (`screencapture`) so the agent can see a dialog or check the viewport. | Privacy & Security > Screen & System Audio Recording > turn on the app. The app may need a restart. [Apple guide](https://support.apple.com/guide/mac-help/control-access-screen-system-audio-recording-mchld6aa7d23/mac) |
| **Automation** | Let your terminal send Apple Events to a specific app (`osascript -e 'tell application "SketchUp" ...'`). macOS asks the first time; you allow it per target app. | Answer the prompt, or Privacy & Security > Automation > your app > tick the target app. [Apple guide](https://support.apple.com/guide/mac-help/mchl07817563/mac) |
| **Files and Folders** | Read or write Desktop, Documents or Downloads from the terminal. | Answer the prompt when it appears. |

Notes:
- Keystrokes go to whatever window is in front. Agents should not send shortcuts blindly: a shortcut aimed at SketchUp can land in your mail app instead. Prefer the watcher and MCP routes.
- Twinmotion's MCP server asks you before it writes to a folder other than Documents, Desktop, Downloads or the project folder. Keep the work folder in one of those, or answer the prompt.

## Windows

| Permission | Why | How |
|---|---|---|
| **None for UI Automation** of normal apps | Windows lets a program drive another program's window at the same integrity level. | – |
| **Elevated windows** | A non-admin script can't drive an app that runs as administrator. Don't run SketchUp or Twinmotion as administrator. | – |
| **Installer prompts (UAC)** | winget and installers ask for admin rights. | You click Yes. |
| **SmartScreen / Smart App Control** | Can block new unsigned downloads such as the OIDN zip. | Unblock only files you got from the official link ([Microsoft](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)). |
| **Windows Firewall** | Twinmotion's MCP server listens on localhost only. If Windows asks to allow network access for Twinmotion, you can say no for public networks. | You choose. |
| **PowerShell execution policy** | Unsigned `.ps1` files are blocked by default. | Run with `powershell -ExecutionPolicy Bypass -File ...` for that one command. Don't change the machine policy. |

## Browser

- The site tests use **Playwright's bundled Chromium** in its own temporary profile. They never touch your normal browser, cookies or passwords.
- Phone testing on your Wi-Fi (`npm run serve -- --host 0.0.0.0`) opens a port to your local network while it runs. Stop it afterwards. macOS may ask whether node may accept incoming connections.
- The 360 viewer on phones asks for motion-sensor access (gyroscope) on iPhone when the visitor taps the gyro button. That is the visitor's choice; nothing to set here.
- Host logins (`npx vercel login`, `npx wrangler login`, GitHub) open your browser for **you** to sign in.

## Revoke when done

- **macOS:** System Settings > Privacy & Security > Accessibility / Screen & System Audio Recording / Automation, then turn off (or remove with −) the terminal or agent app you turned on.
- **Twinmotion MCP server:** Edit > Preferences > Settings > MCP Server > off (or untick "Start automatically").
- **Host logins:** `npx vercel logout`, `npx wrangler logout`, or remove the token in the host's dashboard.
- **Windows:** nothing persistent was granted unless you changed a policy; undo any change you made.
