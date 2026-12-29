// Orçamento do começo ao fim, salvar/descartar/excluir e cópia de segurança.
//
// Contas conferidas à mão (SINAPI 11/2026, SP; despesas 4%, lucro 7,4%):
//   parede: 2 × (4 + 3) × 2,5 − 0,9 × 2,1 = 33,11 m²
//   tinta: 33,11 × 0,2285 = 7,5656 L -> 8 × 1 L × 31,96 = 255,68
//   pintor: 33,11 × 0,1631 = 5,40 h × 38,83 = 209,68
//   servente: 33,11 × 0,0544 = 1,80 h × 32,18 = 57,92
//   só SINAPI: 523,28 + 20,93 + 40,27 = 584,48
//   + andaime 150,00: 673,28 + 26,93 + 51,82 = 752,03
//
// Andaime sugerido (SINAPI 11/2026, SP), sobre os mesmos 523,28:
//   aluguel 120 m² x mês × 21,00 = 2.520,00: 3.043,28 + 121,73 + 234,21 = 3.399,22
//   + montagem 60 m² × 26,69 = 1.601,40: 4.644,68 + 185,79 + 357,45 = 5.187,92
//   + lata 3,6 L a 90 (3 latas = 270): 687,60 + 27,50 + 52,92 = 768,02
//   + lata 0,9 L a 30 (2 × 3,6 + 1 × 0,9 = 210): 627,60 + 25,10 + 48,30 = 701,00
//   + imposto 6% por dentro: 701,00 ÷ 0,94 = 745,74 (imposto 44,74)
//
// Na proposta ao cliente: materiais 210,00 e mão de obra 745,74 − 210,00 = 535,74. Com os
// detalhes: 210,00 + andaime 150,00 + mão de obra 385,74 = 745,74.
// Proposta do andaime sugerido: materiais 255,68 e mão de obra 5.187,92 − 255,68 = 4.932,24;
// com os detalhes, andaime 4.121,40 e mão de obra 810,84.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Dialog } from '@playwright/test';
import type { Orcamento } from '../src/tipos';
import {
  ENDERECO_COM_ID,
  PINTURA,
  PRECO_POR_LITRO,
  TINTA,
  adicionarComodo,
  adicionarExtra,
  adicionarLata,
  adicionarServico,
  aparelhoSemEspaco,
  artefato,
  baixarPdf,
  barra,
  botao,
  caixaDeDetalhes,
  campo,
  confirmacao,
  doResumo,
  expect,
  exportar,
  foto,
  grupo,
  irParaTela,
  menu,
  naoEncoberto,
  novoOrcamento,
  salvar,
  salvarSimples,
  secao,
  semCustosInternos,
  test,
  titulo,
  usarCidade,
} from './apoio';
import { paginasDoPdf, textoDoPdf } from './pdf';

const CLIENTE = 'João Conceição (teste)';
const SELADOR = 'Selador acrílico em parede interna';
const SELADOR_TETO = 'Selador acrílico em teto';

