// Conversa guiada: do zero à proposta, "Mudar", diagnóstico e orçamento antigo.
// Os valores são contas à mão pelo contrato (docs/orcamento-guiado.md, seção 3), com os
// coeficientes da referência e a diária, os gastos e as medidas de cada teste.
import {
  ORIGEM,
  PINTURA,
  abrirHistorico,
  artefato,
  baixarPdf,
  barra,
  botao,
  campo,
  expect,
  historico,
  menu,
  semCustosInternos,
  test,
  titulo,
  preencherOpcional,
  TITULO_CONVERSA,
} from './apoio';
import {
  BASE,
  ESTADO,
  MEDIDO,
  PORTAO,
  comPerfil,
  conversar,
  escolherElementos,
  mais,
  marcar,
  medida,
  mudar,
  opcao,
  perguntaAtiva,
  preencher,
  resultado,
  servico,
  tocar,
  total,
  abrirEdicao,
  concluirEdicao,
  guardarVersao,
} from './conversa';
import type { Roteiro } from './conversa';
import { paginasDoPdf, textoDoPdf } from './pdf';

const PERFIL = /ganhar por dia|gasta/i;
const LONA = 'Cobrir o piso com lona';
const VARRER = 'Limpeza final do piso (varrer)';

test.describe('aparelho novo', () => {
  test.use({ primeiraVisita: true });

  test('pede só quanto a pessoa quer ganhar antes de abrir a conversa', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Configure seu orçamento' })).toBeVisible();
    await page.getByRole('link', { name: 'Configurar meu trabalho', exact: true }).click();
    await expect(page.getByLabel(/quantos ajudantes|empreita|cobrança/i)).toHaveCount(0);
    await campo(page, 'Quanto quer ganhar por dia (R$)').fill('200');
    await page.getByRole('link', { name: 'Ir para a conversa' }).click();
    await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
    await expect(perguntaAtiva(page)).toBeVisible();
  });
});

