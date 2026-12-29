// Subcaminho, larguras, alvos de toque, foco acima da barra, teclado, menu lateral e CSP.
import type { Locator, Page } from '@playwright/test';
import {
  TITULO_CONVERSA,
  abrirMenu,
  adicionarComodo,
  adicionarExtra,
  adicionarLata,
  adicionarServico,
  aparelhoSemEspaco,
  barra,
  botao,
  campo,
  cartaoDoProvedor,
  confirmacao,
  expect,
  grupo,
  guardarChave,
  lado,
  linkDoMenu,
  menoresQue44,
  menu,
  naoEncoberto,
  novoOrcamento,
  salvar,
  salvarSimples,
  secao,
  semRolagemLateral,
  tabAte,
  test,
  titulo,
  usarCidade,
  preencherOpcional,
} from './apoio';

test('cada rota abre e recarrega sob o subcaminho', async ({ page, context, rede, isMobile }) => {
  const falhas: string[] = [];
  context.on('response', (r) => {
    if (r.status() >= 400) falhas.push(`${r.status()} ${r.url()}`);
  });
  await salvarSimples(page, 'Cliente Rota');
  const salvo = page.url();

  for (const [rota, nome] of [
    ['./', TITULO_CONVERSA],
    ['./#/orcamentos', 'Orçamentos'],
    ['./#/config', 'Configurações'],
    ['./#/privacidade', 'Privacidade e fontes'],
    [salvo, 'Orçamento'],
    ['./#/orcamento/novo', 'Novo orçamento'],
  ] as const) {
    await page.goto(rota);
    await page.reload();
    await expect(titulo(page, nome)).toBeVisible();
    await expect(page.locator('footer')).toHaveCount(0);

    const topo = page.locator('header.topo');
    if (isMobile || nome === TITULO_CONVERSA) {
      await expect(topo).toBeVisible();
      await expect(topo.getByRole('img', { name: 'Kim Pinturas' })).toBeVisible();
      await expect(topo.getByRole('heading', { level: 1 })).toHaveCount(0);
      await expect(topo.getByRole('link', { name: 'Nova conversa', exact: true }))
        .toHaveAttribute('href', '#/nova');
      expect(await menoresQue44(page, 'header.topo a, header.topo button', false)).toEqual([]);
    } else {
      await expect(topo).toBeHidden();
    }
  }
  // Endereço colado numa aba nova.
  const aba = await context.newPage();
  await aba.goto(salvo);
  await expect(titulo(aba, 'Orçamento')).toBeVisible();
  await aba.goto('./#/orcamento/nao-existe');
  await expect(titulo(aba, 'Orçamento não encontrado')).toBeVisible();
  await aba.getByRole('link', { name: 'Ver orçamentos' }).click();
  await expect(titulo(aba, 'Orçamentos')).toBeVisible();

  expect(falhas).toEqual([]);
  const doSite = rede.urls.filter((u) => u.startsWith('http://127.0.0.1'));
  expect(doSite.filter((u) => !new URL(u).pathname.startsWith('/subcaminho/'))).toEqual([]);
});

const NOME_LONGO = `ClienteFictício${'SemNenhumEspaço'.repeat(6)}`;

/** Orçamento cheio (vão, serviços, latas, pendência, lojas e IA) e as outras telas. */
async function percorrerTelas(page: Page, verificar: (tela: string) => Promise<void>) {
  await guardarChave(page, 'anthropic'); // mostra o formulário da IA

  await novoOrcamento(page);
  await preencherOpcional(page, 'Nome do cliente', NOME_LONGO);
  await usarCidade(page);
  await adicionarComodo(page);
  await adicionarServico(page, 'Parede interna nova');
  await adicionarServico(page);
  await adicionarLata(page, '3,6', '90', 'LojaFictíciaDeNomeMuitoComprido');
  await adicionarExtra(page);
  await botao(page, 'Adicionar aluguel de andaime de fachada').click();
  await botao(page, 'Adicionar montagem e desmontagem').click();
  await botao(secao(page, 'Lojas próximas'), 'Buscar lojas').click();
  await expect(secao(page, 'Lojas próximas')).toContainText('Lojas encontradas: 3.');
  await verificar('orçamento');

  await salvar(page);
  // Alteração depois de salvar: a lista mostra também a seção de rascunhos.
  await campo(page, 'Observações').fill('rascunho em aberto');
  await menu(page, 'Configurações');
  await expect(titulo(page, 'Configurações')).toBeVisible();
  await verificar('configurações');
  await menu(page, 'Orçamentos');
  await expect(secao(page, 'Em andamento')).toBeVisible();
  await verificar('lista');
}