test('orçamento com preço pendente, SINAPI, preço digitado e lata real; mesmo total na tela, no PDF e depois de reabrir', async ({
  page,
  context,
}, info) => {
  await novoOrcamento(page);
  await campo(page, 'Nome do cliente').fill(CLIENTE);
  await campo(page, 'Contato do cliente').fill('(00) 00000-0000');
  await campo(page, 'Endereço da obra').fill('Rua Fictícia, 123');
  await adicionarComodo(page);
  await adicionarServico(page);
  await expect(secao(page, 'Serviços')).toContainText('Área calculada: 33,11 m²');

  // Sem região não há preço: nada vira zero e o PDF fica bloqueado.
  await expect(barra(page)).toContainText('Total parcial');
  await expect(barra(page)).toContainText('Pendente');
  await expect(doResumo(page, 'Total parcial')).toHaveText('Pendente');
  await expect(doResumo(page, 'Materiais')).toHaveText('Pendente');
  await expect(botao(barra(page), 'Ver 3 pendências')).toBeVisible();
  await expect(grupo(page, TINTA)).toContainText('Preço pendente');
  await expect(botao(page, 'Gerar PDF')).toBeDisabled();

  // Preços da tabela de referência, com procedência.
  await usarCidade(page);
  const lata = campo(grupo(page, TINTA), PRECO_POR_LITRO);
  await expect(lata).toHaveValue('31,96');
  await expect(lata).toHaveAccessibleDescription(/Tabela de referência.*SINAPI 11\/2026 SP/);
  await expect(campo(grupo(page, 'Pintor'), 'Valor por hora (R$)')).toHaveValue('38,83');
  await expect(campo(grupo(page, 'Servente'), 'Valor por hora (R$)')).toHaveValue('32,18');
  await expect(grupo(page, TINTA)).toContainText('Precisa comprar: 8 L.');
  await expect(grupo(page, TINTA)).toContainText('R$ 255,68');
  await expect(grupo(page, TINTA)).toContainText('Estimativa');
  await expect(secao(page, 'Custos')).toContainText('5,4 h × R$ 38,83');
  await expect(secao(page, 'Custos')).toContainText('1,8 h × R$ 32,18');
  for (const [nome, valor] of [
    ['Materiais', 'R$ 255,68'],
    ['Mão de obra', 'R$ 267,60'],
    ['Custo direto', 'R$ 523,28'],
    ['Despesas', 'R$ 20,93'],
    ['Lucro', 'R$ 40,27'],
    ['Imposto', 'R$ 0,00'],
    ['Total', 'R$ 584,48'],
  ] as const) {
    await expect(doResumo(page, nome)).toHaveText(valor);
  }

  // Item sem preço volta a bloquear; "Resolver" leva ao campo, à vista acima da barra.
  await adicionarExtra(page);
  await expect(barra(page)).toContainText('Total parcial');
  await expect(barra(page)).toContainText('R$ 584,48');
  await expect(doResumo(page, 'Extras')).toHaveText('Pendente');
  await expect(botao(page, 'Gerar PDF')).toBeDisabled();
  await botao(page, 'Resolver: Andaime: falta o preço').click();
  const andaime = campo(grupo(page, 'Extra 1'), 'Preço unitário do extra (R$)');
  await expect(andaime).toBeFocused();
  await naoEncoberto(page, andaime);
  await andaime.fill('150');
  await expect(andaime).toHaveAccessibleDescription(/Digitado por você em \d{2}\/\d{2}\/\d{4}/);
  await expect(doResumo(page, 'Total')).toHaveText('R$ 752,03');

  // Preço de lata real substitui a referência e a combinação mais barata é escolhida.
  const novaLata = grupo(page, TINTA).getByRole('form', { name: `Nova lata de ${TINTA}` });
  await botao(novaLata, '3,6 L').click();
  await expect(campo(novaLata, 'Tamanho da lata (L)')).toHaveValue('3,6');
  await adicionarLata(page, '3,6', '90', 'Tintas Fictícias');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 768,02');
  await adicionarLata(page, '0,9', '30', 'Tintas Fictícias');
  await expect(grupo(page, TINTA)).toContainText('Comprar: 2 × 3,6 L + 1 × 0,9 L.');
  await expect(grupo(page, TINTA)).toContainText('R$ 210,00');
  await expect(grupo(page, TINTA)).not.toContainText('Estimativa');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 701,00');

  await campo(page, 'Imposto (% sobre o preço)').fill('6');
  await expect(doResumo(page, 'Imposto')).toHaveText('R$ 44,74');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 745,74');
  await expect(barra(page)).toContainText('R$ 745,74');
  await expect(barra(page).getByText('Total', { exact: true })).toBeVisible();

  const chavePix = randomUUID();
  const email = 'pagamentos.exemplo.profissional@teste.invalid';
  expect(chavePix).toHaveLength(36);
  expect(email).toHaveLength(45);
  await campo(page, 'Condições de pagamento').fill(
    `50% no início (teste). Pix: ${chavePix} | E-mail: ${email}`,
  );
  await secao(page, 'Resumo').getByText('Seus dados no PDF').click();
  await campo(secao(page, 'Resumo'), 'Seu nome ou empresa').fill('Prestador Fictício');

  await salvar(page);
  await expect(page).toHaveURL(ENDERECO_COM_ID);
  const endereco = page.url();
  await foto(page, info, 'orcamento');

  const contem = (texto: string, trechos: string[]) => {
    for (const trecho of trechos) expect(texto, `"${trecho}" no PDF`).toContain(trecho);
  };
  const naoContem = (texto: string, trechos: string[]) => {
    semCustosInternos(texto);
    for (const trecho of trechos) {
      expect(texto, `"${trecho}" não pode estar no PDF`).not.toContain(trecho);
    }
  };
  const semContrato = (texto: string) => {
    expect(texto).not.toMatch(/assinatura|aprovo|aprovação|responsabilidades|oquenãoestálistadoacima/i);
    expect(texto).not.toMatch(/inícioprevisto:|términoprevisto:/i);
  };
  const conferirResumoSemRepeticao = (texto: string, prazo?: string) => {
    expect(texto.match(/Validade/g)).toHaveLength(1);
    expect(texto).not.toMatch(/válidopor|acontardorecebimentodesteorçamento/i);
    expect(texto.match(/Prazoestimado/g) ?? []).toHaveLength(prazo ? 1 : 0);
    if (prazo) expect(texto.split(prazo)).toHaveLength(2);
  };
  const conferirPagamento = (bytes: Buffer) => {
    const literal = textoDoPdf(bytes, { preservarEspacos: true });
    expect(literal, 'chave Pix inteira no PDF').toContain(chavePix);
    expect(literal, 'e-mail inteiro no PDF').toContain(email);
  };
  const conferirPdf = async (arquivo: string) => {
    // O padrão é a proposta: o que foi combinado e o valor, sem a conta por dentro.
    const pdf = await baixarPdf(page, artefato(info, `${arquivo}.pdf`));
    expect(pdf.nome).toMatch(/^orcamento-joao-conceicao-teste-\d{4}-\d{2}-\d{2}-\d{6}\.pdf$/);
    expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    conferirPagamento(pdf.bytes);
    const paginas = paginasDoPdf(pdf.bytes);
    const proposta = paginas.join('');
    const resumo = paginas[0]?.split('Cliente')[0] ?? '';
    contem(resumo, [
      'Total', 'R$745,74', 'Mãodeobra', 'R$535,74', 'Materiais', 'R$210,00', 'Validade', '10dias',
    ]);
    expect(proposta.match(/R\$745,74/g)).toHaveLength(1);
    expect(proposta).not.toMatch(/Valor(?:Mãodeobra|Materiais|Total)/);
    conferirResumoSemRepeticao(proposta); // ainda sem prazo calculado pela equipe
    semContrato(proposta);
    contem(proposta, [
      'Orçamentodepintura',
      'JoãoConceição(teste)',
      'PrestadorFictício',
      'CidadedeTeste/SP',
      'Pinturacomtintaacrílicanasparedes,2demãos',
      'Tambémincluído',
      'Andaime',
      'Materiaisincluídosnovalor.',
      'Informações',
      'Condiçõesdepagamento:',
      '50%noinício(teste)',
    ]);
    naoContem(proposta, [
      'TintasFictícias',
      'embalagem',
      'Necessário',
      '33,11',
      'R$90,00',
      'R$150,00',
      'R$267,60',
      'R$385,74',
      'R$118,14',
    ]);

    // Só quem liga os detalhes leva quantidades e preços; a mão de obra é uma linha só.
    const comCustos = await baixarPdf(page, artefato(info, `${arquivo}-detalhado.pdf`), {
      detalhado: true,
    });
    conferirPagamento(comCustos.bytes);
    const paginasDetalhadas = paginasDoPdf(comCustos.bytes);
    const detalhado = paginasDetalhadas.join('');
    const resumoDetalhado = paginasDetalhadas[0]?.split('Cliente')[0] ?? '';
    const totalNoResumo = /Total(R\$[\d.]+,\d{2})/.exec(resumoDetalhado)?.[1];
    const totalNoQuadroValor = /Valor(?:Materiais|Equipamentoseoutros|Mãodeobra).*?Total(R\$[\d.]+,\d{2})/
      .exec(detalhado)?.[1];
    expect(totalNoResumo).toBe('R$745,74');
    expect(totalNoQuadroValor, 'total do quadro Valor ao fim do detalhado').toBe(totalNoResumo);
    expect(detalhado.match(/R\$745,74/g)).toHaveLength(2);
    conferirResumoSemRepeticao(detalhado);
    semContrato(detalhado);
    contem(detalhado, [
      'Custodosmateriais',
      'Quantidadeepreço',
      'Tintaacrílicapremiumbrancafosca',
      '33,11m²',
      '2×embalagemde3,6LaR$90,00',
      '1×embalagemde0,9LaR$30,00',
      'R$210,00',
      'Equipamentoseoutros',
      '1un×R$150,00',
      'Mãodeobra',
      'R$385,74',
    ]);
    naoContem(detalhado, ['TintasFictícias', 'R$267,60', '5,4h', 'R$535,74', 'R$118,14']);
  };
  await expect(caixaDeDetalhes(page)).not.toBeChecked();
  await conferirPdf('orcamento');

  await menu(page, 'Orçamentos');
  const cartao = page.locator('main').getByRole('listitem').filter({ hasText: CLIENTE });
  await expect(cartao).toContainText('R$ 745,74');
  await foto(page, info, 'lista');
  await page.reload();
  await botao(page, `Abrir orçamento de ${CLIENTE}`).click();
  await expect(barra(page)).toContainText('R$ 745,74');
  await conferirPdf('orcamento-reaberto');

  // Aba nova: só o que foi salvo no aparelho.
  const aba = await context.newPage();
  await aba.goto(endereco);
  await expect(barra(aba)).toContainText('R$ 745,74');
  await expect(campo(aba, 'Nome do cliente')).toHaveValue(CLIENTE);

  // Com equipe e prazo, mantém o mesmo preço fechado e exibe os três dados no resumo.
  await aba.evaluate((id) => {
    const chave = `orc:v1:orcamento:${id}`;
    const registro = localStorage.getItem(chave);
    if (!registro) throw new Error('O orçamento salvo não foi encontrado');
    const salvo = JSON.parse(registro) as Orcamento;
    const comPrazo: Orcamento = {
      ...salvo,
      versao: 2,
      valorFinal: 74_574,
      equipe: {
        voce: 20_000,
        outros: [],
        transporteDia: 0,
        alimentacaoDia: 0,
        despesasDia: 0,
        jornadaH: 8,
        rendimentoExtraPct: 80,
        diasInformados: 3,
      },
    };
    localStorage.setItem(chave, JSON.stringify(comPrazo));
  }, new URL(endereco).hash.replace('#/orcamento/', ''));
  await aba.reload();
  await expect(barra(aba)).toContainText('R$ 745,74');
  const pdfComPrazo = await baixarPdf(aba, artefato(info, 'orcamento-com-prazo.pdf'));
  const paginasComPrazo = paginasDoPdf(pdfComPrazo.bytes);
  const resumoComPrazo = paginasComPrazo[0]?.split('Cliente')[0] ?? '';
  contem(resumoComPrazo, [
    'Total', 'R$745,74', 'Mãodeobra', 'R$535,74', 'Materiais', 'R$210,00',
    'Prazoestimado', '3diasdeobra', 'Validade', '10dias',
  ]);
  const propostaComPrazo = paginasComPrazo.join('');
  conferirResumoSemRepeticao(propostaComPrazo, '3diasdeobra');
  semContrato(propostaComPrazo);

  await campo(aba, 'Condições de pagamento').fill('A combinar');
  const pdfACombinar = await baixarPdf(aba, artefato(info, 'orcamento-pagamento-a-combinar.pdf'));
  expect(textoDoPdf(pdfACombinar.bytes, { preservarEspacos: true })).toContain('A combinar');
  expect(textoDoPdf(pdfACombinar.bytes)).toContain('Condiçõesdepagamento:Acombinar');

  await menu(page, 'Configurações');
  await foto(page, info, 'configuracoes');
});

