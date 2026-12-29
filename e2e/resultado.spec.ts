// O resultado da conversa: material de quem compra, lista, equipe e valor final. Os valores são
// contas à mão pelo contrato, com diária 200,00, condução 12,00 e comida 25,00.
import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import {
  PRECO_POR_LITRO,
  TINTA,
  adicionarExtra,
  artefato,
  baixarPdf,
  barra,
  botao,
  campo,
  doResumo,
  expect,
  grupo,
  novoOrcamento,
  secao,
  semCustosInternos,
  test,
  titulo,
} from './apoio';
import {
  BASE,
  MEDIDO,
  comPerfil,
  continuar,
  conversar,
  mais,
  marcar,
  medida,
  medidas,
  mudar,
  semVaos,
  tocar,
  total,
} from './conversa';
import { textoDoPdf } from './pdf';

// 8 L de tinta a 31,96, 14 m² de lona a 2,21 e 1 rolo de fita a 15,80: 302,42 de material.
// Latas de 18, 3,6 e 0,9 L: para 8 L, 3,6 + 3,6 + 0,9 = 8,1 L é o que menos sobra.
const ITENS = [
  'Tinta acrílica premium fosca, parede: cor a definir: 2 galões de 3,6 L e 1 lata de 0,9 L (precisa de 8 L)',
  'Lona plástica preta 150 micra: cerca de 14 m²',
  'Fita crepe de 25 mm, rolo de 50 m: 1 rolo',
];
const FERRAMENTAS = [
  'Rolo de lã: 1 unidade',
  'Trincha de 1": 1 unidade',
  'Trincha de 2": 1 unidade',
  'Bandeja: 1 unidade',
];

const AVISO_DE_COR = 'Tinta colorida pode custar mais';

const listaDeCompras = (page: Page) =>
  page.locator('details').filter({ has: page.locator('summary', { hasText: 'Lista de compras' }) });

const abrirLista = (lista: Locator) =>
  lista.evaluate((e) => ((e as HTMLDetailsElement).open = true));

async function doWhatsapp(lista: Locator): Promise<string> {
  const link = lista.getByRole('link', { name: 'Enviar lista pelo WhatsApp' });
  const url = new URL((await link.getAttribute('href')) ?? '');
  expect(url.origin).toBe('https://wa.me');
  return url.searchParams.get('text') ?? '';
}

/** O texto do PDF da lista, sem os espaços. */
async function noPdfDaLista(page: Page, lista: Locator, destino: string): Promise<string> {
  await botao(lista, 'Gerar PDF da lista').click();
  await expect(lista.getByText('Lista pronta.')).toBeVisible();
  const espera = page.waitForEvent('download');
  await botao(lista, 'Baixar lista').click();
  await (await espera).saveAs(destino);
  return textoDoPdf(await readFile(destino));
}

/** No PDF, só o último separador vira a divisão entre as colunas. */
const itemNoPdf = (item: string) => item.replace(/: ([^:]*)$/, '$1').replaceAll(' ', '');

