import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// --- manifesto e ícones ----------------------------------------------------

/** Largura e altura estão no cabeçalho IHDR do PNG. */
function medidaPng(caminho: string): string {
  const bytes = readFileSync(caminho);
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

describe('manifesto', () => {
  const manifesto = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));

  it('usa caminhos relativos e abre em tela cheia', () => {
    expect(manifesto).toMatchObject({ start_url: './', scope: './', display: 'standalone' });
    // `id` relativo seria resolvido na raiz da origem, compartilhada com outros sites.
    expect(manifesto.id).toBeUndefined();
  });

  it('tem ícones 192, 512 e maskable com o tamanho declarado', () => {
    const icones: { src: string; sizes: string; purpose: string }[] = manifesto.icons;
    expect(icones.map((i) => `${i.sizes} ${i.purpose}`)).toEqual([
      '192x192 any',
      '512x512 any',
      '512x512 maskable',
    ]);
    for (const icone of icones) expect(medidaPng(`public/${icone.src}`)).toBe(icone.sizes);
    expect(medidaPng('public/icones/apple-touch-icon.png')).toBe('180x180');
  });
});

// --- service worker --------------------------------------------------------

const CODIGO_SW = readFileSync('public/sw.js', 'utf8');
const ESCOPO = 'https://usuario.example/orcamentos/';
const CACHE_ANTERIOR = 'orc-pintura:/orcamentos/:v1';
const CACHE_ATUAL = 'orc-pintura:/orcamentos/:v2';

class PedidoFalso {
  constructor(
    public url: string,
    public opcoes?: { cache: string },
  ) {}
}

type Evento = Record<string, unknown>;

function carregarSw(nomesDeCache: string[] = [], versao = 'v2', marcas = new Map<string, Response>()) {
  const ouvintes = new Map<string, (evento: Evento) => void>();
  const self = {
    __PRECACHE: { versao, arquivos: ['index.html', 'assets/a.js'] },
    Response,
    registration: {
      scope: ESCOPO,
      installing: null as object | null,
      waiting: null as object | null,
    },
    addEventListener: (tipo: string, ouvinte: (evento: Evento) => void) =>
      ouvintes.set(tipo, ouvinte),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
  };
  const cache = {
    addAll: vi.fn((pedidos: PedidoFalso[]) => Promise.resolve(pedidos)),
    match: vi.fn((chave: unknown) =>
      Promise.resolve<string | undefined>(chave === 'index.html' ? 'pagina' : undefined),
    ),
  };
  const caches = {
    open: vi.fn(async (nome: string) => {
      if (!nomesDeCache.includes(nome)) nomesDeCache.push(nome);
      return {
        ...cache,
        put: (_chave: string, marca: Response) => marcas.set(nome, marca),
      };
    }),
    keys: vi.fn(() => Promise.resolve([...nomesDeCache])),
    delete: vi.fn(async (nome: string) => {
      const indice = nomesDeCache.indexOf(nome);
      if (indice < 0) return false;
      nomesDeCache.splice(indice, 1);
      marcas.delete(nome);
      return true;
    }),
    match: vi.fn<(pedido: unknown, opcoes: { cacheName: string }) => Promise<string | Response | undefined>>(
      (pedido, { cacheName }) => Promise.resolve(
        pedido === `${ESCOPO}.ativacao-cache` ? marcas.get(cacheName)?.clone() : undefined,
      ),
    ),
  };
  const rede = vi.fn(() => Promise.resolve('rede'));
  new Function('self', 'caches', 'fetch', 'Request', CODIGO_SW)(self, caches, rede, PedidoFalso);

  async function disparar(tipo: string, dados: Evento = {}) {
    let espera: unknown;
    const respondWith = vi.fn((resposta: unknown) => {
      espera = resposta;
    });
    ouvintes.get(tipo)?.({
      ...dados,
      respondWith,
      waitUntil: (promessa: unknown) => {
        espera = promessa;
      },
    });
    return { resposta: await espera, respondeu: respondWith.mock.calls.length > 0 };
  }

  return { self, cache, caches, rede, disparar };
}

const pedido = (url: string, extra: Evento = {}) => ({
  request: { url, method: 'GET', mode: 'cors', ...extra },
});

