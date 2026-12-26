// ─── SERVICE WORKER — Protocol Health ────────────────────────────────────────
// A service worker is a background script that runs separately from the main app.
// Its job here is to intercept network requests and serve cached files instead,
// so the app works fully offline after the first load.
//
// LIFECYCLE:
//   1. INSTALL  — browser downloads this file and runs the install event.
//                 We cache all the core files here.
//   2. ACTIVATE — old service workers (from previous versions) are cleaned up.
//                 We delete stale caches here.
//   3. FETCH    — every network request the app makes passes through here.
//                 We intercept and return cached responses where available.
//
// CACHE STRATEGY: cache-first with background revalidation for index.html.
//   - index.html: serve cached version immediately, then fetch fresh copy in
//     background. If the fresh copy differs, notify the page so user can reload.
//   - Everything else: cache-first with network fallback.
//   - This means the first load needs internet. Every load after is offline-capable.
//
// VERSION: bump CACHE_NAME (e.g. 'protocol-health-v8') when you deploy a major update.
// This forces old caches to be deleted and new files to be fetched fresh.

const CACHE_NAME = 'protocol-health-v61';

// ─── INSTALL ─────────────────────────────────────────────────────────────────
// Runs once when the service worker is first registered (or when CACHE_NAME changes).
// We open a cache and store the app's core files.
//
// Split into two groups:
//   - Critical (index.html, manifest.json): must succeed or install fails
//   - Best-effort (icons, fonts): cached if available, silently skipped if not
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {

      // Critical files — these must be cached for the app to work offline.
      // Includes the migrations/, plans/, modules/, components/ ES modules (for app.html)
      // AND the assets/ bundle (for index.html landing page + install guide modal).
      // cache:'reload' skips the browser's own cache: without it two deploys close
      // together could freeze old module files into the new version (v9.0.0).
      return cache.addAll([
        './app.html',
        './index.html',
        './manifest.json',
        './migrations/runner.js',
        './migrations/registry.js',
        './migrations/helpers.js',
        './plans/index.js',
        './plans/lite.js',
        './plans/agro.js',
        './plans/cut.js',
        './plans/bulk.js',
        './plans/maintenance.js',
        './plans/cycle.js',
        './plans/forge.js',
        './modules/day-core.js',
        './modules/progression.js',
        './modules/watch-import.js',
        './components/shell.js',
        './components/fx.js',
        './components/timeline.js',
        './components/trainer.js',
        './components/stick.js',
        './plans/moves.js',
        './plans/exercise-progressions.js',
        './modules/calendar.js',
        './modules/radar.js',
        './modules/export.js',
        './modules/schedule-html.js',
        './modules/calibration.js',
        './components/workout-card.js',
        './components/rule-card.js',
        './components/checklist.js',
        './components/fast-window.js',
        './components/engine-session.js',
        './plans/exercise-db.js',
        './plans/session-templates.js',
        './modules/workout-engine.js',
        './modules/engine-helpers.js',
        './modules/engine-focus.js',
        './assets/landing.css',
        './assets/landing-sections.css',
        './assets/landing-demos.css',
        './assets/landing-v5.css',
        './assets/install-guide.css',
        './assets/landing.js',
        './assets/landing-v5.js',
        './assets/install-guide.js',
        './assets/land-110m.json'
      ].map(u => new Request(u, { cache: 'reload' })))
        .then(() => {
          // Best-effort files — icons and Google Fonts
          // Promise.allSettled means one failure won't block the others
          return Promise.allSettled([
            './PH_LOGO_192.png',
            './PH_LOGO_512.png',
            './PH_ARROWS_LOGO.png',
            './favicon.ico',
            './favicon-32.png',
            'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Mono:wght@400;500&family=DM+Sans:wght@300;400;500&display=swap'
          ].map(url => cache.add(url).catch(() => {
            // Silently skip if a non-critical file can't be cached (e.g. no internet at install time)
          })));
        });

    }).then(() => {
      // skipWaiting: activate this new service worker immediately instead of waiting
      // for all existing tabs to close first
      return self.skipWaiting();
    })
  );
});

// ─── ACTIVATE ────────────────────────────────────────────────────────────────
// Runs after install. We delete any old caches (different CACHE_NAME values)
// so stale files from previous versions don't linger on the device.
// After claiming clients, notify all open tabs that a new version is active.
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames =>
      // Delete every cache that isn't the current version
      Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME)
          .map(name => caches.delete(name))
      )
    ).then(() => {
      // clients.claim: take control of all open tabs immediately
      // (without this, the new SW only controls tabs opened after activation)
      return self.clients.claim();
    }).then(() => {
      // Notify all open pages that a new SW version just activated.
      // The page listens for this and shows a "tap to reload" banner.
      return self.clients.matchAll({ type: 'window' }).then(clients => {
        clients.forEach(client => {
          client.postMessage({ type: 'SW_UPDATED', cache: CACHE_NAME });
        });
      });
    })
  );
});

// ─── MESSAGE — GET_VERSION RPC (v8.3.4) ──────────────────────────────────────
// The page can ask the active SW for its current CACHE_NAME at any time by
// posting { type: 'GET_VERSION' } via a MessageChannel. We reply on the
// transferred port with { type: 'VERSION', cache: CACHE_NAME }.
// Used by the CHECK FOR UPDATES button in Settings and by the startup
// diagnostic so the page can show the user exactly which cache they're
// running, without having to wait for a SW_UPDATED message.
self.addEventListener('message', event => {
  if(event.data && event.data.type === 'GET_VERSION') {
    if(event.ports && event.ports[0]) {
      event.ports[0].postMessage({ type: 'VERSION', cache: CACHE_NAME });
    }
  }
});

// ─── FETCH ───────────────────────────────────────────────────────────────────
// App files come only from this version's precache (v9.0.0). Nothing of ours is
// written at fetch time: the old code refreshed app.html inside the OLD cache, so a
// new page could run with old modules until the update finished.
// Consequence: any change to an app file needs a CACHE_NAME bump to reach a phone.
self.addEventListener('fetch', event => {
  const req = event.request;
  if(req.method !== 'GET') return;
  const own = new URL(req.url).origin === self.location.origin;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // ignoreSearch: "app.html?install=true" and "x.js?v=9" are the same file here
    const hit = await cache.match(req, { ignoreSearch: own });
    if(hit) return hit;
    try {
      const res = await fetch(req);
      // fonts: keep a copy for offline use
      if(!own && res && (res.status === 200 || res.type === 'opaque')) { const copy = res.clone(); cache.put(req, copy).catch(() => {}); }
      return res;
    } catch (e) {
      // offline and unknown address inside the app: open the app instead of an error
      if(req.mode === 'navigate') return Response.redirect(new URL('./app.html', self.registration.scope).href);
      return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
    }
  })());
});