test('sem espaço no aparelho, o orçamento em edição não se perde', async ({ page }) => {
  const encher = await aparelhoSemEspaco(page);
  const aviso = page.getByText(/O rascunho não está sendo guardado neste aparelho/);
  const nome = campo(page, 'Nome do cliente');

  await novoOrcamento(page);
  await nome.fill('Cliente Antes');
  await expect(page).toHaveURL(ENDERECO_COM_ID); // o rascunho foi gravado
  await encher(true);
  await nome.fill('Cliente Sem Espaço');
  await expect(aviso).toBeVisible();

  const pergunta = confirmacao(page, false);
  await menu(page, 'Configurações');
  expect(await pergunta).toContain('as alterações se perdem');
  await expect(page).toHaveURL(ENDERECO_COM_ID);
  await expect(nome).toHaveValue('Cliente Sem Espaço');

  await botao(page, 'Salvar orçamento').click();
  await expect(
    page.getByText('Não foi possível gravar neste aparelho (sem espaço ou bloqueado).'),
  ).toBeVisible();
  await expect(nome).toHaveValue('Cliente Sem Espaço');

  await encher(false);
  await salvar(page);
  await expect(aviso).toHaveCount(0);
  await page.reload();
  await expect(nome).toHaveValue('Cliente Sem Espaço');
});