// Quarto médio (3,35 × 2,8 × 2,6 m) com porta 0,8 × 2,1 e janela 1,5 × 1: 28,8 m² de parede e
// 9,38 m² de piso. 7,23 h de trabalho: 1 dia. Custo 237,00 (200 + 12 + 25); despesas 9,48;
// reserva 23,70; lucro 19,99. Folga de medida 16,97%: no alto da faixa são 1,5 dia.
test('do zero à proposta, e o segundo orçamento não pergunta o perfil', async ({
  page,
  rede,
  isMobile,
}, info) => {
  test.slow();
  await page.goto('./');
  const vistas = await conversar(page, BASE);
  expect(vistas.filter((pergunta) => PERFIL.test(pergunta))).toEqual([]);
  // O que muda de uma obra para outra se pergunta em cada uma.
  const DA_OBRA = /ajudantes vão com você|empreita ou por diária/;
  expect(vistas.filter((pergunta) => DA_OBRA.test(pergunta))).toHaveLength(2);

  await expect(resultado(page)).toBeFocused();
  await expect(total(page)).toHaveText('R$ 290,17');
  await expect(barra(page)).toContainText('Tudo respondido');
  await expect(medida(page, 'Trabalho')).toHaveText('1 dia');
  await expect(medida(page, 'Dias de obra')).toHaveText('1 dia');
  await expect(medida(page, 'Pessoas')).toHaveText('1');
  await expect(medida(page, 'Mínimo')).toHaveText('R$ 246,48');
  await expect(medida(page, 'Faixa')).toHaveText('R$ 264,72 a R$ 457,91');
  await expect(medida(page, 'Recomendado')).toHaveText('R$ 290,17');
  await expect(page.getByRole('heading', { name: 'Antes da proposta' })).toHaveCount(0);
  await expect(page.getByText('Orçamento preliminar')).toBeVisible();

  // Sem nome guardado, a proposta pede quem assina.
  await preencherOpcional(page, 'Seu nome ou empresa', 'Pintor de Teste');
  await preencherOpcional(page, 'Seu telefone', '(11) 90000-0000');

  const pdf = await baixarPdf(page, artefato(info, 'proposta-da-conversa.pdf'));
  const paginas = paginasDoPdf(pdf.bytes);
  const texto = paginas.join('');
  const resumo = paginas[0]?.split('Ambienteseserviços')[0] ?? '';
  for (const trecho of ['Total', 'R$290,17', 'Prazoestimado', '1diadeobra', 'Validade', '10dias']) {
    expect(resumo).toContain(trecho);
  }
  expect(texto.match(/R\$290,17/g)).toHaveLength(1);
  expect(texto.match(/1diadeobra/g)).toHaveLength(1);
  expect(texto.match(/Validade/g)).toHaveLength(1);
  expect(texto).not.toMatch(/Informações|válidopor/);
  for (const trecho of [
    'PintordeTeste',
    '(11)90000-0000',
    'Pinturadecasa',
    'Orçamentopreliminar',
    'Proteçãodopisocomlona',
    'Pinturacomtintaacrílicanasparedes,2demãos',
    'Limpezadopisoaofinal',
    'Materiaisnãoincluídosnovalor:sãocompradospelocliente.',
  ]) {
    expect(texto).toContain(trecho);
  }
  // Nem a diária, nem os gastos do dia, nem o mínimo aparecem para o cliente.
  semCustosInternos(texto);
  for (const interno of ['R$200,00', 'R$25,00', 'R$246,48', 'diária', 'Mãodeobra']) {
    expect(texto).not.toContain(interno);
  }

  // Salvo e reaberto: o mesmo total, com os três serviços.
  await guardarVersao(page);
  await menu(page, 'Orçamentos');
  await botao(page, 'Abrir orçamento de Cliente sem nome').click();
  await expect(titulo(page, 'Orçamento')).toBeVisible();
  await expect(barra(page)).toContainText('R$ 290,17');
  await expect(servico(page, PINTURA, 'paredes')).toContainText('Área calculada: 28,8 m²');
  await expect(servico(page, LONA, 'piso')).toContainText('Área calculada: 9,38 m²');
  await expect(servico(page, VARRER, 'piso')).toContainText('Área calculada: 9,38 m²');
  await expect(page.getByRole('group', { name: /: Quarto, (paredes|teto|piso)$/ })).toHaveCount(3);

  // O mesmo salvo também pode abrir na conversa pelo histórico.
  const endereco = new URL(page.url()).hash.replace('#/orcamento/', '#/conversa/');
  await abrirHistorico(page);
  const salvo = historico(page).getByRole('link', { name: /^Orçamento de \d{2}\/\d{2}\/\d{4}/ });
  await expect(salvo).toHaveAttribute('href', endereco);
  await expect(salvo).toHaveAttribute('aria-current', 'true');
  const nomeSalvo = await salvo.innerText();
  await salvo.click();
  // O item atual não troca de tela. A rota colada, sim, e abre o salvo sem rascunho.
  await expect(titulo(page, 'Orçamento')).toBeVisible();
  await page.goto(`./${endereco}`);
  await expect(page).toHaveURL(new URL(endereco, page.url()).href);
  await expect(resultado(page)).toBeVisible();
  await expect(total(page)).toHaveText('R$ 290,17');
  await expect(page.locator('header.topo')).toContainText(nomeSalvo);

  await menu(page, 'Privacidade e fontes');
  await expect(titulo(page, 'Privacidade e fontes')).toBeVisible();
  await abrirHistorico(page);
  await salvo.click();
  await expect(resultado(page)).toBeVisible();
  await expect(total(page)).toHaveText('R$ 290,17');
  await abrirHistorico(page);
  await expect(salvo).toHaveAttribute('aria-current', 'true');
  await salvo.click();
  if (isMobile) await expect(botao(page, 'Fechar menu')).toBeHidden();
  await expect(resultado(page)).toBeVisible();

  await menu(page, 'Nova conversa');
  await expect(page).toHaveURL(/#\/nova$/);
  await expect(perguntaAtiva(page)).toBeVisible();
  const segunda = await conversar(page, BASE);
  expect(segunda).toEqual(vistas);
  await expect(total(page)).toHaveText('R$ 290,17');

  // O nome ficou guardado: já vem preenchido, e está em Configurações.
  await expect(campo(page, 'Seu nome ou empresa')).toHaveValue('Pintor de Teste');
  await menu(page, 'Configurações');
  await expect(campo(page, 'Seu nome ou empresa')).toHaveValue('Pintor de Teste');
  await expect(campo(page, 'Seu contato')).toHaveValue('(11) 90000-0000');
  expect(rede.pedidos.filter(({ origem }) =>
    origem === ORIGEM.openai || origem === ORIGEM.anthropic)).toEqual([]);
});

test('sem chave, "Sei os m²" mede paredes e piso sem pedir teto', async ({ page }) => {
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, [
    [/O que vai pintar/, marcar('Paredes de dentro', 'Pisos')],
    [/Quais cômodos/, mais('Sala')],
    [
      /qual o tamanho/,
      async (turno) => {
        await botao(turno, 'Sei os m²').click();
        await campo(turno, 'Paredes (m²)').fill('30');
        await expect(campo(turno, 'Teto (m²)')).toHaveCount(0);
        await botao(turno, 'Continuar').click();
        await expect(campo(turno, 'Piso (m²)')).toBeFocused();
        await expect(turno.getByRole('alert')).toHaveText('Falta preencher: Piso (m²).');
        await preencher({ 'Piso (m²)': '12' })(turno);
      },
    ],
    ...BASE,
  ]);
  await expect(resultado(page)).toBeVisible();
  await expect(page.getByText(PINTURA, { exact: true })).toBeVisible();
  await expect(page.getByText('Pintura de piso com tinta acrílica premium e selador')).toBeVisible();
  await expect(botao(page, 'Gerar PDF')).toBeEnabled();
});

