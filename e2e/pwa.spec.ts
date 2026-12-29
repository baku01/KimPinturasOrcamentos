// PWA: manifesto, uso sem internet, conteúdo do cache e atualização de versão.
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import {
  ORIGEM,
  PRIMEIRA_PERGUNTA_DA_OBRA,
  TITULO_CONVERSA,
  abrirHistorico,
  adicionarComodo,
  adicionarServico,
  aguardarControle,
  artefato,
  baixarPdf,
  barra,
  botao,
  caixaDeDetalhes,
  campo,
  expect,
  fluxoOpenAI,
  guardarChave,
  historico,
  irParaTela,
  menu,
  novoOrcamento,
  rotaDaConversa,
  salvar,
  secao,
  test,
  titulo,
  usarCidade,
  preencherOpcional,
} from './apoio';
import type { Resposta } from './apoio';
import {
  BASE, MEDIDO, comPerfil, conversar, escolherElementos, mudar, opcao, perguntaAtiva, resultado, total,
} from './conversa';
import { textoDoPdf } from './pdf';
import { iniciarServidor } from './servidor';
import type { Servidor } from './servidor';

test.use({ serviceWorkers: 'allow' });

const nomesDosCaches = (page: Page) => page.evaluate(() => caches.keys());

const enderecosNoCache = (page: Page) =>
  page.evaluate(async () => {
    const todos: string[] = [];
    for (const nome of await caches.keys()) {
      todos.push(...(await (await caches.open(nome)).keys()).map((p) => p.url));
    }
    return todos;
  });

// Motivo dos testes pulados no WebKit que consultam API com o service worker no controle.
const SEM_SIMULACAO =
  'no WebKit, com o service worker no controle, o pedido pode escapar das simulações ' +
  'e, sem host-resolver-rules, chegar à API de verdade';

// --- versão nova ------------------------------------------------------------------------

const CACHE_NOVO = 'orc-pintura:/subcaminho/:versao-de-teste';
const PERGUNTA_IMOVEL = 'Qual o tipo de imóvel?';
const primeiraPergunta = (page: Page) => perguntaAtiva(page).getByRole('heading', {
  name: PRIMEIRA_PERGUNTA_DA_OBRA,
  exact: true,
});
const respostaDeImovel = (page: Page) => page.getByRole('listitem').filter({
  has: botao(page, `Mudar: ${PERGUNTA_IMOVEL}`),
});
const conversaAtualNoHistorico = (page: Page) =>
  historico(page).getByRole('link').and(page.locator('a[aria-current="true"]'));
const CONTEXTO_TROCADO = Symbol('contexto trocado durante a recarga');

async function tentarDuranteRecarga<T>(
  consultar: () => Promise<T>,
): Promise<T | typeof CONTEXTO_TROCADO> {
  try {
    return await consultar();
  } catch (erro) {
    if (
      erro instanceof Error &&
      erro.message.split('\n', 1)[0] ===
        'page.evaluate: Execution context was destroyed, most likely because of a navigation'
    ) {
      return CONTEXTO_TROCADO;
    }
    throw erro;
  }
}

/** Repete só a consulta interrompida pela recarga. Uma leitura válida já é conclusiva. */
async function verificarAposRecarga<T>(consultar: () => Promise<T>, verificar?: (valor: T) => void) {
  await expect
    .poll(async () => {
      const valor = await tentarDuranteRecarga(consultar);
      if (valor === CONTEXTO_TROCADO) return false;
      verificar?.(valor);
      return true;
    })
    .toBe(true);
}

async function conferirCachesDaAtualizacao(page: Page, anteriores: string[]) {
  await expect
    .poll(() => tentarDuranteRecarga(async () => (await nomesDosCaches(page)).sort()))
    .toEqual([...anteriores, CACHE_NOVO].sort());
}

/**
 * Antes de qualquer script do app: conta as cargas da página e anota se a faixa antiga
 * apareceu em algum momento, mesmo que por um instante. As caixas de diálogo também.
 */
async function vigiarAtualizacao(page: Page) {
  const dialogos: string[] = [];
  page.on('dialog', (dialogo) => {
    dialogos.push(dialogo.message());
    void dialogo.dismiss();
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('cargas', String(Number(sessionStorage.getItem('cargas')) + 1));
    new MutationObserver(() => {
      const texto = document.documentElement.textContent ?? '';
      if (/Atualizar agora|Há uma versão nova/.test(texto)) sessionStorage.setItem('faixa', 'sim');
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  return {
    cargas: () => page.evaluate(() => Number(sessionStorage.getItem('cargas'))),
    async semAvisoNemPergunta(totalDeCargas?: number, mensagem?: string) {
      await verificarAposRecarga(
        () =>
          page.evaluate(() => ({
            faixa: sessionStorage.getItem('faixa'),
            cargas: Number(sessionStorage.getItem('cargas')),
          })),
        ({ faixa, cargas }) => {
          expect(faixa, 'faixa de versão').toBeNull();
          if (totalDeCargas !== undefined) expect(cargas, mensagem).toBe(totalDeCargas);
        },
      );
      expect(dialogos).toEqual([]);
    },
  };
}

type Marcada = Window & { __mesmaPagina?: boolean };

/** A marca em `window` some se a página recarregar. */
const marcar = (page: Page) =>
  page.evaluate(() => {
    (window as Marcada).__mesmaPagina = true;
  });
const marcada = (page: Page) =>
  page.evaluate(() => (window as Marcada).__mesmaPagina === true);

/**
 * Exercita a notificação repetida do mesmo controlador depois da recarga.
 * O aviso é local e não precisa de uma nova consulta ao service worker.
 */
async function repetirAvisoDoControlador(page: Page) {
  await page.waitForLoadState('load');
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await marcar(page);
  await page.evaluate(async () => {
    const quadro = () => new Promise<void>((pronto) => requestAnimationFrame(() => pronto()));
    await quadro();
    navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));
    // Deixa a navegação pedida pelo evento (se houver) chegar ao navegador.
    await quadro();
    await quadro();
  });
  expect(await marcada(page), 'o aviso repetido manteve a mesma página').toBe(true);
}

/** Observa a entrega do controllerchange à página, inclusive quando ela fica aberta. */
async function vigiarTrocaDeControlador(page: Page) {
  await page.evaluate(() => {
    const anterior = navigator.serviceWorker.controller;
    sessionStorage.removeItem('controlador-trocou');
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (navigator.serviceWorker.controller !== anterior) {
        sessionStorage.setItem('controlador-trocou', 'sim');
      }
    });
  });
  return () => page.evaluate(() => sessionStorage.getItem('controlador-trocou') === 'sim');
}

