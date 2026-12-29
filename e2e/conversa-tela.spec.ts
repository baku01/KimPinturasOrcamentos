// A conversa como tela: recarregar e ficar sem internet, larguras, alvos de toque e teclado.
import type { Locator, Page } from '@playwright/test';
import {
  PRIMEIRA_PERGUNTA_DA_OBRA,
  ROTA_DE_CONVERSA,
  TITULO_CONVERSA,
  aguardarControle,
  artefato,
  baixarPdf,
  botao,
  campo,
  expect,
  menoresQue44,
  menu,
  naoEncoberto,
  semRolagemLateral,
  tabAte,
  test,
  titulo,
} from './apoio';
import {
  BASE,
  ESTADO,
  MEDIDO,
  comPerfil,
  conversar,
  escolherElementos,
  marcar,
  opcao,
  perguntaAtiva,
  resultado,
  tocar,
  total,
  guardarVersao,
} from './conversa';
import type { Responder, Roteiro } from './conversa';
import { textoDoPdf } from './pdf';
import { iniciarServidor } from './servidor';
import type { Servidor } from './servidor';

const LARGURAS = [320, 390, 1440];

test.describe('com o service worker', () => {
  test.use({ serviceWorkers: 'allow' });

  let servidor: Servidor;
  test.beforeEach(async () => {
    servidor = await iniciarServidor();
  });
  test.afterEach(async () => {
    await servidor.fechar();
  });

  test('recarregar continua da mesma pergunta, e sem internet vai até a proposta', async ({
    page,
    context,
    rede,
  }, info) => {
    test.slow();
    await comPerfil(page);
    await page.goto(servidor.url);
    await aguardarControle(page);
    const roteiro = [...MEDIDO, ...BASE];
    await conversar(page, roteiro, { ate: ESTADO });
    const ativa = perguntaAtiva(page).locator('h2');
    const parada = await ativa.innerText();
    const bolhas = page.getByRole('button', { name: /^Mudar: / });
    const respondidas = await bolhas.count();
    expect(respondidas).toBeGreaterThan(3);

    const recarregado = async () => {
      await page.reload();
      await expect(ativa).toHaveText(parada);
      await expect(bolhas).toHaveCount(respondidas);
    };
    await recarregado();
    // Desliga de verdade o servidor, além de avisar o navegador.
    await servidor.fechar();
    await context.setOffline(true);
    await recarregado();

    await conversar(page, roteiro);
    await expect(total(page)).toHaveText('R$ 457,91');
    const pdf = await baixarPdf(page, artefato(info, 'proposta-sem-internet.pdf'));
    expect(textoDoPdf(pdf.bytes)).toContain('R$457,91');
    await guardarVersao(page);
    expect(rede.pedidos).toEqual([]);
  });
});