describe('service worker', () => {
  it('pré-carrega a lista do build sem assumir sozinho', async () => {
    const sw = carregarSw();
    await sw.disparar('install');

    expect(sw.caches.open).toHaveBeenCalledWith(CACHE_ATUAL);
    const pedidos = sw.cache.addAll.mock.calls[0]?.[0] ?? [];
    expect(pedidos.map((p) => p.url)).toEqual(['index.html', 'assets/a.js']);
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
  });

  it.each([false, true])('instalação que falha com cache preexistente igual a %s', async (jaExistia) => {
    const nomes = jaExistia ? [CACHE_ANTERIOR, CACHE_ATUAL] : [CACHE_ANTERIOR];
    const marcas = new Map(jaExistia ? [[CACHE_ATUAL, new Response('123')]] : []);
    const sw = carregarSw(nomes, 'v2', marcas);
    const erro = new Error('Arquivo indisponível');
    sw.cache.addAll.mockRejectedValueOnce(erro);

    await expect(sw.disparar('install')).rejects.toBe(erro);
    expect(sw.caches.delete.mock.calls).toEqual(jaExistia ? [] : [[CACHE_ATUAL]]);
    expect(nomes.includes(CACHE_ATUAL)).toBe(jaExistia);
    expect(marcas.has(CACHE_ATUAL)).toBe(jaExistia);
  });

  it('só assume quando a página manda', async () => {
    const sw = carregarSw();
    await sw.disparar('message', { data: null });
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
    await sw.disparar('message', { data: { tipo: 'ATIVAR' } });
    expect(sw.self.skipWaiting).toHaveBeenCalledOnce();
  });

  it('sem marcas mantém o último cache criado antes do atual', async () => {
    const cacheVelho = 'orc-pintura:/orcamentos/:v0';
    const cachePosterior = 'orc-pintura:/orcamentos/:v3';
    const sw = carregarSw([
      cacheVelho,
      'orc-pintura:/outra-copia/:v1',
      CACHE_ANTERIOR,
      'cache-de-outro-site',
      CACHE_ATUAL,
      cachePosterior,
    ]);
    await sw.disparar('activate');

    expect(sw.caches.delete.mock.calls).toEqual([[cacheVelho], [cachePosterior]]);
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });

  it.each([
    ['A → B (sem ativar) → C', false],
    ['A → B → A → C', true],
  ] as const)('mantém A na sequência %s', async (_sequencia, rollback) => {
    const nomes: string[] = [];
    const marcas = new Map<string, Response>();
    const terceira = 'orc-pintura:/orcamentos/:v3';
    const a = carregarSw(nomes, 'v1', marcas);
    const b = carregarSw(nomes, 'v2', marcas);
    const c = carregarSw(nomes, 'v3', marcas);
    vi.spyOn(Date, 'now').mockReturnValue(1000);

    await a.disparar('install');
    await a.disparar('activate');
    await b.disparar('install');
    if (rollback) {
      await b.disparar('activate');
      await a.disparar('install');
      await a.disparar('activate');
    }
    await c.disparar('install');
    await c.disparar('activate');

    expect(nomes).toEqual([CACHE_ANTERIOR, terceira]);
    expect(await marcas.get(CACHE_ANTERIOR)?.text()).toBe(rollback ? '1002' : '1000');
    expect(await marcas.get(terceira)?.text()).toBe(rollback ? '1003' : '1001');
  });

  it.each(['installing', 'waiting'] as const)('adia a limpeza se houver outro worker em %s', async (estado) => {
    const nomes = ['orc-pintura:/orcamentos/:v0', CACHE_ANTERIOR, CACHE_ATUAL, 'orc-pintura:/orcamentos/:v3'];
    const marcas = new Map<string, Response>();
    const sw = carregarSw(nomes, 'v2', marcas);
    sw.self.registration[estado] = {};
    await sw.disparar('activate');

    expect(sw.caches.delete).not.toHaveBeenCalled();
    expect(marcas.has(CACHE_ATUAL)).toBe(true);
    expect(sw.self.clients.claim).toHaveBeenCalledOnce();
  });

  it('nunca oferece a marca de ativação como arquivo do site', async () => {
    const sw = carregarSw();
    await sw.disparar('activate');
    sw.caches.match.mockClear();

    const marca = await sw.disparar('fetch', pedido(`${ESCOPO}.ativacao-cache?interna`));
    expect(marca.respondeu).toBe(false);
    expect(sw.cache.match).not.toHaveBeenCalled();
    expect(sw.caches.match).not.toHaveBeenCalled();
  });

  it('não toca em outra origem, em outro caminho nem em envios', async () => {
    const sw = carregarSw();
    for (const evento of [
      pedido('https://api.anthropic.com/v1/messages', { method: 'POST' }),
      pedido('https://nominatim.openstreetmap.org/search?q=x'),
      pedido('https://usuario.example/outro-site/a.js'),
      pedido(`${ESCOPO}assets/a.js`, { method: 'POST' }),
    ]) {
      expect((await sw.disparar('fetch', evento)).respondeu).toBe(false);
    }
    expect(sw.caches.open).not.toHaveBeenCalled();
  });

  it('abre a página pelo cache e busca na rede o que não foi guardado', async () => {
    const sw = carregarSw();
    const pagina = await sw.disparar('fetch', pedido(ESCOPO, { mode: 'navigate' }));
    expect(pagina.resposta).toBe('pagina');
    expect(sw.rede).not.toHaveBeenCalled();

    const outro = await sw.disparar('fetch', pedido(`${ESCOPO}nao-guardado.txt`));
    expect(outro.resposta).toBe('rede');
  });

  it.each(['pdf-antigo.js', 'sdk-antigo.js'])('carrega %s da versão anterior sem rede', async (arquivo) => {
    const sw = carregarSw([CACHE_ANTERIOR, CACHE_ATUAL, 'orc-pintura:/outra-copia/:v1']);
    const evento = pedido(`${ESCOPO}assets/${arquivo}`);
    sw.caches.match.mockResolvedValueOnce(arquivo);
    sw.rede.mockRejectedValue(new Error('Sem internet'));

    expect((await sw.disparar('fetch', evento)).resposta).toBe(arquivo);
    expect(sw.cache.match).toHaveBeenCalledWith(evento.request, expect.anything());
    expect(sw.caches.match).toHaveBeenCalledExactlyOnceWith(
      evento.request,
      expect.objectContaining({ cacheName: CACHE_ANTERIOR }),
    );
    expect(sw.rede).not.toHaveBeenCalled();
  });

  it('prefere um arquivo do cache atual ao mesmo caminho na versão anterior', async () => {
    const sw = carregarSw([CACHE_ANTERIOR, CACHE_ATUAL]);
    sw.cache.match.mockResolvedValueOnce('versão atual');

    expect((await sw.disparar('fetch', pedido(`${ESCOPO}assets/a.js`))).resposta).toBe('versão atual');
    expect(sw.caches.match).not.toHaveBeenCalled();
    expect(sw.rede).not.toHaveBeenCalled();
  });

  it.each([ESCOPO, `${ESCOPO}index.html`])(
    'vai direto à rede em %s se o index.html atual não estiver no cache',
    async (url) => {
      const sw = carregarSw([CACHE_ANTERIOR, CACHE_ATUAL]);
      sw.cache.match.mockResolvedValueOnce(undefined);
      sw.caches.match.mockResolvedValue('index anterior');

      expect((await sw.disparar('fetch', pedido(url, { mode: 'navigate' }))).resposta).toBe('rede');
      expect(sw.cache.match).toHaveBeenCalledWith('index.html', expect.anything());
      expect(sw.caches.match).not.toHaveBeenCalled();
    },
  );
});

