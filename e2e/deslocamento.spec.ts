// Custo de deslocamento diário (R13): local de saída, veículo, estimativa e o que não sai do
// aparelho. Coordenadas, lugares e preços são fictícios.
//
// Contas conferidas à mão:
//   obra em (-23,500; -46,600), saída 0,104° ao sul: 6.371 × 0,104 × π/180 = 11,564 km
//   em linha reta; × 1,3 × 2 = 30,07 -> 30 km de ida e volta
//   30 km ÷ 10 km/L × 6,00 + 12,50 = 30,50 por dia
//   sobre os 523,28 do cômodo pintado (despesas 4%, lucro 7,4%):
//     1 dia:  553,78 + 22,15 + 42,62 = 618,55
//     3 dias: 614,78 + 24,59 + 47,31 = 686,68
//   litro a 8,00: 24,00 + 12,50 = 36,50; 559,78 + 22,39 + 43,08 = 625,25
//   outra obra em (-23,396; -46,600): 0,208° = 23,129 km; × 1,3 × 2 = 60,13 -> 60 km
//     60 ÷ 10 × 6,00 + 12,50 = 48,50; 571,78 + 22,87 + 44,00 = 638,65
//   custo digitado de 45,00: 568,28 + 22,73 + 43,73 = 634,74
//   com 3 dias no PDF: proposta com materiais 255,68 e mão de obra 431,00; com os detalhes,
//   deslocamento 91,50 e mão de obra 339,50
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import {
  ENDERECO_COM_ID,
  ORIGEM,
  adicionarComodo,
  adicionarServico,
  artefato,
  baixarPdf,
  barra,
  botao,
  campo,
  cepSimulado,
  confirmacao,
  doResumo,
  expect,
  exportar,
  fluxoOpenAI,
  foto,
  grupo,
  guardarChave,
  irParaTela,
  legivel,
  mapaSimulado,
  menu,
  naoEncoberto,
  novoOrcamento,
  salvar,
  secao,
  semCustosInternos,
  test,
  titulo,
  usarCidade,
  preencherOpcional,
} from './apoio';
import type { Mapa, Rede } from './apoio';
import { textoDoPdf } from './pdf';

const SAIDA = { latitude: -23.604, longitude: -46.6 };
const RUA_SAIDA = 'Rua Base Secreta';
const CIDADE_SAIDA = 'Cidade Base Secreta';
const CLIENTE = 'Cliente da Obra';
const CIDADE_NOVA = 'Cidade Nova de Teste';

const bloco = (page: Page) => grupo(page, 'Ida e volta até a obra');
const km = (page: Page) => campo(bloco(page), 'Km de ida e volta');
const dias = (page: Page) => campo(bloco(page), 'Dias de deslocamento');
const porDia = (page: Page) => campo(bloco(page), 'Custo por dia (R$)');
const precoCombustivel = (page: Page) =>
  campo(secao(page, 'Veículo'), 'Preço do combustível por litro (R$)');

async function abrirConfiguracaoDoDeslocamento(page: Page): Promise<void> {
  await botao(bloco(page), 'Configurar deslocamento').click();
  await expect(page.getByRole('heading', { name: 'De onde você sai', exact: true })).toBeFocused();
}

async function alterarPrecoDoCombustivel(page: Page, preco: string): Promise<void> {
  await abrirConfiguracaoDoDeslocamento(page);
  const combustivel = precoCombustivel(page);
  await combustivel.fill(preco);
  await expect(combustivel).toHaveValue(preco);
}

/**
 * O CEP do local de saída responde com cidade e rua que não aparecem em mais nenhum lugar; a
 * posição está no mapa, pela rua (decisão 20).
 */
function simularCepDaSaida(rede: Rede): void {
  rede.simular(ORIGEM.brasilapi, () => cepSimulado(CIDADE_SAIDA, 'MG', RUA_SAIDA));
  const ponto = { lat: String(SAIDA.latitude), lon: String(SAIDA.longitude) };
  rede.simular(ORIGEM.nominatim, mapaSimulado({ ruas: { [RUA_SAIDA]: ponto } }));
}