/** Conta as mensagens reais do app e permite interferir na entrega para reproduzir corridas. */
async function vigiarPedidosDeAtivacao(page: Page, modo?: 'adiar' | 'descartar-primeiro') {
  await page.addInitScript((entrega) => {
    const enviar = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (this: ServiceWorker, ...argumentos: unknown[]) {
      const despachar = () => Reflect.apply(enviar, this, argumentos);
      if ((argumentos[0] as { tipo?: string } | null)?.tipo !== 'ATIVAR') {
        despachar();
        return;
      }
      const total = Number(sessionStorage.getItem('pedidos-de-ativacao')) + 1;
      sessionStorage.setItem('pedidos-de-ativacao', String(total));
      if (entrega === 'descartar-primeiro' && total === 1) return;
      if (entrega === 'adiar') window.addEventListener('teste:ativar', despachar, { once: true });
      else despachar();
    };
  }, modo);
  return () => page.evaluate(() => Number(sessionStorage.getItem('pedidos-de-ativacao')));
}

const AUSENCIA_PROLONGADA = 45 * 60_000;

async function controlarVisibilidade(page: Page) {
  await page.addInitScript(() => {
    let estado: DocumentVisibilityState = 'visible';
    Object.defineProperties(document, {
      visibilityState: { get: () => estado },
      hidden: { get: () => estado === 'hidden' },
    });
    document.addEventListener('teste:visibilidade', (evento) => {
      estado = (evento as CustomEvent<DocumentVisibilityState>).detail;
      document.dispatchEvent(new Event('visibilitychange'));
    });
  });
  return (estado: DocumentVisibilityState) =>
    page.evaluate((detail) => {
      document.dispatchEvent(new CustomEvent('teste:visibilidade', { detail }));
    }, estado);
}

async function simularRetornoAoApp(page: Page) {
  const visibilidade = await controlarVisibilidade(page);
  let agora = Date.UTC(2026, 0, 1);
  await page.clock.setFixedTime(agora);
  return async (tempo: number, enquantoOculta?: () => void | Promise<void>) => {
    await visibilidade('hidden');
    await enquantoOculta?.();
    agora += tempo;
    await page.clock.setFixedTime(agora);
    await verificarAposRecarga(() => visibilidade('visible'));
  };
}

/** Vai ao servidor atrás do sw.js, como o app faz ao voltar do segundo plano. */
const procurarDeNovo = (page: Page) =>
  page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())?.update();
  });

const haVersaoEsperando = (page: Page) =>
  page.evaluate(async () =>
    Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
  );

async function verificarVersaoEmEspera(page: Page) {
  await verificarAposRecarga(() => procurarDeNovo(page));
  await verificarAposRecarga(() => haVersaoEsperando(page), (espera) => expect(espera).toBe(true));
}

/** Publica e espera a versão nova terminar de instalar e ficar parada. */
async function publicarEEsperar(page: Page, servidor: Servidor): Promise<void> {
  servidor.publicarVersao('versao-de-teste');
  await procurarDeNovo(page);
  await expect.poll(() => haVersaoEsperando(page)).toBe(true);
}

