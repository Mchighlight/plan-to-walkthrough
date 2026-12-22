# Deploy the site (free hosts)

Deploy only when the person says so. **The person creates the host account and signs in**; the agent builds and runs the deploy command. Before every deploy:

```sh
cd site
npm run build && npm run check && SKIP_DEMO=1 npm run test:all
```

Set `SITE_URL` (with a trailing slash) at build time once you know the address, so share previews get absolute image links: `SITE_URL=https://example.pages.dev/ npm run build`.

The site is set to `noindex` by default (`"noindex": true` in `site.config.json`, plus the headers files), so search engines skip it. Anyone with the link can still open it: it is unlisted, not private. Most free hosts have no password option on free plans.

## Which host

| Host | Free tier (check current terms) | Good for | Watch out for |
|---|---|---|---|
| **Cloudflare Pages** | 20,000 files per site, 25 MiB per file ([limits](https://developers.cloudflare.com/pages/platform/limits/)) | Big image/video sites; generous bandwidth | Keep videos under 25 MiB (720p variant) or host video elsewhere |
| **Vercel (Hobby)** | 100 GB transfer per month; CLI uploads up to 100 MB of source and 15,000 files ([Hobby](https://vercel.com/docs/plans/hobby), [limits](https://vercel.com/docs/limits)) | Simple CLI deploy | Hobby is for personal, non-commercial use (see Vercel's terms); a project can be paused if you exceed the limits |
| **GitHub Pages** | Sites up to 1 GB, soft limit of 100 GB per month, files up to 100 MB ([limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)) | When the site already lives in a GitHub repo | Not for commercial sites; Git LFS files aren't served; the repo must hold the built files |

The URL usually contains the project name: pick a neutral one (not your street or family name).

## Cloudflare Pages (direct upload, no git)

```sh
npx wrangler login                     # YOU sign in, in the browser
npx wrangler pages project create my-house-tour --production-branch main
npx wrangler pages deploy dist --project-name my-house-tour
```

`public/_headers` sets noindex and caching.

## Vercel (CLI upload, no git)

```sh
npx vercel login                       # YOU sign in
npx vercel deploy dist --prod --yes    # first run asks for a project name: pick a neutral one
```

`public/vercel.json` is copied into `dist/` and sets the headers. Projects deployed this way are public at the production URL. Vercel's deployment protection only covers preview URLs on most plans.

## GitHub Pages

The site uses relative paths (`base: './'`), so it works under `https://<user>.github.io/<repo>/`.

1. Build: `npm run build`.
2. Put the contents of `dist/` on a `gh-pages` branch (e.g. `npx gh-pages -d dist`, or copy them by hand), or on `main` under `/docs`.
3. Repo **Settings > Pages**: deploy from that branch/folder.

Note that this puts the built site, including the renders, into a git repository. Use a separate repo from this guide, and make sure `npm run check` passes first.

### Optional: build with GitHub Actions

This repo ships **no** workflow file, on purpose. If you want GitHub to build and publish the site for you, add this as `.github/workflows/pages.yml` in **your own** site repo. Actions minutes may count against your plan on private repos.

```yaml
name: pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm ci
        working-directory: site
      - run: npm run build && npm run check
        working-directory: site
      - uses: actions/upload-pages-artifact@v3
        with: { path: site/dist }
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment: github-pages
    steps:
      - uses: actions/deploy-pages@v4
```

This assumes `site/public/media/` (your ingested renders) is committed to that repo. Don't commit your raw inputs.

## After deploying

- Open the URL on a desktop and a phone: the 3D tour, the 360 viewer, photos and video.
- Check the URL and the page source for anything personal (`curl -s <url> | grep -i <your street>`).
- To take it down: delete the project in the host's dashboard. A deleted deployment may stay in caches for a short while.