async function saidaPorCep(
  page: Page,
  cep = '00000000',
  cidade = CIDADE_SAIDA,
  uf = 'MG',
): Promise<void> {
  const saida = secao(page, 'De onde você sai');
  await campo(saida, 'CEP').fill(cep);
  await botao(saida, 'Buscar CEP').click();
  await expect(saida).toContainText(`Você sai de: ${cidade} - ${uf}.`);
}

async function preencherVeiculo(page: Page): Promise<void> {
  const veiculo = secao(page, 'Veículo');
  await campo(veiculo, 'Consumo (km por litro)').fill('10');
  await precoCombustivel(page).fill('6');
  await campo(veiculo, 'Outros gastos por dia (R$)').fill('12,50');
}

/** Local de saída e veículo guardados antes de abrir o orçamento. */
async function configurarViagem(page: Page, rede: Rede): Promise<void> {
  simularCepDaSaida(rede);
  await irParaTela(page, './#/config', 'Configurações');
  await saidaPorCep(page);
  await preencherVeiculo(page);
}

/** Cômodo pintado na obra em (-23,500; -46,600): R$ 584,48 sem o deslocamento. */
async function montarOrcamento(page: Page): Promise<void> {
  await novoOrcamento(page);
  await preencherOpcional(page, 'Nome do cliente', CLIENTE);
  await usarCidade(page);
  await adicionarComodo(page);
  await adicionarServico(page);
  await expect(barra(page)).toContainText('R$ 584,48');
}

