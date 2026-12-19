const APPS = {
  phone: { repository: "phone-usage-tracker", version: "1.1.1", build: 3 },
  mac: { repository: "mac-usage-tracker", version: "1.0.0", build: 1 },
};
const OWNER = "jerrylusato";
const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "public, max-age=60, s-maxage=300",
  "X-Content-Type-Options": "nosniff",
};

export function validateRelease(app, release, manifest) {
  const config = APPS[app];
  if (!config || release.draft || release.prerelease || !/^v\d+\.\d+\.\d+$/.test(release.tag_name)) return null;
  if (manifest.app !== app || manifest.tag !== release.tag_name || manifest.version !== release.tag_name.slice(1)
    || !Number.isSafeInteger(manifest.build) || manifest.build < 1 || !/^[a-f0-9]{40}$/.test(manifest.commit)) return null;
  if (app === "mac" && !((manifest.signing === "ad-hoc" && manifest.notarized === false)
    || (manifest.signing === "developer-id" && manifest.notarized === true))) return null;
  const prefix = `https://github.com/${OWNER}/${config.repository}/releases/download/${release.tag_name}/`;
  const filename = app === "phone" ? `phone-usage-${manifest.version}.apk` : `mac-usage-${manifest.version}-universal.dmg`;
  const packageAsset = release.assets.find(asset => asset.name === filename);
  const checksumAsset = release.assets.find(asset => asset.name === "SHA256SUMS");
  const file = manifest.files?.find(item => item.name === filename);
  if (!packageAsset || !checksumAsset || !file || !/^[a-f0-9]{64}$/.test(file.sha256)
    || !Number.isSafeInteger(file.size) || packageAsset.size !== file.size || file.size <= 0
    || packageAsset.browser_download_url !== prefix + filename
    || checksumAsset.browser_download_url !== prefix + "SHA256SUMS") return null;
  if (packageAsset.digest && packageAsset.digest !== "sha256:" + file.sha256) return null;
  const notes = typeof manifest.notes === "string" && manifest.notes.length <= 4096 ? manifest.notes : "";
  const feed = app === "mac" && release.assets.find(asset => asset.name === "appcast.xml");
  const signedFeed = feed && manifest.appcast;
  const validFeed = signedFeed && feed.browser_download_url === prefix + "appcast.xml"
    && Number.isSafeInteger(feed.size) && feed.size > 0 && feed.size <= 65536
    && feed.size === signedFeed.size && /^[a-f0-9]{64}$/.test(signedFeed.sha256)
    && (!feed.digest || feed.digest === "sha256:" + signedFeed.sha256);
  return { notes, ...(validFeed ? { appcast: { url: feed.browser_download_url,
    size: feed.size, sha256: signedFeed.sha256 } } : {}),
    version: manifest.version, build: manifest.build, tag: manifest.tag,
    download: packageAsset.browser_download_url, checksums: checksumAsset.browser_download_url,
    release: `https://github.com/${OWNER}/${config.repository}/releases/tag/${release.tag_name}`,
    sha256: file.sha256, size: file.size,
    ...(app === "mac" ? { signing: manifest.signing, notarized: manifest.notarized } : {}) };
}

export async function loadRelease(app, request = fetch) {
  const config = APPS[app];
  const fallback = { version: config.version, build: config.build, available: false,
    source: `https://github.com/${OWNER}/${config.repository}` };
  try {
    const response = await request(`https://api.github.com/repos/${OWNER}/${config.repository}/releases/latest`, {
      headers: { "Accept": "application/vnd.github+json", "User-Agent": "Usage-website" }, signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return fallback;
    const release = await response.json();
    if (!Array.isArray(release.assets)) return fallback;
    const asset = release.assets.find(item => item.name === "release-manifest.json");
    const prefix = `https://github.com/${OWNER}/${config.repository}/releases/download/${release.tag_name}/`;
    if (!asset || asset.browser_download_url !== prefix + "release-manifest.json") return fallback;
    const manifestResponse = await request(asset.browser_download_url, { signal: AbortSignal.timeout(8000) });
    if (!manifestResponse.ok) return fallback;
    const validated = validateRelease(app, release, await manifestResponse.json());
    return validated ? { ...validated, available: true, source: fallback.source } : fallback;
  } catch { return fallback; }
}

// Preserve the exact signed XML bytes. The app independently verifies the
// feed signature and bundle identifier before offering an update.
export async function serveAppcast(mac, request = fetch) {
  const unavailable = () => new Response("Update feed unavailable", {
    status: 503, headers: { "Cache-Control": "no-store" },
  });
  if (!mac.available || !mac.appcast) return unavailable();
  try {
    const { url, size, sha256 } = mac.appcast;
    const response = await request(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return unavailable();
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== size) return unavailable();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    if (Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("") !== sha256) return unavailable();
    return new Response(bytes, { headers: { ...HEADERS, "Content-Type": "application/rss+xml; charset=utf-8" } });
  } catch { return unavailable(); }
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    const feed = url.pathname === "/appcast.xml";
    if (!feed && url.pathname !== "/api/releases") {
      if (url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
      return env.ASSETS.fetch(request);
    }
    if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    const key = new Request(url.origin + url.pathname);
    let response = await caches.default.match(key);
    if (!response) {
      if (feed) {
        response = await serveAppcast(await loadRelease("mac"));
      } else {
        const [phone, mac] = await Promise.all([loadRelease("phone"), loadRelease("mac")]);
        response = Response.json({ phone, mac }, { headers: HEADERS });
      }
      if (response.ok) context.waitUntil(caches.default.put(key, response.clone()));
    }
    return request.method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
  },
};