test('Privacidade e fontes reúne os avisos e os links do antigo rodapé', async ({ page }) => {
  await page.goto('./');
  await menu(page, 'Privacidade e fontes');
  await expect(page).toHaveURL(/#\/privacidade$/);
  await expect(titulo(page, 'Privacidade e fontes')).toBeVisible();
  const conteudo = page.locator('main');
  const dados = conteudo.getByText(/^Seus dados ficam só neste aparelho\./);
  await expect(dados).toContainText(/localização.*CEP.*cidade.*serviços de mapa e de CEP/);
  await expect(dados).toContainText(/IA.*cidade.*itens.*lojas.*provedor escolhido/);
  await expect(conteudo.getByText(/^Preços de referência:/)).toContainText(/Mapas e lojas/);
  await expect(conteudo.getByRole('link', { name: /OpenStreetMap/ })).toHaveAttribute(
    'href', 'https://www.openstreetmap.org/copyright',
  );
  await expect(conteudo.getByRole('link', { name: 'Licenças de terceiros', exact: true }))
    .toHaveAttribute('href', /(?:^|\/)licencas-de-terceiros\.txt$/);
  await expect(page.locator('footer')).toHaveCount(0);
  expect(await menoresQue44(page, 'main a[href]', false)).toEqual([]);
  await semRolagemLateral(page, 'privacidade', [320, 360, 390, 768, 1023, 1024, 1280, 1440]);

  await abrirMenu(page);
  await expect(linkDoMenu(page, 'Privacidade e fontes')).toBeVisible();
});

// Roda também no iphone: o WebKit calcula o layout de outro jeito.
test('sem rolagem horizontal de 320 a 1440 px', async ({ page }) => {
  await percorrerTelas(page, async (tela) => {
    await semRolagemLateral(page, tela, [320, 360, 768, 1440]);
  });
});

test('botões e campos têm pelo menos 44 px e os campos não dão zoom no iOS', async ({ page }) => {
  await percorrerTelas(page, async (tela) => {
    expect.soft(await menoresQue44(page, 'button, input, select, textarea, summary'), tela).toEqual([]);
    const fontesPequenas = await page.evaluate(() =>
      [...document.querySelectorAll('input:not([type=radio], [type=checkbox]), select, textarea')]
        .filter((e) => Number.parseFloat(getComputedStyle(e).fontSize) < 16)
        .map((e) => e.outerHTML.slice(0, 80)),
    );
    expect.soft(fontesPequenas, tela).toEqual([]);
  });
  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(viewport).toContain('viewport-fit=cover');
  expect(viewport).not.toMatch(/user-scalable\s*=\s*no|maximum-scale/);
});

// R11 não abre exceção para link dentro de frase.
test('links têm pelo menos 44 px de área de toque', async ({ page }) => {
  await percorrerTelas(page, async (tela) => {
    expect.soft(await menoresQue44(page, 'a[href]'), tela).toEqual([]);
  });
});

test('campo em foco não fica atrás da barra fixa, inclusive com o teclado aberto', async ({
  page,
}) => {
  await novoOrcamento(page);
  await adicionarComodo(page);
  await adicionarServico(page);
  await adicionarExtra(page);
  const tamanho = page.viewportSize();
  const campos: Locator[] = [
    campo(grupo(page, 'Extra 1'), 'Preço unitário do extra (R$)'),
    campo(page, 'Imposto (% sobre o preço)'),
    campo(page, 'Condições de pagamento'),
    campo(page, 'Observações'),
  ];
  for (const alvo of campos) {
    // Deixa o campo atrás da barra antes de focar, como num toque no pedaço visível.
    await alvo.evaluate((e) =>
      window.scrollBy(0, e.getBoundingClientRect().bottom - window.innerHeight),
    );
    const antes = await alvo.boundingBox();
    const fita = await barra(page).boundingBox();
    expect((antes?.y ?? 0) + (antes?.height ?? 0)).toBeGreaterThan(fita?.y ?? Infinity);
    await alvo.focus();
    await naoEncoberto(page, alvo);

    if (tamanho) {
      // O teclado do celular reduz a altura útil.
      await page.setViewportSize({ width: tamanho.width, height: 380 });
      await naoEncoberto(page, alvo);
      await page.setViewportSize(tamanho);
    }
  }
});

test('em 320 px, sem espaço e com o salvar falhando, o campo em foco continua à vista', async ({
  page,
}) => {
  const encher = await aparelhoSemEspaco(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await novoOrcamento(page);
  await adicionarExtra(page);
  const observacoes = campo(page, 'Observações');
  const mensagens = barra(page).getByRole('status').filter({ hasText: /\S/ });
  await expect(mensagens).toHaveCount(0);

  // A barra cresce com o campo já em foco, encostado nela.
  await observacoes.evaluate((e) => {
    const fita = document.querySelector('.barra')?.getBoundingClientRect().top ?? 0;
    window.scrollBy(0, e.getBoundingClientRect().bottom - fita);
  });
  await observacoes.focus();
  await encher(true);
  await page.keyboard.type('a');
  await expect(mensagens).toHaveText(['Rascunho não guardado. Gere o PDF antes de sair.']);
  await naoEncoberto(page, observacoes);

  // O salvar também falha: o erro toma o lugar do aviso, sem empilhar os dois.
  await botao(page, 'Salvar orçamento').click();
  await expect(mensagens).toHaveText([
    'Não foi possível gravar neste aparelho (sem espaço ou bloqueado).',
  ]);

  // Focar não apaga a mensagem: a barra está na altura maior.
  const campos: Locator[] = [
    campo(grupo(page, 'Extra 1'), 'Preço unitário do extra (R$)'),
    campo(page, 'Condições de pagamento'),
    observacoes,
  ];
  for (const alvo of campos) {
    // Sem foco: a barra medida de novo não traz o campo anterior de volta no meio da rolagem.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await alvo.evaluate((e) =>
      window.scrollBy(0, e.getBoundingClientRect().bottom - window.innerHeight),
    );
    const antes = await alvo.boundingBox();
    const fita = await barra(page).boundingBox();
    expect((antes?.y ?? 0) + (antes?.height ?? 0)).toBeGreaterThan(fita?.y ?? Infinity);
    await alvo.focus();
    await naoEncoberto(page, alvo);

    // Teclado aberto.
    await page.setViewportSize({ width: 320, height: 380 });
    await naoEncoberto(page, alvo);
    await page.setViewportSize({ width: 320, height: 568 });
  }
  await expect(mensagens).toHaveCount(1);
});

for (const width of [320, 1440]) {
  for (const comAviso of [false, true]) {
    test(`Salvar, Descartar e Excluir no fim da edição a ${width}px ${comAviso ? 'com' : 'sem'} aviso`, async ({
      page,
    }) => {
      const encher = await aparelhoSemEspaco(page);
      await page.setViewportSize({ width, height: 740 });
      await salvarSimples(page, 'Cliente dos botões finais');
      await page.reload();
      await expect(titulo(page, 'Orçamento')).toBeVisible();

      await encher(comAviso);
      const nome = campo(page, 'Nome do cliente');
      await preencherOpcional(page, 'Nome do cliente', 'Cliente com alterações');
      const mensagens = barra(page).getByRole('status').filter({ hasText: /\S/ });
      if (comAviso) {
        await expect(mensagens).toHaveText(['Rascunho não guardado. Gere o PDF antes de sair.']);
      } else {
        await expect(mensagens).toHaveCount(0);
      }

      const salvar = botao(page, 'Salvar orçamento');
      const descartar = botao(page, 'Descartar alterações');
      const excluir = botao(page, 'Excluir orçamento');
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      // O aviso pode aparecer antes de o ResizeObserver atualizar a folga do fim.
      await expect.poll(() => barra(page).evaluate((fita) => {
        const rolagem = document.scrollingElement;
        if (!rolagem) return false;
        const reserva = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--barra'));
        if (reserva !== (fita as HTMLElement).offsetHeight) return false;
        window.scrollTo({ top: rolagem.scrollHeight, behavior: 'instant' });
        return rolagem.scrollHeight - rolagem.clientHeight - rolagem.scrollTop <= 1;
      }), { message: 'fim da página com a altura atual da barra reservada' }).toBe(true);
      for (const acao of [salvar, descartar, excluir]) {
        await expect(acao).toBeInViewport({ ratio: 1 });
        await naoEncoberto(page, acao);
      }

      const descarte = confirmacao(page, false);
      await descartar.click();
      expect(await descarte).toBe('Descartar as alterações? O orçamento volta ao último estado salvo.');
      const exclusao = confirmacao(page, false);
      await excluir.click();
      expect(await exclusao).toBe('Excluir este orçamento? Não dá para desfazer.');
      await expect(nome).toHaveValue('Cliente com alterações');

      await salvar.click();
      await expect(mensagens).toHaveText([
        comAviso
          ? 'Não foi possível gravar neste aparelho (sem espaço ou bloqueado).'
          : 'Orçamento salvo neste aparelho.',
      ]);
    });
  }
}

test('dá para montar e salvar só com o teclado', async ({ page }, info) => {
  test.skip(info.project.name !== 'computador', 'teclado físico');
  await page.goto('./');
  await tabAte(page, linkDoMenu(page, 'Orçamentos'));
  await page.keyboard.press('Enter');
  await expect(titulo(page, 'Orçamentos')).toBeVisible();
  const novo = botao(page, 'Novo orçamento');
  await tabAte(page, novo);
  expect(await novo.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Enter');

  await tabAte(page, campo(page, 'Cidade'));
  await page.keyboard.type('Cidade de Teste');
  await tabAte(page, campo(page, 'Estado (UF)'));
  await page.keyboard.type('SP');
  await expect(campo(page, 'Estado (UF)')).toHaveValue('SP');
  await tabAte(page, botao(page, 'Usar cidade'));
  await page.keyboard.press('Enter');
  await expect(secao(page, 'Região da obra')).toContainText('Região: Cidade de Teste - SP.');
  await tabAte(page, page.locator('summary').filter({ hasText: 'Dados do cliente (opcional)' }));
  await page.keyboard.press('Enter');
  await tabAte(page, campo(page, 'Nome do cliente'));
  await page.keyboard.type('Cliente Teclado');

  await tabAte(page, botao(page, 'Adicionar ambiente'));
  await page.keyboard.press('Space');
  await expect(grupo(page, 'Ambiente 1')).toBeVisible();
  await tabAte(page, botao(page, 'Salvar orçamento'));
  await page.keyboard.press('Enter');
  await expect(page.getByText('Orçamento salvo neste aparelho.')).toBeVisible();
});

test('a CSP bloqueia destino fora da lista (e o vigia percebe)', async ({ page, rede }, info) => {
  test.skip(info.project.name !== 'computador', 'não depende da tela');
  await page.goto('./');
  const bloqueado = await page.evaluate(() =>
    fetch('https://fora-da-lista.exemplo.invalid/').then(
      () => false,
      () => true,
    ),
  );
  expect(bloqueado).toBe(true);
  await expect.poll(() => rede.violacoesCsp.join()).toContain('connect-src');
  expect(rede.foraDaLista).toEqual([]); // barrado antes de chegar à rede
  rede.violacoesCsp.length = 0; // violação provocada por este teste
});

test('no iPhone, explica como instalar; nos outros, não', async ({ page }, info) => {
  await page.goto('./');
  await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
  const orientacao = page.getByText('Para instalar no iPhone ou iPad');
  if (info.project.name !== 'iphone') {
    await expect(orientacao).toHaveCount(0);
    return;
  }
  await expect(orientacao).toContainText('Adicionar à Tela de Início');
  await botao(page, 'Agora não').click();
  await expect(orientacao).toHaveCount(0);
});

// Sem estilo próprio, o WebKit desenha o <select> baixo e com a aparência do sistema.
test('campos de escolha têm a aparência e o tamanho dos campos de texto', async ({ page }) => {
  await page.goto('./#/config');
  await cartaoDoProvedor(page, 'openai').click();
  await expect(campo(page, 'Modelo de pesquisa')).toBeDisabled(); // o travado entra na conta

  const medir = (alvo: Locator) =>
    alvo.evaluate((e) => {
      const estilo = getComputedStyle(e);
      return {
        aparencia:
          estilo.getPropertyValue('appearance') || estilo.getPropertyValue('-webkit-appearance'),
        altura: Math.round(e.getBoundingClientRect().height),
        raio: estilo.borderRadius,
        borda: estilo.borderWidth,
      };
    });
  const { altura, raio, borda } = await medir(campo(page, 'Seu nome ou empresa'));
  expect(altura).toBeGreaterThanOrEqual(44);

  const escolhas = await page.locator('select:visible').all();
  expect(escolhas.length).toBeGreaterThanOrEqual(2);
  for (const escolha of escolhas) {
    const rotulo = await escolha.evaluate((e) => (e as HTMLSelectElement).labels[0]?.textContent);
    expect
      .soft(await medir(escolha), String(rotulo))
      .toEqual({ aparencia: 'none', altura, raio, borda });
  }
});

// --- menu lateral recolhível, só no computador (64rem ou mais) -------------------------

const ITENS_DO_MENU = ['Nova conversa', 'Orçamentos', 'Privacidade e fontes', 'Configurações'];
const ITENS_DA_FAIXA = ['Nova conversa', 'Conversa', ...ITENS_DO_MENU.slice(1)];
const FAIXA = 72; // a faixa recolhida tem cerca de 60 px
async function conferirItens(page: Page, recolhido: boolean): Promise<void> {
  const itens = recolhido ? ITENS_DA_FAIXA : ITENS_DO_MENU;
  const principal = lado(page).getByRole('navigation', { name: 'Principal', exact: true });
  const enderecos: Record<string, string> = {
    'Nova conversa': '#/nova',
    Conversa: '#/',
    Orçamentos: '#/orcamentos',
    'Privacidade e fontes': '#/privacidade',
    Configurações: '#/config',
  };
  const links = lado(page).getByRole('link');
  await expect(links).toHaveCount(itens.length);
  await expect(principal.getByRole('link')).toHaveCount(recolhido ? 3 : 2);
  for (const [indice, nome] of itens.entries()) {
    await expect(linkDoMenu(page, nome)).toBeVisible();
    await expect(links.nth(indice)).toHaveAccessibleName(nome);
    await expect(links.nth(indice)).toHaveAttribute('href', enderecos[nome]);
  }
}

const larguraDe = async (alvo: Locator) => (await alvo.boundingBox())?.width ?? 0;
const semFoco = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

/** O nome do item está escrito e à vista, e não só no nome acessível. */
const nomeAVista = (item: Locator) =>
  item.evaluate((elemento) => {
    const textos = document.createTreeWalker(elemento, NodeFilter.SHOW_TEXT);
    for (let no = textos.nextNode(); no; no = textos.nextNode()) {
      const visivel = no.parentElement?.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
      });
      if (!no.textContent?.trim() || !visivel) continue;
      const trecho = document.createRange();
      trecho.selectNodeContents(no);
      const r = trecho.getBoundingClientRect();
      const emCima = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (r.width >= 20 && elemento.contains(emCima)) return true;
    }
    return false;
  });