test('estima os km pela base do CEP e lança dias × custo por dia no total', async ({
  page,
  rede,
}, info) => {
  await configurarViagem(page, rede);
  await montarOrcamento(page);

  // Nada entra sozinho: só ao pedir.
  await expect(porDia(page)).toHaveValue('');
  await botao(bloco(page), 'Usar minhas configurações').click();
  await expect(km(page)).toBeFocused();
  await naoEncoberto(page, km(page));
  await expect(km(page)).toHaveValue('30');
  await expect(km(page)).toHaveAccessibleDescription('Estimativa: linha reta × 1,3, ida e volta.');
  await expect(dias(page)).toHaveValue('1');
  await expect(dias(page)).toHaveAccessibleDescription(/Sugestão: 1 \(função com mais horas/);
  await expect(porDia(page)).toHaveValue('30,50');
  await expect(porDia(page)).toHaveAccessibleDescription(/^Estimativa: km ÷ consumo/);
  await expect(bloco(page)).toContainText('Total do deslocamento (estimativa): R$ 30,50');
  await expect(doResumo(page, 'Extras')).toHaveText('R$ 30,50');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 618,55');
  // A linha do deslocamento fica só no bloco dela.
  await expect(grupo(page, 'Extra 1')).toHaveCount(0);

  const rota = bloco(page).getByRole('link', { name: 'Abrir a rota no mapa' });
  const endereco = new URL((await rota.getAttribute('href')) ?? '');
  expect(endereco.origin).toBe('https://www.openstreetmap.org');
  expect(endereco.searchParams.get('route')).toBe('-23.604,-46.6;-23.5,-46.6');

  await dias(page).fill('3');
  await expect(bloco(page)).toContainText('Total do deslocamento (estimativa): R$ 91,50');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 686,68');
  await expect(barra(page)).toContainText('R$ 686,68');
  await salvar(page);
  await foto(page, info, 'deslocamento');

  await page.reload();
  await expect(barra(page)).toContainText('R$ 686,68');
  await expect(km(page)).toHaveValue('30');
  await expect(porDia(page)).toHaveValue('30,50');
});

test('base, km e veículo não saem no PDF, na exportação nem no pedido à IA', async ({
  page,
  rede,
}, info) => {
  rede.simular(ORIGEM.openai, () =>
    fluxoOpenAI({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              annotations: [],
              // A IA tentando mexer no deslocamento: o app descarta.
              text: JSON.stringify({
                servicos: [],
                embalagens: [],
                funcoes: [],
                extras: [
                  { descricao: 'Deslocamento', quantidade: 9, precoReais: 999, fonteUrl: null },
                ],
                avisos: [],
              }),
            },
          ],
        },
      ],
      usage: { input_tokens: 1, output_tokens: 1 },
    }),
  );
  await guardarChave(page, 'openai');
  await configurarViagem(page, rede);
  await montarOrcamento(page);
  await botao(bloco(page), 'Usar minhas configurações').click();
  await expect(km(page)).toBeFocused();
  await dias(page).fill('3');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 686,68');
  await salvar(page);

  // Na proposta o deslocamento é só parte do valor; com os detalhes, vai a linha com os dias
  // e o custo por dia. Base, km e veículo não vão em nenhum dos dois.
  const pdf = await baixarPdf(page, artefato(info, 'orcamento-deslocamento.pdf'));
  const proposta = textoDoPdf(pdf.bytes);
  const comCustos = await baixarPdf(page, artefato(info, 'orcamento-deslocamento-detalhado.pdf'), {
    detalhado: true,
  });
  const detalhado = textoDoPdf(comCustos.bytes);
  for (const trecho of ['R$255,68', 'R$431,00', 'R$686,68']) {
    expect(proposta, `"${trecho}" na proposta`).toContain(trecho);
  }
  for (const trecho of ['Deslocamento', '3dias×R$30,50', 'R$30,50', 'R$91,50']) {
    expect(proposta, `"${trecho}" não pode estar na proposta`).not.toContain(trecho);
  }
  for (const trecho of ['Deslocamento', '3dias×R$30,50', 'R$91,50', 'R$339,50', 'R$686,68']) {
    expect(detalhado, `"${trecho}" no PDF detalhado`).toContain(trecho);
  }
  for (const texto of [proposta, detalhado]) {
    semCustosInternos(texto);
    for (const trecho of ['BaseSecreta', '23,604', '23.604', 'km', 'R$6,00', 'R$12,50']) {
      expect(texto, `"${trecho}" não pode estar no PDF`).not.toContain(trecho);
    }
  }

  await campo(page, 'Descrição do serviço para a IA').fill('Pintar as paredes.');
  await botao(page, 'Pedir sugestão à IA').click();
  const previa = page.getByRole('group', { name: 'Prévia da sugestão' });
  await expect(previa).toContainText('Extras sugeridos que ficaram de fora');
  await expect(previa).toContainText('Aplicar não muda nada neste orçamento.');
  const enviados = rede.pedidos.filter((p) => p.origem === ORIGEM.openai);
  expect(enviados).toHaveLength(1);
  for (const trecho of [
    'Base Secreta',
    '23.604',
    'kmIdaVolta',
    'kmEstimado',
    'consumoKmPorL',
    'precoLitro',
    'outrosPorDia',
  ]) {
    expect(enviados[0]?.corpo, `"${trecho}" no pedido à IA`).not.toContain(trecho);
  }
  // A rua do CEP vai só ao mapa, para achar a posição; a posição achada não volta a sair.
  for (const pedido of rede.pedidos) {
    expect(legivel(pedido)).not.toContain('23.604');
    if (pedido.origem !== ORIGEM.nominatim) expect(legivel(pedido)).not.toContain('Base Secreta');
  }

  await menu(page, 'Configurações');
  const exportado = await readFile(await (await exportar(page)).path(), 'utf8');
  for (const trecho of [
    'Base Secreta',
    '23.604',
    'kmIdaVolta',
    'kmEstimado',
    'consumoKmPorL',
    'precoLitro',
    'outrosPorDia',
    'veiculo',
  ]) {
    expect(exportado, `"${trecho}" na exportação`).not.toContain(trecho);
  }
  const copia = JSON.parse(exportado) as {
    orcamentos: { extras: { descricao: string; quantidade: number; preco: { centavos: number } }[] }[];
  };
  expect(copia.orcamentos[0]?.extras).toEqual([
    expect.objectContaining({
      descricao: 'Deslocamento',
      quantidade: 3,
      preco: expect.objectContaining({ centavos: 3050 }),
    }),
  ]);
});

