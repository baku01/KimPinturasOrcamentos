// Service worker do aplicativo. O build escreve no topo deste arquivo
// `self.__PRECACHE = { versao, arquivos }` (ver vite.config.ts).
const PRECACHE = self.__PRECACHE || { versao: 'sem-build', arquivos: [] };
const ESCOPO = new URL(self.registration.scope);
// A origem usuario.github.io é compartilhada: o prefixo leva o caminho do site.
const PREFIXO = `orc-pintura:${ESCOPO.pathname}:`;
const CACHE = PREFIXO + PRECACHE.versao;

self.addEventListener('install', (evento) => {
  // Sem skipWaiting aqui: a página manda ativar quando recarregar não perde nada (src/pwa.ts).
  evento.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      // `reload` evita guardar uma cópia velha do cache HTTP.
      try {
        await cache.addAll(PRECACHE.arquivos.map((arquivo) => new Request(arquivo, { cache: 'reload' })));
      } catch (erro) {
        await caches.delete(CACHE);
        throw erro;
      }
    }),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) => {
        // As chaves vêm em ordem de criação. A anterior ainda serve às abas antigas.
        const versoes = nomes.filter((nome) => nome.startsWith(PREFIXO));
        const atual = versoes.indexOf(CACHE);
        if (atual < 2) return;
        return Promise.all(versoes.slice(0, atual - 1).map((nome) => caches.delete(nome)));
      })
      // Controla já a primeira visita, para o PDF funcionar sem internet.
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (evento) => {
  if (evento.data?.tipo === 'ATIVAR') self.skipWaiting();
});

async function buscar(pedido, inicio) {
  const opcoes = { ignoreSearch: pedido.mode === 'navigate', ignoreVary: true };
  const cache = await caches.open(CACHE);
  const atual = await cache.match(inicio ? 'index.html' : pedido, opcoes);
  if (atual) return atual;
  if (!inicio) {
    const nomes = await caches.keys();
    for (const nome of nomes.reverse()) {
      if (nome === CACHE || !nome.startsWith(PREFIXO)) continue;
      const guardado = await caches.match(pedido, { ...opcoes, cacheName: nome });
      if (guardado) return guardado;
    }
  }
  return fetch(pedido);
}

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  const url = new URL(pedido.url);
  // Outras origens (APIs), outros caminhos e envios passam direto, sem cache.
  if (pedido.method !== 'GET' || url.origin !== ESCOPO.origin) return;
  if (!url.pathname.startsWith(ESCOPO.pathname)) return;

  const inicio = pedido.mode === 'navigate' &&
    (url.pathname === ESCOPO.pathname || url.pathname === `${ESCOPO.pathname}index.html`);
  // Só lê o cache: nada é gravado nele fora da instalação.
  evento.respondWith(buscar(pedido, inicio));
});
