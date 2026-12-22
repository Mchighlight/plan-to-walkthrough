# What you must do yourself

The agent can't do these for you, and should not try. They need your identity, your money, your judgment or your hands.

## Accounts, sign-ins, licenses

- [ ] Create a **Trimble ID** and sign in to SketchUp. Start the trial or buy a plan.
- [ ] Create an **Epic Games account**, sign in to the Epic Games Launcher, install Twinmotion and accept its license. Check that your use fits the free tier ([license](https://www.twinmotion.com/license)).
- [ ] **Mac:** install **Xcode** from the App Store and accept its license (Twinmotion needs it).
- [ ] Type your computer password when Homebrew or an installer asks (Mac), or approve the admin prompts (Windows).
- [ ] Optional: create a host account (Cloudflare, Vercel or GitHub) and sign in with `npx wrangler login` / `npx vercel login`.

## Settings only you can click

- [ ] Twinmotion: **Edit > Preferences > Settings > MCP Server**: on, plus "Start automatically".
- [ ] macOS Privacy & Security permissions, only if the agent explains why it needs them ([permissions](permissions.md)), and turn them off afterwards.
- [ ] Any dialog the scripts can't answer: "save changes?", license reminders, update prompts.

## Inputs and decisions

- [ ] Provide the house plan, site plan, photos and house style ([inputs](inputs.md)).
- [ ] Confirm the room list and sizes the agent reads off your plan.
- [ ] Approve the model (plan overlay + 3D views) before materials go on.
- [ ] Choose finishes, colors and furniture, or approve the agent's proposal.
- [ ] Approve the camera angles and the final renders.
- [ ] Decide whether and where to publish the site, and give the go.

## Privacy

- [ ] Put your street, town, family names, builder and plan name in `site/.private/deny.txt`.
- [ ] Look at the site yourself before sharing the link.
- [ ] Only use photos you took or are allowed to use. Never use a designer's or a listing site's images.