test('serviço em todos os ambientes só entra depois de confirmado', async ({ page }) => {
  const PISO = 'Pintura de piso com tinta acrílica premium e selador';
  await novoOrcamento(page);
  for (const numero of [1, 2]) {
    await botao(page, 'Adicionar ambiente').click();
    const ambiente = grupo(page, `Ambiente ${numero}`);
    await ambiente.getByRole('radio', { name: 'Área direta' }).click();
    await campo(ambiente, 'Área (m²)').fill('10');
  }
  const formulario = page.getByRole('form', { name: 'Adicionar serviço' });
  await campo(formulario, 'Ambiente').selectOption({ label: 'Todos os ambientes' });
  const cartoes = page.getByRole('group', { name: new RegExp(`^${PISO}:`) });

  let pergunta = confirmacao(page, false);
  await adicionarServico(page, PISO);
  expect(await pergunta).toBe(
    `confirm: Confirme antes de adicionar:\n\n- ${PISO}: vai entrar em Ambiente 1, Ambiente 2. ` +
      'Para incluir em um só, cancele e escolha o ambiente.\n\nAdicionar mesmo assim?',
  );
  await expect(formulario).toContainText('Nada foi adicionado.');
  await expect(cartoes).toHaveCount(0);

  pergunta = confirmacao(page, true);
  await adicionarServico(page, PISO);
  await pergunta;
  await expect(cartoes).toHaveCount(2);
});

