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
    caches.open(CACHE).then((cache) =>
      // `reload` evita guardar uma cópia velha do cache HTTP.
      cache.addAll(PRECACHE.arquivos.map((arquivo) => new Request(arquivo, { cache: 'reload' }))),
    ),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes
            .filter((nome) => nome.startsWith(PREFIXO) && nome !== CACHE)
            .map((nome) => caches.delete(nome)),
        ),
      )
      // Controla já a primeira visita, para o PDF funcionar sem internet.
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (evento) => {
  if (evento.data?.tipo === 'ATIVAR') self.skipWaiting();
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  const url = new URL(pedido.url);
  // Outras origens (APIs), outros caminhos e envios passam direto, sem cache.
  if (pedido.method !== 'GET' || url.origin !== ESCOPO.origin) return;
  if (!url.pathname.startsWith(ESCOPO.pathname)) return;

  const inicio = pedido.mode === 'navigate' && url.pathname === ESCOPO.pathname;
  // Só lê o cache: nada é gravado nele fora da instalação.
  evento.respondWith(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.match(inicio ? 'index.html' : pedido, {
          ignoreSearch: pedido.mode === 'navigate',
          ignoreVary: true,
        }),
      )
      .then((guardado) => guardado || fetch(pedido)),
  );
});
