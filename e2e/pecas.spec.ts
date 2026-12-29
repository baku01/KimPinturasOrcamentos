// Peças e superfícies sem imóvel, por botões ou pela conversa com IA.
import type { Locator } from '@playwright/test';
import {
  ELEMENTOS_DA_OBRA,
  ORIGEM,
  PRIMEIRA_PERGUNTA_DA_OBRA,
  TITULO_CONVERSA,
  artefato,
  baixarPdf,
  botao,
  campo,
  expect,
  fluxoOpenAI,
  gerarEBaixarPdf,
  guardarChave,
  irParaTela,
  json,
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
    expect.stringMatching(/^Port(?:ão|ões): quantas peças/i),
    'Há cantos apertados, muitos recortes ou locais altos para pintar?',
    'Quantos ajudantes vão com você nesta obra?',
    'Vai cobrar por empreita ou por diária?',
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

test('a IA corrige e tira só a área de Outra coisa nomeada na mensagem', async ({ page, rede }, info) => {
  const pergolado = 'Pergolado';
  const estrutura = 'Estrutura de ferro';
  const outraArea = (acao: 'incluir' | 'mudar' | 'tirar', nome: string) => ({
    tipo: 'area-externa',
    acao,
    area: 'outros',
    nome,
    novoNome: null,
    larguraM: null,
    alturaM: null,
    areaM2: null,
    material: null,
    estadoPeca: null,
    acabamento: null,
  });
  const turnos = [
    {
      texto: 'Anotei as duas áreas.',
      mudancas: [
        {
          ...outraArea('incluir', pergolado),
          areaM2: 12, material: 'madeira', estadoPeca: 'boa', acabamento: 'verniz',
        },
        {
          ...outraArea('incluir', estrutura),
          areaM2: 8, material: 'ferro', estadoPeca: 'ferrugem', acabamento: 'esmalte',
        },
        { tipo: 'execucao', execucao: 'normal' },
        { tipo: 'andaime', precisa: false, alturaM: null, meses: null },
        { tipo: 'material', quem: 'cliente', itens: 'tudo' },
      ],
    },
    { texto: 'Corrigi só o pergolado.', mudancas: [{ ...outraArea('mudar', pergolado), areaM2: 15 }] },
    { texto: 'Tirei só o pergolado.', mudancas: [outraArea('tirar', pergolado)] },
  ];
  rede.simular(ORIGEM.openai, () => {
    const turno = turnos.shift();
    if (!turno) return json({ erro: 'Pedido inesperado' }, 500);
    const texto = JSON.stringify({
      ...turno, pergunta: '', sobre: 0, respostas: [], suposicoes: [], puladas: [], acao: 'nenhuma',
    });
    return fluxoOpenAI({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: texto }] }],
      usage: { input_tokens: 100, output_tokens: 100 },
    });
  });

  await comPerfil(page);
  await guardarChave(page, 'openai');
  await irParaTela(page, './#/nova', TITULO_CONVERSA);
  const enviar = async (mensagem: string) => {
    await campo(page, 'Conte a obra do seu jeito').fill(mensagem);
    await botao(page, 'Enviar').click();
  };
  const resultado = secao(page, 'Resultado');
  const cartoes = resultado.locator('.lugar');
  const cartao = (nome: string) => cartoes.filter({
    has: page.getByText(nome, { exact: true }),
  });
  const pdf = async (etapa: string) => {
    const arquivo = await gerarEBaixarPdf(page, resultado, artefato(info, `duas-areas-${etapa}.pdf`));
    return textoDoPdf(arquivo.bytes);
  };
  const compras = resultado.locator('#lista-de-compras');
  const itemDoPergolado = compras.getByRole('listitem').filter({
    hasText: /^Pergolado — Material: madeira · Acabamento: verniz$/,
  });
  const conferirEstrutura = async (texto: string) => {
    await expect(cartao(estrutura)).toContainText(/antiferrugem/i);
    await expect(compras.getByRole('listitem').filter({
      hasText: /^Estrutura de ferro — Material: ferro · Acabamento: esmalte$/,
    })).toBeVisible();
    expect(texto).toContain('Estruturadeferro·Material:ferro·Acabamento:esmalteÁreainformada:8m²');
  };

  await enviar('Quero envernizar um pergolado de madeira de 12 m² em bom estado e pintar com esmalte uma estrutura de ferro de 8 m² com ferrugem. Acesso normal, sem andaime, o cliente compra tudo.');
  await page.locator('summary').filter({ hasText: /^Ver detalhes$/ }).click();
  await compras.getByText('Lista de compras', { exact: true }).click();
  await expect(cartoes).toHaveCount(2);
  await expect(cartao(pergolado)).toContainText(/verniz/i);
  await expect(itemDoPergolado).toBeVisible();
  await resultado.getByRole('checkbox', { name: 'Mostrar detalhes dos custos' }).check();
  const antes = await pdf('inicial');
  await conferirEstrutura(antes);
  expect(antes).toContain('Pergolado·Material:madeira·Acabamento:vernizÁreainformada:12m²');
  const valorInicial = await total(page).innerText();

  await enviar('Corrija o pergolado para 15 m². A estrutura de ferro fica igual.');
  await expect(total(page)).not.toHaveText(valorInicial);
  await expect(cartoes).toHaveCount(2);
  await expect(cartao(pergolado)).toContainText(/verniz/i);
  await expect(itemDoPergolado).toBeVisible();
  const corrigido = await pdf('corrigido');
  await conferirEstrutura(corrigido);
  expect(corrigido).toContain('Pergolado·Material:madeira·Acabamento:vernizÁreainformada:15m²');

  await enviar('Tire só o pergolado. Mantenha a estrutura de ferro.');
  await expect(cartao(pergolado)).toHaveCount(0);
  await expect(cartoes).toHaveCount(1);
  await expect(compras).not.toContainText(pergolado);
  await expect(cartao(estrutura)).toBeVisible();
  await expect(total(page)).toHaveText(/^R\$\s*[1-9]/);
  const valorRestante = (await total(page).innerText()).replace(/\s/g, '');
  const restante = await pdf('restante');
  await conferirEstrutura(restante);
  expect(restante).not.toContain(pergolado);
  expect(restante).toContain(valorRestante);
  expect(rede.pedidos.map((pedido) => pedido.origem)).toEqual(Array(3).fill(ORIGEM.openai));
});

test('grades, portas, janelas, muro e piso avulsos dispensam o imóvel', async ({ page }) => {
  await comPerfil(page);
  const pecas = [
    ['Grades', /^Grades: quantas peças/i],
    ['Portas', /^Portas: quantas peças/i],
    ['Janelas', /^Janelas: quantas peças/i],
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
