// Tentar continuar com algo faltando leva ao campo, e segurar uma conversa no menu a exclui.
import type { Locator, Page } from '@playwright/test';
import {
  PRECO_POR_LITRO,
  TINTA,
  abrirHistorico,
  artefato,
  barra,
  botao,
  campo,
  confirmacao,
  dialogo,
  expect,
  grupo,
  historico,
  naoEncoberto,
  salvarSimples,
  semRolagemLateral,
  test,
} from './apoio';
import {
  BASE, MEDIDO, abrirEdicao, comPerfil, concluirEdicao, conversar, perguntaAtiva, resultado, tocar, type Roteiro,
} from './conversa';

const COMPRANDO: Roteiro = [[/compra o material/, tocar('Eu compro')], ...MEDIDO, ...BASE];

const base = async (alvo: Locator): Promise<number> => {
  const caixa = await alvo.boundingBox();
  if (!caixa) throw new Error(`sem caixa: ${alvo.toString()}`);
  return Math.round(caixa.y + caixa.height);
};

test('cidade da obra: botões na linha dos campos e o que falta recebe o foco', async ({ page }, info) => {
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, COMPRANDO, { ate: /cidade/i });
  const turno = perguntaAtiva(page);
  const cep = campo(turno, 'CEP');
  const cidade = campo(turno, 'Cidade');
  const uf = campo(turno, 'Estado (UF)');
  const usar = botao(turno, 'Usar cidade');

  // Lado a lado, campo e botão terminam na mesma altura; as linhas não se encostam.
  expect(await base(botao(turno, 'Buscar CEP'))).toBe(await base(cep));
  const [linhaDoCep, rotuloDaCidade, botaoUsar, campoUf] = await Promise.all([
    cep.boundingBox(), turno.getByText('Cidade', { exact: true }).boundingBox(),
    usar.boundingBox(), uf.boundingBox(),
  ]);
  if (!linhaDoCep || !rotuloDaCidade || !botaoUsar || !campoUf) throw new Error('sem medidas');
  expect(rotuloDaCidade.y - (linhaDoCep.y + linhaDoCep.height)).toBeGreaterThanOrEqual(12);
  if (botaoUsar.y < campoUf.y + campoUf.height) expect(await base(usar)).toBe(await base(uf));
  else expect(botaoUsar.y - (campoUf.y + campoUf.height)).toBeGreaterThanOrEqual(8);
  await semRolagemLateral(page, 'cidade da obra', [page.viewportSize()?.width ?? 360]);
  await turno.screenshot({ path: artefato(info, 'cidade-alinhada.png') });

  await botao(turno, 'Buscar CEP').click();
  await expect(cep).toBeFocused();
  await expect(turno).toContainText('Falta preencher: CEP.');
  await cep.fill('0131');
  await expect(turno).not.toContainText('Falta preencher');
  await botao(turno, 'Buscar CEP').click();
  await expect(cep).toBeFocused();
  await expect(turno).toContainText('O CEP tem 8 números.');

  await usar.click();
  await expect(cidade).toBeFocused();
  await expect(turno).toContainText('Falta preencher: Cidade.');
  await cidade.fill('Cidade de Teste');
  await usar.click();
  await expect(uf).toBeFocused();
  await expect(turno).toContainText('Falta preencher: Estado (UF).');
  await naoEncoberto(page, uf);
  await turno.screenshot({ path: artefato(info, 'cidade-falta-estado.png') });
  await uf.selectOption('SP');
  await usar.click();
  await expect(resultado(page)).toBeVisible();
});

test('"Continuar" com a resposta incompleta leva ao que falta em cada tipo de pergunta', async ({ page }, info) => {
  await comPerfil(page);
  await page.goto('./');
  const turno = perguntaAtiva(page);
  const continuar = botao(turno, 'Continuar');

  // Escolhas: a primeira opção; contadores: o primeiro "Mais".
  await conversar(page, COMPRANDO, { ate: /O que vai pintar/ });
  await continuar.click();
  await expect(turno.getByRole('alert')).toHaveText('Escolha pelo menos uma opção.');
  await expect(turno.locator('button.escolha').first()).toBeFocused();
  await conversar(page, COMPRANDO, { ate: /Quais cômodos/ });
  await continuar.click();
  await expect(turno.getByRole('alert')).toHaveText('Falta informar a quantidade.');
  await expect(turno.getByRole('button', { name: /^Mais: / }).first()).toBeFocused();

  // Campos: o primeiro vazio ou zerado, e a mensagem some ao corrigir.
  await conversar(page, COMPRANDO, { ate: /qual o tamanho/ });
  await botao(turno, 'Tenho as medidas').click();
  await campo(turno, 'Comprimento (m)').fill('4');
  await continuar.click();
  await expect(campo(turno, 'Largura (m)')).toBeFocused();
  await expect(turno.getByRole('alert')).toHaveText('Falta preencher: Largura (m).');
  await naoEncoberto(page, campo(turno, 'Largura (m)'));
  await page.screenshot({ path: artefato(info, 'falta-largura.png') });
  await campo(turno, 'Largura (m)').fill('0');
  await expect(turno.getByRole('alert')).toHaveCount(0);
  await campo(turno, 'Largura (m)').press('Enter');
  await expect(turno.getByRole('alert')).toHaveText('Falta preencher: Largura (m).');

  // O que falta pode estar num bloco recolhido.
  await conversar(page, COMPRANDO, { ate: /portas e janelas/ });
  await turno.getByText('Ajustar o tamanho delas').click();
  await campo(turno, 'Altura da porta (m)').fill('');
  await turno.getByText('Ajustar o tamanho delas').click();
  await expect(campo(turno, 'Altura da porta (m)')).toBeHidden();
  await continuar.click();
  await expect(campo(turno, 'Altura da porta (m)')).toBeFocused();
  await campo(turno, 'Altura da porta (m)').fill('2,1');
  await conversar(page, COMPRANDO);
  await expect(resultado(page)).toBeVisible();
});

