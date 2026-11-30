const VERSION='gc-edit-match-details-2026-11-30-1';
const ROOT = new URL('./', self.location.href);

const SHELL = [
  'match-details-v20261130.js',
  'combination-stats.js',
  'stats-tables.js',
  'match-sources-v20261129.js',
  'preferences.js',
  'preferences.css',
  'preferences-charts.js',
  'sincronizacao-v20261123.js',
  'sync-simples-core.js',
  'sync-versoes.js',
  'sincronizacao-v20261121.js',
  'gc-cloud-v20261115.js',
  'sincronizacao-v20261115.js',
  'control-sync-v20261115.js',
  'sincronizacao-v20261110.js',
  'control-sync-v20261110.js',
  'admin-v20261110.js',
  'admin-data-v20261110.js',
  'ajuda.html',
  'permanent.js',
  'profile.js',
  'safe-core.js',
  'safe-core-v20261107.js',
  'recuperar.html',
  'recuperar.js',
  'recuperar-ui.js',
  'control-sync.js',
  'gc-report.js',
  'history-core.js',
  'history.css',
  'past-matches.js',
  'app.html',
  'recrutamento.html',
  'recruitment-ui.js',
  'recruitment-session.js',
  'recruitment-core.js',
  'recruitment.css',
  'sincronizacao.js',
  'modules.css',
  'permissoes.js',
  'permissoes-recrutamento-v2.js',
  'wellness.html',
  'wellness-app.js',
  'atletas.html',
  'athletes.js',
  'athletes.css',
  'module-session.js',
  'firebase-config.js',
  'style.css',
  'logo-wellness.png',
  'logo-gc.png',
  'favicon.png',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png'
];

const FIREBASE = [
  'firebase-app.js',
  'firebase-auth.js',
  'firebase-firestore.js'
].map(file => 'https://www.gstatic.com/firebasejs/12.6.0/' + file);

async function cacheFirebaseModules(cache) {
  const visited = new Set();

  async function visit(url) {
    if (visited.has(url)) return;
    visited.add(url);

    if (!url.startsWith('https://www.gstatic.com/firebasejs/12.6.0/')) {
      throw Error('Dependência Firebase fora da lista permitida');
    }

    const response = await fetch(url, { mode: 'cors' });

    if (!response.ok) {
      throw Error('Dependência indisponível');
    }

    const source = await response.clone().text();
    await cache.put(url, response);

    const imports = [
      ...source.matchAll(/(?:from\s*|import\s*)["']([^"']+)["']/g)
    ].map(match => new URL(match[1], url).href);

    await Promise.all(imports.map(visit));
  }

  await Promise.all(FIREBASE.map(visit));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);

    await cache.addAll(
      SHELL.map(path => new URL(path, ROOT).href)
    );

    await cacheFirebaseModules(cache);

    try {
      await cache.add(new URL('logo-gc.png', ROOT).href);
    } catch (error) {
      // O logótipo não impede o funcionamento offline.
    }

    // A instalação só termina quando as dependências estão guardadas.
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('gc-pwa-') && key !== VERSION) {
        await caches.delete(key);
      }
    }

    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;

  const firebase = url.href.startsWith(
    'https://www.gstatic.com/firebasejs/12.6.0/'
  );

  if (
    !firebase &&
    (
      url.origin !== ROOT.origin ||
      !url.pathname.startsWith(ROOT.pathname)
    )
  ) {
    return;
  }

  // Não guardar autenticação nem pedidos ao Firestore.
  if (
    !firebase &&
    !SHELL.some(file => url.pathname === new URL(file, ROOT).pathname) &&
    url.pathname !== ROOT.pathname &&
    !/\.(png|svg|webp)$/.test(url.pathname)
  ) {
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);

    if (url.pathname === ROOT.pathname) {
      return fetch(request);
    }

    const key = firebase
      ? request
      : new URL(url.pathname, url.origin).href;

    const saved = await cache.match(key);
    if (saved) return saved;

    const response = await fetch(request);

    if (response.ok) {
      await cache.put(key, response.clone());
    }

    return response;
  })());
});





// Atualizar os ficheiros para a próxima navegação, sem recarregar jogos abertos.
self.addEventListener('message', event => {
  if(event.data?.type !== 'GC_RECRUITMENT_ACTIVATE' || !event.source?.id) return;
  event.waitUntil((async()=>{
    const client=await self.clients.get(event.source.id);
    if(!client) return;
    const url=new URL(client.url);
    if(url.origin===ROOT.origin && url.pathname===new URL('recrutamento.html',ROOT).pathname) await self.skipWaiting();
  })());
});


// Activation from the standalone recovery page refreshes future navigation; never reloads active games.
self.addEventListener('message',event=>{if(event.data?.type!=='GC_ACCOUNT_UPDATE_ACTIVATE'||!event.source?.id)return;event.waitUntil((async()=>{const client=await self.clients.get(event.source.id);if(!client)return;const url=new URL(client.url);if(url.origin===ROOT.origin&&url.pathname===new URL('recuperar.html',ROOT).pathname)await self.skipWaiting();})());});