test('o preço de tabela entra com "Eu compro" e sai com o cliente', async ({ page }, info) => {
  test.slow();
  await comPerfil(page);
  await page.goto('./');
  const roteiro = [...MEDIDO, ...BASE];
  const vistas = await conversar(page, [[/compra o material/, tocar('Eu compro')], ...roteiro]);
  expect(vistas.some((pergunta) => /cidade/i.test(pergunta))).toBe(true);
  await expect(total(page)).toHaveText('R$ 828,18');
  await expect(medida(page, 'Materiais')).toHaveText('R$ 302,42');

  // Sem cor escolhida não há o que avisar.
  await expect(page.getByText(AVISO_DE_COR)).toHaveCount(0);

  const lista = listaDeCompras(page);
  /** A lista vai no texto e no PDF, sem preço nenhum. */
  const conferirLista = async (grupoDosMateriais: string) => {
    await abrirLista(lista);
    const texto = await doWhatsapp(lista);
    expect(texto).toContain(`${grupoDosMateriais}:\n- `);
    for (const item of [...ITENS, ...FERRAMENTAS]) expect(texto).toContain(`- ${item}`);
    expect(texto).not.toContain('R$');

    const arquivo = `lista-${grupoDosMateriais.replaceAll(' ', '-')}.pdf`;
    const noPdf = await noPdfDaLista(page, lista, artefato(info, arquivo));
    expect(noPdf).toContain(grupoDosMateriais.replaceAll(' ', ''));
    for (const item of [...ITENS, ...FERRAMENTAS]) expect(noPdf).toContain(itemNoPdf(item));
    expect(noPdf).not.toContain('R$');
  };

  await conferirLista('Eu compro');
  const meu = textoDoPdf((await baixarPdf(page, artefato(info, 'proposta-com-material.pdf'))).bytes);
  for (const trecho of [
    'Materiaisincluídosnovalor.',
    'Mãodeobra',
    'R$525,76',
    'R$302,42',
    'R$828,18',
  ]) {
    expect(meu).toContain(trecho);
  }
  semCustosInternos(meu);

  await mudar(page, 'Quem compra o material');
  await conversar(page, roteiro);
  await expect(total(page)).toHaveText('R$ 457,91');
  await expect(barra(page)).not.toContainText('parcial');
  await expect(barra(page)).not.toContainText('pendência');
  await expect(medida(page, 'Materiais')).toHaveText('R$ 0,00');
  await conferirLista('O cliente compra');
  const dele = textoDoPdf((await baixarPdf(page, artefato(info, 'proposta-sem-material.pdf'))).bytes);
  expect(dele).toContain('Materiaisnãoincluídosnovalor');
  expect(dele).toContain('R$457,91');
  expect(dele).not.toContain('R$302,42');
});

// 35 m² de parede: 8 L. 12 m² de teto: 2,8 L, que só o galão de 3,6 L cobre com até 3 latas.
test('com cor escolhida, a lista separa parede e teto e avisa do preço', async ({ page }, info) => {
  test.slow();
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, [
    [/O que vai pintar/, marcar('Paredes de dentro', 'Tetos')],
    [/como a cor vai mudar/, tocar('De clara para escura')],
    [
      /qual a cor nova/i,
      async (turno) => {
        await botao(turno, 'Areia').click();
        await botao(turno, 'Continuar').click();
      },
    ],
    [/compra o material/, tocar('Eu compro')],
    ...MEDIDO,
    ...BASE,
  ]);
  await expect(page.getByText(AVISO_DE_COR)).toBeVisible();

  const tinta = 'Tinta acrílica premium fosca';
  const porCor = [
    `${tinta}, parede: Areia: 2 galões de 3,6 L e 1 lata de 0,9 L (precisa de 8 L)`,
    `${tinta}, teto: branca: 1 galão de 3,6 L (precisa de 2,8 L)`,
  ];
  const lista = listaDeCompras(page);
  await abrirLista(lista);
  const texto = await doWhatsapp(lista);
  for (const item of porCor) expect(texto).toContain(`- ${item}`);
  const noPdf = await noPdfDaLista(page, lista, artefato(info, 'lista-com-cor.pdf'));
  for (const item of porCor) expect(noPdf).toContain(itemNoPdf(item));
});

// A tabela tem todos os preços de SP: a falta vem de apagar o da tinta na edição avançada.
// Sem os 255,68 dela, o custo é 420,74 e o recomendado, 515,13.
test('o que foi resolvido no aviso pode ser desfeito', async ({ page }) => {
  test.slow();
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, [[/compra o material/, tocar('Eu compro')], ...MEDIDO, ...BASE]);
  await expect(total(page)).toHaveText('R$ 828,18');
  const resolvidos = page.getByRole('heading', { name: 'Resolvido por você' });
  await expect(resolvidos).toHaveCount(0);

  await page.getByRole('link', { name: 'Abrir na edição avançada' }).click();
  await expect(titulo(page, 'Novo orçamento')).toBeFocused();
  await campo(grupo(page, TINTA), PRECO_POR_LITRO).fill('');
  await expect(barra(page)).toContainText('Total parcial');
  await page.goto('./#/');

  const falta = grupo(page, TINTA);
  const preco = campo(falta, 'Preço de 1 L (R$)');
  const desfazerEConferir = async () => {
    await botao(page, `Desfazer: ${TINTA}`).click();
    await expect(page.getByText('Desfeito.', { exact: true })).toHaveCount(1);
    // A falta volta, com o campo pronto para digitar.
    await expect(preco).toBeFocused();
    await expect(resolvidos).toHaveCount(0);
    await expect(barra(page)).toContainText('Total parcial');
  };

  await botao(falta, 'Já tenho').click();
  await expect(resolvidos).toBeVisible();
  await expect(page.getByText(`${TINTA}: já tenho`)).toBeVisible();
  await expect(total(page)).toHaveText('R$ 515,13');
  await desfazerEConferir();

  await preco.fill('31,96');
  await botao(falta, 'Usar este preço').click();
  await expect(page.getByText(`${TINTA}: preço R$ 31,96`)).toBeVisible();
  await expect(total(page)).toHaveText('R$ 828,18');
  await desfazerEConferir();
});