// Cômodo medido: 35 m² de parede. Com 2 demãos, 457,91; com 3, 580,35; com o teto, 748,08.
test('"Mudar" refaz o preço sem dobrar serviço nem perder o ajuste à mão', async ({ page }) => {
  test.slow();
  await comPerfil(page);
  await page.goto('./');
  const roteiro = [...MEDIDO, ...BASE];
  await conversar(page, roteiro);
  await expect(total(page)).toHaveText('R$ 457,91');

  // Ajuste à mão num item que a conversa criou.
  await abrirEdicao(page);
  await campo(servico(page, PINTURA, 'paredes'), 'Demãos').fill('3');
  // A conversa atrás da janela já mostra o preço novo.
  await expect(total(page)).toHaveText('R$ 580,35');
  await concluirEdicao(page);
  await expect(total(page)).toHaveText('R$ 580,35');

  const servicos = page.getByRole('group', { name: /: Quarto, (paredes|teto|piso)$/ });
  const comTetos: Roteiro = [[/O que vai pintar/, marcar('Tetos')], ...roteiro];
  const sobreOTeto = page.getByRole('button', { name: /^Mudar: .*o teto/i });

  await mudar(page, 'O que vai pintar');
  const aoIncluir = await conversar(page, comTetos);
  expect(aoIncluir.some((pergunta) => /o teto/i.test(pergunta))).toBe(true);
  await expect(sobreOTeto).toHaveCount(1);
  await expect(total(page)).toHaveText('R$ 748,08');
  await expect(page.getByText('paredes: 3 demãos · teto: 2 demãos')).toBeVisible();
  await abrirEdicao(page);
  await expect(servicos).toHaveCount(4);
  await expect(campo(servico(page, PINTURA, 'paredes'), 'Demãos')).toHaveValue('3');
  await concluirEdicao(page);

  // Tocar de novo desmarca: a pergunta do teto some junto com o serviço.
  await mudar(page, 'O que vai pintar');
  await conversar(page, comTetos);
  await expect(sobreOTeto).toHaveCount(0);
  await expect(total(page)).toHaveText('R$ 580,35');
  await expect(page.getByText('paredes: 3 demãos', { exact: true })).toBeVisible();
  await abrirEdicao(page);
  await expect(servicos).toHaveCount(3);
});