test('ir às Configurações e voltar mantém o rascunho; mudar a configuração só vale ao recalcular', async ({
  page,
  context,
  rede,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(SAIDA);
  await montarOrcamento(page);

  // Sem configuração, o bloco explica o que falta e não inventa valor.
  await expect(bloco(page)).toContainText('informe o consumo e o preço do combustível');
  await expect(bloco(page)).toContainText('informe de onde você sai em Configurações');
  await expect(botao(bloco(page), 'Usar minhas configurações')).toHaveCount(0);
  await expect(km(page)).toHaveValue('');

  await abrirConfiguracaoDoDeslocamento(page);
  await expect(titulo(page, 'Configurações')).toBeVisible();
  await expect(page).toHaveURL(/#\/config\/[0-9a-f-]{36}$/);
  const saida = secao(page, 'De onde você sai');
  await botao(saida, 'Usar minha localização').click();
  await expect(saida).toContainText('Você sai de: Cidade de Teste - SP.');
  const reverso = rede.pedidos.find((p) => p.url.pathname === '/reverse');
  expect(reverso?.url.searchParams.get('lat')).toBe('-23.604');
  await preencherVeiculo(page);

  await page.getByRole('link', { name: 'Voltar ao orçamento' }).click();
  await expect(page).toHaveURL(ENDERECO_COM_ID);
  await expect(titulo(page, 'Novo orçamento')).toBeVisible();
  await expect(campo(page, 'Nome do cliente')).toHaveValue(CLIENTE);
  await expect(barra(page)).toContainText('R$ 584,48');
  await botao(bloco(page), 'Usar minhas configurações').click();
  await expect(km(page)).toHaveValue('30');
  await expect(porDia(page)).toHaveValue('30,50');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 618,55');
  await expect(botao(bloco(page), 'Recalcular')).toHaveCount(0);

  // Combustível mais caro: o orçamento só muda quando a pessoa aceita recalcular.
  await alterarPrecoDoCombustivel(page, '8');
  await page.getByRole('link', { name: 'Voltar ao orçamento' }).click();
  await expect(porDia(page)).toHaveValue('30,50');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 618,55');

  let pergunta = confirmacao(page, false);
  await botao(bloco(page), 'Recalcular').click();
  expect(await pergunta).toMatch(/custo por dia: de R\$\s30,50 para R\$\s36,50/);
  await expect(porDia(page)).toHaveValue('30,50');
  pergunta = confirmacao(page, true);
  await botao(bloco(page), 'Recalcular').click();
  await pergunta;
  await expect(porDia(page)).toHaveValue('36,50');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 625,25');
  await expect(botao(bloco(page), 'Recalcular')).toHaveCount(0);
  await salvar(page);

  // O mesmo vale para o orçamento já salvo, aberto depois de outra mudança.
  await menu(page, 'Configurações');
  await expect(titulo(page, 'Configurações')).toBeFocused();
  await expect(page.getByRole('link', { name: 'Voltar ao orçamento' })).toHaveCount(0);
  const gastos = campo(secao(page, 'Veículo'), 'Outros gastos por dia (R$)');
  await gastos.fill('20');
  await expect(gastos).toHaveValue('20');
  await menu(page, 'Orçamentos');
  await expect(secao(page, 'Em andamento')).toHaveCount(0);
  await botao(page, `Abrir orçamento de ${CLIENTE}`).click();
  await expect(porDia(page)).toHaveValue('36,50');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 625,25');
  await expect(botao(bloco(page), 'Recalcular')).toBeVisible();

  // Apagar o local de saída também não mexe no que já foi calculado.
  await abrirConfiguracaoDoDeslocamento(page);
  await botao(secao(page, 'De onde você sai'), 'Apagar local de saída').click();
  await expect(secao(page, 'De onde você sai')).toContainText('Nenhum local de saída informado.');
  await page.getByRole('link', { name: 'Voltar ao orçamento' }).click();
  await expect(km(page)).toHaveValue('30');
  await expect(porDia(page)).toHaveValue('36,50');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 625,25');
  await expect(bloco(page).getByRole('alert')).toContainText('Agora não há estimativa.');

  await botao(bloco(page), 'Remover deslocamento').click();
  await expect(barra(page)).toContainText('R$ 584,48');
});

test('o deslocamento não cria rolagem horizontal em 320 px', async ({ page, rede }) => {
  await configurarViagem(page, rede);
  const larguraTotal = () => page.evaluate(() => document.documentElement.scrollWidth);
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await larguraTotal(), 'configurações').toBeLessThanOrEqual(320);

  await montarOrcamento(page);
  await botao(bloco(page), 'Usar minhas configurações').click();
  await expect(km(page)).toBeFocused();
  await dias(page).fill('3');
  await expect(bloco(page)).toContainText('R$ 91,50');
  expect(await larguraTotal(), 'orçamento com deslocamento').toBeLessThanOrEqual(320);
  const caixa = await bloco(page).boundingBox();
  expect((caixa?.x ?? 0) + (caixa?.width ?? Infinity)).toBeLessThanOrEqual(320);
});

async function trocarCidade(page: Page, cidade: string): Promise<void> {
  const regiao = secao(page, 'Região da obra');
  await campo(regiao, 'Cidade').fill(cidade);
  await botao(regiao, 'Usar cidade').click();
  await expect(regiao).toContainText(`Região: ${cidade} - SP.`);
}

test('trocar a região avisa que os km estimados são os antigos, até recalcular', async ({
  page,
  rede,
}) => {
  await configurarViagem(page, rede);
  // A outra cidade fica no dobro da distância do local de saída.
  const longe = { lat: '-23.396', lon: '-46.6' };
  rede.simular(ORIGEM.nominatim, mapaSimulado({ cidades: { [CIDADE_NOVA]: longe } }));
  await montarOrcamento(page);
  await botao(bloco(page), 'Usar minhas configurações').click();
  await expect(doResumo(page, 'Total')).toHaveText('R$ 618,55');
  const naRegiao = secao(page, 'Região da obra').getByText(
    'Atenção: os km do deslocamento são da região ou do local de saída anterior. Confira o bloco Deslocamento, em Custos.',
  );
  const noBloco = bloco(page).getByRole('alert');
  await expect(naRegiao).toHaveCount(0);
  await expect(noBloco).toHaveCount(0);

  await trocarCidade(page, CIDADE_NOVA);
  await expect(naRegiao).toBeVisible();
  await expect(noBloco).toHaveText(
    'Atenção: estes km são da região ou do local de saída anterior. A estimativa agora é de 60 km. Toque em Recalcular.',
  );
  // Avisa, mas não muda o valor sozinho.
  await expect(km(page)).toHaveValue('30');
  await expect(porDia(page)).toHaveValue('30,50');
  await expect(porDia(page)).toHaveAccessibleDescription('Calculado com os km anteriores.');
  await expect(bloco(page)).toContainText('Total do deslocamento (com os km anteriores): R$ 30,50');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 618,55');

  const pergunta = confirmacao(page, true);
  await botao(bloco(page), 'Recalcular').click();
  expect(await pergunta).toMatch(
    /km de ida e volta: de 30 para 60\n- custo por dia: de R\$\s30,50 para R\$\s48,50/,
  );
  await expect(km(page)).toHaveValue('60');
  await expect(porDia(page)).toHaveValue('48,50');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 638,65');
  await expect(naRegiao).toHaveCount(0);
  await expect(noBloco).toHaveCount(0);

  // Km digitado pela pessoa não é estimativa: trocar de região não alerta nem mexe.
  await km(page).fill('45');
  await trocarCidade(page, 'Cidade de Teste');
  await expect(km(page)).toHaveValue('45');
  await expect(km(page)).toHaveAccessibleDescription(
    'Digitado. A estimativa pela posição atual é 30 km; para usá-la, apague e recalcule.',
  );
  await expect(naRegiao).toHaveCount(0);
  await expect(noBloco).toHaveCount(0);
});

test('custo por dia digitado sobrevive ao Recalcular', async ({ page, rede }) => {
  await configurarViagem(page, rede);
  await montarOrcamento(page);
  await botao(bloco(page), 'Usar minhas configurações').click();
  await expect(km(page)).toBeFocused();
  await porDia(page).fill('45');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 634,74');

  // Combustível mais caro faz o Recalcular aparecer.
  await alterarPrecoDoCombustivel(page, '8');
  await page.getByRole('link', { name: 'Voltar ao orçamento' }).click();
  const pergunta = confirmacao(page, true);
  await botao(bloco(page), 'Recalcular').click();
  expect(await pergunta).toBe(
    'Recalcular o deslocamento? - dados do veículo atualizados\n\nO custo por dia que você digitou continua.',
  );
  await expect(botao(bloco(page), 'Recalcular')).toHaveCount(0);
  await expect(porDia(page)).toHaveValue('45');
  await expect(porDia(page)).toHaveAccessibleDescription(/^Valor digitado por você\./);
  await expect(doResumo(page, 'Total')).toHaveText('R$ 634,74');
});

test('digitar e apagar um campo do bloco não deixa pendência nem trava o PDF', async ({
  page,
}, info) => {
  await montarOrcamento(page);
  for (const [campoDoBloco, valor] of [
    [km, '20'],
    [dias, '2'],
    [porDia, '10'],
  ] as const) {
    await campoDoBloco(page).fill(valor);
    await expect(barra(page)).toContainText('Total parcial');
    await expect(botao(page, 'Gerar PDF')).toBeDisabled();

    await campoDoBloco(page).fill('');
    await expect(barra(page)).not.toContainText('Total parcial');
    await expect(barra(page)).toContainText('R$ 584,48');
    await expect(botao(bloco(page), 'Remover deslocamento')).toHaveCount(0);
    await expect(botao(page, 'Gerar PDF')).toBeEnabled();
  }
  // Com os detalhes, que é onde um extra esquecido apareceria.
  const pdf = await baixarPdf(page, artefato(info, 'sem-deslocamento.pdf'), { detalhado: true });
  const texto = textoDoPdf(pdf.bytes);
  expect(texto).not.toContain('Deslocamento');
  expect(texto).not.toContain('Equipamentoseoutros');
});

test('número não entendido devolve o preço de antes, ainda como referência', async ({ page }) => {
  await montarOrcamento(page);
  const preco = campo(grupo(page, 'Pintor'), 'Valor por hora (R$)');
  await expect(preco).toHaveValue('38,83');

  await preco.selectText();
  await preco.pressSequentially('4O,00'); // letra O no lugar do zero, tecla a tecla
  // No meio da digitação vale o "4".
  await expect(preco).toHaveAccessibleDescription(/Continua valendo: 4\./);
  await expect(barra(page)).not.toContainText('R$ 584,48');

  await preco.blur();
  await expect(
    page.getByText('Número não entendido. Escreva como 1.500,50. Continua valendo: 38,83.'),
  ).toBeVisible();
  // O texto recusado fica na caixa, marcado; o valor e a origem são os de antes.
  await expect(preco).toHaveValue('4O,00');
  await expect(preco).toHaveAttribute('aria-invalid', 'true');
  await expect(preco).toHaveAccessibleDescription(
    /Tabela de referência \(estimativa\): SINAPI 11\/2026 SP/,
  );
  await expect(preco).not.toHaveAccessibleDescription(/Digitado por você/);
  await expect(barra(page)).toContainText('R$ 584,48');
});

// --- posição do CEP (decisão 20) ------------------------------------------------------
// Saída e obra por CEP, na mesma cidade. A `location` da BrasilAPI é igual para os dois: só a
// busca por rua ou por CEP separa os pontos. Obra em -23,520 e saída 0,104° ao sul: 30 km.

const CIDADE = 'Cidade de Teste';
const CEP_SAIDA = '00000001';
const CEP_OBRA = '00000002';
const ENDERECO_DIGITADO = 'Travessa Digitada pelo Cliente, 999';
const NA_RUA_DA_SAIDA = { lat: '-23.624', lon: '-46.6' };
const NA_RUA_DA_OBRA = { lat: '-23.52', lon: '-46.6' };
const APROXIMADA = 'Posição aproximada, pelo centro da cidade.';
const LOJAS_APROXIMADAS = 'Posição pelo centro da cidade: as distâncias são aproximadas.';

/** Cada CEP devolve a sua rua; a posição que a BrasilAPI dá é a mesma. */
function simularCeps(rede: Rede, saida: string, obra: string, mapa: Mapa = {}): void {
  const ruas: Record<string, string> = { [CEP_SAIDA]: saida, [CEP_OBRA]: obra };
  rede.simular(ORIGEM.brasilapi, ({ url }) =>
    cepSimulado(CIDADE, 'SP', ruas[url.pathname.slice(-8)]),
  );
  rede.simular(ORIGEM.nominatim, mapaSimulado(mapa));
}

async function configurarSaida(page: Page): Promise<void> {
  await page.goto('./#/config');
  await saidaPorCep(page, CEP_SAIDA, CIDADE, 'SP');
  await preencherVeiculo(page);
}

/** Orçamento com o endereço da obra digitado e a região pelo CEP. */
async function obraPorCep(page: Page): Promise<void> {
  await novoOrcamento(page);
  await preencherOpcional(page, 'Endereço da obra', ENDERECO_DIGITADO);
  const regiao = secao(page, 'Região da obra');
  await campo(regiao, 'CEP').fill(CEP_OBRA);
  await botao(regiao, 'Buscar CEP').click();
  await expect(regiao).toContainText(`Região: ${CIDADE} - SP.`);
  await adicionarComodo(page);
  await adicionarServico(page);
}

/** Busca as lojas e devolve a consulta enviada ao Overpass. */
async function consultaDeLojas(page: Page, rede: Rede): Promise<string> {
  const lojas = secao(page, 'Lojas próximas');
  await botao(lojas, 'Buscar lojas').click();
  await expect(lojas).toContainText('Lojas encontradas: 3.');
  const pedido = rede.pedidos.find((p) => p.origem === ORIGEM.overpass);
  return new URLSearchParams(pedido?.corpo).get('data') ?? '';
}

function semEnderecoDigitado(rede: Rede): void {
  expect(rede.pedidos.length).toBeGreaterThan(0);
  for (const pedido of rede.pedidos) expect(legivel(pedido)).not.toContain('Digitada');
}

test('dois CEPs da mesma cidade, em ruas diferentes, dão km e lojas a partir da rua', async ({
  page,
  rede,
}) => {
  simularCeps(rede, 'Rua da Saída', 'Rua da Obra', {
    ruas: { 'Rua da Saída': NA_RUA_DA_SAIDA, 'Rua da Obra': NA_RUA_DA_OBRA },
  });
  await configurarSaida(page);
  await expect(page.getByText(APROXIMADA)).toHaveCount(0);
  await obraPorCep(page);
  await expect(page.getByText(APROXIMADA)).toHaveCount(0);

  await botao(bloco(page), 'Usar minhas configurações').click();
  await expect(km(page)).toHaveValue('30');
  await expect(porDia(page)).toHaveValue('30,50');

  expect(await consultaDeLojas(page, rede)).toContain('(around:5000,-23.520,-46.600)');
  const lojas = secao(page, 'Lojas próximas');
  await expect(lojas).toContainText('Distâncias em linha reta, a partir do CEP.');
  await expect(lojas.getByText(LOJAS_APROXIMADAS)).toHaveCount(0);
  semEnderecoDigitado(rede);
});

test('rua que o mapa não tem cai na busca pelo CEP', async ({ page, rede }) => {
  simularCeps(rede, 'Rua da Saída', 'Rua Fora do Mapa', {
    ruas: { 'Rua da Saída': NA_RUA_DA_SAIDA },
    ceps: { '00000-002': { ...NA_RUA_DA_OBRA, cidade: CIDADE, uf: 'SP' } },
  });
  await configurarSaida(page);
  await obraPorCep(page);
  await expect(page.getByText(APROXIMADA)).toHaveCount(0);
  const buscas = rede.pedidos
    .filter((p) => p.origem === ORIGEM.nominatim)
    .map((p) => p.url.searchParams.get('street') ?? p.url.searchParams.get('postalcode'));
  expect(buscas).toEqual(['Rua da Saída', 'Rua Fora do Mapa', '00000-002']);

  await botao(bloco(page), 'Usar minhas configurações').click();
  await expect(km(page)).toHaveValue('30');
  expect(await consultaDeLojas(page, rede)).toContain('(around:5000,-23.520,-46.600)');
  semEnderecoDigitado(rede);
});

test('sem rua nem CEP no mapa, a tela avisa que a posição é do centro e pede os km', async ({
  page,
  rede,
}) => {
  simularCeps(rede, 'Rua Fora do Mapa', 'Outra Rua Fora do Mapa');
  await configurarSaida(page);
  await expect(secao(page, 'De onde você sai').getByText(APROXIMADA)).toBeVisible();

  await obraPorCep(page);
  await expect(secao(page, 'Região da obra').getByText(APROXIMADA)).toBeVisible();
  await expect(bloco(page)).toContainText('Posição pelo centro da cidade: digite os km.');
  await expect(km(page)).toHaveValue('');

  expect(await consultaDeLojas(page, rede)).toContain('(around:5000,-23.500,-46.600)');
  const lojas = secao(page, 'Lojas próximas');
  await expect(lojas.getByText(LOJAS_APROXIMADAS)).toBeVisible();
  await expect(lojas).toContainText('Distâncias em linha reta, a partir do centro da cidade.');
  semEnderecoDigitado(rede);
});