/** O que há logo à direita da faixa, na altura do item: é onde a dica com o nome aparece. */
async function aoLadoDaFaixa(page: Page, item: Locator): Promise<Buffer> {
  const faixa = await lado(page).boundingBox();
  const caixa = await item.boundingBox();
  if (!faixa || !caixa) throw new Error('menu fora da tela');
  return page.screenshot({
    clip: { x: faixa.x + faixa.width + 6, y: caixa.y, width: 160, height: caixa.height },
    animations: 'disabled',
  });
}

async function recolherMenu(page: Page): Promise<void> {
  await botao(page, 'Recolher menu').click();
  await expect(botao(page, 'Expandir menu')).toBeVisible();
  await expect.poll(() => larguraDe(lado(page))).toBeLessThanOrEqual(FAIXA);
}

test.describe('menu no computador', () => {
  test.skip(({ isMobile }) => isMobile, 'no celular o menu é a gaveta');

  test('recolhe e expande por mouse e teclado, com o foco no botão', async ({ page }) => {
    await page.goto('./#/orcamentos');
    const recolher = botao(page, 'Recolher menu');
    const expandir = botao(page, 'Expandir menu');

    async function conferir(recolhido: boolean): Promise<void> {
      const atual = recolhido ? expandir : recolher;
      await expect(atual).toHaveAttribute('aria-expanded', String(!recolhido));
      await expect(recolhido ? recolher : expandir).toHaveCount(0);
      const controlado = await atual.getAttribute('aria-controls');
      await expect(page.locator(`[id="${String(controlado)}"]`)).toHaveCount(1);
      if (recolhido) await expect.poll(() => larguraDe(lado(page))).toBeLessThanOrEqual(FAIXA);
      else await expect.poll(() => larguraDe(lado(page))).toBeGreaterThan(150);
      await conferirItens(page, recolhido);
      expect(await menoresQue44(page, '#menu-lateral a, #menu-lateral button', false)).toEqual([]);
    }

    await conferir(false);
    await recolher.click();
    await expect(expandir).toBeFocused();
    await conferir(true);
    await expandir.click();
    await expect(recolher).toBeFocused();
    await conferir(false);

    await page.keyboard.press('Enter');
    await expect(expandir).toBeFocused();
    await conferir(true);
    await page.keyboard.press('Space');
    await expect(recolher).toBeFocused();
    await conferir(false);
  });

  test('recolhido, os cinco itens levam à tela pelo nome e marcam a atual', async ({ page }) => {
    await page.goto('./#/config');
    await recolherMenu(page);
    for (const [item, tela, atual] of [
      ['Orçamentos', 'Orçamentos', 'Orçamentos'],
      ['Configurações', 'Configurações', 'Configurações'],
      ['Privacidade e fontes', 'Privacidade e fontes', 'Privacidade e fontes'],
      ['Conversa', TITULO_CONVERSA, 'Conversa'],
      ['Orçamentos', 'Orçamentos', 'Orçamentos'],
      ['Nova conversa', TITULO_CONVERSA, 'Conversa'],
    ] as const) {
      await linkDoMenu(page, item).click();
      await expect(titulo(page, tela)).toBeVisible();
      await expect(linkDoMenu(page, atual)).toHaveAttribute('aria-current', 'page');
      await expect(botao(page, 'Expandir menu')).toBeVisible();
    }
    await page.mouse.move(900, 600);
    await semFoco(page);
    for (const nome of ITENS_DA_FAIXA) {
      await expect.poll(() => nomeAVista(linkDoMenu(page, nome)), nome).toBe(false);
      expect(await larguraDe(linkDoMenu(page, nome)), nome).toBeLessThanOrEqual(FAIXA);
    }
  });

  test('em janela baixa, dá para rolar o menu recolhido até o último item', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 200 });
    await page.goto('./#/orcamentos');
    await recolherMenu(page);

    const ultimo = linkDoMenu(page, 'Configurações');
    await expect(ultimo).not.toBeInViewport();
    await linkDoMenu(page, 'Nova conversa').hover();
    await page.mouse.wheel(0, 300);
    await expect(ultimo).toBeInViewport({ ratio: 1 });
    await ultimo.click();
    await expect(titulo(page, 'Configurações')).toBeVisible();
  });

  test('recolhido, o nome aparece ao focar e ao passar o mouse, nos dois temas', async ({
    page,
  }) => {
    await page.goto('./#/config');
    await recolherMenu(page);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      for (const nome of ITENS_DA_FAIXA) {
        const item = linkDoMenu(page, nome);
        const rotulo = `${nome}, ${colorScheme}`;
        await page.mouse.move(900, 600);
        // O Tab parte do botão do menu, sem dar a volta na página.
        await botao(page, 'Expandir menu').focus();
        await semFoco(page);
        const sem = await aoLadoDaFaixa(page, item);
        const mudou = async () => !sem.equals(await aoLadoDaFaixa(page, item));

        await tabAte(page, item);
        await expect.poll(mudou, `${rotulo}: ao focar`).toBe(true);
        await semFoco(page);
        await expect.poll(mudou, `${rotulo}: sem foco`).toBe(false);
        await item.hover();
        await expect.poll(mudou, `${rotulo}: com o mouse`).toBe(true);
      }
    }
  });

  test('recarregar mantém a escolha, sem piscar o menu aberto', async ({ page }) => {
    await page.goto('./#/orcamentos');
    await recolherMenu(page);
    expect(await page.evaluate(() => localStorage.getItem('orc:v1:menu'))).not.toBeNull();
    // Mede em todo quadro desenhado, desde o primeiro em que o menu existe.
    await page.addInitScript(() => {
      const janela = window as unknown as { __maiorMenu: number };
      janela.__maiorMenu = 0;
      const medir = () => {
        const menuLateral = document.getElementById('menu-lateral');
        if (menuLateral) {
          const { width } = menuLateral.getBoundingClientRect();
          janela.__maiorMenu = Math.max(janela.__maiorMenu, width);
        }
        requestAnimationFrame(medir);
      };
      requestAnimationFrame(medir);
    });
    await page.reload();
    await expect(botao(page, 'Expandir menu')).toBeVisible();
    const maior = () =>
      page.evaluate(() => (window as unknown as { __maiorMenu: number }).__maiorMenu);
    await expect.poll(maior).toBeGreaterThan(0);
    expect(await maior()).toBeLessThanOrEqual(FAIXA);

    await botao(page, 'Expandir menu').click();
    await expect(botao(page, 'Recolher menu')).toBeVisible();
    await page.reload();
    await expect(botao(page, 'Recolher menu')).toBeVisible();
    await expect.poll(() => larguraDe(lado(page))).toBeGreaterThan(150);
  });

  test('estreitar para 390 px volta à gaveta com os nomes; alargar volta à faixa', async ({
    page,
  }) => {
    await page.goto('./#/orcamentos');
    await recolherMenu(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await botao(page, 'Abrir menu').click();
    await expect(botao(page, 'Fechar menu')).toBeVisible();
    await expect(botao(page, 'Recolher menu')).toHaveCount(0);
    await expect(botao(page, 'Expandir menu')).toHaveCount(0);
    await conferirItens(page, false);
    for (const nome of ITENS_DO_MENU) {
      await expect.poll(() => nomeAVista(linkDoMenu(page, nome)), nome).toBe(true);
      expect(await larguraDe(linkDoMenu(page, nome)), nome).toBeGreaterThan(150);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(botao(page, 'Expandir menu')).toBeVisible();
    await expect(botao(page, 'Abrir menu')).toHaveCount(0);
    await expect.poll(() => larguraDe(lado(page))).toBeLessThanOrEqual(FAIXA);
    // A gaveta que ficou aberta não deixa a tela inerte.
    await expect(page.locator('[inert]')).toHaveCount(0);
  });

  for (const estado of ['aberto', 'recolhido']) {
    test(`com o menu ${estado}, sem rolagem lateral em 1024 e 1440 px`, async ({ page }) => {
      await page.goto('./');
      if (estado === 'recolhido') await recolherMenu(page);
      await percorrerTelas(page, async (tela) => {
        await semRolagemLateral(page, `${tela}, menu ${estado}`, [1024, 1440]);
      });
      const nomeDoBotao = estado === 'aberto' ? 'Recolher menu' : 'Expandir menu';
      await expect(botao(page, nomeDoBotao)).toBeVisible();
    });
  }
});

test('no celular não existe o botão de recolher o menu', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'no computador o botão existe');
  await page.goto('./#/orcamentos');
  await expect(botao(page, 'Abrir menu')).toBeVisible();
  await botao(page, 'Abrir menu').click();
  await expect(botao(page, 'Fechar menu')).toBeVisible();
  await conferirItens(page, false);
  for (const nome of ITENS_DO_MENU) {
    await expect.poll(() => nomeAVista(linkDoMenu(page, nome)), nome).toBe(true);
  }
  await expect(botao(page, 'Recolher menu')).toHaveCount(0);
  await expect(botao(page, 'Expandir menu')).toHaveCount(0);
});

test('com cores forçadas, o seletor usa a seta do sistema', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'a emulação de cores forçadas é testada no Chromium');
  await novoOrcamento(page);
  const seletor = campo(page, 'Estado (UF)');
  await expect(seletor).toHaveCSS('appearance', 'none');
  await expect(seletor).toHaveCSS('background-image', /^url\(/);

  await page.emulateMedia({ forcedColors: 'active' });
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
  await expect(seletor).toHaveCSS('appearance', 'auto');
  await expect(seletor).toHaveCSS('background-image', 'none');
});