test('ao recarregar, cada aba mantém sua conversa, inclusive a vazia', async ({ page, context }) => {
  const outra = await context.newPage();
  const pergunta = 'Qual o tipo de imóvel?';
  const inicio = (aba: Page) => perguntaAtiva(aba).getByRole('heading', {
    name: PRIMEIRA_PERGUNTA_DA_OBRA, exact: true,
  });
  const responderImovel = async (aba: Page, nome: string) => {
    await escolherElementos(aba, 'Paredes de dentro');
    await opcao(perguntaAtiva(aba), nome).click();
  };
  const resposta = (aba: Page, nome: string) =>
    aba.getByRole('listitem')
      .filter({ has: botao(aba, `Mudar: ${pergunta}`) })
      .getByText(nome, { exact: true });

  await comPerfil(page);
  await page.goto('./');
  await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
  await expect(inicio(page)).toBeVisible();
  await outra.goto('./');
  await expect(inicio(outra)).toBeVisible();
  await responderImovel(outra, 'Apartamento');
  await expect(resposta(outra, 'Apartamento')).toBeVisible();
  await expect.poll(() => new URL(outra.url()).hash).toMatch(ROTA_DE_CONVERSA);
  const enderecoDoApartamento = outra.url();

  const novaAba = await context.newPage();
  await novaAba.goto('./');
  await expect(resposta(novaAba, 'Apartamento')).toBeVisible();
  await expect(novaAba).toHaveURL(enderecoDoApartamento);
  await novaAba.close();

  await page.reload();
  await expect(inicio(page)).toBeVisible();
  await expect(resposta(page, 'Apartamento')).toHaveCount(0);
  await responderImovel(page, 'Casa');
  await expect(resposta(page, 'Casa')).toBeVisible();
  await expect.poll(() => new URL(page.url()).hash).toMatch(ROTA_DE_CONVERSA);
  const enderecoDaCasa = page.url();
  expect(enderecoDaCasa).not.toBe(enderecoDoApartamento);

  await outra.reload();
  await expect(outra).toHaveURL(enderecoDoApartamento);
  await expect(resposta(outra, 'Apartamento')).toBeVisible();
  await expect(resposta(outra, 'Casa')).toHaveCount(0);

  await menu(outra, 'Nova conversa');
  await expect(outra).toHaveURL(/#\/nova$/);
  await expect(titulo(outra, TITULO_CONVERSA)).toBeVisible();
  await expect(inicio(outra)).toBeVisible();
  await outra.reload();
  await expect(outra).toHaveURL(/#\/nova$/);
  await expect(inicio(outra)).toBeVisible();
  await expect(resposta(outra, 'Apartamento').or(resposta(outra, 'Casa'))).toHaveCount(0);
  await page.reload();
  await expect(page).toHaveURL(enderecoDaCasa);
  await expect(resposta(page, 'Casa')).toBeVisible();
});

test('a primeira resposta em Nova conversa troca só o endereço e mantém o foco no guia', async ({
  page,
}) => {
  await comPerfil(page);
  await page.goto('./#/nova');
  await expect(page).toHaveURL(/#\/nova$/);
  const elementos = perguntaAtiva(page).getByRole('heading', {
    name: PRIMEIRA_PERGUNTA_DA_OBRA, exact: true,
  });
  await expect(elementos).toBeVisible();
  const principal = page.locator('main');
  const abertura = titulo(page, TITULO_CONVERSA);
  await abertura.evaluate((e) => { e.dataset.aberturaDoTeste = 'original'; });
  await principal.evaluate((e) => { e.dataset.paginaDoTeste = 'original'; });
  const entradasAntes = await page.evaluate(() => history.length);

  await escolherElementos(page, 'Paredes de dentro');
  await expect.poll(() => new URL(page.url()).hash).toMatch(ROTA_DE_CONVERSA);
  const seguinte = perguntaAtiva(page).getByRole('heading', { name: 'Qual o tipo de imóvel?', exact: true });
  await expect(seguinte).toBeFocused();
  await expect(principal).toHaveAttribute('data-pagina-do-teste', 'original');
  await expect(abertura).toHaveAttribute('data-abertura-do-teste', 'original');
  expect(await page.evaluate(() => history.length)).toBe(entradasAntes);
});

test('de 320 a 1440 px: sem rolagem lateral e com alvos de 44 px', async ({ page }) => {
  test.slow();
  const conferir = async (tela: string) => {
    const inicial = page.viewportSize();
    for (const width of LARGURAS) {
      await page.setViewportSize({ width, height: 740 });
      // Primeiro os alvos: a medida abre os "details", e a rolagem é conferida com eles abertos.
      expect
        .soft(
          await menoresQue44(page, 'button, input, select, textarea, summary, a[href]'),
          `${tela} em ${String(width)}px`,
        )
        .toEqual([]);
      await semRolagemLateral(page, tela, [width]);
    }
    if (inicial) await page.setViewportSize(inicial);
  };

  const comAjudante: Responder = async (turno) => {
    await botao(turno, 'Mais: Ajudante').click();
    await campo(turno, 'Diária de cada ajudante (R$)').fill('120');
    await botao(turno, 'Continuar').click();
  };
  const roteiro: Roteiro = [
    [/ajudante/i, comAjudante],
    [ESTADO, marcar('Descascando')],
    [/compra o material/, tocar('Eu compro')],
    ...MEDIDO,
    ...BASE,
  ];

  await page.goto('./');
  const vistas = await conversar(page, roteiro, { antes: (id) => conferir(id) });
  expect(vistas.length).toBeGreaterThan(10);
  await expect(resultado(page)).toBeVisible();
  await conferir('resultado');
});

test('em pergunta longa a 390 × 844, o Continuar fica sempre à vista', async ({ page }) => {
  await comPerfil(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await conversar(page, [...MEDIDO, ...BASE], { ate: ESTADO });
  const turno = perguntaAtiva(page);
  const enviar = botao(turno, 'Continuar');
  const ultima = opcao(turno, 'Quero bem lisa');
  const rolar = (alvo: Locator) => alvo.evaluate((e) => e.scrollIntoView({ block: 'center' }));

  // Como o app deixa: a pergunta no alto, e ela é longa mesmo.
  await expect(turno.locator('h2')).toBeFocused();
  await expect(ultima).not.toBeInViewport();
  await naoEncoberto(page, enviar);

  // No meio e no fim da lista de opções, ele continua acima da barra.
  await rolar(opcao(turno, 'Buracos'));
  await naoEncoberto(page, enviar);
  await rolar(ultima);
  await naoEncoberto(page, ultima);
  await naoEncoberto(page, enviar);
});

test('só com o teclado, e cada pergunta nova recebe o foco', async ({ page }, info) => {
  test.skip(info.project.name !== 'computador', 'teclado físico');
  test.slow();

  const acionar = async (alvo: Locator, tecla = 'Enter') => {
    await tabAte(page, alvo);
    await page.keyboard.press(tecla);
  };
  const escolher =
    (rotulo: string): Responder =>
    (turno) =>
      acionar(opcao(turno, rotulo));
  const enviar: Responder = (turno) => acionar(botao(turno, 'Continuar'));
  const marcarCom =
    (...rotulos: string[]): Responder =>
    async (turno) => {
      for (const rotulo of rotulos) await acionar(opcao(turno, rotulo), 'Space');
      await enviar(turno);
    };
  const somar =
    (...nomes: string[]): Responder =>
    async (turno) => {
      for (const nome of nomes) await acionar(botao(turno, `Mais: ${nome}`), 'Space');
      await enviar(turno);
    };
  const digitar =
    (campos: Record<string, string>): Responder =>
    async (turno) => {
      for (const [rotulo, valor] of Object.entries(campos)) {
        await tabAte(page, campo(turno, rotulo));
        await page.keyboard.type(valor);
      }
      await page.keyboard.press('Enter');
    };
  const teclado: Roteiro = [
    [/quer ganhar por dia/, digitar({ 'Por dia de trabalho (R$)': '200' })],
    [/ajudante/i, (turno) => acionar(botao(turno, 'Trabalho sozinho'))],
    [/gasta/i, digitar({ 'Condução por dia (R$)': '12', 'Comida por dia (R$)': '25' })],
    [/O que vai pintar/, marcarCom('Paredes de dentro')],
    [/tipo de imóvel/, escolher('Casa')],
    [/Quais cômodos/, somar('Quarto')],
    [/Como quer medir/, escolher('No olho')],
    [/qual o tamanho/, escolher('Quarto médio')],
    [/portas e janelas/, enviar],
    [ESTADO, marcarCom('Pintura em bom estado')],
    [/como a cor vai mudar/, escolher('Parecida')],
    [/tem móveis/, escolher('Está vazio')],
    [/proteger o piso/, escolher('Sim')],
    [/cantos apertados/, escolher('Normal')],
    [/compra o material/, escolher('O cliente compra')],
    [/empreita ou por diária/, escolher('Empreita')],
  ];

  await page.goto('./');
  let primeira = true;
  await conversar(page, teclado, {
    antes: async (_, turno) => {
      // Na primeira, ainda ninguém respondeu: o foco é da página.
      if (!primeira) await expect(turno.locator('h2')).toBeFocused();
      primeira = false;
    },
  });
  await expect(resultado(page)).toBeFocused();
  await expect(total(page)).toHaveText('R$ 290,17');
});
