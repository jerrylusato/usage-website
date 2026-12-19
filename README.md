# Usage website

Public download and documentation site for Phone Usage and Mac Usage:
https://usage.jerrylusato.com. MIT licensed, with static HTML/CSS/JS and a small
Cloudflare Worker for public release discovery. No account, analytics, or app-data upload.

## Usage identity

The favicon and wordmark use `public/mark.svg`. The download rows use the approved
`phone-usage.svg` and `mac-usage.svg` artwork to match each platform. The palette in
`public/style.css` uses forest (#074638) for text and primary actions, mint (#79E6C4)
for accents on forest, ivory (#FFFAF0) for the page, and teal (#168267) for charts.
All pages follow the browser’s system appearance through `prefers-color-scheme`.
Dark mode uses deep green (#0B1C18), ivory text and mint actions and charts.
The site stores no theme preference. Check both modes on the homepage, privacy
page and 404 page, including switching while the page is open.

## Local verification and deployment

Requires Node 22+. Install locked dependencies, run tests and syntax checks, then deploy:

```sh
npm ci
npm test
npm run check
npx wrangler deploy --dry-run
npx wrangler whoami
npm run deploy
```

`wrangler.jsonc` declares the Worker, static assets, and custom domain. Local deployment
uses authenticated Wrangler. GitHub Actions verifies changes and deploys `main` using
`CLOUDFLARE_API_TOKEN` in the `production` environment, restricted to the `main` branch,
and the repository variable `CLOUDFLARE_DEPLOY_ENABLED=true`. Without that variable,
CI verifies but skips deployment. The token must be account-owned and grant Individual
Workers Editor only for `usage-website`; user-owned tokens cannot use granular roles.
CI records Wrangler’s structured upload output and deploys that exact version ID.
Commit tags are metadata; repeated uploads of the same commit cannot make deployment
ambiguous. CI leaves the existing custom domain in place.
Domain changes remain a separate locally authenticated operation.

The production token expires on 2027-01-09 at 02:59:59 EAT; rotate it before expiry with the same narrow
permissions and verify a GitHub deployment before revoking the old token. Never commit
tokens or Wrangler authentication files. PR checks cannot access deployment secrets.
`main` requires a pull request and a successful `verify` check, including for administrators;
force pushes and deletion are disabled. Configuration and workflows have an explicit code owner.
A solo maintainer may merge their own verified PR. Website deployments need no manual approval.

## Release discovery

`GET /api/releases` queries public GitHub latest releases for the two app repositories,
then validates the accompanying `release-manifest.json`: stable version/tag, positive build,
source commit, expected package name, SHA-256 digest, size, and owned download URLs.
Mac manifests must explicitly declare a consistent `signing` / `notarized` pair
(`ad-hoc` / false or `developer-id` / true); missing or inconsistent status is rejected.
Packages must include `SHA256SUMS`. GitHub's asset digest is checked when supplied.
Metadata is cached for five minutes at the edge. The browser only queries this same-origin API
and uses `cache: "no-store"` to bypass its own cache; Cloudflare zone browser TTL settings
otherwise extend the response lifetime and can retain source links after publication.
The static buttons link to the first verified builds with in-app updates, so downloads remain
available when JavaScript or metadata discovery is unavailable. Source links remain visible.
The API upgrades the button to newer validated releases. No nonexistent binary is advertised.

Each app pipeline publishes immutable GitHub release assets; the website discovers newer
releases without needing a new website deployment. Android downloads are signed APKs.
The website also documents the reusable `jerrylusato/tap` Homebrew cask installation and
upgrade commands. Cask maintenance lives in `jerrylusato/homebrew-tap`, separate from
the website and the app; the same first-launch approval requirement applies.
Mac downloads are universal ad-hoc signed DMGs, explicitly labeled as not notarized by
Apple with manual approval instructions. The Mac download links to [first-open help](https://usage.jerrylusato.com/#mac-first-open).
Keep this guidance specific to the Apple verification warning. Never recommend overriding
a malware or damaged-app warning. Developer ID notarized releases remain supported
and are labeled using validated manifest metadata. Fallback versions are Android 1.2.0 (4) and Mac 1.1.0 (2). Change these
fallback values and the matching static HTML when the minimum supported source baseline changes.
Drafts and prereleases do not become the stable download. Publish fixes as new versions;
never move release tags or replace existing assets.

## In-app updates

Deploy this Worker before Phone Usage 1.2.0 or Mac Usage 1.1.0. Existing installs require
one manual upgrade. The apps check daily by default while running, with an off switch and
manual checks in Settings. The website and downloads receive ordinary request metadata,
never the tracked app history.

- Android uses the `phone` entry in `GET /api/releases`. The optional plain text `notes`
  field comes from the release manifest. Older manifests return empty notes. An
  `available: false` response means discovery failed and cannot establish update status.
- Mac Usage requests `GET /appcast.xml`. The latest stable Mac release must include an
  `appcast.xml` asset and an `appcast` object with size and SHA-256 in its manifest.
  The Worker checks the owned URL, size (up to 64 KiB), asset digest when present and
  downloaded bytes. It preserves Sparkle’s signed XML exactly. The app verifies the
  signature, bundle ID and DMG. No private signing key belongs in Cloudflare.
- Both endpoints support GET and HEAD with separate five-minute cache entries. A missing
  or invalid feed returns 503 without caching. The website still supports manual downloads
  from older releases. Keep `/appcast.xml` in `assets.run_worker_first` in wrangler.jsonc.

After publication compare the API build numbers and notes with the corresponding tags.
Compare the SHA-256 of the served XML with the Mac manifest after the edge cache expires.

## Files

- `public/index.html`, `style.css`, `site.js`: responsive landing page and download controls.
- `public/privacy.html`: app and website privacy boundaries.
- `public/_headers`: browser security policies for static assets.
- `src/worker.js`: release validation, API method handling, cache and asset routing.
- `tests/releases.test.js`: publication and destination validation regression tests.
- `.github/workflows/verify-deploy.yml`: checks and production deployment.

Dashboard illustrations contain example data, not personal recorded history. Public downloads
and source links are served by GitHub; website requests are served by Cloudflare. Updates to
app architecture, privacy, prerequisites, or distribution must update the website copy too.