// --- pwa.ts ----------------------------------------------------------------

const passarTurno = () => new Promise((resolver) => setTimeout(resolver, 0));

async function importarPwa(janela: EventTarget = new EventTarget()) {
  vi.resetModules();
  vi.stubGlobal('window', janela);
  return import('./pwa');
}

function navegadorComSw(controlado: boolean, comEspera: boolean) {
  const espera = Object.assign(new EventTarget(), { state: 'installed', postMessage: vi.fn() });
  const registro = Object.assign(new EventTarget(), {
    waiting: comEspera ? espera : null,
    installing: null as EventTarget | null,
    update: vi.fn(() => Promise.resolve()),
  });
  const trabalhadores = Object.assign(new EventTarget(), {
    controller: (controlado ? {} : null) as object | null,
    register: vi.fn(() => Promise.resolve(registro)),
  });
  const reload = vi.fn();
  vi.stubGlobal('navigator', { serviceWorker: trabalhadores });
  vi.stubGlobal('location', { reload });
  const documento = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    activeElement: null as { id: string; matches: (seletor: string) => boolean } | null,
  });
  vi.stubGlobal('document', documento);
  const mudarVisibilidade = (estado: 'visible' | 'hidden') => {
    documento.visibilityState = estado;
    documento.dispatchEvent(new Event('visibilitychange'));
  };
  return { espera, registro, trabalhadores, reload, documento, mudarVisibilidade };
}

