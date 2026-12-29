// Peças e superfícies sem imóvel, respondidas por botões.
import type { Locator } from '@playwright/test';
import {
  ELEMENTOS_DA_OBRA,
  PRIMEIRA_PERGUNTA_DA_OBRA,
  artefato,
  baixarPdf,
  botao,
  expect,
  secao,
  test,
} from './apoio';
import {
  BASE,
  PORTAO,
  comPerfil,
  conversar,
  escolherElementos,
  continuar,
  marcar,
  mudar,
  opcao,
  perguntaAtiva,
  total,
} from './conversa';
import { textoDoPdf } from './pdf';

const IMOVEL_OU_COMODO = /tipo de imóvel|casa|apartamento|comércio|quarto|cozinha|cômodo/i;

test('um portão de ferro de 3 × 2 vai do começo ao PDF sem chave nem imóvel', async ({
  page,
  rede,
}, info) => {
  await comPerfil(page);
  await page.goto('./');
  const primeira = perguntaAtiva(page);
  await expect(primeira.getByRole('heading', { name: PRIMEIRA_PERGUNTA_DA_OBRA, exact: true }))
    .toHaveAttribute('id', 'pergunta-elementos');
  for (const nome of ELEMENTOS_DA_OBRA) await expect(opcao(primeira, nome)).toBeVisible();

  const perguntas = await conversar(page, PORTAO);
  expect(perguntas).toEqual([
    PRIMEIRA_PERGUNTA_DA_OBRA,
    expect.stringMatching(/^Port(?:ão|ões): como /i),
    'Como é para trabalhar lá?',
    'Quem compra o material?',
  ]);
  await expect(page.locator('main')).not.toContainText(IMOVEL_OU_COMODO);
  await expect(secao(page, 'Resultado')).toContainText(/Port(?:ão|ões)/i);
  await expect(total(page)).toHaveText(/R\$\s*[1-9]/);
  const valor = (await total(page).innerText()).replace(/\s/g, '');
  const pdf = await baixarPdf(page, artefato(info, 'proposta-portao-botoes.pdf'));
  const texto = textoDoPdf(pdf.bytes);
  expect(texto).toContain(valor);
  expect(texto).toMatch(/Port(?:ão|ões)/i);
  expect(texto).toMatch(/ferrugem/i);
  expect(texto).toMatch(/esmalte/i);
  expect(texto).not.toMatch(IMOVEL_OU_COMODO);

  // A cidade passa a ser necessária quando o pintor decide comprar os materiais.
  await mudar(page, 'Quem compra o material');
  await opcao(perguntaAtiva(page), 'Eu compro').click();
  await expect(perguntaAtiva(page).getByRole('heading', { level: 2 }))
    .toHaveText('Em que cidade é a obra?');
  expect(rede.pedidos).toEqual([]);
});

const nomeDaPeca = 'Estrutura do telhado';

async function descreverEstrutura(turno: Locator): Promise<void> {
  const nome = turno.getByLabel(/nome|o que é|como chama/i);
  if (await nome.isVisible()) await nome.fill(nomeDaPeca);
  const material = turno.getByRole('combobox', { name: /material|feita/i });
  const ferro = turno.getByRole('radio', { name: 'Ferro', exact: true });
  if (await material.isVisible()) await material.selectOption({ label: 'Ferro' });
  else if (await ferro.isVisible()) await ferro.check();
  else if (await opcao(turno, 'Ferro').isVisible()) {
    await opcao(turno, 'Ferro').click();
    if (!(await botao(turno, 'Continuar').isVisible())) return;
  }
  const area = turno.getByLabel(/(?:área|tamanho|superfície).*m²|quantos metros quadrados/i);
  const largura = turno.getByLabel('Largura (m)', { exact: true });
  const altura = turno.getByLabel('Altura (m)', { exact: true });
  if (await area.isVisible()) await area.fill('8');
  else if (await largura.isVisible() && await altura.isVisible()) {
    await largura.fill('4');
    await altura.fill('2');
  }
  const estado = turno.getByRole('radio', { name: /ferrugem/i });
  if (await estado.isVisible()) await estado.check();
  else if (await opcao(turno, 'Com ferrugem|Ferrugem').isVisible()) {
    await opcao(turno, 'Com ferrugem|Ferrugem').click();
    if (!(await botao(turno, 'Continuar').isVisible())) return;
  }
  await continuar(turno);
}

test('Outra coisa de ferro mantém o nome no resultado, nas compras e no PDF', async ({
  page,
  rede,
}, info) => {
  await comPerfil(page);
  await page.goto('./');
  const perguntas = await conversar(page, [
    [/O que vai pintar/, marcar('Outra coisa')],
    [/Outra (coisa|área)|Estrutura do telhado|nome|o que é|do que |material.*feito/i, descreverEstrutura],
    ...BASE,
  ]);
  expect(perguntas.join(' ')).not.toMatch(IMOVEL_OU_COMODO);
  const resumo = secao(page, 'Resultado');
  await expect(resumo).toContainText(nomeDaPeca);
  const lista = resumo.locator('details').filter({
    has: page.locator('summary', { hasText: 'Lista de compras' }),
  });
  await lista.locator('summary').click();
  await expect(lista).toContainText(nomeDaPeca);
  await expect(lista).toContainText(/esmalte/i);
  const valor = (await total(page).innerText()).replace(/\s/g, '');
  expect(valor).toMatch(/^R\$[1-9]/);
  const pdf = await baixarPdf(page, artefato(info, 'proposta-estrutura-de-ferro.pdf'));
  const texto = textoDoPdf(pdf.bytes);
  expect(texto).toContain(valor);
  expect(texto).toContain('Estruturadotelhado');
  expect(texto).toMatch(/ferrugem/i);
  expect(texto).toMatch(/esmalte/i);
  expect(texto).not.toMatch(/selador|massaacrílica|pinturadeparede/i);
  expect(rede.pedidos).toEqual([]);
});

test('grades, portas, janelas, muro e piso avulsos dispensam o imóvel', async ({ page }) => {
  await comPerfil(page);
  const pecas = [
    ['Grades', /^Grades: como /i],
    ['Portas', /^Portas: como /i],
    ['Janelas', /^Janelas: como /i],
    ['Muro', /^Muro: qual o tamanho/i],
    ['Pisos', /quantos metros quadrados de piso/i],
  ] as const;
  for (const [nome, proxima] of pecas) {
    await page.goto('./#/nova');
    await escolherElementos(page, nome);
    await expect(perguntaAtiva(page).getByRole('heading', { level: 2 })).toHaveText(proxima);
    await expect(page.getByRole('button', { name: /^Mudar: Qual o tipo de imóvel/ })).toHaveCount(0);
  }
});