test('descartar e excluir pedem confirmação', async ({ page }) => {
  await novoOrcamento(page);
  await campo(page, 'Nome do cliente').fill('Cliente Descartável');

  let pergunta = confirmacao(page, false);
  await botao(page, 'Descartar orçamento').click();
  expect(await pergunta).toBe('confirm: Descartar este orçamento? Não dá para desfazer.');
  await expect(campo(page, 'Nome do cliente')).toHaveValue('Cliente Descartável');

  pergunta = confirmacao(page, true);
  await botao(page, 'Descartar orçamento').click();
  await pergunta;
  await expect(page.getByText('Nenhum orçamento neste aparelho.')).toBeVisible();

  await salvarSimples(page, 'Cliente Original');
  await campo(page, 'Nome do cliente').fill('Cliente Alterado');
  pergunta = confirmacao(page, true);
  await botao(page, 'Descartar alterações').click();
  expect(await pergunta).toBe('confirm: Descartar as alterações e manter o orçamento salvo?');
  await expect(page.getByRole('listitem').filter({ hasText: 'Cliente Original' })).toBeVisible();
  await expect(page.getByText('Cliente Alterado')).toHaveCount(0);
  await botao(page, 'Abrir orçamento de Cliente Original').click();
  await expect(campo(page, 'Nome do cliente')).toHaveValue('Cliente Original');
  await menu(page, 'Orçamentos');

  const excluir = botao(page, 'Excluir orçamento de Cliente Original');
  pergunta = confirmacao(page, false);
  await excluir.click();
  expect(await pergunta).toBe(
    'confirm: Excluir o orçamento de Cliente Original? Não dá para desfazer.',
  );
  await expect(excluir).toBeVisible();

  pergunta = confirmacao(page, true);
  await excluir.click();
  await pergunta;
  await expect(page.getByText('Nenhum orçamento neste aparelho.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Nenhum orçamento neste aparelho.')).toBeVisible();

  await salvarSimples(page, 'Cliente Excluído');
  pergunta = confirmacao(page, false);
  await botao(page, 'Excluir orçamento').click();
  await pergunta;
  await expect(titulo(page, 'Orçamento')).toBeVisible();
  pergunta = confirmacao(page, true);
  await botao(page, 'Excluir orçamento').click();
  expect(await pergunta).toBe('confirm: Excluir este orçamento? Não dá para desfazer.');
  await expect(page.getByText('Nenhum orçamento neste aparelho.')).toBeVisible();
});

test('dois rascunhos não se misturam ao usar o botão voltar', async ({ page }) => {
  await salvarSimples(page, 'Cliente A');
  const enderecoA = page.url();
  await salvarSimples(page, 'Cliente B');
  const enderecoB = page.url();
  const nome = campo(page, 'Nome do cliente');

  await irParaTela(page, enderecoA, 'Orçamento');
  await nome.fill('A em edição');
  await irParaTela(page, enderecoB, 'Orçamento');
  await expect(nome).toHaveValue('Cliente B');
  await nome.fill('B em edição');

  await page.goBack();
  await expect(page).toHaveURL(enderecoA);
  await expect(nome).toHaveValue('A em edição');
  await page.goForward();
  await expect(page).toHaveURL(enderecoB);
  await expect(nome).toHaveValue('B em edição');
  await page.goBack();
  await expect(nome).toHaveValue('A em edição');
});

test('rascunho de orçamento salvo sobrevive a fechar a aba', async ({ page, context }) => {
  await salvarSimples(page, 'Cliente A');
  const endereco = page.url();
  await campo(page, 'Nome do cliente').fill('A em edição');
  await page.close();

  const outra = await context.newPage();
  await outra.goto(endereco);
  await expect(campo(outra, 'Nome do cliente')).toHaveValue('A em edição');
  await menu(outra, 'Orçamentos');
  await expect(secao(outra, 'Em andamento')).toContainText(
    'Alterações guardadas automaticamente neste aparelho.',
  );
});