// Sala 10 × 8 × 2,5 m, paredes e teto: 52,05 h. Sozinho, 7 dias; com um ajudante a 120,00,
// 4,5 dias (e não 3,5): as horas do pintor passam a ser o limite.
test('com ajudante o prazo não cai à metade', async ({ page }) => {
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, [
    [/O que vai pintar/, marcar('Paredes de dentro', 'Tetos')],
    [/Quais cômodos/, mais('Sala')],
    [/Como quer medir/, tocar('Tenho as medidas')],
    [/qual o tamanho/, medidas('10', '8', '2,5')],
    [/portas e janelas/, semVaos],
    ...BASE,
  ]);
  const equipe = secao(page, 'Resultado');

  await expect(total(page)).toHaveText('R$ 2.031,21');
  await expect(medida(page, 'Trabalho')).toHaveText('7 dias');
  await expect(medida(page, 'Sem ajudante')).toHaveText('7 dias · R$ 2.031,21');
  // Sem a diária do ajudante não há valor, nem parcial.
  const comAjudante = medida(page, 'Com 1 ajudante');
  await expect(comAjudante).toContainText('falta a diária do ajudante');
  await expect(comAjudante).not.toContainText('R$');

  await botao(equipe, 'Mais: Ajudante').click();
  await campo(equipe, 'Diária do ajudante (R$)').fill('120');
  await expect(total(page)).toHaveText('R$ 1.989,59');
  await expect(medida(page, 'Trabalho')).toHaveText('4,5 dias');
  await expect(medida(page, 'Dias de obra')).toHaveText('5 dias');
  await expect(medida(page, 'Pessoas')).toHaveText('2');
  await expect(medida(page, 'Com 1 ajudante')).toHaveText('4,5 dias · R$ 1.989,59');

  await botao(equipe, 'Menos: Ajudante').click();
  await expect(total(page)).toHaveText('R$ 2.031,21');
  await expect(medida(page, 'Trabalho')).toHaveText('7 dias');
  await expect(medida(page, 'Pessoas')).toHaveText('1');

  // De volta com o ajudante, a diária digitada continua lá.
  await botao(equipe, 'Mais: Ajudante').click();
  await expect(campo(equipe, 'Diária do ajudante (R$)')).toHaveValue(/^120(,00)?$/);
  await expect(total(page)).toHaveText('R$ 1.989,59');
});

// Recomendado 457,91: custo direto 374,00 (300,00 de diária), despesas 14,96, mínimo 388,96.
test('valor final livre: os avisos acompanham e apagar volta ao sugerido', async ({ page }) => {
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, [...MEDIDO, ...BASE]);
  const tela = secao(page, 'Resultado');
  const final = campo(tela, 'Valor final (R$)');
  const avisos = tela.locator('.avisos-valor li');
  const abaixoDoMinimo = tela.getByText('Esse valor não cobre os custos e a sua diária.');

  // 50,00: faltam 338,96; tirando a diária, ainda saem 38,96 do bolso.
  await final.fill('50');
  await expect(total(page)).toHaveText('R$ 50,00');
  await expect(avisos).toHaveText([
    'Esse valor não cobre todos os custos previstos.',
    'Você tiraria R$ 38,96 do próprio bolso.',
    'Nesse valor, sua remuneração diária será de R$ 0,00.',
    'Nesse valor, você receberá menos do que deseja ganhar por dia.',
  ]);
  await expect(abaixoDoMinimo).toBeVisible();

  // 300,00: paga os gastos e sobram 211,04 para 1,5 dia.
  await final.fill('300');
  await expect(avisos).toHaveText([
    'Nesse valor, sua remuneração diária será de R$ 140,69.',
    'Nesse valor, você receberá menos do que deseja ganhar por dia.',
    'Esse desconto reduzirá seu lucro em R$ 31,55.',
  ]);

  await final.fill('');
  await expect(total(page)).toHaveText('R$ 457,91');

  await final.fill('600');
  await expect(total(page)).toHaveText('R$ 600,00');
  await expect(avisos).toHaveText(['Esse valor cobre os custos e mantém sua remuneração desejada.']);
  await expect(abaixoDoMinimo).toHaveCount(0);
  await expect(medida(page, 'Recomendado')).toHaveText('R$ 457,91');
  await expect(medida(page, 'Sua diária nesse valor')).toHaveText('R$ 200,00');
  // 600,00 − 374,00 de custos − 14,96 de despesas − 37,40 de reserva = 173,64, ou 28,94%.
  await expect(medida(page, 'Lucro')).toContainText('R$ 173,64');
  await expect(medida(page, 'Margem')).toHaveText('28,94%');

  await botao(tela, 'Usar o recomendado').click();
  await expect(final).toHaveValue('');
  await expect(total(page)).toHaveText('R$ 457,91');
  await expect(medida(page, 'Lucro')).toContainText('R$ 31,55');
});