test('a edição avançada abre por cima, muda a conversa na hora e pode ser desfeita', async ({ page }) => {
  await page.goto('./');
  await conversar(page, [...MEDIDO, ...BASE]);
  const endereco = page.url();
  const janela = await abrirEdicao(page);
  await expect(page).toHaveURL(endereco);
  await expect(janela).toContainText('R$ 457,91');
  const demaos = campo(servico(page, PINTURA, 'paredes'), 'Demãos');
  await demaos.fill('3');
  await expect(janela.getByRole('status').filter({ hasText: 'R$ 580,35' })).toHaveCount(1);
  await expect(total(page)).toHaveText('R$ 580,35');
  await botao(janela, 'Desfazer mudanças').click();
  await expect(demaos).toHaveValue('2');
  await expect(total(page)).toHaveText('R$ 457,91');

  await page.keyboard.press('Escape');
  await expect(janela).toHaveCount(0);
  await expect(botao(page, 'Abrir edição avançada')).toBeFocused();
  await expect(page).toHaveURL(endereco);
});

test('acrescentar portão ao apartamento preserva a obra e volta a perguntar o imóvel', async ({
  page,
}, info) => {
  test.slow();
  await comPerfil(page);
  await page.goto('./');
  const apartamento: Roteiro = [[/tipo de imóvel/, tocar('Apartamento')], ...MEDIDO, ...BASE];
  await conversar(page, apartamento);
  await expect(total(page)).toHaveText('R$ 457,91');
  const original = await baixarPdf(page, artefato(info, 'proposta-apartamento.pdf'));
  expect(textoDoPdf(original.bytes)).toContain('Pinturadeapartamento');

  await mudar(page, 'O que vai pintar');
  await escolherElementos(page, 'Portões');
  const imovel = perguntaAtiva(page);
  await expect(imovel.getByRole('heading', { name: 'Qual o tipo de imóvel?' }))
    .toHaveAttribute('id', 'pergunta-imovel');
  await expect(opcao(imovel, 'Apartamento')).toHaveCount(0);
  for (const nome of ['Casa', 'Comércio', 'Outro']) await expect(opcao(imovel, nome)).toBeVisible();
  const elementos = page.getByRole('listitem').filter({
    has: page.getByRole('button', { name: /^Mudar: O que vai pintar/ }),
  });
  await expect(elementos).toContainText('Paredes de dentro');
  await expect(elementos).toContainText('Portões');
  const novas = await conversar(page, [...PORTAO, ...MEDIDO, ...BASE]);
  expect(novas[0]).toBe('Qual o tipo de imóvel?');
  expect(novas.join(' ')).not.toMatch(/quais cômodos|quarto: qual o tamanho/i);
  await expect(total(page)).not.toHaveText('R$ 457,91');
  const pdf = await baixarPdf(page, artefato(info, 'proposta-quarto-e-portao.pdf'));
  const texto = textoDoPdf(pdf.bytes);
  expect(texto).toMatch(/Port(?:ão|ões)/i);
  expect(texto).toContain('Quarto');
  expect(texto).not.toContain('Pinturadeapartamento');

  await abrirEdicao(page);
  await expect(page.getByRole('group', { name: /: Quarto, (paredes|piso)$/ })).toHaveCount(3);
  for (const nome of [
    'Repintura de metal com esmalte sintético: Portões, área informada',
    'Fundo antiferrugem na repintura de metal: Portões, área informada',
  ]) {
    await expect(page.getByRole('group', { name: nome, exact: true })).toBeVisible();
  }
});

