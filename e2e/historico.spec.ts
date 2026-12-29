import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import {
  ENDERECO_COM_ID,
  abrirHistorico,
  botao,
  campo,
  confirmacao,
  expect,
  exportar,
  historico,
  lado,
  linkDoMenu,
  menoresQue44,
  menu,
  novoOrcamento,
  salvar,
  salvarSimples,
  semRolagemLateral,
  test,
  titulo,
  usarCidade,
  preencherOpcional,
} from './apoio';

const item = (page: Page, nome: string | RegExp) =>
  historico(page).getByRole('link', { name: nome, exact: true });

test('histórico ignora o vazio, mostra a data e cidade e acompanha edição, descarte e exclusão', async ({
  page,
}) => {
  await novoOrcamento(page);
  await abrirHistorico(page);
  await expect(historico(page)).toHaveCount(0);
  const fechar = botao(lado(page), 'Fechar menu');
  if (await fechar.isVisible()) await fechar.click();

  await salvarSimples(page, '');
  await usarCidade(page);
  await salvar(page);
  await expect(page).toHaveURL(ENDERECO_COM_ID);
  const endereco = new URL(page.url()).hash;
  const semNome = /^Orçamento de \d{2}\/\d{2}\/\d{4}, Cidade de Teste - SP$/;
  await abrirHistorico(page);
  await expect(item(page, semNome)).toHaveAttribute('href', endereco);
  await expect(item(page, semNome)).toHaveAttribute('aria-current', 'true');
  if (await fechar.isVisible()) await fechar.click();

  const nome = 'Cliente Fictício com um nome longo para conferir as reticências no menu';
  await preencherOpcional(page, 'Nome do cliente', nome);
  await abrirHistorico(page);
  await expect(item(page, nome)).toHaveAttribute('title', nome);
  await expect(item(page, nome)).toHaveAttribute('href', endereco);
  await expect(item(page, nome)).toHaveAttribute('aria-current', 'true');
  await expect(item(page, semNome)).toHaveCount(0);
  await expect(historico(page).getByRole('list').getByRole('link')).toHaveCount(1);
  await expect.poll(() => item(page, nome).evaluate((e) =>
    [e, ...e.querySelectorAll('*')].some((texto) =>
      getComputedStyle(texto).textOverflow === 'ellipsis' && texto.scrollWidth > texto.clientWidth,
    ),
  )).toBe(true);

  await menu(page, 'Orçamentos');
  const descartar = botao(page, `Descartar rascunho de ${nome}`);
  const descarte = confirmacao(page, true);
  await descartar.click();
  await descarte;
  await expect(descartar).toHaveCount(0);
  await abrirHistorico(page);
  await expect(item(page, semNome)).toHaveAttribute('href', endereco);
  await expect(item(page, nome)).toHaveCount(0);
  if (await fechar.isVisible()) await fechar.click();

  const exclusao = confirmacao(page, true);
  await botao(page, 'Excluir orçamento de Cliente sem nome').click();
  await exclusao;
  await abrirHistorico(page);
  await expect(historico(page)).toHaveCount(0);
});

test('histórico reage ao armazenamento de outra aba com o menu à vista', async ({ page, context }) => {
  await page.goto('./#/orcamentos');
  await expect(titulo(page, 'Orçamentos')).toBeVisible();
  await abrirHistorico(page);
  await expect(historico(page)).toHaveCount(0);

  const outra = await context.newPage();
  await salvarSimples(outra, 'Cliente da outra aba');
  await expect(item(page, 'Cliente da outra aba')).toBeVisible();

  const nome = 'Cliente renomeado na outra aba';
  await preencherOpcional(outra, 'Nome do cliente', nome);
  await salvar(outra);
  await expect(item(page, nome)).toBeVisible();
  await expect(item(page, 'Cliente da outra aba')).toHaveCount(0);

  await menu(outra, 'Orçamentos');
  const pergunta = confirmacao(outra, true);
  await botao(outra, `Excluir orçamento de ${nome}`).click();
  await pergunta;
  await expect(historico(page)).toHaveCount(0);
});

interface Copia {
  orcamentos: { id: string; cliente: { nome: string }; atualizadoEm: string }[];
}