/** Módulo novo já com o registro resolvido; `comum` é a mesma instância que o pwa consulta. */
async function abrir(controlado: boolean, comEspera: boolean, antes?: (janela: EventTarget) => void) {
  const janela = new EventTarget();
  const pwa = await importarPwa(janela);
  const comum = await import('./telas/comum');
  const navegador = navegadorComSw(controlado, comEspera);
  antes?.(janela);
  pwa.registrarPwa();
  await passarTurno();
  const trocarControlador = (novo: object = {}) => {
    navegador.trabalhadores.controller = novo;
    navegador.trabalhadores.dispatchEvent(new Event('controllerchange'));
  };
  const trocarTela = () => {
    pwa.abrirTela();
    pwa.atualizarSePuder();
  };
  /** A versão nova acaba de instalar com a página aberta. */
  const instalar = () => {
    const novo = Object.assign(new EventTarget(), { state: 'installing', postMessage: vi.fn() });
    navegador.registro.installing = novo;
    navegador.registro.dispatchEvent(new Event('updatefound'));
    novo.state = 'installed';
    navegador.registro.installing = null;
    navegador.registro.waiting = novo;
    novo.dispatchEvent(new Event('statechange'));
    return novo;
  };
  const tocar = (tipo = 'pointerdown') => janela.dispatchEvent(new Event(tipo));
  return { ...navegador, ...comum, ...pwa, janela, trocarControlador, trocarTela, instalar, tocar };
}

const ATIVAR = { tipo: 'ATIVAR' };