// Descascando em um quarto de 35 m²: raspagem, fundo e massa em 8,75 m², pintura em 35 m².
// Secagem 0,5 + 1 + 1 dia: 3 dias de obra. Total 870,52.
test('descascando corrige só a parte; umidade espera o conserto', async ({ page }, info) => {
  test.slow();
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, [[ESTADO, marcar('Descascando')], ...MEDIDO, ...BASE]);
  await expect(total(page)).toHaveText('R$ 870,52');
  await expect(medida(page, 'Trabalho')).toHaveText('3 dias');
  await expect(medida(page, 'Dias de obra')).toHaveText('3 dias');

  const descascando = await baixarPdf(page, artefato(info, 'proposta-descascando.pdf'));
  const texto = textoDoPdf(descascando.bytes);
  // Os preparos da mesma parte com defeito saem numa linha só.
  expect(texto).toContain(
    'Preparonospontoscomdefeito(cercade25%daparede):' +
      'raspagemdatintasolta,fundopreparador,massaelixamento',
  );
  expect(texto).toContain('Pinturacomtintaacrílicanasparedes,2demãos');

  await abrirEdicao(page);
  for (const nome of [
    'Raspagem de tinta solta',
    'Fundo preparador em parede',
    'Massa corrida em parede interna, com lixamento',
  ]) {
    await expect(servico(page, nome, 'paredes')).toContainText('Área calculada: 8,75 m²');
  }
  await expect(servico(page, PINTURA, 'paredes')).toContainText('Área calculada: 35 m²');

  await concluirEdicao(page);

  // Umidade: nada entra na conta até confirmar o conserto.
  await menu(page, 'Nova conversa');
  await expect(resultado(page)).toHaveCount(0); // a tela anterior já saiu
  await conversar(page, [
    [ESTADO, marcar('Umidade')],
    [/consertada/, tocar('Não')],
    ...MEDIDO,
    ...BASE,
  ]);
  await expect(total(page)).toHaveCount(0);
  await expect(page.getByText('Ainda não há serviço para somar.')).toBeVisible();
  const alerta = page.getByRole('button', { name: /^Responder: Quarto: há umidade/ });
  await alerta.click();
  await expect(perguntaAtiva(page)).toBeVisible();
  await conversar(page, BASE); // "Sim"
  await expect(alerta).toHaveCount(0);
  await expect(total(page)).toHaveText('R$ 457,91');
  const umida = await baixarPdf(page, artefato(info, 'proposta-umidade.pdf'));
  expect(textoDoPdf(umida.bytes)).toContain(
    'Oconsertodaumidadenãoestáincluídoeprecisaserfeitoantesdapintura.',
  );
});

// Gravado como o app de antes gravava. 33,11 m² de parede: 1 lata (300,00), 5,4 h de pintor a
// 30,00 e 1,8 h de servente a 20,00 = 498,00; 4% de despesas e 7,4% de lucro: 556,25.
const ANTIGO = JSON.stringify({
  versao: 1,
  id: '00000000-0000-4000-8000-000000000001',
  criadoEm: '2026-10-01',
  atualizadoEm: '2026-10-01T12:00:00.000Z',
  prestador: { nome: '', documento: '', contato: '' },
  cliente: { nome: 'Cliente Antigo', contato: '', enderecoObra: '' },
  regiao: null,
  validadeDias: 10,
  condicoesPagamento: '',
  inicioPrevisto: '',
  terminoPrevisto: '',
  observacoes: '',
  ambientes: [
    {
      id: 'a1',
      nome: 'Sala antiga',
      medidas: { tipo: 'comodo', comprimentoM: 4, larguraM: 3, peDireitoM: 2.5 },
      vaos: [{ id: 'v1', larguraM: 0.9, alturaM: 2.1, quantidade: 1 }],
    },
  ],
  servicos: [
    {
      id: 's1',
      catalogoId: 'pintura-parede-interna',
      nome: PINTURA,
      ambienteId: 'a1',
      superficie: 'paredes',
      demaos: 2,
      demaosPadrao: 2,
      consumos: [{ insumoId: 'sinapi:7356', porDemaoM2: 0.11425 }],
      horas: [
        { funcaoId: 'sinapi:88310', horasPorM2: 0.1631 },
        { funcaoId: 'sinapi:88316', horasPorM2: 0.0544 },
      ],
      maoDeObra: { modo: 'hora' },
    },
  ],
  insumos: [
    {
      id: 'sinapi:7356',
      nome: 'Tinta antiga',
      unidade: 'L',
      perdaPct: 0,
      embalagens: [
        {
          id: 'e1',
          tamanho: 18,
          preco: { centavos: 30000, origem: { tipo: 'digitado', data: '2026-10-01' } },
        },
      ],
    },
  ],
  funcoes: [
    {
      id: 'sinapi:88310',
      nome: 'Pintor',
      precoHora: { centavos: 3000, origem: { tipo: 'digitado', data: '2026-10-01' } },
    },
    {
      id: 'sinapi:88316',
      nome: 'Servente',
      precoHora: { centavos: 2000, origem: { tipo: 'digitado', data: '2026-10-01' } },
    },
  ],
  extras: [],
  percentuais: { despesasPct: 4, impostoPct: 0, lucroPct: 7.4 },
});