test('"Ir para o que falta" leva ao preço pendente até o PDF ficar pronto', async ({ page }) => {
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, COMPRANDO);
  const gerar = botao(page, 'Gerar PDF');
  await expect(gerar).toBeEnabled();
  await expect(botao(page, 'Ir para o que falta')).toHaveCount(0);
  await abrirEdicao(page);
  await campo(grupo(page, TINTA), PRECO_POR_LITRO).fill('');
  await expect(barra(page)).toContainText('Total parcial');
  await concluirEdicao(page);
  await expect(gerar).toBeDisabled();

  await botao(page, 'Ir para o que falta').click();
  const falta = grupo(page, TINTA);
  const preco = campo(falta, 'Preço de 1 L (R$)');
  await expect(preco).toBeFocused();
  await naoEncoberto(page, preco);
  await botao(falta, 'Usar este preço').click();
  await expect(preco).toBeFocused();
  await expect(falta.getByRole('alert')).toHaveText('Falta preencher: Preço de 1 L (R$).');
  await preco.fill('31,96');
  await preco.press('Enter');
  await expect(gerar).toBeEnabled();
  await expect(botao(page, 'Ir para o que falta')).toHaveCount(0);
});

const item = (page: Page, nome: string) =>
  historico(page).getByRole('link', { name: nome, exact: true });

/** Segura o item com o mouse; `mexer` rola ou arrasta antes do prazo. */
async function segurar(page: Page, alvo: Locator, { mexer = false } = {}): Promise<void> {
  const caixa = await alvo.boundingBox();
  if (!caixa) throw new Error('item fora da tela');
  const [x, y] = [caixa.x + caixa.width / 2, caixa.y + caixa.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (mexer) await page.mouse.move(x, y + 90, { steps: 3 });
  await page.waitForTimeout(700); // o gesto é o próprio tempo
  await page.mouse.up();
}

test('segurar uma conversa no menu pergunta e exclui; mexer ou tocar não', async ({ page }, info) => {
  await salvarSimples(page, 'Cliente Um');
  await page.goto('./#/nova');
  await salvarSimples(page, 'Cliente Dois');
  await abrirHistorico(page);
  const um = item(page, 'Cliente Um');
  const dois = item(page, 'Cliente Dois');
  await expect(dois).toHaveAttribute('aria-current', 'true');
  const endereco = page.url();

  await segurar(page, um, { mexer: true });
  await expect(dialogo(page)).toHaveCount(0);
  await abrirHistorico(page);
  await expect(um).toBeVisible();

  await segurar(page, um);
  await expect(dialogo(page)).toBeVisible();
  await page.screenshot({ path: artefato(info, 'segurar-para-excluir.png') });
  expect(await confirmacao(page, false)).toBe(
    'Excluir “Cliente Um”? A conversa e o orçamento saem deste aparelho. Não dá para desfazer.',
  );
  await expect(um).toBeVisible();
  expect(page.url()).toBe(endereco); // soltar o dedo não abre a conversa

  await segurar(page, um);
  await confirmacao(page, true);
  await expect(um).toHaveCount(0);
  await expect(dois).toBeVisible();
  expect(page.url()).toBe(endereco);

  // A que está aberta também: a tela passa para uma conversa nova.
  await dois.focus();
  await page.keyboard.press('Delete');
  await confirmacao(page, true);
  await expect(page).toHaveURL(/#\/nova$/);
  await abrirHistorico(page);
  await expect(historico(page)).toHaveCount(0);
  expect(await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => /orcamento|rascunho/.test(k)))).toEqual([]);
});

test('a lista de orçamentos acompanha a exclusão feita no menu', async ({ page }) => {
  await salvarSimples(page, 'Cliente Um');
  await page.goto('./#/orcamentos');
  await expect(botao(page, 'Excluir orçamento de Cliente Um')).toBeVisible();
  await abrirHistorico(page);
  await segurar(page, item(page, 'Cliente Um'));
  await confirmacao(page, true);
  await expect(page.locator('.cartao-orcamento')).toHaveCount(0);
  await expect(barra(page)).toHaveCount(0);
});

test('segurar com o dedo abre a pergunta, e rolar a lista não', async ({ page }, info) => {
  test.skip(info.project.name !== 'android-360', 'os eventos de toque vêm do protocolo do Chromium');
  await salvarSimples(page, 'Cliente Um');
  await page.goto('./#/orcamentos');
  await abrirHistorico(page);
  const um = item(page, 'Cliente Um');
  const cdp = await page.context().newCDPSession(page);
  const tocar = async (rolar: boolean) => {
    const caixa = await um.boundingBox();
    if (!caixa) throw new Error('item fora da tela');
    const ponto = { x: Math.round(caixa.x + 60), y: Math.round(caixa.y + caixa.height / 2) };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [ponto] });
    if (rolar) {
      for (const y of [12, 30, 60]) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ ...ponto, y: ponto.y + y }],
        });
      }
    }
    await page.waitForTimeout(800);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await tocar(true);
  await expect(dialogo(page)).toHaveCount(0);
  await tocar(false);
  await expect(dialogo(page)).toBeVisible();
  await page.waitForTimeout(400); // soltar o dedo não pode fechar a pergunta
  await expect(dialogo(page)).toBeVisible();
  await confirmacao(page, true);
  await expect(um).toHaveCount(0);
  await expect(page).toHaveURL(/#\/orcamentos$/);
});
