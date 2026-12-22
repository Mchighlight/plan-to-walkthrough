# Walkthrough site template

Landing page, 3D tour (sweep points, dollhouse, floor plan, guided tour), 360° viewer, photos and video, driven by `site.config.json` and your render source map. Full guide: [../docs/site.md](../docs/site.md). Deploy: [../docs/deploy.md](../docs/deploy.md).

```sh
npm install
npx playwright install chromium
npm run test:all        # demo content, build, privacy check, browser tests
npm run serve           # http://127.0.0.1:18790/
```