test('orçamento não salvo vira rascunho na lista: retomar, abrir outro em branco e descartar', async ({
  page,
  context,
}) => {
  await novoOrcamento(page);
  await expect(page).toHaveURL(/#\/orcamento\/novo$/);
  await campo(page, 'Nome do cliente').fill('Cliente Rascunho');
  // Depois da primeira edição o endereço é o do orçamento: recarregar reabre este.
  await expect(page).toHaveURL(ENDERECO_COM_ID);
  await page.reload();
  await expect(campo(page, 'Nome do cliente')).toHaveValue('Cliente Rascunho');
  await page.close();

  const outra = await context.newPage();
  await outra.goto('./#/orcamentos');
  const rascunhos = secao(outra, 'Em andamento');
  await expect(rascunhos).toContainText('Orçamento guardado automaticamente neste aparelho.');

  // "Novo orçamento" não pergunta nada, abre em branco e mantém o rascunho.
  const perguntas: string[] = [];
  const recusar = (dialogo: Dialog) => {
    perguntas.push(dialogo.message());
    void dialogo.dismiss();
  };
  outra.on('dialog', recusar);
  await botao(outra, 'Novo orçamento').click();
  await expect(campo(outra, 'Nome do cliente')).toHaveValue('');
  await menu(outra, 'Orçamentos');
  await expect(rascunhos.getByRole('listitem')).toHaveCount(1);
  await botao(outra, 'Retomar rascunho de Cliente Rascunho').click();
  await expect(campo(outra, 'Nome do cliente')).toHaveValue('Cliente Rascunho');
  expect(perguntas).toEqual([]);
  outra.off('dialog', recusar);

  await menu(outra, 'Orçamentos');
  const descartar = botao(outra, 'Descartar rascunho de Cliente Rascunho');
  let pergunta = confirmacao(outra, false);
  await descartar.click();
  expect(await pergunta).toBe(
    'confirm: Descartar o rascunho de Cliente Rascunho? Não dá para desfazer.',
  );
  await expect(descartar).toBeVisible();
  pergunta = confirmacao(outra, true);
  await descartar.click();
  await pergunta;
  await expect(rascunhos).toHaveCount(0);
  await outra.reload();
  await expect(outra.getByText('Nenhum orçamento neste aparelho.')).toBeVisible();
  await expect(rascunhos).toHaveCount(0);
});

interface Copia {
  formato: string;
  versao: number;
  orcamentos: {
    id: string;
    cliente: { nome: string };
    extras: { preco: { origem: unknown } }[];
  }[];
}

test('exportar e importar, sem sobrescrever e sem aceitar link perigoso', async ({ page }) => {
  await salvarSimples(page, 'Cliente Exportado');
  await menu(page, 'Configurações');
  const baixado = await exportar(page);
  expect(baixado.suggestedFilename()).toMatch(/^orcamentos-\d{4}-\d{2}-\d{2}\.json$/);
  const bytes = await readFile(await baixado.path());
  const copia = JSON.parse(bytes.toString('utf8')) as Copia;
  expect(copia.formato).toBe('orcamentos-de-pintura');
  expect(copia.versao).toBe(1);
  expect(copia.orcamentos.map((o) => o.cliente.nome)).toEqual(['Cliente Exportado']);

  await menu(page, 'Orçamentos');
  const pergunta = confirmacao(page, true);
  await botao(page, 'Excluir orçamento de Cliente Exportado').click();
  await pergunta;

  await menu(page, 'Configurações');
  const importar = (conteudo: Buffer) =>
    campo(page, 'Importar orçamentos (arquivo .json)').setInputFiles({
      name: 'copia.json',
      mimeType: 'application/json',
      buffer: conteudo,
    });
  await importar(bytes);
  await expect(page.getByText('Importados: 1. Ignorados (repetidos ou inválidos): 0.')).toBeVisible();
  await importar(bytes);
  await expect(page.getByText('Importados: 0. Ignorados (repetidos ou inválidos): 1.')).toBeVisible();
  await importar(Buffer.from('isto não é json'));
  await expect(page.getByText('O arquivo não é um JSON válido.')).toBeVisible();

  await menu(page, 'Orçamentos');
  await expect(page.locator('main').getByRole('listitem').filter({ hasText: 'Cliente Exportado' })).toContainText(
    'R$ 111,70',
  );

  // Arquivo adulterado: endereço "javascript:" não pode virar link.
  const [orcamento] = copia.orcamentos;
  expect(orcamento).toBeDefined();
  if (!orcamento) return;
  orcamento.id = 'importado-adulterado';
  orcamento.cliente.nome = 'Cliente Adulterado';
  const [extra] = orcamento.extras;
  if (extra) {
    extra.preco.origem = {
      tipo: 'loja',
      nome: 'Loja Fictícia',
      url: 'javascript:alert(1)',
      data: '2026-01-01',
    };
  }
  await menu(page, 'Configurações');
  await importar(Buffer.from(JSON.stringify(copia)));
  await expect(page.getByText('Importados: 1.')).toBeVisible();
  await menu(page, 'Orçamentos');
  await botao(page, 'Abrir orçamento de Cliente Adulterado').click();
  await expect(campo(grupo(page, 'Extra 1'), 'Preço unitário do extra (R$)')).toHaveValue('100');
  await expect(page.locator('a[href^="javascript:" i]')).toHaveCount(0);
});

test('preço digitado como "1.500" vale mil e quinhentos reais', async ({ page }) => {
  await novoOrcamento(page);
  await campo(page, 'Nome do cliente').fill('Cliente Milhar');
  await adicionarExtra(page);
  await campo(page, 'Despesas (% sobre o custo)').fill('0');
  await campo(page, 'Lucro (% sobre o custo)').fill('0');
  const preco = campo(grupo(page, 'Extra 1'), 'Preço unitário do extra (R$)');
  await preco.pressSequentially('1.500'); // tecla a tecla, como no celular
  await expect(preco).toHaveValue('1.500');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 1.500,00');
  await expect(barra(page)).toContainText('R$ 1.500,00');
  await salvar(page);
  await page.reload();
  await expect(barra(page)).toContainText('R$ 1.500,00');
});

// Cômodo 4 × 3 × 2,5 sem vãos, selador em paredes (35 m²) e no teto (12 m²), que tem serviço
// e horas próprios: 47 × 0,1666 = 7,8302 L -> 8 × 11,54 = 92,32;
//   pintor 35 × 0,0666 + 12 × 0,0927 = 3,44 h = 133,58;
//   servente 35 × 0,0222 + 12 × 0,0309 = 1,15 h = 37,01; 262,91 + 10,52 + 20,23 = 293,66.
// Os mesmos 47 m² como área direta, só com o de parede: pintor 3,13 h = 121,54;
// servente 1,04 h = 33,47; 247,33 + 9,89 + 19,03 = 276,25.
test('trocar cômodo, área e cômodo pede confirmação e não cobra em dobro', async ({ page }) => {
  let aceitar = true;
  const perguntas: string[] = [];
  page.on('dialog', (dialogo) => {
    perguntas.push(dialogo.message());
    void (aceitar ? dialogo.accept() : dialogo.dismiss());
  });

  await novoOrcamento(page);
  await usarCidade(page);
  await botao(page, 'Adicionar ambiente').click();
  const ambiente = grupo(page, 'Ambiente 1');
  const formulario = page.getByRole('form', { name: 'Adicionar serviço' });
  const cartoes = page.getByRole('group', {
    name: new RegExp(`^(${SELADOR}|${SELADOR_TETO}): Ambiente 1,`),
  });
  const total = doResumo(page, 'Total');
  const medirComodo = async () => {
    await campo(ambiente, 'Comprimento (m)').fill('4');
    await campo(ambiente, 'Largura (m)').fill('3');
    await campo(ambiente, 'Pé-direito (m)').fill('2,5');
  };
  // "Onde no cômodo" só aparece com o serviço escolhido e guarda o último valor.
  const adicionarSelador = async (onde: 'paredes' | 'teto') => {
    await campo(formulario, 'Serviço ou conjunto pronto').selectOption({ label: SELADOR });
    await campo(formulario, 'Onde no cômodo').selectOption(onde);
    await botao(formulario, 'Adicionar serviço').click();
  };
  const pintarComodo = async () => {
    await adicionarSelador('paredes');
    await adicionarSelador('teto');
    await expect(cartoes).toHaveCount(2);
    // No teto entra o serviço de teto, e não o de parede com as horas de parede.
    await expect(grupo(page, `${SELADOR_TETO}: Ambiente 1, teto`)).toBeVisible();
    await expect(total).toHaveText('R$ 293,66');
  };

  await medirComodo();
  await pintarComodo();
  // Repetir o mesmo serviço na mesma superfície não cria outro.
  await adicionarSelador('teto');
  await expect(formulario).toContainText('Nada foi adicionado.');
  await expect(formulario).toContainText('já está no orçamento');
  await expect(cartoes).toHaveCount(2);

  const direta = ambiente.getByRole('radio', { name: 'Área direta' });
  const comodo = ambiente.getByRole('radio', { name: 'Medidas do cômodo' });

  // Recusar mantém tudo como estava.
  aceitar = false;
  await direta.click();
  expect(perguntas).toHaveLength(1);
  expect(perguntas[0]).toContain('Trocar o jeito de medir "Ambiente 1"?');
  expect(perguntas[0]).toContain(
    `Serão removidos os serviços: ${SELADOR} (paredes); ${SELADOR_TETO} (teto).`,
  );
  expect(perguntas[0]).toContain('As medidas digitadas serão apagadas.');
  await expect(comodo).toBeChecked();
  await expect(campo(ambiente, 'Comprimento (m)')).toHaveValue('4');
  await expect(total).toHaveText('R$ 293,66');

  aceitar = true;
  await direta.click();
  await expect(direta).toBeChecked();
  await expect(cartoes).toHaveCount(0);
  await campo(ambiente, 'Área (m²)').fill('47');
  // Serviço interno em área direta também pede confirmação.
  await adicionarServico(page, SELADOR);
  expect(perguntas.at(-1)).toContain('é serviço de área interna');
  await expect(cartoes).toHaveCount(1);
  await expect(total).toHaveText('R$ 276,25');

  await comodo.click();
  await expect(comodo).toBeChecked();
  await expect(cartoes).toHaveCount(0);
  await medirComodo();
  await pintarComodo();
});

test('com mais de um ambiente, nenhum vem pré-selecionado', async ({ page }) => {
  await novoOrcamento(page);
  await botao(page, 'Adicionar ambiente').click();
  await botao(page, 'Adicionar ambiente').click();
  const formulario = page.getByRole('form', { name: 'Adicionar serviço' });
  const escolha = campo(formulario, 'Ambiente');
  await expect(escolha).toHaveValue('');
  await adicionarServico(page);
  await expect(formulario).toContainText('Escolha o ambiente e o serviço.');

  await escolha.selectOption({ label: 'Ambiente 2' });
  await adicionarServico(page);
  await expect(formulario).toContainText(`Adicionado: ${PINTURA} em Ambiente 2 (paredes).`);
  await expect(page.getByRole('group', { name: /: Ambiente 2, paredes$/ })).toHaveCount(1);
  await expect(page.getByRole('group', { name: /: Ambiente 1, / })).toHaveCount(0);
});

test('andaime sugerido nasce sem quantidade, traz a referência e oferece a montagem', async ({
  page,
}, info) => {
  await novoOrcamento(page);
  await campo(page, 'Nome do cliente').fill('Cliente Andaime');
  await usarCidade(page);
  await adicionarComodo(page);
  await adicionarServico(page);
  await expect(barra(page)).toContainText('R$ 584,48');

  await botao(page, 'Adicionar aluguel de andaime de fachada').click();
  const aluguel = grupo(page, 'Extra 1');
  const meses = campo(aluguel, 'Quantidade do extra (m² x mês)');
  await expect(campo(aluguel, 'Descrição do extra')).toHaveValue('Aluguel de andaime de fachada');
  await expect(meses).toBeFocused();
  await expect(meses).toHaveValue('');
  await expect(meses).toHaveAccessibleDescription(/área do andaime vezes os meses de aluguel/);
  const preco = campo(aluguel, 'Preço unitário do extra (R$)');
  await expect(preco).toHaveValue('21');
  await expect(preco).toHaveAccessibleDescription(/Tabela de referência.*SINAPI 11\/2026 SP/);

  // Sem quantidade, o extra é pendência: não entra como zero e o PDF fica bloqueado.
  await expect(barra(page)).toContainText('Total parcial');
  await expect(doResumo(page, 'Extras')).toHaveText('Pendente');
  await expect(botao(page, 'Gerar PDF')).toBeDisabled();
  await botao(page, 'Resolver: Aluguel de andaime de fachada: informe a quantidade').click();
  await expect(meses).toBeFocused();
  await naoEncoberto(page, meses);
  await meses.fill('120');
  await expect(doResumo(page, 'Extras')).toHaveText('R$ 2.520,00');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 3.399,22');

  await botao(aluguel, 'Adicionar montagem e desmontagem').click();
  await expect(botao(page, 'Adicionar montagem e desmontagem')).toHaveCount(0);
  const montagem = grupo(page, 'Extra 2');
  const metros = campo(montagem, 'Quantidade do extra (m²)');
  await expect(metros).toHaveValue('');
  await expect(campo(montagem, 'Preço unitário do extra (R$)')).toHaveValue('26,69');
  await expect(botao(page, 'Gerar PDF')).toBeDisabled();
  await metros.fill('60');
  await expect(doResumo(page, 'Extras')).toHaveText('R$ 4.121,40');
  await expect(doResumo(page, 'Total')).toHaveText('R$ 5.187,92');

  const pdf = await baixarPdf(page, artefato(info, 'orcamento-andaime.pdf'));
  const proposta = textoDoPdf(pdf.bytes);
  for (const trecho of [
    'Alugueldeandaimedefachada',
    'Montagemedesmontagemdeandaimedefachada',
    'R$255,68',
    'R$4.932,24',
    'R$5.187,92',
  ]) {
    expect(proposta, `"${trecho}" no PDF`).toContain(trecho);
  }
  semCustosInternos(proposta);
  for (const trecho of ['R$2.520,00', 'R$1.601,40', 'R$21,00', 'R$26,69']) {
    expect(proposta, `"${trecho}" não pode estar no PDF`).not.toContain(trecho);
  }

  const comCustos = await baixarPdf(page, artefato(info, 'orcamento-andaime-detalhado.pdf'), {
    detalhado: true,
  });
  const detalhado = textoDoPdf(comCustos.bytes);
  for (const trecho of [
    '120m²xmês×R$21,00',
    '60m²×R$26,69',
    'R$2.520,00',
    'R$1.601,40',
    'R$810,84',
    'R$5.187,92',
  ]) {
    expect(detalhado, `"${trecho}" no PDF`).toContain(trecho);
  }
  semCustosInternos(detalhado);
});
