// Service worker do aplicativo. O build escreve no topo deste arquivo
// `self.__PRECACHE = { versao, arquivos }` (ver vite.config.ts).
const PRECACHE = self.__PRECACHE || { versao: 'sem-build', arquivos: [] };
const ESCOPO = new URL(self.registration.scope);
// A origem usuario.github.io é compartilhada: o prefixo leva o caminho do site.
const PREFIXO = `orc-pintura:${ESCOPO.pathname}:`;
const CACHE = PREFIXO + PRECACHE.versao;
const MARCA_ATIVACAO = new URL('.ativacao-cache', ESCOPO);

async function instalar() {
  const jaExistia = (await caches.keys()).includes(CACHE);
  const cache = await caches.open(CACHE);
  try {
    // `reload` evita guardar uma cópia velha do cache HTTP.
    await cache.addAll(PRECACHE.arquivos.map((arquivo) => new Request(arquivo, { cache: 'reload' })));
  } catch (erro) {
    if (!jaExistia) await caches.delete(CACHE);
    throw erro;
  }
}

self.addEventListener('install', (evento) => {
  // Sem skipWaiting aqui: a página manda ativar quando recarregar não perde nada (src/pwa.ts).
  evento.waitUntil(instalar());
});

async function ativar() {
  const cache = await caches.open(CACHE);
  const versoes = (await caches.keys()).filter((nome) => nome.startsWith(PREFIXO));
  const outras = versoes.filter((nome) => nome !== CACHE);
  const marcas = await Promise.all(outras.map(async (nome) => {
    const marca = await caches.match(MARCA_ATIVACAO.href, { cacheName: nome });
    return marca ? Number(await marca.text()) : Number.NaN;
  }));
  let indiceAnterior = -1;
  let ultimaAtivacao = -Infinity;
  for (const [indice, tempo] of marcas.entries()) {
    if (Number.isFinite(tempo) && tempo > ultimaAtivacao) {
      indiceAnterior = indice;
      ultimaAtivacao = tempo;
    }
  }
  // A ordem de ativação se mantém mesmo se o relógio empatar ou voltar.
  const agora = Math.max(Date.now(), ultimaAtivacao + 1);
  await cache.put(MARCA_ATIVACAO.href, new self.Response(String(agora)));

  // Os workers usam a mesma URL. Só limpa quando não há outro cache em preparação.
  if (!self.registration.installing && !self.registration.waiting) {
    const anterior = outras[indiceAnterior] ?? versoes[versoes.indexOf(CACHE) - 1];
    await Promise.all(outras.filter((nome) => nome !== anterior).map((nome) => caches.delete(nome)));
  }
  // Controla já a primeira visita, para o PDF funcionar sem internet.
  await self.clients.claim();
}

self.addEventListener('activate', (evento) => {
  evento.waitUntil(ativar());
});

self.addEventListener('message', (evento) => {
  if (evento.data?.tipo === 'ATIVAR') evento.waitUntil(self.skipWaiting());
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
  if (url.pathname === MARCA_ATIVACAO.pathname) return;

  const inicio = pedido.mode === 'navigate' &&
    (url.pathname === ESCOPO.pathname || url.pathname === `${ESCOPO.pathname}index.html`);
  // Os arquivos do app só são gravados na instalação.
  evento.respondWith(buscar(pedido, inicio));
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const pagina = evento.notification.data?.pagina;
  evento.waitUntil((async () => {
    const abas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const aba = abas.find((item) => item.url === pagina) ??
      abas.find((item) => item.url.startsWith(ESCOPO.href));
    if (aba) await aba.focus();
    // Sem aba aberta, o toque abre o app na tela do aviso.
    else if (pagina?.startsWith(ESCOPO.href)) await self.clients.openWindow(pagina);
  })());
});
