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
  salvar,
  semCustosInternos,
  test,
  titulo,
} from './apoio';
import {
  BASE,
  ESTADO,
  MEDIDO,
  comPerfil,
  conversar,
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
} from './conversa';
import type { Roteiro } from './conversa';
import { paginasDoPdf, textoDoPdf } from './pdf';

const PERFIL = /ganhar por dia|gasta|ajudante/i;
const LONA = 'Cobrir o piso com lona';
const VARRER = 'Limpeza final do piso (varrer)';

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
  expect(vistas.filter((pergunta) => PERFIL.test(pergunta))).toHaveLength(3);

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
  await campo(page, 'Seu nome ou empresa').fill('Pintor de Teste');
  await campo(page, 'Seu telefone').fill('(11) 90000-0000');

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
  await salvar(page);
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
  expect(segunda.filter((pergunta) => PERFIL.test(pergunta))).toEqual([]);
  await expect(total(page)).toHaveText('R$ 290,17');

  // O nome ficou guardado: não se pede de novo, e está em Configurações.
  await expect(campo(page, 'Seu nome ou empresa')).toHaveCount(0);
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
        await expect(botao(turno, 'Continuar')).toBeDisabled();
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
  await page.getByRole('link', { name: 'Abrir na edição avançada' }).click();
  await campo(servico(page, PINTURA, 'paredes'), 'Demãos').fill('3');
  await expect(barra(page)).toContainText('R$ 580,35');
  await page.goto('./#/');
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
  await page.getByRole('link', { name: 'Abrir na edição avançada' }).click();
  await expect(servicos).toHaveCount(4);
  await expect(campo(servico(page, PINTURA, 'paredes'), 'Demãos')).toHaveValue('3');
  await page.goto('./#/');

  // Tocar de novo desmarca: a pergunta do teto some junto com o serviço.
  await mudar(page, 'O que vai pintar');
  await conversar(page, comTetos);
  await expect(sobreOTeto).toHaveCount(0);
  await expect(total(page)).toHaveText('R$ 580,35');
  await expect(page.getByText('paredes: 3 demãos', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Abrir na edição avançada' }).click();
  await expect(servicos).toHaveCount(3);
});

test('em apartamento não há área de fora, e trocar para ele tira o muro', async ({
  page,
}, info) => {
  test.slow();
  await comPerfil(page);
  await page.goto('./');
  const comMuro: Roteiro = [
    [/O que vai pintar/, marcar('Paredes de dentro', 'Muro')],
    [/^Muro: qual o tamanho/, preencher({ 'Largura (m)': '6', 'Altura (m)': '2' })],
    ...MEDIDO,
    ...BASE,
  ];
  await conversar(page, comMuro);
  const sobreOMuro = page.getByRole('button', { name: /^Mudar: Muro: / });
  await expect(sobreOMuro).not.toHaveCount(0);
  await expect(total(page)).not.toHaveText('R$ 457,91');

  // Sem o muro sobra o quarto medido: 457,91.
  await mudar(page, 'Qual o tipo de imóvel');
  await conversar(page, [[/tipo de imóvel/, tocar('Apartamento')], ...comMuro]);
  await expect(sobreOMuro).toHaveCount(0);
  await expect(total(page)).toHaveText('R$ 457,91');
  const pdf = await baixarPdf(page, artefato(info, 'proposta-apartamento.pdf'));
  const texto = textoDoPdf(pdf.bytes);
  expect(texto).toContain('Pinturadeapartamento');
  expect(texto).not.toContain('Muro');

  await mudar(page, 'O que vai pintar');
  const opcoes = perguntaAtiva(page);
  for (const nome of ['Paredes de dentro', 'Tetos', 'Portas', 'Janelas', 'Grades']) {
    await expect(opcao(opcoes, nome)).toBeVisible();
  }
  for (const nome of ['Paredes de fora', 'Fachada', 'Muro', 'Portões']) {
    await expect(opcao(opcoes, nome)).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Abrir na edição avançada' }).click();
  await expect(page.getByRole('group', { name: /: Quarto, (paredes|piso)$/ })).toHaveCount(3);
  await expect(page.getByRole('group', { name: /: Muro, / })).toHaveCount(0);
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

  await page.getByRole('link', { name: 'Abrir na edição avançada' }).click();
  for (const nome of [
    'Raspagem de tinta solta',
    'Fundo preparador em parede',
    'Massa corrida em parede interna, com lixamento',
  ]) {
    await expect(servico(page, nome, 'paredes')).toContainText('Área calculada: 8,75 m²');
  }
  await expect(servico(page, PINTURA, 'paredes')).toContainText('Área calculada: 35 m²');

  // Umidade: nada entra na conta até confirmar o conserto.
  await menu(page, 'Nova conversa');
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

test('histórico mostra a última tinta como amostra decorativa antes do nome', async ({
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
  await expect.poll(() => item.evaluate((e) => {
    const amostra = [...e.querySelectorAll('[aria-hidden="true"]')].find(
      (el) => {
        const estilo = getComputedStyle(el);
        return [estilo.backgroundColor, estilo.fill].includes('rgb(217, 199, 163)');
      },
    );
    if (!amostra) return false;
    const textos = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let no = textos.nextNode(); no; no = textos.nextNode()) {
      if (!no.textContent?.includes('Orçamento de')) continue;
      const texto = document.createRange();
      texto.selectNodeContents(no);
      const { width, right } = amostra.getBoundingClientRect();
      return width > 0 && right <= texto.getBoundingClientRect().left;
    }
    return false;
  })).toBe(true);
  if (isMobile) await botao(page, 'Fechar menu').click();
});
