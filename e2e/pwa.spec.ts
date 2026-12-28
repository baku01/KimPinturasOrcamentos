// PWA: manifesto, uso sem internet, conteúdo do cache e atualização de versão.
import type { Page } from '@playwright/test';
import {
  ORIGEM,
  TITULO_CONVERSA,
  adicionarComodo,
  adicionarServico,
  artefato,
  baixarPdf,
  barra,
  botao,
  campo,
  expect,
  guardarChave,
  novoOrcamento,
  salvar,
  secao,
  test,
  titulo,
  usarCidade,
} from './apoio';
import type { Resposta } from './apoio';
import { textoDoPdf } from './pdf';
import { iniciarServidor } from './servidor';
import type { Servidor } from './servidor';

test.use({ serviceWorkers: 'allow' });

/** Espera o service worker instalar e passar a controlar a página. */
async function aguardarControle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((pronto) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => pronto(), {
          once: true,
        }),
      );
    }
  });
}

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
    const regiao = secao(page, 'Cliente e região');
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
    const regiao = secao(page, 'Cliente e região');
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

  test('versão nova é oferecida, só assume com aceite e mantém o rascunho', async ({ page }) => {
    await page.goto(servidor.url);
    await aguardarControle(page);
    const [antigo] = await nomesDosCaches(page);
    await novoOrcamento(page, servidor.url);
    await campo(page, 'Nome do cliente').fill('Cliente do Rascunho');
    const atualizar = botao(page, 'Atualizar agora');
    await expect(atualizar).toHaveCount(0);

    servidor.publicarVersao('versao-de-teste');
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())?.update();
    });
    await expect(page.getByText('Há uma versão nova. O rascunho é mantido.')).toBeVisible();

    // Sem aceitar, recarregar não troca de versão.
    await page.reload();
    await expect(atualizar).toBeVisible();
    await expect(campo(page, 'Nome do cliente')).toHaveValue('Cliente do Rascunho');
    expect(await nomesDosCaches(page)).toContain(antigo);
    expect(
      await page.evaluate(async () =>
        Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
      ),
    ).toBe(true);

    await Promise.all([page.waitForEvent('load'), atualizar.click()]);
    await expect(campo(page, 'Nome do cliente')).toHaveValue('Cliente do Rascunho');
    await expect
      .poll(() => nomesDosCaches(page))
      .toEqual(['orc-pintura:/subcaminho/:versao-de-teste']);
    await expect(atualizar).toHaveCount(0);
  });

  test('atualizar com pedido de IA em andamento pede confirmação', async ({
    page,
    rede,
    browserName,
  }) => {
    test.skip(browserName === 'webkit', SEM_SIMULACAO);
    // O provedor simulado nunca responde.
    rede.simular(ORIGEM.anthropic, () => new Promise<Resposta>(() => {}));
    let aceitar = false;
    const perguntas: string[] = [];
    page.on('dialog', (dialogo) => {
      perguntas.push(dialogo.type());
      void (aceitar ? dialogo.accept() : dialogo.dismiss());
    });

    await page.goto(servidor.url);
    await aguardarControle(page);
    await guardarChave(page, 'anthropic', false, servidor.url);
    await novoOrcamento(page, servidor.url);
    await usarCidade(page);
    await adicionarComodo(page);
    await campo(page, 'Descrição do serviço para a IA').fill('Pintar as paredes.');
    await botao(page, 'Pedir sugestão à IA').click();
    const andamento = botao(page, 'Cancelar pedido');
    await expect(andamento).toBeVisible();
    await expect
      .poll(() => rede.pedidos.filter((p) => p.origem === ORIGEM.anthropic).length)
      .toBe(1);

    servidor.publicarVersao('versao-de-teste');
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())?.update();
    });
    const atualizar = botao(page, 'Atualizar agora');
    await atualizar.click();
    expect(perguntas).toEqual(['confirm']);
    await expect(andamento).toBeVisible(); // recusou: nada recarregou

    aceitar = true;
    await Promise.all([page.waitForEvent('load'), atualizar.click()]);
    expect(perguntas).toEqual(['confirm', 'confirm']);
    await expect
      .poll(() => nomesDosCaches(page))
      .toEqual(['orc-pintura:/subcaminho/:versao-de-teste']);
  });
});
