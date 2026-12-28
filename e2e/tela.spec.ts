// Subcaminho, larguras, alvos de toque, foco acima da barra, teclado e CSP.
import type { Locator, Page } from '@playwright/test';
import {
  TITULO_CONVERSA,
  adicionarComodo,
  adicionarExtra,
  adicionarLata,
  adicionarServico,
  aparelhoSemEspaco,
  barra,
  botao,
  campo,
  expect,
  grupo,
  guardarChave,
  linkDoMenu,
  menu,
  naoEncoberto,
  novoOrcamento,
  salvar,
  salvarSimples,
  secao,
  test,
  titulo,
  usarCidade,
} from './apoio';

test('cada rota abre e recarrega sob o subcaminho', async ({ page, context, rede }) => {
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
    [salvo, 'Orçamento'],
    ['./#/orcamento/novo', 'Novo orçamento'],
  ] as const) {
    await page.goto(rota);
    await page.reload();
    await expect(titulo(page, nome)).toBeVisible();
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
  await campo(page, 'Nome do cliente').fill(NOME_LONGO);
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
  await expect(secao(page, 'Rascunhos não salvos')).toBeVisible();
  await verificar('lista');
}

// Roda também no iphone: o WebKit calcula o layout de outro jeito.
test('sem rolagem horizontal de 320 a 1440 px', async ({ page }) => {
  await percorrerTelas(page, async (tela) => {
    const inicial = page.viewportSize();
    for (const largura of [320, 360, 768, 1440]) {
      await page.setViewportSize({ width: largura, height: 740 });
      const medida = await page.evaluate((limite) => {
        const fora = [...document.querySelectorAll('body *')]
          .filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > limite + 0.5)
          .slice(0, 5)
          .map((e) => e.outerHTML.slice(0, 120));
        return { total: document.documentElement.scrollWidth, fora };
      }, largura);
      expect
        .soft(medida.total, `${tela} em ${largura}px: ${medida.fora.join(' | ')}`)
        .toBeLessThanOrEqual(largura);
    }
    if (inicial) await page.setViewportSize(inicial);
  });
});

/** Elementos visíveis do seletor menores que 44 × 44 px. Rádio e caixa valem pelo rótulo. */
function menoresQue44(page: Page, seletor: string): Promise<string[]> {
  return page.evaluate((alvos) => {
    for (const detalhe of document.querySelectorAll('details')) detalhe.open = true;
    return [...document.querySelectorAll<HTMLElement>(alvos)].flatMap((elemento) => {
      const toque = elemento.matches('[type=radio], [type=checkbox]')
        ? (elemento.closest('label') ?? elemento)
        : elemento;
      if (!toque.checkVisibility()) return [];
      const { width, height } = toque.getBoundingClientRect();
      if (width >= 43.5 && height >= 43.5) return [];
      const rotulo = (elemento as HTMLInputElement).labels?.[0] ?? elemento;
      const nome = elemento.getAttribute('aria-label') ?? rotulo.textContent?.trim() ?? '';
      return [`${elemento.tagName} "${nome.slice(0, 60)}": ${width.toFixed(0)}×${height.toFixed(0)}`];
    });
  }, seletor);
}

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

async function tabAte(page: Page, alvo: Locator): Promise<void> {
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press('Tab');
    if (await alvo.evaluate((e) => e === document.activeElement)) return;
  }
  throw new Error('elemento não alcançado com a tecla Tab');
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

  await tabAte(page, campo(page, 'Nome do cliente'));
  await page.keyboard.type('Cliente Teclado');
  await tabAte(page, campo(page, 'Cidade'));
  await page.keyboard.type('Cidade de Teste');
  await tabAte(page, campo(page, 'Estado (UF)'));
  await page.keyboard.type('SP');
  await expect(campo(page, 'Estado (UF)')).toHaveValue('SP');
  await tabAte(page, botao(page, 'Usar cidade'));
  await page.keyboard.press('Enter');
  await expect(secao(page, 'Cliente e região')).toContainText('Região: Cidade de Teste - SP.');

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