test('com rascunho ou salvo, a conversa vazia mostra o caminho', async ({ page }) => {
  await comPerfil(page);
  await page.goto('./');
  const caminho = page.getByRole('link', { name: /^Seus orçamentos/ });
  await expect(perguntaAtiva(page)).toBeVisible();
  await expect(caminho).toHaveCount(0);

  // Começada a conversa, o link não aparece; na próxima, o rascunho já conta.
  await conversar(page, BASE, { ate: /Quais cômodos/ });
  await expect(caminho).toHaveCount(0);
  await menu(page, 'Nova conversa');
  await expect(caminho).toHaveText('Seus orçamentos (1)');

  // E um salvo, de antes da conversa.
  await page.evaluate(
    (valor) => localStorage.setItem('orc:v1:orcamento:00000000-0000-4000-8000-000000000001', valor),
    ANTIGO,
  );
  await page.reload();
  await expect(caminho).toHaveText('Seus orçamentos (2)');
  await caminho.click();
  await expect(titulo(page, 'Orçamentos')).toBeVisible();
  await expect(page.locator('main').getByRole('listitem').filter({ hasText: 'Cliente Antigo' })).toContainText(
    'R$ 556,25',
  );
});

test('orçamento antigo abre com o mesmo total e não é alterado', async ({ page }) => {
  const chave = 'orc:v1:orcamento:00000000-0000-4000-8000-000000000001';
  await page.goto('./');
  await page.evaluate(([nome, valor]) => localStorage.setItem(nome, valor), [chave, ANTIGO] as const);

  await page.goto('./#/orcamentos');
  await page.reload();
  await expect(page.locator('main').getByRole('listitem').filter({ hasText: 'Cliente Antigo' })).toContainText(
    'R$ 556,25',
  );
  await botao(page, 'Abrir orçamento de Cliente Antigo').click();
  await expect(titulo(page, 'Orçamento')).toBeVisible();
  await expect(barra(page)).toContainText('R$ 556,25');
  await menu(page, 'Orçamentos');
  await expect(titulo(page, 'Orçamentos')).toBeVisible();

  const guardado = await page.evaluate(
    (nome) => ({
      salvo: localStorage.getItem(nome),
      rascunhos: Object.keys(localStorage).filter((k) => k.startsWith('orc:v1:rascunho:')),
    }),
    chave,
  );
  expect(guardado).toEqual({ salvo: ANTIGO, rascunhos: [] });
});

test('a pergunta nova fica abaixo do topo e a conversa aberta é a atual no histórico', async ({
  page,
  isMobile,
}) => {
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, [
    [/como a cor vai mudar/, tocar('De escura para clara')],
    [/qual a cor nova/i, async (turno) => {
      await botao(turno, 'Areia').click();
      await botao(turno, 'Continuar').click();
    }],
    ...BASE,
  ], { ate: /tem móveis/ });

  const topo = page.locator('header.topo');
  const pergunta = perguntaAtiva(page).getByRole('heading', { level: 2 });
  await expect(pergunta).toBeFocused();
  await expect.poll(() => pergunta.evaluate((e) => {
    const topo = document.querySelector('header.topo');
    if (!topo) return false;
    const altura = topo.getBoundingClientRect().height;
    for (let pai = e.parentElement; pai; pai = pai.parentElement) {
      const estilo = getComputedStyle(pai);
      if (pai !== document.scrollingElement && !/auto|scroll/.test(estilo.overflowY)) continue;
      if (parseFloat(estilo.scrollPaddingTop) >= altura - 1) return altura > 0;
    }
    return false;
  })).toBe(true);
  await expect.poll(async () => {
    const cabecalho = await topo.boundingBox();
    const foco = await pergunta.boundingBox();
    return !!cabecalho && !!foco && foco.y >= cabecalho.y + cabecalho.height - 1;
  }).toBe(true);

  await abrirHistorico(page);
  const item = historico(page).getByRole('link', { name: /^Orçamento de \d{2}\/\d{2}\/\d{4}$/ });
  await expect(item).toHaveAttribute('aria-current', 'true');
  if (isMobile) await botao(page, 'Fechar menu').click();
});