test('histórico limita a 20, preserva a ordem e rola com o pé do menu à vista', async ({
  page,
}) => {
  test.slow();
  const largura = page.viewportSize()?.width ?? 360;
  await page.setViewportSize({ width: largura, height: 640 });
  await salvarSimples(page, 'Cliente inicial');
  const enderecoInicial = new URL(page.url()).hash;
  await menu(page, 'Configurações');
  const baixado = await exportar(page);
  const copia = JSON.parse(await readFile(await baixado.path(), 'utf8')) as Copia;
  const [modelo] = copia.orcamentos;
  if (!modelo) throw new Error('a cópia não trouxe o orçamento de referência');
  const nome = (dia: number) => `Cliente ${String(dia).padStart(2, '0')}`;
  copia.orcamentos = Array.from({ length: 22 }, (_, i) => ({
    ...modelo,
    id: randomUUID(),
    cliente: { ...modelo.cliente, nome: nome(i + 1) },
    atualizadoEm: `2000-01-${String(i === 20 ? 20 : i + 1).padStart(2, '0')}T12:00:00.000Z`,
  }));
  await campo(page, 'Importar orçamentos (arquivo .json)').setInputFiles({
    name: 'historico.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(copia)),
  });
  await expect(page.getByText(/Importados: 22\. Ignorados/)).toBeVisible();
  await abrirHistorico(page);
  const recentes = historico(page);
  await expect(recentes.getByText('Orçamentos recentes', { exact: true })).toBeVisible();
  const orcamentos = recentes.getByRole('list').getByRole('link').filter({
    hasNotText: 'Ver todos',
  });
  await expect(orcamentos).toHaveCount(20);
  const ordem = await orcamentos.allTextContents();
  const nomes = ordem.map((texto) => texto.trim());
  expect(nomes.slice(0, 2)).toEqual(['Cliente inicial', nome(22)]);
  expect(nomes.slice(2, 4).sort()).toEqual([nome(20), nome(21)]);
  expect(nomes.slice(4)).toEqual(Array.from({ length: 16 }, (_, i) => nome(19 - i)));
  await expect(item(page, 'Cliente inicial')).toHaveAttribute('href', enderecoInicial);
  const todos = item(page, 'Ver todos');
  await expect(todos).toHaveAttribute('href', '#/orcamentos');

  const inferior = [linkDoMenu(page, 'Privacidade e fontes'), linkDoMenu(page, 'Configurações')];
  const conferirPe = async () => {
    for (const link of inferior) {
      await expect(link).toBeInViewport({ ratio: 1 });
      await expect.poll(() => link.evaluate((e) => {
        const { x, y, width, height } = e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      })).toBe(true);
    }
  };
  await conferirPe();
  await expect(orcamentos.first()).toBeInViewport({ ratio: 1 });
  await orcamentos.last().scrollIntoViewIfNeeded();
  await expect(orcamentos.last()).toBeInViewport({ ratio: 1 });
  await expect(orcamentos.first()).not.toBeInViewport();
  await expect(linkDoMenu(page, 'Nova conversa')).toBeInViewport({ ratio: 1 });
  await conferirPe();

  await item(page, nome(4)).click();
  await expect(campo(page, 'Nome do cliente')).toHaveValue(nome(4));
  await abrirHistorico(page);
  await expect(item(page, nome(4))).toHaveAttribute('aria-current', 'true');
  await expect(orcamentos).toHaveText(nomes);
  await todos.click();
  await expect(titulo(page, 'Orçamentos')).toBeVisible();
  await expect(botao(page, `Abrir orçamento de ${nome(1)}`)).toBeVisible();

  if (largura >= 1024) {
    await botao(lado(page), 'Recolher menu').click();
    await expect(recentes).toBeHidden();
    await expect(linkDoMenu(page, 'Conversa')).toBeVisible();
    await botao(lado(page), 'Expandir menu').click();
    await expect(orcamentos).toHaveText(nomes);
  }

  // Em cada largura a gaveta é aberta só depois de mudar o viewport.
  for (const width of [320, 360, 390, 768, 1023, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    await abrirHistorico(page);
    await expect(orcamentos).toHaveText(nomes);
    await semRolagemLateral(page, 'histórico cheio com o menu à vista', [width]);
    expect.soft(await menoresQue44(page, '#menu-lateral a, #menu-lateral button', false))
      .toEqual([]);
  }
});