describe('registrarPwa', () => {
  it('ativa e recarrega sozinho a versão que já esperava ao abrir', async () => {
    const app = await abrir(true, true);

    expect(app.trabalhadores.register).toHaveBeenCalledWith('./sw.js');
    expect(app.espera.postMessage).toHaveBeenCalledExactlyOnceWith(ATIVAR);
    expect(app.reload).not.toHaveBeenCalled();
    app.trocarControlador();
    expect(app.reload).toHaveBeenCalledOnce();
  });

  it('aplica a versão que fica pronta com a página aberta e intocada', async () => {
    const app = await abrir(true, false);
    const novo = app.instalar();

    expect(novo.postMessage).toHaveBeenCalledExactlyOnceWith(ATIVAR);
    app.trocarControlador(novo);
    expect(app.reload).toHaveBeenCalledOnce();
  });

  it.each(['pointerdown', 'keydown', 'input', 'click'])(
    'com a tela tocada (%s) espera e aplica ao trocar de tela',
    async (tipo) => {
      const app = await abrir(true, false);
      app.tocar(tipo);
      const novo = app.instalar();
      expect(novo.postMessage).not.toHaveBeenCalled();

      app.trocarTela();
      expect(novo.postMessage).toHaveBeenCalledExactlyOnceWith(ATIVAR);
      app.trocarControlador(novo);
      expect(app.reload).toHaveBeenCalledOnce();
    },
  );

  it('conta o toque feito antes do registro', async () => {
    const app = await abrir(true, true, (janela) => janela.dispatchEvent(new Event('input')));
    expect(app.espera.postMessage).not.toHaveBeenCalled();
  });

  it('pedido à IA e rascunho sem gravar seguram, mesmo ao trocar de tela', async () => {
    const app = await abrir(true, false);
    app.marcarPedidoIa(true);
    const novo = app.instalar();
    app.trocarTela();
    app.marcarPedidoIa(false);
    app.marcarSemRascunho(true);
    app.trocarTela();
    expect(novo.postMessage).not.toHaveBeenCalled();

    app.marcarSemRascunho(false);
    // Deixar de haver o que perder não é um momento: só a próxima troca de tela.
    expect(novo.postMessage).not.toHaveBeenCalled();
    app.trocarTela();
    expect(novo.postMessage).toHaveBeenCalledExactlyOnceWith(ATIVAR);
  });

  it.each(['marcarPedidoIa', 'marcarSemRascunho'] as const)(
    'não recarrega se %s mudou entre mandar ativar e a troca',
    async (marcar) => {
      const app = await abrir(true, true);
      app[marcar](true);
      app.trocarControlador();
      expect(app.reload).not.toHaveBeenCalled();

      app[marcar](false);
      app.trocarTela();
      expect(app.reload).toHaveBeenCalledOnce();
    },
  );

  it.each(['pointerdown', 'keydown', 'input', 'click'])(
    'espera o próximo momento seguro se ocorreu %s depois de mandar ativar',
    async (tipo) => {
      const app = await abrir(true, true);
      expect(app.espera.postMessage).toHaveBeenCalledExactlyOnceWith(ATIVAR);
      app.tocar(tipo);
      app.trocarControlador(app.espera);
      expect(app.reload).not.toHaveBeenCalled();

      app.trocarTela();
      expect(app.reload).toHaveBeenCalledOnce();
      expect(app.espera.postMessage).toHaveBeenCalledOnce();
    },
  );

  it('ativada em outra aba, recarrega já se intocada', async () => {
    const app = await abrir(true, false);
    app.trocarControlador();
    expect(app.reload).toHaveBeenCalledOnce();
  });

  it('ativada em outra aba, a tela tocada espera a troca', async () => {
    const app = await abrir(true, true, (janela) => janela.dispatchEvent(new Event('keydown')));
    app.espera.state = 'activated';
    app.trocarControlador();
    expect(app.reload).not.toHaveBeenCalled();

    app.trocarTela();
    expect(app.reload).toHaveBeenCalledOnce();
    expect(app.espera.postMessage).not.toHaveBeenCalled();
  });

  it('recarrega uma vez só', async () => {
    const app = await abrir(true, true);
    app.trocarControlador();
    app.trocarControlador();
    app.espera.state = 'activated';
    app.trocarTela();
    app.trocarTela();
    expect(app.reload).toHaveBeenCalledOnce();
  });

  it('a primeira instalação não recarrega', async () => {
    const app = await abrir(false, false);
    app.trocarControlador();
    app.trocarTela();
    expect(app.reload).not.toHaveBeenCalled();
  });

  it('nem com o controllerchange em dobro ou o "installed" depois do claim', async () => {
    const primeiro = Object.assign(new EventTarget(), {
      state: 'installing',
      postMessage: vi.fn(),
    });
    const { registrarPwa, abrirTela, atualizarSePuder } = await importarPwa();
    const navegador = navegadorComSw(false, false);
    navegador.registro.installing = primeiro;
    registrarPwa();
    await passarTurno();

    // O `claim` já deu o controlador quando o "installed" é tratado.
    navegador.trabalhadores.controller = primeiro;
    primeiro.state = 'installed';
    primeiro.dispatchEvent(new Event('statechange'));
    navegador.trabalhadores.dispatchEvent(new Event('controllerchange'));
    navegador.trabalhadores.dispatchEvent(new Event('controllerchange'));
    abrirTela();
    atualizarSePuder();
    expect(primeiro.postMessage).not.toHaveBeenCalled();
    expect(navegador.reload).not.toHaveBeenCalled();

    // Outro assume o lugar (ativado em outra aba): aí sim é versão nova.
    navegador.trabalhadores.controller = {};
    navegador.trabalhadores.dispatchEvent(new Event('controllerchange'));
    expect(navegador.reload).toHaveBeenCalledOnce();
  });
});