// Só em reais o ponto de milhar entra durante a digitação. Tudo aqui é tecla por tecla.
test('em reais o número se formata enquanto se digita; em m² não', async ({ page }) => {
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, [
    [
      /qual o tamanho/,
      async (turno) => {
        await botao(turno, 'Sei os m²').click();
        const paredes = campo(turno, 'Paredes (m²)');
        await paredes.pressSequentially('1500');
        await expect(paredes).toHaveValue('1500');
        await paredes.fill('35');
        await continuar(turno);
      },
    ],
    ...BASE,
  ]);

  const final = campo(secao(page, 'Resultado'), 'Valor final (R$)');
  await final.pressSequentially('150');
  await expect(final).toHaveValue('150');
  await final.pressSequentially('0');
  await expect(final).toHaveValue('1.500');
  await expect(total(page)).toHaveText('R$ 1.500,00');

  // A vírgula abre os centavos, e só cabem dois.
  await final.pressSequentially(',');
  await expect(final).toHaveValue('1.500,');
  await final.pressSequentially('999');
  await expect(final).toHaveValue('1.500,99');
  await expect(total(page)).toHaveText('R$ 1.500,99');

  // No meio do número: se o cursor pulasse para o fim, o "3" não entraria.
  for (let i = 0; i < 6; i++) await final.press('ArrowLeft'); // até logo depois do "1."
  await final.pressSequentially('2');
  await expect(final).toHaveValue('12.500,99');
  await final.pressSequentially('3');
  await expect(final).toHaveValue('123.500,99');
  await expect(total(page)).toHaveText('R$ 123.500,99');

  // Apagar por cima do ponto: ele fica, o cursor passa para antes, e o próximo apaga o "3".
  await final.press('ArrowRight');
  await final.press('Backspace');
  await expect(final).toHaveValue('123.500,99');
  await final.press('Backspace');
  await expect(final).toHaveValue('12.500,99');
  await expect(total(page)).toHaveText('R$ 12.500,99');

  // Preço: num orçamento sem percentuais, o total é o próprio valor digitado.
  await novoOrcamento(page);
  await adicionarExtra(page);
  await campo(page, 'Despesas (% sobre o custo)').fill('0');
  await campo(page, 'Lucro (% sobre o custo)').fill('0');
  const preco = campo(grupo(page, 'Extra 1'), 'Preço unitário do extra (R$)');

  // O ponto digitado fica na tela e vale como decimal; ao sair do campo vira vírgula.
  await preco.pressSequentially('31.96');
  await expect(preco).toHaveValue('31.96');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 31,96');
  await preco.blur();
  await expect(preco).toHaveValue('31,96');

  await preco.selectText();
  await preco.pressSequentially('300');
  await preco.blur();
  await expect(preco).toHaveValue('300');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 300,00');

  await preco.selectText();
  await preco.pressSequentially('2350');
  await expect(preco).toHaveValue('2.350');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 2.350,00');

  // Com o ponto do milhar já posto, o ponto digitado abre os centavos.
  await preco.pressSequentially('.5');
  await expect(preco).toHaveValue('2.350,5');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 2.350,50');
});