/** Largura e altura escritas no cabeçalho de um PNG. */
const tamanhoPng = (png: Buffer) => `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;

interface Manifesto {
  name: string;
  short_name: string;
  lang: string;
  display: string;
  start_url: string;
  scope: string;
  icons: { src: string; sizes: string; type: string; purpose: string }[];
}

test('manifesto válido, com ícones do tamanho declarado', async ({ page, baseURL }) => {
  await page.goto('./');
  const endereco = await page
    .locator('link[rel="manifest"]')
    .evaluate((e) => (e as HTMLLinkElement).href);
  expect(endereco).toBe(`${baseURL}manifest.webmanifest`);
  const manifesto = (await (await page.request.get(endereco)).json()) as Manifesto;
  expect(manifesto.name).toBe('Orçamentos de pintura');
  expect(manifesto.short_name).toBe('Orçamentos');
  expect(manifesto.lang).toBe('pt-BR');
  expect(manifesto.display).toBe('standalone');
  expect(new URL(manifesto.start_url, endereco).href).toBe(baseURL);
  expect(new URL(manifesto.scope, endereco).href).toBe(baseURL);
  expect(manifesto.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual([
    '192x192 any',
    '512x512 any',
    '512x512 maskable',
  ]);
  for (const icone of manifesto.icons) {
    const resposta = await page.request.get(new URL(icone.src, endereco).href);
    expect(resposta.ok()).toBe(true);
    expect(tamanhoPng(await resposta.body())).toBe(icone.sizes);
  }
  const apple = await page
    .locator('link[rel="apple-touch-icon"]')
    .evaluate((e) => (e as HTMLLinkElement).href);
  expect(tamanhoPng(await (await page.request.get(apple)).body())).toBe('180x180');
  // Manifesto, ícones e favicon resolvidos sob o subcaminho, não na raiz do domínio.
  const favicon = await page
    .locator('link[rel="icon"]')
    .evaluate((e) => (e as HTMLLinkElement).href);
  for (const url of [
    endereco,
    apple,
    favicon,
    ...manifesto.icons.map((i) => new URL(i.src, endereco).href),
  ]) {
    expect(url.startsWith(baseURL ?? 'sem baseURL'), url).toBe(true);
  }
});

test('o navegador não acusa erro no manifesto', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Page.getAppManifest é do protocolo CDP, só do Chromium');
  await page.goto('./');
  const sessao = await context.newCDPSession(page);
  expect((await sessao.send('Page.getAppManifest')).errors).toEqual([]);
});

test('oferece instalar quando o navegador permite', async ({ page }) => {
  await page.goto('./');
  await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
  // Simula o evento do navegador, que não dispara no teste.
  await page.evaluate(() => {
    const evento = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => {
        (window as unknown as { __instalou?: boolean }).__instalou = true;
        return Promise.resolve();
      },
    });
    window.dispatchEvent(evento);
  });
  await botao(page, 'Instalar aplicativo').click();
  expect(await page.evaluate(() => (window as unknown as { __instalou?: boolean }).__instalou)).toBe(
    true,
  );
  await expect(botao(page, 'Instalar aplicativo')).toHaveCount(0);
});

test.describe('com servidor próprio', () => {
  let servidor: Servidor;

  test.beforeEach(async () => {
    servidor = await iniciarServidor();
  });
  test.afterEach(async () => {
    await servidor.fechar();
  });

  test('abre, cria, salva e gera PDF sem internet', async ({ page, context, rede }, info) => {
    await page.goto(servidor.url);
    await aguardarControle(page);
    // Desliga de verdade o servidor, além de avisar o navegador.
    await servidor.fechar();
    await context.setOffline(true);
    await page.reload();
    await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
    await expect(page.getByText('Sem internet. Você pode criar')).toBeVisible();

    await novoOrcamento(page, servidor.url);
    const regiao = secao(page, 'Região da obra');
    await expect(botao(regiao, 'Usar minha localização')).toBeDisabled();
    await expect(botao(regiao, 'Buscar CEP')).toBeDisabled();
    await usarCidade(page);
    await expect(botao(secao(page, 'Lojas próximas'), 'Buscar lojas')).toBeDisabled();
    await adicionarComodo(page);
    await adicionarServico(page);
    await expect(barra(page)).toContainText('R$ 584,48');
    await salvar(page);
    const pdf = await baixarPdf(page, artefato(info, 'orcamento-sem-internet.pdf'));
    expect(textoDoPdf(pdf.bytes)).toContain('R$584,48');

    await menu(page, 'Privacidade e fontes');
    await page.reload();
    await expect(titulo(page, 'Privacidade e fontes')).toBeVisible();

    await page.goto(`${servidor.url}#/config`);
    await page.reload();
    await expect(titulo(page, 'Configurações')).toBeVisible();
    expect(rede.pedidos).toEqual([]);
  });

  test('o cache instalado tem só arquivos do site', async ({ page }) => {
    await page.goto(servidor.url);
    await aguardarControle(page);
    const guardados = await enderecosNoCache(page);
    expect(guardados).toContain(`${servidor.url}index.html`);
    expect(guardados.filter((u) => !u.startsWith(servidor.url))).toEqual([]);
    const nomes = await nomesDosCaches(page);
    expect(nomes).toHaveLength(1);
    expect(nomes[0]).toMatch(/^orc-pintura:\/subcaminho\/:[0-9a-f]{12}$/);
  });

  test('resposta de API não entra no cache', async ({ page, rede, browserName }) => {
    test.skip(browserName === 'webkit', SEM_SIMULACAO);
    await page.goto(servidor.url);
    await aguardarControle(page);
    await novoOrcamento(page, servidor.url);
    const regiao = secao(page, 'Região da obra');
    await campo(regiao, 'CEP').fill('00000000');
    await botao(regiao, 'Buscar CEP').click();
    await expect(regiao).toContainText('Região: Cidade de Teste - SP.');
    await usarCidade(page);
    const lojas = secao(page, 'Lojas próximas');
    await botao(lojas, 'Buscar lojas').click();
    await expect(lojas).toContainText('Lojas encontradas: 3.');
    // Prova de que houve consulta a API com o service worker no controle.
    expect(new Set(rede.pedidos.map((p) => p.origem)).size).toBeGreaterThanOrEqual(3);

    const guardados = await enderecosNoCache(page);
    expect(guardados.filter((u) => !u.startsWith(servidor.url))).toEqual([]);
  });

  test('versão nova espera a tela tocada e entra sozinha na troca de tela', async ({ page }) => {
    const visto = await vigiarAtualizacao(page);
    await page.goto(servidor.url);
    await aguardarControle(page);
    const cachesAnteriores = await nomesDosCaches(page);
    await novoOrcamento(page, servidor.url);
    await page.locator('summary').filter({ hasText: 'Dados do cliente (opcional)' }).click();
    await campo(page, 'Nome do cliente').click();
    await page.keyboard.type('Cliente do Rascunho');
    await marcar(page);

    await publicarEEsperar(page, servidor);
    await procurarDeNovo(page);
    expect(await marcada(page), 'recarregou com a tela tocada').toBe(true);
    expect(await haVersaoEsperando(page)).toBe(true);
    await expect(campo(page, 'Nome do cliente')).toHaveValue('Cliente do Rascunho');
    // Nem a primeira instalação recarregou.
    expect(await visto.cargas()).toBe(1);

    // O toque no menu não conta contra a tela nova.
    await Promise.all([page.waitForEvent('load'), menu(page, 'Orçamentos')]);
    await expect(page).toHaveURL(`${servidor.url}#/orcamentos`);
    await expect(titulo(page, 'Orçamentos')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'Cliente do Rascunho', exact: true }),
    ).toBeVisible();
    await conferirCachesDaAtualizacao(page, cachesAnteriores);
    await verificarAposRecarga(
      () => marcada(page),
      (marca) => expect(marca).toBe(false),
    );
    await repetirAvisoDoControlador(page);
    await visto.semAvisoNemPergunta(2, 'um recarregamento só');
  });

  for (const destino of ['Nova conversa', 'Histórico'] as const) {
    test(`versão em espera entra depois de trocar de conversa por ${destino}`, async ({ page }) => {
      const visto = await vigiarAtualizacao(page);
      const voltarDepoisDe = await simularRetornoAoApp(page);
      await comPerfil(page);
      const enderecoNova = `${servidor.url}#/nova`;
      await page.goto(`${servidor.url}#/`);
      await aguardarControle(page);
      const cachesAnteriores = await nomesDosCaches(page);

      // Duas conversas no mesmo dia podem ter o mesmo nome. Identifica a primeira pela rota.
      await expect(primeiraPergunta(page)).toBeVisible();
      await escolherElementos(page, 'Paredes de dentro');
      await opcao(perguntaAtiva(page), 'Apartamento').click();
      await expect(respostaDeImovel(page)).toContainText('Apartamento');
      await abrirHistorico(page);
      const atual = conversaAtualNoHistorico(page);
      const href = await rotaDaConversa(atual);
      await expect(page).toHaveURL(new URL(href, servidor.url).href);
      const primeira = historico(page).getByRole('link').and(
        page.locator(`a[href=${JSON.stringify(href)}]`),
      );

      await menu(page, 'Nova conversa');
      await expect(page).toHaveURL(enderecoNova);
      await expect(primeiraPergunta(page)).toBeVisible();
      await expect(respostaDeImovel(page)).toHaveCount(0);
      await escolherElementos(page, 'Paredes de dentro');
      await opcao(perguntaAtiva(page), 'Casa').click();
      await expect(respostaDeImovel(page)).toContainText('Casa');
      const trocou = await vigiarTrocaDeControlador(page);
      await marcar(page);

      await publicarEEsperar(page, servidor);
      await voltarDepoisDe(AUSENCIA_PROLONGADA);
      await verificarVersaoEmEspera(page);
      expect(await trocou()).toBe(false);
      expect(await marcada(page)).toBe(true);
      await expect(respostaDeImovel(page)).toContainText('Casa');
      await visto.semAvisoNemPergunta(1, 'a conversa tocada continua aberta');

      await abrirHistorico(page);
      await expect(primeira).toBeVisible();
      await expect(primeira).not.toHaveAttribute('aria-current', 'true');
      const outroHref = await rotaDaConversa(atual);
      const enderecoAtual = new URL(outroHref, servidor.url).href;
      expect(outroHref).not.toBe(href);
      await expect(page).toHaveURL(enderecoAtual);

      // O item atual só fecha a gaveta. A versão continua esperando uma troca real.
      await atual.click();
      await expect(page).toHaveURL(enderecoAtual);
      await verificarVersaoEmEspera(page);
      await visto.semAvisoNemPergunta(1);

      if (destino === 'Nova conversa') {
        await menu(page, 'Nova conversa');
      } else {
        await abrirHistorico(page);
        await primeira.click();
      }

      await expect.poll(() => tentarDuranteRecarga(visto.cargas)).toBe(2);
      const enderecoDestino = destino === 'Nova conversa'
        ? enderecoNova
        : new URL(href, servidor.url).href;
      await expect(page).toHaveURL(enderecoDestino);
      await conferirCachesDaAtualizacao(page, cachesAnteriores);
      expect(await marcada(page)).toBe(false);
      await verificarAposRecarga(() => haVersaoEsperando(page), (espera) => expect(espera).toBe(false));
      if (destino === 'Nova conversa') {
        await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
        await expect(primeiraPergunta(page)).toBeVisible();
        await expect(respostaDeImovel(page)).toHaveCount(0);
        await expect(page.locator('header.topo').getByRole('img', { name: 'Kim Pinturas' })).toBeVisible();
      } else {
        await expect(respostaDeImovel(page)).toContainText('Apartamento');
        await expect(respostaDeImovel(page)).not.toContainText('Casa');
        await abrirHistorico(page);
        await expect(primeira).toHaveAttribute('aria-current', 'true');
      }
      await repetirAvisoDoControlador(page);
      await visto.semAvisoNemPergunta(2, 'a troca de conversa recarrega uma vez');
    });
  }

  test('versão nova que já esperava entra sozinha ao abrir, sem toque', async ({ page }) => {
    const visto = await vigiarAtualizacao(page);
    await page.goto(servidor.url);
    await aguardarControle(page);
    const cachesAnteriores = await nomesDosCaches(page);
    await page.keyboard.press('Shift'); // com a tela tocada, a versão publicada fica esperando
    await publicarEEsperar(page, servidor);
    expect(await visto.cargas()).toBe(1);

    // Segunda carga, a pedida aqui; a terceira é o app sozinho, e pode vir antes do `load`.
    await page.reload({ waitUntil: 'commit' });
    await expect.poll(() => tentarDuranteRecarga(visto.cargas)).toBe(3);
    await conferirCachesDaAtualizacao(page, cachesAnteriores);
    await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
    await verificarAposRecarga(
      () => haVersaoEsperando(page),
      (esperando) => expect(esperando).toBe(false),
    );
    await repetirAvisoDoControlador(page);
    await visto.semAvisoNemPergunta(3, 'sem laço');
  });

  test('com pedido à IA em andamento a versão nova não recarrega nem pergunta', async ({
    page,
    rede,
    browserName,
  }) => {
    test.skip(browserName === 'webkit', SEM_SIMULACAO);
    // O provedor simulado nunca responde.
    rede.simular(ORIGEM.anthropic, () => new Promise<Resposta>(() => {}));
    const visto = await vigiarAtualizacao(page);
    await comPerfil(page);
    await page.goto(servidor.url);
    await aguardarControle(page);
    const cachesAnteriores = await nomesDosCaches(page);
    await guardarChave(page, 'anthropic', false, servidor.url);
    await irParaTela(page, `${servidor.url}#/`, TITULO_CONVERSA);
    // Aqui o pedido e o toque seguram a troca juntos; o pedido sozinho fica no teste unitário.
    await campo(page, 'Conte a obra do seu jeito').fill('Quero pintar um portão');
    await botao(page, 'Enviar').click();
    await expect
      .poll(() => rede.pedidos.filter((p) => p.origem === ORIGEM.anthropic).length)
      .toBe(1);
    await marcar(page);

    await publicarEEsperar(page, servidor);
    await procurarDeNovo(page);
    expect(await marcada(page), 'recarregou com pedido em andamento').toBe(true);
    expect(await haVersaoEsperando(page)).toBe(true);
    await visto.semAvisoNemPergunta();

    // Parado o pedido, a próxima troca de tela aplica a versão.
    await botao(page, 'Parar').click();
    await Promise.all([page.waitForEvent('load'), menu(page, 'Orçamentos')]);
    await conferirCachesDaAtualizacao(page, cachesAnteriores);
    await visto.semAvisoNemPergunta();
  });

  test('digitar depois de ATIVAR segura a recarga até a próxima troca de tela', async ({ page }) => {
    const visto = await vigiarAtualizacao(page);
    const pedidosDeAtivacao = await vigiarPedidosDeAtivacao(page, 'adiar');
    await guardarChave(page, 'anthropic', false, servidor.url);
    await page.goto(`${servidor.url}#/`);
    await aguardarControle(page);
    const texto = campo(page, 'Conte a obra do seu jeito');
    await expect(texto).toBeVisible();
    await visto.semAvisoNemPergunta(1, 'primeira instalação');
    const trocou = await vigiarTrocaDeControlador(page);

    servidor.publicarVersao('versao-de-teste');
    await procurarDeNovo(page);
    await expect.poll(pedidosDeAtivacao).toBe(1);
    expect(await haVersaoEsperando(page)).toBe(true);
    expect(await trocou()).toBe(false);

    await texto.pressSequentially('Pintar a sala');
    await expect(texto).toHaveValue('Pintar a sala');
    // Com o campo vazio de novo, é a interação durante a ativação que segura a recarga.
    await texto.clear();
    await page.evaluate(() => {
      window.dispatchEvent(new Event('teste:ativar'));
    });
    await expect.poll(() => tentarDuranteRecarga(trocou)).toBe(true);
    await visto.semAvisoNemPergunta(1, 'toque entre ATIVAR e controllerchange');

    await menu(page, 'Orçamentos');
    await expect.poll(() => tentarDuranteRecarga(visto.cargas)).toBe(2);
    await expect(titulo(page, 'Orçamentos')).toBeVisible();
    await repetirAvisoDoControlador(page);
    await visto.semAvisoNemPergunta(2, 'um recarregamento só');
  });

  test('voltar à conversa concluída preserva o PDF pronto e os detalhes marcados', async ({ page }) => {
    test.slow();
    const visto = await vigiarAtualizacao(page);
    const voltarDepoisDe = await simularRetornoAoApp(page);
    await comPerfil(page);
    await page.goto(`${servidor.url}#/`);
    await aguardarControle(page);
    await conversar(page, BASE);
    await expect(resultado(page)).toBeVisible();
    const totalDaConversa = await total(page).innerText();
    await expect(perguntaAtiva(page)).toHaveCount(0);

    const nome = 'Cliente da conversa concluída';
    const resultadoDaConversa = secao(page, 'Resultado');
    await preencherOpcional(resultadoDaConversa, 'Nome do cliente', nome);
    const detalhes = caixaDeDetalhes(page);
    const pronto = resultadoDaConversa.getByText('PDF pronto.', { exact: true });
    const baixar = botao(resultadoDaConversa, 'Baixar PDF');
    await detalhes.check();
    await botao(resultadoDaConversa, 'Gerar PDF').click();
    await expect(pronto).toBeVisible();
    await expect(baixar).toBeEnabled();
    await publicarEEsperar(page, servidor);

    await voltarDepoisDe(AUSENCIA_PROLONGADA);
    await verificarVersaoEmEspera(page);
    await visto.semAvisoNemPergunta(1);
    await expect(total(page)).toHaveText(totalDaConversa);
    await expect(detalhes).toBeChecked();
    await expect(pronto).toBeVisible();
    const download = page.waitForEvent('download');
    await baixar.click();
    const arquivo = await readFile(await (await download).path());
    expect(textoDoPdf(arquivo)).toContain('Mãodeobra');

    await menu(page, 'Orçamentos');
    await expect.poll(() => tentarDuranteRecarga(visto.cargas)).toBe(2);
    await expect(titulo(page, 'Orçamentos')).toBeVisible();
    await abrirHistorico(page);
    const retomada = historico(page).getByRole('link', { name: nome, exact: true });
    const rota = await rotaDaConversa(retomada);
    await retomada.click();
    await expect(page).toHaveURL(new URL(rota, servidor.url).href);
    await expect(resultado(page)).toBeVisible();
    await expect(perguntaAtiva(page)).toHaveCount(0);
    await expect(campo(resultadoDaConversa, 'Nome do cliente')).toHaveValue(nome);
    await expect(total(page)).toHaveText(totalDaConversa);
    await visto.semAvisoNemPergunta(2, 'um recarregamento só');
  });

  test('voltar à conversa preserva Desfazer depois de um ajuste pela IA', async ({
    page,
    rede,
    browserName,
  }) => {
    test.skip(browserName === 'webkit', SEM_SIMULACAO);
    test.slow();
    const visto = await vigiarAtualizacao(page);
    const voltarDepoisDe = await simularRetornoAoApp(page);
    await comPerfil(page);
    const ajuste = {
      texto: 'Corrigi a altura do quarto.',
      mudancas: [{
        tipo: 'comodo',
        acao: 'mudar',
        comodo: 'quarto',
        nome: null,
        quantidade: null,
        comprimentoM: null,
        larguraM: null,
        alturaM: 2.8,
        paredesM2: null,
        tetoM2: null,
        porte: null,
        portas: null,
        janelas: null,
        azulejoAteM: null,
      }],
      suposicoes: [],
      pergunta: '',
      sobre: 0,
      respostas: [],
      puladas: [],
      acao: 'nenhuma',
    };
    rede.simular(ORIGEM.openai, () =>
      fluxoOpenAI({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(ajuste) }] }],
        usage: { input_tokens: 100, output_tokens: 50 },
      }),
    );
    await guardarChave(page, 'openai', false, servidor.url);
    await page.goto(`${servidor.url}#/`);
    await aguardarControle(page);
    await page.getByRole('button', { name: 'Por botões', exact: true }).click();
    await conversar(page, [...MEDIDO, ...BASE]);
    const totalOriginal = await total(page).innerText();
    await botao(page, 'Conversa').click();
    const compositor = page.getByRole('form', { name: 'Conversar com a IA', exact: true });
    await campo(compositor, 'Conte a obra do seu jeito').fill('A altura do quarto é 2,80 m.');
    await botao(compositor, 'Enviar').click();
    const falas = page.getByRole('list', { name: 'Conversa', exact: true });
    const desfazer = botao(falas, 'Desfazer');
    const medidaAjustada = falas.getByRole('group', { name: 'Anotei', exact: true })
      .getByText('Quarto: 4 × 3 m, altura 2,8 m');
    await expect(falas).toContainText(ajuste.texto);
    await expect(medidaAjustada).toBeVisible();
    await expect(desfazer).toBeEnabled();
    await expect(total(page)).toBeVisible();
    const totalAjustado = await total(page).innerText();
    await publicarEEsperar(page, servidor);

    await voltarDepoisDe(AUSENCIA_PROLONGADA);
    await verificarVersaoEmEspera(page);
    await visto.semAvisoNemPergunta(1);
    await expect(desfazer).toBeEnabled();
    await expect(medidaAjustada).toBeVisible();
    await expect(total(page)).toHaveText(totalAjustado);
    await desfazer.click();
    await expect(falas).toContainText('Desfiz: a obra voltou ao que era antes daquela mensagem.');
    await expect(total(page)).toHaveText(totalOriginal);
    await expect(desfazer).toHaveCount(0);
    expect(rede.pedidos.filter((pedido) => pedido.origem === ORIGEM.openai)).toHaveLength(1);
    await verificarVersaoEmEspera(page);
    await visto.semAvisoNemPergunta(1);
  });

  test('voltar preserva o texto por enviar e limpar o campo não libera a recarga', async ({ page }) => {
    const visto = await vigiarAtualizacao(page);
    const voltarDepoisDe = await simularRetornoAoApp(page);
    await comPerfil(page);
    await guardarChave(page, 'anthropic', false, servidor.url);
    await irParaTela(page, `${servidor.url}#/`, TITULO_CONVERSA);
    await aguardarControle(page);
    const texto = campo(page, 'Conte a obra do seu jeito');
    await texto.fill('Pintar a sala');
    await publicarEEsperar(page, servidor);

    await voltarDepoisDe(AUSENCIA_PROLONGADA);
    await verificarVersaoEmEspera(page);
    await visto.semAvisoNemPergunta(1);
    await expect(texto).toHaveValue('Pintar a sala');
    const podeFechar = await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    );
    expect(podeFechar, 'texto por enviar não impede fechar a aba').toBe(true);

    await texto.clear();
    await voltarDepoisDe(AUSENCIA_PROLONGADA);
    await verificarVersaoEmEspera(page);
    await expect(texto).toHaveValue('');
    await visto.semAvisoNemPergunta(1);
  });

  for (const { tela, rota, secaoDoCep } of [
    { tela: 'Novo orçamento', rota: '#/orcamento/novo', secaoDoCep: 'Região da obra' },
    { tela: 'Configurações', rota: '#/config', secaoDoCep: 'De onde você sai' },
  ]) {
    test(`voltar à tela tocada preserva o CEP digitado em ${tela}`, async ({ page }) => {
      const visto = await vigiarAtualizacao(page);
      const voltarDepoisDe = await simularRetornoAoApp(page);
      await page.goto(`${servidor.url}${rota}`);
      await aguardarControle(page);
      await expect(titulo(page, tela)).toBeVisible();
      const cep = campo(secao(page, secaoDoCep), 'CEP');
      await cep.fill('12345678');
      await publicarEEsperar(page, servidor);
      await voltarDepoisDe(AUSENCIA_PROLONGADA);
      await verificarVersaoEmEspera(page);
      await visto.semAvisoNemPergunta(1);
      await expect(cep).toHaveValue('12345678');

      // Tirar o foco do CEP não apaga o toque na tela.
      await cep.blur();
      await voltarDepoisDe(AUSENCIA_PROLONGADA);
      await verificarVersaoEmEspera(page);
      await visto.semAvisoNemPergunta(1);
      await expect(cep).toHaveValue('12345678');

      await menu(page, 'Orçamentos');
      await expect.poll(() => tentarDuranteRecarga(visto.cargas)).toBe(2);
      await expect(titulo(page, 'Orçamentos')).toBeVisible();
      await visto.semAvisoNemPergunta(2);
    });
  }

  test('voltar à conversa tocada mantém a pergunta aberta, inclusive ao usar Mudar', async ({ page }) => {
    const visto = await vigiarAtualizacao(page);
    const voltarDepoisDe = await simularRetornoAoApp(page);
    await comPerfil(page);
    await page.goto(servidor.url);
    await aguardarControle(page);
    const pergunta = primeiraPergunta(page);
    await expect(pergunta).toBeVisible();
    await page.keyboard.press('Shift');
    await publicarEEsperar(page, servidor);

    await voltarDepoisDe(AUSENCIA_PROLONGADA);
    await verificarVersaoEmEspera(page);
    await visto.semAvisoNemPergunta(1);
    await expect(pergunta).toBeVisible();

    await escolherElementos(page, 'Paredes de dentro');
    await mudar(page, PRIMEIRA_PERGUNTA_DA_OBRA);
    const deixarComoEstava = botao(page, 'Deixar como estava');
    await expect(deixarComoEstava).toBeVisible();
    await voltarDepoisDe(AUSENCIA_PROLONGADA);
    await verificarVersaoEmEspera(page);
    await visto.semAvisoNemPergunta(1);
    await expect(pergunta).toBeVisible();
    await expect(deixarComoEstava).toBeVisible();

    await menu(page, 'Orçamentos');
    await expect.poll(() => tentarDuranteRecarga(visto.cargas)).toBe(2);
    await expect(titulo(page, 'Orçamentos')).toBeVisible();
    await visto.semAvisoNemPergunta(2);
  });

  test('voltar à tela intocada aplica a versão que ficou em espera enquanto havia foco no CEP', async ({ page }) => {
    const visto = await vigiarAtualizacao(page);
    const voltarDepoisDe = await simularRetornoAoApp(page);
    await page.goto(`${servidor.url}#/config`);
    await aguardarControle(page);
    await expect(titulo(page, 'Configurações')).toBeVisible();
    const cep = campo(secao(page, 'De onde você sai'), 'CEP');
    // Focar pelo teste não envia clique, tecla ou entrada para a tela.
    await cep.focus();
    await expect(cep).toBeFocused();
    await publicarEEsperar(page, servidor);
    await visto.semAvisoNemPergunta(1);

    await voltarDepoisDe(AUSENCIA_PROLONGADA, () => cep.blur());
    await expect.poll(() => tentarDuranteRecarga(visto.cargas)).toBe(2);
    await expect(titulo(page, 'Configurações')).toBeVisible();
    await verificarAposRecarga(() => haVersaoEsperando(page), (espera) => expect(espera).toBe(false));
    await visto.semAvisoNemPergunta(2, 'um recarregamento só');
  });

  test('voltar à tela intocada procura e aplica uma versão publicada no segundo plano', async ({ page }) => {
    const visto = await vigiarAtualizacao(page);
    const voltarDepoisDe = await simularRetornoAoApp(page);
    await page.goto(servidor.url);
    await aguardarControle(page);
    await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
    await visto.semAvisoNemPergunta(1);

    await voltarDepoisDe(AUSENCIA_PROLONGADA, () => {
      servidor.publicarVersao('versao-de-teste');
    });
    await expect.poll(() => tentarDuranteRecarga(visto.cargas)).toBe(2);
    await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
    await visto.semAvisoNemPergunta(2, 'um recarregamento só');
  });

  for (const gatilho of ['ao voltar ao app', 'ao trocar de tela'] as const) {
    test(`tenta ativar de novo ${gatilho} se o primeiro ATIVAR se perdeu`, async ({ page }) => {
      const visto = await vigiarAtualizacao(page);
      const pedidosDeAtivacao = await vigiarPedidosDeAtivacao(page, 'descartar-primeiro');
      const voltarDepoisDe = await simularRetornoAoApp(page);
      await page.goto(servidor.url);
      await aguardarControle(page);
      await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
      await publicarEEsperar(page, servidor);
      await expect.poll(pedidosDeAtivacao).toBe(1);
      await visto.semAvisoNemPergunta(1);

      if (gatilho === 'ao voltar ao app') await voltarDepoisDe(1_000);
      else await menu(page, 'Orçamentos');

      await expect.poll(() => tentarDuranteRecarga(visto.cargas)).toBe(2);
      const tela = gatilho === 'ao voltar ao app' ? TITULO_CONVERSA : 'Orçamentos';
      await expect(titulo(page, tela)).toBeVisible();
      await verificarAposRecarga(pedidosDeAtivacao, (pedidos) => expect(pedidos).toBeGreaterThan(1));
      await visto.semAvisoNemPergunta(2);
    });
  }

  test('aba antiga gera PDF offline mesmo com uma versão intermediária que nunca ativou', async ({
    page,
    context,
  }, info) => {
    const visto = await vigiarAtualizacao(page);
    await page.goto(servidor.url);
    await aguardarControle(page);
    const cachesAnteriores = await nomesDosCaches(page);
    await novoOrcamento(page, servidor.url);
    await usarCidade(page);
    await adicionarComodo(page);
    await adicionarServico(page);
    await expect(botao(page, 'Gerar PDF')).toBeEnabled();
    const trocou = await vigiarTrocaDeControlador(page);

    const outra = await context.newPage();
    const vistoNaOutra = await vigiarAtualizacao(outra);
    await outra.goto(servidor.url);
    await aguardarControle(outra);
    await expect(titulo(outra, TITULO_CONVERSA)).toBeVisible();
    await outra.keyboard.press('Shift');

    const versaoIntermediaria = 'versao-intermediaria';
    const arquivosIntermediarios = await servidor.publicarComOutroPdf(versaoIntermediaria);
    await procurarDeNovo(outra);
    await expect.poll(() => haVersaoEsperando(outra)).toBe(true);
    const workerIntermediario = await outra.evaluateHandle(async () =>
      (await navigator.serviceWorker.getRegistration())?.waiting,
    );
    expect(await workerIntermediario.evaluate((worker) => worker?.state)).toBe('installed');
    const cacheIntermediario = CACHE_NOVO.replace('versao-de-teste', versaoIntermediaria);
    expect(await nomesDosCaches(outra)).toContain(cacheIntermediario);

    const caminhos = await servidor.publicarComOutroPdf('versao-de-teste');
    const arquivoAntigo = new URL(caminhos.anterior, servidor.url).href;
    const arquivoNovo = new URL(caminhos.atual, servidor.url).href;
    expect(caminhos.atual).not.toBe(arquivosIntermediarios.atual);
    expect((await page.request.get(arquivoAntigo)).status()).toBe(404);
    expect((await page.request.get(arquivoNovo)).ok()).toBe(true);
    await procurarDeNovo(outra);
    await expect.poll(() => workerIntermediario.evaluate((worker) => worker?.state)).toBe('redundant');
    await workerIntermediario.dispose();
    await expect.poll(() => haVersaoEsperando(outra)).toBe(true);
    expect(await trocou()).toBe(false);
    await vistoNaOutra.semAvisoNemPergunta(1);

    await menu(outra, 'Orçamentos');
    await expect.poll(() => tentarDuranteRecarga(vistoNaOutra.cargas)).toBe(2);
    await conferirCachesDaAtualizacao(outra, cachesAnteriores);
    await verificarAposRecarga(
      () =>
        outra.evaluate(async (nome) => {
          const cache = await caches.open(nome);
          return (await cache.keys()).map((pedido) => pedido.url);
        }, CACHE_NOVO),
      (arquivos) => {
        expect(arquivos).toContain(arquivoNovo);
        expect(arquivos).not.toContain(arquivoAntigo);
      },
    );
    await expect.poll(() => tentarDuranteRecarga(trocou)).toBe(true);
    await visto.semAvisoNemPergunta(1, 'a aba antiga continua na mesma página');
    const pedidosAnteriores = await page.evaluate(
      (url) => performance.getEntriesByName(url).length,
      arquivoAntigo,
    );
    expect(pedidosAnteriores, 'o PDF ainda não foi carregado pela aba antiga').toBe(0);

    await servidor.fechar();
    await context.setOffline(true);
    const pdf = await baixarPdf(page, artefato(info, 'pdf-da-aba-antiga-sem-internet.pdf'));
    expect(textoDoPdf(pdf.bytes)).toContain('R$584,48');
    await visto.semAvisoNemPergunta(1);
    await vistoNaOutra.semAvisoNemPergunta(2);
  });
});