describe('retorno do segundo plano', () => {
  function voltar(app: Awaited<ReturnType<typeof abrir>>, minutos: number) {
    const relogio = vi.spyOn(Date, 'now').mockReturnValue(0);
    app.mudarVisibilidade('hidden');
    relogio.mockReturnValue(minutos * 60 * 1000);
    app.mudarVisibilidade('visible');
    relogio.mockRestore();
  }

  it.each([29, 30])('após %i minutos libera a tela tocada só a partir de 30', async (minutos) => {
    const app = await abrir(true, false);
    app.declararTelaSeguraAoVoltar(true);
    app.tocar();
    const novo = app.instalar();

    voltar(app, minutos);
    if (minutos === 29) expect(novo.postMessage).not.toHaveBeenCalled();
    else expect(novo.postMessage).toHaveBeenCalledExactlyOnceWith(ATIVAR);
    await passarTurno();
    expect(app.registro.update).toHaveBeenCalledOnce();
  });

  it('espera a troca de tela se a tela tocada não se declarou segura', async () => {
    const app = await abrir(true, false);
    app.tocar();
    const novo = app.instalar();
    voltar(app, 30);
    expect(novo.postMessage).not.toHaveBeenCalled();

    app.trocarTela();
    expect(novo.postMessage).toHaveBeenCalledExactlyOnceWith(ATIVAR);
  });

  it('a conversa que abriu uma pergunta retira a permissão até fechá-la', async () => {
    const app = await abrir(true, false);
    app.declararTelaSeguraAoVoltar(true);
    app.tocar();
    app.declararTelaSeguraAoVoltar(false);
    const novo = app.instalar();
    voltar(app, 30);
    expect(novo.postMessage).not.toHaveBeenCalled();

    app.declararTelaSeguraAoVoltar(true);
    voltar(app, 30);
    expect(novo.postMessage).toHaveBeenCalledExactlyOnceWith(ATIVAR);
  });

  it.each(['campo-cep', 'campo-conversa'])('respeita o foco em %s', async (id) => {
    const app = await abrir(true, false);
    app.declararTelaSeguraAoVoltar(true);
    app.tocar();
    app.documento.activeElement = { id, matches: () => true };
    const novo = app.instalar();

    voltar(app, 30);
    if (id === 'campo-cep') expect(novo.postMessage).not.toHaveBeenCalled();
    else expect(novo.postMessage).toHaveBeenCalledExactlyOnceWith(ATIVAR);
  });

  it.each(['marcarPedidoIa', 'marcarSemRascunho', 'texto', 'chave', 'cotacao'] as const)(
    'após 30 minutos mantém a tela tocada se houver %s',
    async (pendencia) => {
      const app = await abrir(true, false);
      app.declararTelaSeguraAoVoltar(true);
      const marcar = (ativa: boolean) => {
        if (pendencia === 'marcarPedidoIa' || pendencia === 'marcarSemRascunho') app[pendencia](ativa);
        else app.marcarPendenciaDeAtualizacao(pendencia, ativa);
      };
      app.tocar();
      marcar(true);
      app.trocarControlador();

      voltar(app, 29);
      expect(app.reload).not.toHaveBeenCalled();
      voltar(app, 30);
      expect(app.reload).not.toHaveBeenCalled();
      marcar(false);
      app.atualizarSePuder();
      expect(app.reload).not.toHaveBeenCalled();

      voltar(app, 30);
      expect(app.reload).toHaveBeenCalledOnce();
    },
  );

  it('relê o worker em espera ao voltar, mesmo sem outro updatefound', async () => {
    const app = await abrir(true, false);
    app.registro.waiting = app.espera;

    voltar(app, 1);
    expect(app.espera.postMessage).toHaveBeenCalledExactlyOnceWith(ATIVAR);
  });

  it('tenta de novo na troca de tela se o pedido falhou e a versão segue em espera', async () => {
    const app = await abrir(true, false);
    app.espera.postMessage.mockImplementationOnce(() => { throw new Error('Falha no envio'); });
    app.registro.waiting = app.espera;
    voltar(app, 1);
    expect(app.espera.postMessage).toHaveBeenCalledOnce();

    app.trocarTela();
    expect(app.espera.postMessage.mock.calls).toEqual([[ATIVAR], [ATIVAR]]);
  });
});

describe('instalação', () => {
  it('oferece instalar quando o navegador permite, uma única vez', async () => {
    const janela = new EventTarget();
    const { observarInstalacao } = await importarPwa(janela);
    const avisar = vi.fn<(instalar: (() => Promise<void>) | null) => void>();
    const cancelar = observarInstalacao(avisar);
    expect(avisar).toHaveBeenLastCalledWith(null);

    const prompt = vi.fn(() => Promise.resolve());
    const evento = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
    janela.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);

    await avisar.mock.lastCall?.[0]?.();
    expect(prompt).toHaveBeenCalledOnce();
    expect(avisar).toHaveBeenLastCalledWith(null);
    cancelar();
  });

  it.each([
    ['iPhone no Safari', 'iPhone', 5, false, true],
    ['iPhone já instalado', 'iPhone', 5, true, false],
    ['iPad que se apresenta como Mac', 'Macintosh', 5, false, true],
    ['computador Mac', 'Macintosh', 0, false, false],
    ['Android', 'Android', 5, false, false],
  ])('%s', async (_caso, userAgent, maxTouchPoints, standalone, esperado) => {
    const janela = Object.assign(new EventTarget(), {
      matchMedia: () => ({ matches: false }),
    });
    const { ehIosNaoInstalado } = await importarPwa(janela);
    vi.stubGlobal('navigator', { userAgent, maxTouchPoints, standalone });
    expect(ehIosNaoInstalado()).toBe(esperado);
  });
});