// Versão 1, com mão de obra por hora e guia antigo. A mesma área de 33,11 m² usa
// os mesmos preços de ANTIGO. "Outra área" ainda não tinha campo de material.
const rascunhoAntigo = {
  ...(JSON.parse(ANTIGO) as { servicos: object[] }),
  ambientes: [{
    id: 'a1', nome: 'Outra área', medidas: { tipo: 'area', areaM2: 33.11 }, vaos: [],
  }],
  guia: {
    imovel: 'casa',
    elementos: ['outros'],
    jeitoDeMedir: null,
    comodos: [],
    paredes: null,
    teto: null,
    externas: [{
      id: 'outros', elemento: 'outros', nome: 'Outra área',
      larguraM: null, alturaM: null, areaM2: 33.11,
      diagnostico: {
        condicoes: [{ condicao: 'conservada', parte: 100 }],
        brilho: false, liso: false, cor: 'parecida',
      },
    }],
    pecas: [],
    pisoM2: null,
    moveis: null,
    horasMoveis: null,
    consertoAntes: false,
    horasBuracos: null,
    protegerPiso: null,
    execucao: 'normal',
    andaime: 'nao',
    materiais: 'profissional',
    respondidas: ['imovel', 'elementos', 'area:outros', 'estado:outros', 'cor:outros', 'execucao',
      'andaime', 'materiais', 'regiao'],
    descartados: [],
  },
};
const legadoSemMaterial = {
  ...rascunhoAntigo,
  regiao: { cidade: 'Cidade de Teste', uf: 'SP', coords: null },
  servicos: rascunhoAntigo.servicos.map((s) => ({ ...s, superficie: 'area' })),
};

for (const origem of ['rascunho', 'orcamento'] as const) {
  test(`guia antigo em ${origem} preserva respostas e total de Outra área sem material`, async ({ page }) => {
    await comPerfil(page);
    await page.goto('./#/orcamentos');
    const id = '00000000-0000-4000-8000-000000000002';
    const chave = `orc:v1:${origem}:${id}`;
    const valor = JSON.stringify({
      ...legadoSemMaterial,
      id,
      cliente: { nome: 'Cliente do guia antigo', contato: '', enderecoObra: '' },
    });
    await page.evaluate(([chave, valor]) => localStorage.setItem(chave, valor), [chave, valor]);

    const endereco = `./#/conversa/${id}`;
    await page.goto(endereco);
    await expect(page).toHaveURL(new URL(endereco, page.url()).href);
    await expect(resultado(page)).toBeVisible();
    await expect(total(page)).toHaveText('R$ 556,25');
    await expect(page.getByRole('button', { name: /^Mudar: Outra área: qual o tamanho/ })).toBeVisible();
    const medidas = page.getByRole('listitem').filter({
      has: page.getByRole('button', { name: /^Mudar: Outra área: qual o tamanho/ }),
    });
    await expect(medidas).toContainText('33,11');
    await expect(page.getByRole('button', { name: /Mudar:.*Outra área: como está/ })).toBeVisible();
    expect(JSON.parse(await page.evaluate((k) => localStorage.getItem(k) ?? '{}', chave)))
      .toMatchObject({
        guia: { imovel: 'casa', elementos: ['outros'], externas: legadoSemMaterial.guia.externas },
      });
  });
}
