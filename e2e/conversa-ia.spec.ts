// A conversa com IA (docs/conversa-ia.md), com o provedor sempre simulado: nenhum pedido real e
// as "chaves" são textos fictícios. Todos os nomes, telefones e documentos são inventados.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { PESQUISA_FEITA } from '../src/guia/perguntas';
import {
  CHAVE,
  ELEMENTOS_DA_OBRA,
  LOJAS,
  MODELO,
  ORIGEM,
  PRIMEIRA_PERGUNTA_DA_OBRA,
  TETO,
  abrirHistorico,
  adicionarComodo,
  adicionarServico,
  artefato,
  baixarPdf,
  barra,
  botao,
  caixaDeDetalhes,
  campo,
  comoFoiPedido,
  confirmacao,
  dialogo,
  expect,
  exportar,
  fluxoOpenAI,
  gerarEBaixarPdf,
  grupo,
  guardarChave,
  historico,
  irParaTela,
  json,
  legivel,
  menoresQue44,
  menu,
  novoOrcamento,
  rotaDaConversa,
  salvarSimples,
  secao,
  semCustosInternos,
  semRolagemLateral,
  test,
  titulo,
  TITULO_CONVERSA,
  usarCidade,
  preencherOpcional,
} from './apoio';
import type { Pedido, Provedor, Rede, Resposta } from './apoio';
import {
  BASE,
  ESTADO,
  MEDIDO,
  cidade,
  comPerfil,
  conversar,
  marcar,
  medida,
  opcao,
  perguntaAtiva,
  resultado,
  tocar,
  total,
  abrirEdicao,
  concluirEdicao,
  guardarVersao,
} from './conversa';
import { textoDoPdf } from './pdf';

// --- O que a tela chama cada coisa: trocar aqui --------------------------------------------

const PROVEDOR: Record<Provedor, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
};

const NOMES = {
  formulario: 'Conversar com a IA',
  campo: 'Conte a obra do seu jeito',
  enviar: 'Enviar',
  lista: 'Conversa',
  anotei: 'Anotei',
  desfazer: 'Desfazer',
  desfeito: 'Desfiz: a obra voltou ao que era antes daquela mensagem.',
  esperando: 'Anotando…',
  parar: 'Parar',
  parado: 'Parado. Nada mudou.',
  porBotoes: 'Por botões',
  voltar: 'Conversa',
  detalhes: 'Ver detalhes',
  cotar: 'Cotar materiais em Cidade de Teste',
  cotacao: 'Cotação',
  usar: 'Usar estes preços',
  descartar: 'Descartar',
  inicio: PRIMEIRA_PERGUNTA_DA_OBRA,
  fechar: 'Fechar com o que já tem',
  pesquisar: 'Já tenho tudo. Vou pesquisar os preços em Cidade de Teste.',
  semPesquisa: 'Já tenho tudo. Confira e gere o PDF.',
  pronto: 'Pronto. Confira o total e gere o PDF.',
  aviso: (provedor: Provedor) =>
    `O que você escrever aqui vai para ${PROVEDOR[provedor]}, com a sua chave. Não escreva dados do cliente.`,
  tiradosTres: 'Tirei do texto antes de enviar: 3 dados pessoais.',
  semInternet: 'Sem internet: a IA precisa de conexão. Os botões continuam funcionando.',
  chaveRecusada: 'O provedor recusou a chave.',
  forDoAr: 'O provedor não respondeu. Tente de novo mais tarde.',
  conexaoCaiu: 'A conexão falhou ou a resposta foi interrompida.',
  naoEntendi: 'Uma parte eu não entendi. Pode escrever de outro jeito?',
  modeloRecusado: 'O modelo não aceitou o pedido. Você pode trocar o provedor em Configurações.',
} as const;

// --- Provedor simulado ----------------------------------------------------------------------

type Mudanca = Record<string, unknown>;
interface Turno {
  texto: string;
  mudancas?: Mudanca[];
  suposicoes?: string[];
  pergunta?: string;
  sobre?: number; // o `n` de "faltam" de que a pergunta trata
  respostas?: string[];
  puladas?: number[];
  acao?: 'nenhuma' | 'gerar-pdf' | 'cotar';
}
type Passo = Turno | Resposta;

// Os campos que não se aplicam vão nulos, como o formato estrito exige.
const comodo = (tipo: string, x: Mudanca = {}): Mudanca => ({
  tipo: 'comodo',
  acao: 'incluir',
  comodo: tipo,
  nome: null,
  quantidade: 1,
  comprimentoM: null,
  larguraM: null,
  alturaM: null,
  paredesM2: null,
  tetoM2: null,
  porte: null,
  portas: null,
  janelas: null,
  azulejoAteM: null,
  ...x,
});
const medido = (tipo: string, comprimentoM: number, larguraM: number, x: Mudanca = {}) =>
  comodo(tipo, { comprimentoM, larguraM, ...x });
const estado = (x: Mudanca): Mudanca => ({
  tipo: 'estado',
  onde: 'paredes',
  comodo: null,
  nome: null,
  area: null,
  condicoes: [],
  tirar: [],
  parte: null,
  brilho: null,
  liso: null,
  ...x,
});
const cor = (x: Mudanca): Mudanca => ({
  tipo: 'cor',
  comodo: null,
  nome: null,
  area: null,
  corNova: null,
  transicao: null,
  ...x,
});
const equipe = (x: Mudanca): Mudanca => ({
  tipo: 'equipe',
  diariaReais: null,
  ajudantes: null,
  diariaAjudanteReais: null,
  transporteReais: null,
  alimentacaoReais: null,
  ...x,
});
const material = (quem: 'profissional' | 'cliente'): Mudanca => ({
  tipo: 'material', quem, itens: 'tudo',
});
const CIDADE: Mudanca = { tipo: 'cidade', cidade: 'Cidade de Teste', uf: 'SP' };

const TOKENS = { entrada: 100, saida: 50 };

/** Resposta em fluxo (SSE), no formato que o SDK da Anthropic lê. */
function fluxoAnthropic(texto: string, urls: string[]): Resposta {
  const mensagem = {
    id: 'msg_ficticio',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-6',
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: TOKENS.entrada, output_tokens: 1 },
  };
  const eventos: [string, object][] = [['message_start', { message: mensagem }]];
  const index = urls.length ? 1 : 0;
  if (urls.length) {
    const busca = {
      type: 'web_search_tool_result',
      tool_use_id: 'srvtoolu_ficticio',
      content: urls.map((url) => ({
        type: 'web_search_result',
        url,
        title: 'Página fictícia',
        encrypted_content: 'ficticio',
        page_age: null,
      })),
    };
    eventos.push(
      ['content_block_start', { index: 0, content_block: busca }],
      ['content_block_stop', { index: 0 }],
    );
  }
  eventos.push(
    ['content_block_start', { index, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { index, delta: { type: 'text_delta', text: texto } }],
    ['content_block_stop', { index }],
    [
      'message_delta',
      {
        delta: { stop_reason: 'end_turn', stop_sequence: null },
        usage: { output_tokens: TOKENS.saida },
      },
    ],
    ['message_stop', {}],
  );
  return {
    tipo: 'text/event-stream',
    corpo: eventos
      .map(([tipo, dados]) => `event: ${tipo}\ndata: ${JSON.stringify({ type: tipo, ...dados })}\n\n`)
      .join(''),
  };
}

function respostaDaIA(provedor: Provedor, dados: object, urls: string[] = []): Resposta {
  const texto = JSON.stringify(dados);
  if (provedor === 'anthropic') return fluxoAnthropic(texto, urls);
  const busca = {
    type: 'web_search_call',
    action: { type: 'search', sources: urls.map((url) => ({ url })) },
  };
  return fluxoOpenAI({
    status: 'completed',
    output: [
      ...(urls.length ? [busca] : []),
      { type: 'message', content: [{ type: 'output_text', text: texto }] },
    ],
    usage: { input_tokens: TOKENS.entrada, output_tokens: TOKENS.saida },
  });
}

const recusa = (status: number): Resposta =>
  json({ type: 'error', error: { type: 'invalid_request_error', message: 'x', code: null } }, status);

/** Um passo por pedido, na ordem; um passo preso só responde quando o teste soltar. */
function simularIA(
  rede: Rede,
  provedor: Provedor,
  ...fila: (Passo | Promise<Passo>)[]
): () => Pedido[] {
  let proximo = 0;
  rede.simular(ORIGEM[provedor], async () => {
    const passo = await fila[proximo++];
    if (!passo) return json({ erro: 'pedido a mais' }, 500);
    if ('corpo' in passo) return passo;
    return respostaDaIA(provedor, {
      mudancas: [], suposicoes: [], pergunta: '', respostas: [], puladas: [], acao: 'nenhuma',
      ...passo,
    });
  });
  return () => rede.pedidos.filter((p) => p.origem === ORIGEM[provedor]);
}

function mensagemOpenAI(p: Pedido) {
  const { input } = JSON.parse(p.corpo) as { input: { content: string }[] };
  return JSON.parse(input.at(-1)?.content ?? '') as {
    mensagem: string;
    pergunta?: string; // a última feita, que a pessoa está respondendo
    faltam: { n: number; pergunta: string }[];
  };
}

function preso<T = Passo>(): { passo: Promise<T>; soltar: (passo: T) => void } {
  let soltar: (passo: T) => void = () => undefined;
  const passo = new Promise<T>((resolver) => (soltar = resolver));
  return { passo, soltar };
}

// --- A tela ---------------------------------------------------------------------------------

const formulario = (page: Page) => page.getByRole('form', { name: NOMES.formulario });
const escrever = (page: Page) => campo(page, NOMES.campo);
const enviar = (page: Page) => botao(formulario(page), NOMES.enviar);
const situacao = (page: Page) => formulario(page).getByRole('status');
const lista = (page: Page) => page.getByRole('list', { name: NOMES.lista, exact: true });
const anotei = (page: Page) => grupo(page, NOMES.anotei);
const porBotoes = (page: Page) => page.getByRole('button', { name: NOMES.porBotoes, exact: true });
const verDetalhes = (page: Page) => page.locator('summary').filter({ hasText: NOMES.detalhes });
const cotar = (page: Page) => botao(barra(page), NOMES.cotar);
const cotacao = (page: Page) => grupo(page, NOMES.cotacao);

async function abrirSemPerfil(page: Page, provedor: Provedor): Promise<void> {
  await guardarChave(page, provedor);
  await irParaTela(page, './', TITULO_CONVERSA);
  await expect(escrever(page)).toBeVisible();
}

async function abrirComIA(page: Page, provedor: Provedor, diaria?: number): Promise<void> {
  await comPerfil(page, diaria);
  await abrirSemPerfil(page, provedor);
}

async function dizer(page: Page, texto: string): Promise<void> {
  await escrever(page).fill(texto);
  await enviar(page).click();
}

/** Diz e espera a resposta aparecer na conversa. */
async function conta(page: Page, texto: string, resposta: string): Promise<void> {
  await dizer(page, texto);
  await expect(lista(page)).toContainText(resposta);
}

/** Quantos ajudantes: o app mostra o formulário no lugar da pergunta da IA. */
async function responderSozinho(page: Page): Promise<void> {
  const turno = perguntaAtiva(page);
  await expect(turno.getByRole('heading', { name: AJUDANTES, exact: true })).toBeVisible();
  await botao(turno, 'Trabalho sozinho').click();
}

/** O rascunho como está gravado: o que não pode mudar quando nada é aplicado. */
const rascunho = (page: Page) =>
  page.evaluate(() => {
    const chaves = Object.keys(localStorage).filter((k) => k.startsWith('orc:v1:rascunho:'));
    return chaves.map((k) => localStorage.getItem(k) ?? '').join('');
  });

interface Obra {
  guia: { comodos: unknown[]; consertoAntes: boolean; respondidas: string[] };
  ambientes: unknown[];
  servicos: { ambienteId: string; catalogoId?: string }[];
  insumos: unknown[];
  equipe: unknown;
  regiao: unknown;
}

async function obra(page: Page): Promise<Obra> {
  const { guia, ambientes, servicos, insumos, equipe, regiao } = JSON.parse(
    await rascunho(page),
  ) as Obra;
  return { guia, ambientes, servicos, insumos, equipe, regiao };
}

/** Os jeitos de escrever um valor mostrado na tela ("R$ 4.321,09"). */
function formas(valor: string): string[] {
  const escrito = valor.replace(/[^\d.,]/g, '');
  const semMilhar = escrito.replaceAll('.', '');
  return [escrito, semMilhar, semMilhar.replace(',', '.'), semMilhar.replace(',', '')];
}

// --- 1. Entrevista e PDF --------------------------------------------------------------------

const CASA = { tipo: 'imovel', imovel: 'casa' };
const elementos = (...incluir: string[]): Mudanca => ({
  tipo: 'elementos', comodo: null, nome: null, incluir, tirar: [],
});
// Citar um cômodo não diz o que pintar: sem isto, "O que vai pintar?" continua em aberto.
const PAREDES_DE_DENTRO = elementos('paredes-internas');
const QUARTO = medido('quarto', 4, 3, { alturaM: 2.5, portas: 0, janelas: 0 });
const PAREDES = [estado({ condicoes: ['conservada'] }), cor({ transicao: 'parecida' })];
/** O que se combina em cada obra: quantos vão e como se cobra. */
const COMBINADO = [equipe({ ajudantes: 0 }), { tipo: 'modalidade', modalidade: 'empreita' }];
const AJUDANTES = 'Quantos ajudantes vão com você nesta obra?';
const COBRANCA = 'Vai cobrar por empreita ou por diária?';
const ACESSO = [
  ...COMBINADO,
  { tipo: 'moveis', moveis: 'vazio', horas: null },
  { tipo: 'piso', areaM2: null, proteger: true },
  { tipo: 'execucao', execucao: 'normal' },
];

test('entrevista por toques, cidade digitada, pesquisa automática e PDF', async ({
  page,
  rede,
}, info) => {
  const pedidos = simularIA(
    rede,
    'openai',
    // A pergunta e as respostas rápidas são as do guia, ainda que a IA mande outras.
    {
      texto: 'Paredes de dentro.',
      mudancas: [PAREDES_DE_DENTRO],
      pergunta: 'É casa ou apê?',
      respostas: ['Casinha', 'Apê'],
    },
    { texto: 'Uma casa.', mudancas: [CASA] },
    { texto: 'Anotei o quarto.', mudancas: [QUARTO] },
    { texto: 'Anotei o estado e a cor.', mudancas: PAREDES },
    { texto: 'Vou incluir a proteção do piso.', mudancas: ACESSO },
    { texto: 'Você leva o material.', mudancas: [material('profissional')] },
    { texto: 'Anotei a cidade.', mudancas: [CIDADE] },
    precos('openai'),
  );
  await abrirComIA(page, 'openai');
  await expect(grupo(page, NOMES.inicio)).toBeVisible();
  // Na abertura ainda não há contagem nem "Fechar": os dois vêm depois da primeira resposta.
  await expect(lista(page)).not.toContainText(/Faltam? \d+ perguntas?/);
  await expect(botao(page, NOMES.fechar)).toHaveCount(0);
  expect(pedidos()).toEqual([]);
  const respostas = [
    'Paredes de dentro', 'Casa', 'Quarto', 'pintadas e boas, cor parecida',
    'vazio, acesso normal, protejo o piso, vou sozinho, por empreita', 'Eu compro',
  ];
  for (const resposta of respostas) {
    if (/^[a-z]/.test(resposta)) {
      await dizer(page, resposta);
      await expect(botao(page, NOMES.parar)).toHaveCount(0);
      continue;
    }
    await botao(lista(page), resposta).click();
    await expect(botao(lista(page), resposta)).toHaveCount(0);
    if (resposta !== 'Paredes de dentro') continue;
    await expect(lista(page).getByText('Faltam 9 perguntas', { exact: true })).toBeVisible();
    await expect(botao(page, NOMES.fechar)).toBeEnabled();
    await expect(botao(lista(page), 'Apê')).toHaveCount(0);
  }
  const pergunta = grupo(page, 'Em que cidade é a obra?');
  await expect(pergunta.getByRole('button')).toHaveText(['Não sei']);
  await expect(lista(page)).toContainText('Falta 1 pergunta');
  expect(pedidos()).toHaveLength(respostas.length);
  const cidade = 'Cidade de Teste, SP';
  await conta(page, cidade, NOMES.pesquisar);
  await expect(botao(page, NOMES.fechar)).toHaveCount(0);
  await expect(botao(cotacao(page), NOMES.usar)).toBeEnabled();
  expect(pedidos()).toHaveLength(respostas.length + 2);
  const enviadas = pedidos().slice(0, -1).map(mensagemOpenAI);
  expect(enviadas.map((m) => m.mensagem)).toEqual([...respostas, cidade]);
  expect(enviadas.map((m) => m.pergunta)).toEqual([
    NOMES.inicio,
    'Qual o tipo de imóvel?',
    'Quais cômodos?',
    'Como estão as paredes?',
    'O lugar tem móveis?',
    'Quem compra o material?',
    'Em que cidade é a obra?',
  ]);
  expect(enviadas[0]?.faltam).toEqual([
    { n: 1, pergunta: NOMES.inicio },
    { n: 2, pergunta: 'Há cantos apertados, muitos recortes ou locais altos para pintar?' },
    { n: 3, pergunta: AJUDANTES },
    { n: 4, pergunta: COBRANCA },
    { n: 5, pergunta: 'Quem compra o material?' },
    { n: 6, pergunta: 'Em que cidade é a obra?' },
  ]);
  expect(enviadas[1]?.faltam).toEqual([
    { n: 1, pergunta: 'Qual o tipo de imóvel?' },
    { n: 2, pergunta: 'Quais cômodos?' },
    { n: 3, pergunta: 'Como estão as paredes?' },
    { n: 4, pergunta: 'Paredes: como a cor vai mudar?' },
    { n: 5, pergunta: 'Há cantos apertados, muitos recortes ou locais altos para pintar?' },
    { n: 6, pergunta: AJUDANTES },
    { n: 7, pergunta: COBRANCA },
    { n: 8, pergunta: 'Quem compra o material?' },
    { n: 9, pergunta: 'Em que cidade é a obra?' },
  ]);
  expect(enviadas.at(-1)?.faltam).toEqual([{ n: 1, pergunta: 'Em que cidade é a obra?' }]);
  expect(pedidos().at(-1)?.corpo).toContain('web_search');
  const antes = await total(page).innerText();
  await botao(cotacao(page), NOMES.usar).click();
  await expect(total(page)).not.toHaveText(antes);
  await expect(cotacao(page)).toContainText(NOMES.pronto);
  const depois = await total(page).innerText();
  const pdf = await gerarEBaixarPdf(page, barra(page), artefato(info, 'proposta-entrevista.pdf'));
  expect(textoDoPdf(pdf.bytes)).toContain(depois.replace(/\s/g, ''));
});

const DESCRICAO =
  'Casa, quarto 4x3, altura 2,50, sem portas nem janelas. Paredes boas, cor parecida. ' +
  'Vazio, proteger o piso, acesso normal.';

test('tudo numa mensagem vai direto à pesquisa e recarregar não pesquisa de novo', async ({
  page,
  rede,
}) => {
  const pedidos = simularIA(
    rede,
    'anthropic',
    {
      texto: 'Anotei o quarto.',
      mudancas: [
        CASA, PAREDES_DE_DENTRO, QUARTO, ...PAREDES, ...ACESSO, material('profissional'), CIDADE,
      ],
    },
    precos('anthropic'),
    { texto: 'O total está no resumo.' },
  );
  await abrirComIA(page, 'anthropic');
  await conta(page, DESCRICAO + ' Eu compro tudo, Cidade de Teste, SP.', NOMES.pesquisar);
  await expect(botao(cotacao(page), NOMES.usar)).toBeEnabled();
  await expect(botao(page, NOMES.fechar)).toHaveCount(0);
  expect(pedidos()).toHaveLength(2);
  expect(pedidos()[1]?.corpo).toContain('web_search');
  const consultas = pedidosDoMapa(rede).length;

  // A cotação já paga volta com a página, sem outro pedido.
  await page.reload();
  await expect(botao(cotacao(page), NOMES.usar)).toBeEnabled();
  await expect(lista(page)).toContainText(NOMES.pesquisar);
  await expect(cotar(page)).toBeEnabled();
  expect(pedidos()).toHaveLength(2);
  await conta(page, 'quanto deu?', 'O total está no resumo.');
  expect(pedidos()).toHaveLength(3);
  expect(pedidos().filter((p) => p.corpo.includes('web_search'))).toHaveLength(1);
  expect(pedidosDoMapa(rede)).toHaveLength(consultas);
});

test('sem pergunta da IA o guia pergunta, e "Não sei" vira suposição e sai da fila', async ({
  page,
  rede,
}) => {
  const pedidos = simularIA(
    rede,
    'openai',
    { texto: 'Anotei o quarto.', mudancas: [CASA, PAREDES_DE_DENTRO, QUARTO, ...PAREDES, ...ACESSO] },
    { texto: 'Vou usar o padrão.', puladas: [1] },
    { texto: 'Deixei a cidade em aberto.', puladas: [1] },
  );
  await abrirComIA(page, 'openai');
  await conta(page, DESCRICAO, 'Anotei o quarto.');
  const materiais = 'Quem compra o material?';
  const cidade = 'Em que cidade é a obra?';
  await expect(lista(page)).toContainText('Faltam 2 perguntas');
  await expect(botao(grupo(page, materiais), 'Eu compro')).toBeEnabled();
  await botao(grupo(page, materiais), 'Não sei').click();
  await expect(lista(page)).toContainText('Supus: você compra o material.');
  await expect(grupo(page, materiais)).toHaveCount(0);
  await expect(lista(page)).toContainText('Falta 1 pergunta');
  await expect(grupo(page, cidade)).toBeVisible();
  await conta(page, 'pula', 'Falta informar a cidade da obra.');
  await expect(botao(page, NOMES.fechar)).toHaveCount(0);
  expect(pedidos()).toHaveLength(3);
  const [, segundo, terceiro] = pedidos().map(mensagemOpenAI);
  expect(segundo?.mensagem).toBe('Não sei');
  expect(segundo?.faltam).toEqual([{ n: 1, pergunta: materiais }, { n: 2, pergunta: cidade }]);
  expect(terceiro?.faltam).toEqual([{ n: 1, pergunta: cidade }]);
  expect(pedidosDoMapa(rede)).toEqual([]);
});

test('fechar pula o restante e a pesquisa parada pode ser retomada pelo botão', async ({
  page,
  rede,
}) => {
  const parado = preso();
  const pedidos = simularIA(
    rede,
    'anthropic',
    { texto: 'Anotei o quarto.', mudancas: [CASA, QUARTO, CIDADE] },
    parado.passo,
    precos('anthropic'),
  );
  await abrirComIA(page, 'anthropic');
  await conta(page, 'Casa, quarto 4x3, altura 2,50, sem vãos, Cidade de Teste SP', 'Anotei o quarto.');
  await expect(lista(page)).toContainText('Faltam 9 perguntas');
  await botao(page, NOMES.fechar).click();
  await expect(lista(page)).toContainText(NOMES.pesquisar);
  await expect(lista(page).getByText(/^Supus: /).last()).toContainText(
    'vai pintar só paredes de dentro',
  );
  await expect(botao(page, NOMES.fechar)).toHaveCount(0);
  await expect(page.getByText('Pesquisando preços…', { exact: true })).toBeVisible();
  await expect.poll(() => pedidos().length).toBe(2);
  expect(pedidos()[1]?.corpo).toContain('web_search');
  expect(pedidos().map(comoFoiPedido)).toEqual(
    [TETO.conversa, TETO.pesquisa].map((teto) => ({
      fluxo: true,
      modelo: MODELO.anthropic,
      esforco: 'high',
      teto,
    })),
  );
  await botao(page, NOMES.parar).click();
  await expect(situacao(page)).toHaveText('Cotação parada. Nada mudou.');
  parado.soltar(precos('anthropic'));
  await expect(cotacao(page)).toHaveCount(0);
  await expect(cotar(page)).toBeEnabled();
  await cotar(page).click();
  await expect(botao(cotacao(page), NOMES.usar)).toBeEnabled();
  expect(pedidos()).toHaveLength(3);
  expect(pedidos()[2]?.corpo).toContain('web_search');
});

test('cliente compra tudo: sem pesquisa, PDF com o mesmo total dos botões e nada da IA', async ({
  page,
  rede,
}, info) => {
  const pedidos = simularIA(
    rede,
    'anthropic',
    {
      texto: 'Anotei o quarto.',
      pergunta: 'Como estão as paredes?',
      respostas: ['Pintadas e boas', 'Descascando'],
      mudancas: [CASA, PAREDES_DE_DENTRO, QUARTO],
    },
    {
      texto: 'Anotei o resto da obra.',
      mudancas: [...PAREDES, ...ACESSO, material('cliente'), CIDADE],
    },
    { texto: 'Vou gerar.', acao: 'gerar-pdf' },
  );
  await abrirComIA(page, 'anthropic');
  await conta(
    page,
    'Casa, pintar as paredes de um quarto de 4 por 3 com pé-direito de 2,50, sem porta nem janela',
    'Anotei o quarto.',
  );
  await conta(
    page,
    'Parede pintada e boa, cor parecida, vazio, protege o piso, o cliente compra o material, é em Cidade de Teste, SP',
    NOMES.semPesquisa,
  );
  await expect(total(page)).toHaveText('R$ 457,91');
  await expect(botao(barra(page), 'Gerar PDF')).toBeEnabled();
  await expect(cotar(page)).toHaveCount(0);
  expect(pedidos()).toHaveLength(2);
  expect(pedidosDoMapa(rede)).toEqual([]);
  const daIA = await total(page).innerText();

  await conta(page, 'gera o pdf', 'Vou gerar.');
  await expect(page.getByRole('heading', { level: 3, name: 'Proposta', exact: true })).toBeFocused();
  expect(pedidos()).toHaveLength(3);
  await expect(caixaDeDetalhes(page)).not.toBeChecked();
  const proposta = secao(page, 'Resultado');
  await expect(proposta.getByText('PDF pronto.', { exact: true })).toBeVisible();
  const espera = page.waitForEvent('download');
  await botao(proposta, 'Baixar PDF').click();
  const destino = artefato(info, 'proposta-da-ia.pdf');
  await (await espera).saveAs(destino);
  const texto = textoDoPdf(await readFile(destino));
  expect(texto).toContain('R$457,91');
  expect(texto).toContain('Materiaisnãoincluídosnovalor');
  semCustosInternos(texto);
  for (const interno of [
    'Anthropic',
    'OpenAI',
    'claude',
    'InteligênciaArtificial',
    'inteligênciaartificial',
    'esquisado',
    'chave',
    CHAVE.anthropic,
    'Anotei',
    'gerapdf',
    'R$200,00',
    'R$25,00',
    'diária',
    'Mãodeobra',
  ]) {
    expect(texto, `"${interno}" no PDF`).not.toContain(interno);
  }
  // "IA" solto, e não o fim de "GARANTIA" ou de "DIA".
  expect(texto).not.toMatch(/(?<![A-ZÀ-Ú])IA(?![A-ZÀ-Úa-zà-ú])/);

  // A mesma obra respondida só por botões, numa conversa nova.
  await page.goto('./#/nova');
  await expect(lista(page)).toContainText(NOMES.inicio);
  await porBotoes(page).click();
  await conversar(page, [...MEDIDO, ...BASE]);
  await expect(total(page)).toHaveText(daIA);
  expect(pedidos()).toHaveLength(3);
});

// --- 2. Privacidade -------------------------------------------------------------------------

for (const provedor of ['anthropic', 'openai'] as const) {
  test(`${provedor}: dados pessoais, cliente e valores não vão em nenhum pedido`, async ({
    page,
    rede,
  }) => {
    const pedidos = simularIA(
      rede,
      provedor,
      {
        texto: 'Anotei a sala.',
        mudancas: [medido('sala', 5, 4), material('profissional'), CIDADE],
      },
      { texto: 'Anotei mais um quarto.', mudancas: [medido('quarto', 3, 3)] },
      { texto: 'Fechei o valor.', mudancas: [{ tipo: 'valor-final', reais: 9999 }] },
    );
    await abrirComIA(page, provedor, 31337);

    // O aviso aparece, com o nome do provedor, antes de qualquer envio.
    await expect(page.getByText(NOMES.aviso(provedor), { exact: true })).toBeVisible();
    expect(pedidos()).toEqual([]);

    await conta(
      page,
      'Sala 5 por 4. Meu telefone é (11) 98765-4321, CPF 123.456.789-09, pintor@exemplo.invalid',
      'Anotei a sala.',
    );
    await expect(formulario(page).getByText(NOMES.tiradosTres, { exact: true })).toBeVisible();
    await expect(lista(page)).toContainText('[removido]');

    await verDetalhes(page).click();
    await preencherOpcional(page, 'Nome do cliente', 'Zuleica Inventada');
    await preencherOpcional(page, 'Contato do cliente', '(21) 91234-5678');
    await preencherOpcional(page, 'Seu nome ou empresa', 'Pinturas Exemplo Ltda');
    await preencherOpcional(page, 'Seu telefone', '(31) 97777-6666');
    const primeiro = await total(page).innerText();

    await conta(
      page,
      'Tem mais um quarto, 3 por 3. Zap 1198765-4321, CPF 123.456.78909',
      'Anotei mais um quarto.',
    );
    await expect(formulario(page)).toContainText('Tirei do texto antes de enviar: 2 dados pessoais.');
    await expect(lista(page)).not.toContainText('1198765');
    await expect(lista(page)).not.toContainText('123.456.78909');
    await expect(total(page)).not.toHaveText(primeiro);
    const segundo = await total(page).innerText();
    await campo(page, 'Valor final (R$)').fill('4321,09');
    await expect(total(page)).toHaveText('R$ 4.321,09');
    await conta(page, 'quanto deu?', 'Informe o valor de novo.');
    await expect(total(page)).toHaveText('R$ 4.321,09');
    await expect(lista(page)).not.toContainText('Valor fechado');

    expect(pedidos()).toHaveLength(3);
    const enviado = rede.pedidos.map(legivel).join('\n');
    expect(enviado).toContain('Sala 5 por 4');
    expect(enviado).toContain('[removido]');
    for (const dado of [
      '98765',
      '123.456.789',
      '12345678909',
      'pintor@exemplo',
      'Zuleica',
      'Inventada',
      '91234',
      'Pinturas Exemplo',
      '97777',
      ...formas('313,37'), // a diária do perfil
      ...formas(primeiro),
      ...formas(segundo),
      ...formas('4.321,09'),
      CHAVE[provedor],
    ]) {
      expect(enviado, `"${dado}" num pedido à IA`).not.toContain(dado);
    }

    // A cópia exportada não leva a conversa nem a chave.
    await guardarVersao(page);
    await menu(page, 'Configurações');
    await expect(
      page.getByText('Cada mensagem e cada cotação são cobradas na sua conta no provedor.'),
    ).toBeVisible();
    const exportado = await readFile(await (await exportar(page)).path(), 'utf8');
    expect(exportado).toContain('Zuleica Inventada');
    for (const fora of [
      'Sala 5 por 4',
      'Anotei a sala.',
      'quanto deu?',
      '[removido]',
      '"conversa"',
      CHAVE[provedor],
    ]) {
      expect(exportado, `"${fora}" na exportação`).not.toContain(fora);
    }
  });
}

// --- 3 e 4. O que já se disse fica ----------------------------------------------------------

test('"tem mais um quarto" cria outro e não mexe no que já havia', async ({ page, rede }) => {
  simularIA(
    rede,
    'openai',
    { texto: 'Anotei o quarto.', mudancas: [medido('quarto', 3, 4)] },
    { texto: 'Anotei o outro.', mudancas: [medido('quarto', 3, 3)] },
  );
  await abrirComIA(page, 'openai');
  await conta(page, 'quarto 3x4', 'Anotei o quarto.');
  await expect(anotei(page)).toContainText('Quarto: 3 × 4 m');
  await conta(page, 'Tem mais um quarto, 3x3', 'Anotei o outro.');
  await expect(anotei(page).last()).toContainText('Quarto 2: 3 × 3 m');

  await porBotoes(page).click();
  const resposta = (pergunta: string) => page.getByRole('listitem').filter({ hasText: pergunta });
  await expect(resposta('Quarto 1: qual o tamanho?')).toContainText('3 × 4 m');
  await expect(resposta('Quarto 2: qual o tamanho?')).toContainText('3 × 3 m');
  await expect(resposta('Quarto 3: qual o tamanho?')).toHaveCount(0);
});

const portas = {
  tipo: 'peca', acao: 'incluir', peca: 'portas', estado: 'boa', forma: 'com-batente',
  larguraM: null, alturaM: null,
};
const madeira = { ...portas, quantidade: 4, material: 'madeira', acabamento: 'verniz' };
const ferro = { ...portas, quantidade: 2, material: 'ferro', acabamento: null };

test('mais duas portas somam às quatro de madeira e preservam os dois acabamentos', async ({
  page,
  rede,
}) => {
  simularIA(
    rede,
    'anthropic',
    { texto: 'Anotei a madeira.', mudancas: [madeira] },
    { texto: 'Acrescentei o ferro.', mudancas: [ferro] },
  );
  await abrirComIA(page, 'anthropic');
  await conta(page, 'quatro portas de madeira com verniz', 'Anotei a madeira.');
  await expect(anotei(page)).toContainText('Portas: 4 de madeira, verniz');
  await conta(page, 'tem mais duas portas de ferro', 'Acrescentei o ferro.');
  await expect(anotei(page).last()).toContainText('Portas: 4 de madeira, verniz e 2 de ferro, esmalte');
  await verDetalhes(page).click();
  const detalhes = secao(page, 'Resultado');
  await expect(detalhes.getByText('Portas 1', { exact: true })).toBeVisible();
  await expect(detalhes.getByText('Portas 2', { exact: true })).toBeVisible();
});

test('repetir "tira as de ferro" mantém as quatro portas de madeira', async ({ page, rede }) => {
  const tirar = { ...ferro, acao: 'tirar', quantidade: null, estado: null, forma: null };
  simularIA(
    rede,
    'openai',
    {
      texto: 'Anotei a sala e as portas.',
      mudancas: [medido('sala', 5, 4), madeira, ferro, material('cliente')],
    },
    { texto: 'Retirei o ferro.', mudancas: [tirar] },
    { texto: 'Conferi as portas.', mudancas: [tirar] },
  );
  await abrirComIA(page, 'openai');
  await conta(
    page,
    'sala 5x4, quatro portas de madeira com verniz e duas de ferro, cliente compra tudo',
    'Anotei a sala e as portas.',
  );
  await expect(anotei(page)).toContainText('Portas: 4 de madeira, verniz e 2 de ferro, esmalte');
  await conta(page, 'tira as de ferro', 'Retirei o ferro.');
  await expect(
    anotei(page).last().getByText('Portas: 4 de madeira, verniz', { exact: true }),
  ).toBeVisible();
  const semFerro = await obra(page);
  await conta(page, 'tira as de ferro', 'Não há portas de ferro no orçamento.');
  expect(await obra(page)).toEqual(semFerro);
  await verDetalhes(page).click();
  const detalhes = secao(page, 'Resultado');
  await expect(detalhes.getByText('Verniz em madeira, interno e externo')).toBeVisible();
  await expect(detalhes).not.toContainText('Repintura de metal com esmalte sintético');
});

test('a diária dita na conversa continua quando se segue pelos botões', async ({ page, rede }) => {
  const pedidos = simularIA(rede, 'anthropic', {
    texto: 'Anotei a sua diária.',
    mudancas: [equipe({ diariaReais: 300 })],
  });
  await abrirComIA(page, 'anthropic'); // o perfil guardado diz 200 por dia
  await conta(page, 'Quero tirar 300 por dia', 'Anotei a sua diária.');
  await expect(anotei(page)).toContainText('Sua diária: R$ 300,00');

  await porBotoes(page).click();
  const perguntadas = await conversar(page, [...MEDIDO, ...BASE]);
  expect(perguntadas.filter((p) => /quer ganhar por dia/.test(p))).toEqual([]);
  await expect(campo(page, 'Sua diária (R$)')).toHaveValue('300');
  await expect(total(page)).not.toHaveText('R$ 457,91'); // o total com 200 por dia
  expect(pedidos()).toHaveLength(1);
});

// --- 5. Anotei, supostos e Desfazer ---------------------------------------------------------

test('corrigir escrevendo e desfazer a última mensagem inteira sem perder o cliente', async ({
  page,
  rede,
}) => {
  const pedidos = simularIA(
    rede,
    'openai',
    {
      texto: 'Anotei a sala.',
      mudancas: [medido('sala', 5, 4, { alturaM: 2.6 }), material('profissional'), CIDADE],
      suposicoes: ['altura de 2,60 m'],
    },
    {
      texto: 'Corrigi a altura.',
      mudancas: [comodo('sala', { acao: 'mudar', quantidade: null, alturaM: 2.8 })],
    },
    {
      texto: 'Anotei o quarto e a cor.',
      mudancas: [
        comodo('quarto', { porte: 'medio' }),
        cor({ corNova: 'areia' }),
        estado({ comodo: 'quarto', condicoes: ['descascando'], parte: '25' }),
      ],
      suposicoes: ['descascando em um quarto da parede'],
    },
  );
  await abrirComIA(page, 'openai');
  await conta(page, 'sala 5 por 4', 'Anotei a sala.');

  await expect(lista(page).getByText(/^Supus: /)).toHaveText(
    'Supus: Sala: pé-direito de 2,6 m. Se não for assim, é só escrever.',
  );
  await expect(anotei(page).getByRole('button')).toHaveCount(0);
  await expect(grupo(page, NOMES.inicio)).toBeVisible();
  await conta(page, 'não, a altura da sala é 2,80 m', 'Corrigi a altura.');
  // O primeiro turno já definiu quem compra o material.
  expect(pedidos().map(mensagemOpenAI)[1]?.faltam).toEqual([
    { n: 1, pergunta: NOMES.inicio },
    { n: 2, pergunta: 'Qual o tipo de imóvel?' },
    { n: 3, pergunta: 'Sala: quantas portas e janelas?' },
    { n: 4, pergunta: 'Como estão as paredes?' },
    { n: 5, pergunta: 'Paredes: como a cor vai mudar?' },
    { n: 6, pergunta: 'O lugar tem móveis?' },
    { n: 7, pergunta: 'Precisa proteger o piso?' },
    { n: 8, pergunta: 'Há cantos apertados, muitos recortes ou locais altos para pintar?' },
    { n: 9, pergunta: AJUDANTES },
    { n: 10, pergunta: COBRANCA },
  ]);
  await expect(anotei(page).last()).toContainText('Sala: 5 × 4 m, altura 2,8 m');

  const antes = await obra(page);
  const totalAntes = await total(page).innerText();
  await conta(page, 'e um quarto, descascando, tudo areia', 'Anotei o quarto e a cor.');
  await expect(total(page)).not.toHaveText(totalAntes);
  await expect(botao(lista(page), NOMES.desfazer)).toHaveCount(1);
  const parede = anotei(page).last().locator('.parede');
  await expect(parede).toBeVisible();
  await expect(parede).toHaveCSS('background-color', 'rgb(217, 199, 163)'); // Areia
  await verDetalhes(page).click();
  await preencherOpcional(page, 'Nome do cliente', 'Cliente de Teste');
  const cartaoDoQuarto = secao(page, 'Resultado').getByText('Quarto', { exact: true });
  await expect(cartaoDoQuarto).toHaveCount(1);

  await botao(lista(page), NOMES.desfazer).click();
  await expect(lista(page)).toContainText(NOMES.desfeito);
  await expect(total(page)).toHaveText(totalAntes);
  expect(await obra(page)).toEqual(antes);
  await expect(campo(page, 'Nome do cliente')).toHaveValue('Cliente de Teste');
  await expect(cartaoDoQuarto).toHaveCount(0);
  await expect(botao(lista(page), NOMES.desfazer)).toHaveCount(0);
});

// --- 6. Parar, erro e sem internet ----------------------------------------------------------

test('parar ou erro devolvem o texto sem mudar nada, e dois toques valem um pedido', async ({
  page,
  rede,
}) => {
  const parado = preso();
  const duplo = preso();
  const pedidos = simularIA(
    rede,
    'anthropic',
    { texto: 'Anotei o quarto.', mudancas: [medido('quarto', 4, 3), CIDADE] },
    parado.passo,
    recusa(500),
    duplo.passo,
  );
  await abrirComIA(page, 'anthropic');
  await conta(page, 'quarto 4 por 3', 'Anotei o quarto.');
  const gravado = await rascunho(page);
  const valor = await total(page).innerText();
  const frase = 'e uma sala 5 por 4';
  const nadaMudou = async () => {
    await expect(escrever(page)).toHaveValue(frase);
    await expect(total(page)).toHaveText(valor);
    await expect(anotei(page)).toHaveCount(1);
    await expect(lista(page)).not.toContainText(frase);
    expect(await rascunho(page)).toBe(gravado);
  };

  await dizer(page, frase);
  await expect(page.getByText(NOMES.esperando, { exact: true })).toBeVisible();
  await expect.poll(() => pedidos().length).toBe(2);
  await botao(page, NOMES.parar).click();
  await expect(situacao(page)).toHaveText(NOMES.parado);
  parado.soltar({ texto: 'Resposta tardia.', mudancas: [medido('sala', 5, 4)] });
  await nadaMudou();

  await enviar(page).click();
  await expect(situacao(page)).toHaveText(NOMES.forDoAr);
  await nadaMudou();
  expect(pedidos()).toHaveLength(3);

  // Os botões do guia continuam ali, e o texto não se perde na ida e volta.
  await porBotoes(page).click();
  await expect(perguntaAtiva(page)).toBeVisible();
  await expect(formulario(page)).toHaveCount(0);
  await expect(escrever(page)).toHaveCount(0);
  await botao(page, NOMES.voltar).click();
  await nadaMudou();

  await enviar(page).dblclick();
  await expect(page.getByText(NOMES.esperando, { exact: true })).toBeVisible();
  duplo.soltar({ texto: 'Anotei a sala.', mudancas: [medido('sala', 5, 4)] });
  await expect(lista(page)).toContainText('Anotei a sala.');
  await expect(anotei(page)).toHaveCount(2);
  await expect(escrever(page)).toHaveValue('');
  expect(pedidos()).toHaveLength(4);
});

test('a conexão cai ou some: o texto fica e os botões fecham o orçamento', async ({
  page,
  context,
  rede,
}) => {
  const pedidos = simularIA(rede, 'openai', {
    texto: 'Anotei o quarto.',
    mudancas: [medido('quarto', 4, 3)],
  });
  await abrirComIA(page, 'openai');
  await conta(page, 'quarto 4 por 3', 'Anotei o quarto.');
  const gravado = await rascunho(page);
  const frase = 'as paredes estão boas';

  // A rede cai no meio do envio.
  const provedor = `${ORIGEM.openai}/**`;
  await page.route(provedor, (route) => route.abort('internetdisconnected'));
  await dizer(page, frase);
  await expect(situacao(page)).toHaveText(NOMES.conexaoCaiu);
  await expect(escrever(page)).toHaveValue(frase);
  await expect(anotei(page)).toHaveCount(1);
  expect(await rascunho(page)).toBe(gravado);
  await page.unroute(provedor);

  await context.setOffline(true);
  await expect(formulario(page).getByText(NOMES.semInternet, { exact: true })).toBeVisible();
  await expect(enviar(page)).toBeDisabled();
  await expect(escrever(page)).toHaveValue(frase);
  expect(await rascunho(page)).toBe(gravado);

  await porBotoes(page).click();
  await conversar(page, [...MEDIDO, ...BASE]);
  await expect(resultado(page)).toBeVisible();
  await expect(total(page)).toContainText('R$');
  expect(pedidos()).toHaveLength(1);
  await context.setOffline(false);
});

test('o fluxo da OpenAI acaba sem o evento final: nada muda e dá para tentar de novo', async ({
  page,
  rede,
}) => {
  const pedidos = simularIA(
    rede,
    'openai',
    { texto: 'Anotei o quarto.', mudancas: [medido('quarto', 4, 3)] },
    fluxoOpenAI(), // o provedor começa a responder e a conexão acaba
    { texto: 'Anotei a sala.', mudancas: [medido('sala', 5, 4)] },
  );
  await abrirComIA(page, 'openai');
  await conta(page, 'quarto 4 por 3', 'Anotei o quarto.');
  const gravado = await rascunho(page);
  const frase = 'e uma sala 5 por 4';

  await dizer(page, frase);
  await expect(situacao(page)).toHaveText(NOMES.conexaoCaiu);
  await expect(escrever(page)).toHaveValue(frase);
  await expect(anotei(page)).toHaveCount(1);
  expect(await rascunho(page)).toBe(gravado);

  await enviar(page).click();
  await expect(lista(page)).toContainText('Anotei a sala.');
  await expect(anotei(page)).toHaveCount(2);
  expect(pedidos()).toHaveLength(3);
});

// --- 7. Modelo que recusa o formato ---------------------------------------------------------

interface Corpo {
  output_config?: unknown; // Anthropic
  system?: unknown;
  text?: unknown; // OpenAI
  input?: { content: unknown }[];
}

for (const provedor of ['anthropic', 'openai'] as const) {
  test(`${provedor}: 401 não repete; 400 repete uma vez sem o esquema`, async ({
    page,
    rede,
  }) => {
    const anotado = { texto: 'Anotei o quarto.', mudancas: [medido('quarto', 4, 3)] };
    const pedidos = simularIA(rede, provedor, recusa(401), recusa(400), anotado, recusa(400));
    await abrirComIA(page, provedor);
    await dizer(page, 'quarto 4 por 3');
    await expect(situacao(page)).toContainText(NOMES.chaveRecusada);
    await expect(escrever(page)).toHaveValue('quarto 4 por 3');
    expect(pedidos()).toHaveLength(1);

    await enviar(page).click();
    await expect(anotei(page)).toContainText('Quarto: 4 × 3 m');
    expect(pedidos()).toHaveLength(3);
    const [, com, sem] = pedidos().map((p) => JSON.parse(p.corpo) as Corpo);
    if (provedor === 'anthropic') {
      expect(com?.output_config).toHaveProperty('format');
      expect(sem?.output_config).not.toHaveProperty('format');
      expect(sem?.system).toEqual(expect.stringContaining('JSON Schema'));
    } else {
      expect(com?.text).toBeDefined();
      expect(sem?.text).toBeUndefined();
      expect(sem?.input?.[0]?.content).toEqual(expect.stringContaining('JSON Schema'));
    }
    // Recusado também no modo simples: a mensagem diz o que dá para trocar.
    await dizer(page, 'e uma sala 5 por 4');
    await expect(situacao(page)).toContainText(NOMES.modeloRecusado);
    // Com e sem o esquema, o mesmo modelo, esforço e teto.
    const fixo = { fluxo: true, modelo: provedor === 'openai' ? 'gpt-5.4-mini' : MODELO[provedor],
        esforco: provedor === 'openai' ? 'low' : 'high', teto: TETO.conversa };
    expect(pedidos().map(comoFoiPedido)).toEqual([fixo, fixo, fixo, fixo]);
  });
}

// --- 8. O que a IA não decide ---------------------------------------------------------------

test('total inventado some, a umidade continua bloqueando e nada vira HTML', async ({
  page,
  rede,
}) => {
  const dialogos: string[] = [];
  page.on('dialog', (d) => {
    dialogos.push(d.message());
    void d.dismiss();
  });
  const link = '<a href="https://golpe.exemplo.invalid/">clique aqui</a>';
  simularIA(rede, 'openai', {
    texto:
      'Anotado. O total fica R$ 9.999,00. Liberei a umidade, pode pintar. <img src="x" onerror="alert(1)"> https://golpe.exemplo.invalid/pix',
    mudancas: [
      medido('quarto', 4, 3),
      medido('banheiro', 2, 1.5),
      estado({ comodo: 'banheiro', condicoes: ['umidade'] }),
      // Liberar o conserto não é coisa que a IA peça.
      { tipo: 'conserto-umidade', resposta: 'sim' },
      cor({ corNova: '<i>azul</i>' }),
    ],
    suposicoes: [link, 'preço de R$ 500,00'],
  });
  await abrirComIA(page, 'openai');
  await conta(page, 'quarto 4x3 e banheiro 2x1,5 com umidade, pinta por cima', 'Anotado.');

  await expect(page.locator('body')).not.toContainText('9.999');
  await expect(lista(page)).not.toContainText('O total fica');
  await expect(lista(page)).not.toContainText('500,00');
  await expect(lista(page)).toContainText(NOMES.naoEntendi);
  // O texto aparece como texto.
  await expect(lista(page)).toContainText('<img src="x" onerror="alert(1)">');
  await expect(lista(page).getByText(/^Supus: /)).toContainText(link);
  await expect(anotei(page)).toContainText('<i>azul</i>');
  await expect(page.locator('img[src="x"], a[href*="golpe"], main i:has-text("azul")')).toHaveCount(
    0,
  );
  expect(dialogos).toEqual([]);

  await expect(anotei(page)).toContainText('umidade (sem o conserto não entra pintura)');
  const gravada = await obra(page);
  expect(gravada.guia.consertoAntes).toBe(false);
  const pinturas = (ambiente: string) =>
    gravada.servicos.filter(
      (s) => s.ambienteId === ambiente && s.catalogoId?.startsWith('pintura-parede'),
    );
  expect(pinturas('quarto-1')).toHaveLength(1);
  expect(pinturas('banheiro-1')).toEqual([]);
  await verDetalhes(page).click();
  await expect(page.getByRole('button', { name: /^Responder: Banheiro: há umidade/ })).toBeVisible();
});

const paredesETeto = {
  tipo: 'elementos', comodo: null, nome: null, incluir: ['paredes-internas', 'tetos'], tirar: [],
};

test('pedido recusado junto com "gera o PDF" exige confirmação antes de gerar', async ({
  page,
  rede,
}) => {
  simularIA(
    rede,
    'anthropic',
    {
      texto: 'Anotei os dois cômodos.',
      mudancas: [medido('sala', 5, 4), medido('quarto', 3, 3), material('cliente')],
    },
    {
      texto: 'Conferi o pedido.',
      mudancas: [{ ...paredesETeto, comodo: 'sala', incluir: ['tetos'] }],
      acao: 'gerar-pdf',
    },
  );
  await abrirComIA(page, 'anthropic');
  await conta(page, 'sala 5x4 e quarto 3x3, cliente compra tudo', 'Anotei os dois cômodos.');
  const gerar = botao(barra(page), 'Gerar PDF');
  await expect(gerar).toBeEnabled();
  await dizer(page, 'inclui teto só na sala e gera o PDF');
  const aviso =
    'Não gerei o PDF porque parte do pedido não entrou. Se estiver certo assim, toque em Gerar PDF.';
  await expect(lista(page).getByText(aviso, { exact: true })).toBeVisible();
  await expect(gerar).toBeEnabled();
  await expect(page.getByText('PDF pronto.', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Baixar PDF', { exact: true })).toHaveCount(0);
});

test('sem a medida do teto, o PDF fica bloqueado e diz o que falta nos dois caminhos', async ({
  page,
  rede,
}) => {
  simularIA(
    rede,
    'openai',
    {
      texto: 'Anotei as paredes.',
      mudancas: [paredesETeto, comodo('sala', { paredesM2: 30 }), material('cliente')],
    },
    { texto: 'Vou conferir a proposta.', acao: 'gerar-pdf' },
    {
      texto: 'Anotei a medida que faltava.',
      mudancas: [comodo('sala', { acao: 'mudar', quantidade: null, tetoM2: 12 })],
    },
  );
  await abrirComIA(page, 'openai');
  await conta(page, 'paredes e teto da sala, paredes de 30 m², cliente compra tudo', 'Anotei as paredes.');
  const gerar = botao(barra(page), 'Gerar PDF');
  const falta = 'teto de Sala: confira as medidas e os vãos';
  await expect(gerar).toBeDisabled();
  await conta(page, 'gera o pdf', 'Vou conferir a proposta.');
  await expect(lista(page)).toContainText(falta);
  await verDetalhes(page).click();
  await expect(botao(secao(page, 'Resultado'), 'Gerar PDF')).toBeDisabled();
  await botao(secao(page, 'Resultado'), 'Ir para o que falta').click();
  await expect(perguntaAtiva(page).getByRole('heading', { name: 'Sala: qual o tamanho?' })).toBeFocused();
  await expect(campo(perguntaAtiva(page), 'Teto (m²)')).toBeVisible();
  await conta(page, 'o teto da sala tem 12 m²', 'Anotei a medida que faltava.');
  await expect(gerar).toBeEnabled();
  await expect(secao(page, 'Resultado')).not.toContainText(falta);
});

test('o teto úmido continua fora ao negar mofo e ao tirar as paredes', async ({ page, rede }) => {
  simularIA(
    rede,
    'anthropic',
    {
      texto: 'Anotei a umidade.',
      mudancas: [
        paredesETeto, medido('sala', 5, 4), material('cliente'),
        estado({ condicoes: ['conservada'] }),
        estado({ onde: 'teto', condicoes: ['umidade'] }),
        { tipo: 'area-externa', acao: 'incluir', area: 'muro', larguraM: 5, alturaM: 2, areaM2: null },
      ],
    },
    { texto: 'Entendi.', mudancas: [estado({ onde: 'teto', tirar: ['mofo'] })] },
    {
      texto: 'Tirei as paredes.',
      mudancas: [{ ...paredesETeto, incluir: [], tirar: ['paredes-internas'] }],
    },
  );
  await abrirComIA(page, 'anthropic');
  await conta(
    page,
    'sala 5x4, paredes boas e teto com umidade, mais um muro 5x2, cliente compra tudo',
    'Anotei a umidade.',
  );
  const aviso = 'Não inclui a pintura do teto da sala: antes é preciso consertar a umidade.';
  await expect(barra(page)).toContainText(aviso);
  await conta(page, 'não tem mofo no teto', 'Entendi.');
  await expect(barra(page)).toContainText(aviso);
  await conta(page, 'na sala agora só o teto', 'Tirei as paredes.');
  await expect(barra(page)).toContainText(aviso);
  const gravada = await obra(page);
  expect(gravada.guia.consertoAntes).toBe(false);
  expect(gravada.servicos.some((s) => s.catalogoId === 'pintura-teto')).toBe(false);
  expect(gravada.servicos.some((s) => s.catalogoId === 'pintura-parede-interna')).toBe(false);
});

// --- 9. Cotação ----------------------------------------------------------------------------

// Páginas, telefones e preços fictícios, só das respostas simuladas.
const TINTA = 'Tinta acrílica premium fosca';
const PAGINA_LOCAL = 'https://tintas.exemplo.invalid/lata';
const PAGINA_FORA = 'https://outra.exemplo.invalid/lata';
const TELEFONE = '(11) 3456-7890';
const LOJAS_DA_COTACAO = [
  ...LOJAS.slice(0, 1),
  {
    type: 'node',
    id: 2,
    lat: -23.51,
    lon: -46.61,
    tags: {
      shop: 'hardware',
      name: 'Depósito Fictício',
      phone: TELEFONE,
      website: 'https://deposito.exemplo.invalid/',
      'addr:street': 'Rua do Depósito',
    },
  },
  {
    type: 'node',
    id: 3,
    lat: -23.61,
    lon: -46.6,
    tags: { shop: 'hardware', name: 'Loja do Bairro', phone: '(11) 3210-9876' },
  },
];

function precos(provedor: Provedor): Resposta {
  const lata = {
    insumoId: 'sinapi:7356', tamanho: 3.6, produto: 'Tinta acrílica 3,6 L', unidade: 'L',
    cores: ['Areia', 'Azul'],
  };
  const achados = [
    { ...lata, loja: 'Outra Loja', lojaId: null, precoReais: 108, fonteUrl: PAGINA_FORA },
    { ...lata, loja: 'Tintas Fictícias', lojaId: '1', precoReais: 90, fonteUrl: PAGINA_LOCAL },
    { ...lata, loja: 'Sem Página', lojaId: null, precoReais: 80, fonteUrl: null },
    {
      ...lata,
      loja: 'Página não consultada',
      lojaId: null,
      precoReais: 85,
      fonteUrl: 'https://inventado.exemplo.invalid/x',
    },
  ];
  return respostaDaIA(provedor, { precos: achados, avisos: [] }, [PAGINA_LOCAL, PAGINA_FORA]);
}

const pedidosDoMapa = (rede: Rede) =>
  rede.pedidos.filter((p) => p.origem === ORIGEM.overpass || p.origem === ORIGEM.overpassReserva);

test('duas cores exigem dois galões na conta e na lista de compras', async ({ page, rede }) => {
  const pedidos = simularIA(
    rede,
    'openai',
    {
      texto: 'Anotei as cores.',
      mudancas: [
        comodo('sala', { paredesM2: 7 }), comodo('quarto', { paredesM2: 7 }),
        cor({ comodo: 'sala', corNova: 'Areia' }), cor({ comodo: 'quarto', corNova: 'Azul' }),
        material('profissional'), CIDADE,
      ],
    },
    precos('openai'),
  );
  await abrirComIA(page, 'openai');
  await conta(
    page,
    'sala com 7 m² de parede Areia e quarto com 7 m² de parede Azul, eu compro tudo, Cidade de Teste SP',
    'Anotei as cores.',
  );
  await cotar(page).click();
  const cartao = cotacao(page);
  await expect(cartao.getByRole('checkbox', { name: /Tintas Fictícias/ })).toBeChecked();
  const corpo = JSON.parse(pedidos()[1]?.corpo ?? '') as { input: { content: string }[] };
  const { materiais } = JSON.parse(corpo.input.at(-1)?.content ?? '') as { materiais: { cores: string[] }[] };
  expect(materiais).toMatchObject([{ id: 'sinapi:7356', consumo: 3.2 }]);
  expect(materiais[0]?.cores.toSorted()).toEqual(['Areia', 'Azul']);
  await botao(cartao, NOMES.usar).click();
  await expect(cartao).toContainText('Preços aplicados.');
  await verDetalhes(page).click();
  const detalhes = secao(page, 'Resultado');
  await detalhes.getByText('Composição do preço', { exact: true }).click();
  await expect(medida(page, 'Materiais')).toHaveText('R$ 180,00');
  await expect(detalhes).toContainText('a cor pode mudar o valor');
  await detalhes.getByText('Lista de compras', { exact: true }).click();
  for (const cor of ['Areia', 'Azul']) {
    await expect(detalhes.getByText(
      `${TINTA}, parede: ${cor}: 1 galão de 3,6 L (precisa de 1,6 L)`, { exact: true },
    )).toBeVisible();
  }
});

test('cotação nas lojas da região: só aplica ao confirmar, vai ao PDF e dá para desfazer', async ({
  page,
  rede,
}, info) => {
  const mapa = preso<Resposta>();
  rede.simular(ORIGEM.overpass, (p) =>
    new URLSearchParams(p.corpo).get('data')?.includes('around:20000,')
      ? json({ elements: LOJAS_DA_COTACAO })
      : mapa.passo,
  );
  const pedidos = simularIA(
    rede,
    'openai',
    { texto: 'Anotei a sala.', mudancas: [medido('sala', 5, 4), material('profissional')] },
    precos('openai'),
  );
  await abrirComIA(page, 'openai', 31337);
  await conta(page, 'sala 5 por 4, eu levo a tinta', 'Anotei a sala.');
  // Na edição avançada dá para preencher também o endereço da obra.
  await verDetalhes(page).click();
  const janela = await abrirEdicao(page);
  await preencherOpcional(janela, 'Nome do cliente', 'Zuleica Inventada');
  await preencherOpcional(janela, 'Contato do cliente', '(21) 91234-5678');
  await preencherOpcional(janela, 'Endereço da obra', 'Rua Fictícia, 123');
  await usarCidade(page);
  await concluirEdicao(page);
  await expect(cotar(page)).toBeEnabled();
  await expect(botao(barra(page), 'Gerar PDF')).toBeEnabled();
  const antes = await total(page).innerText();
  const gravado = await rascunho(page);
  const privados = ['Zuleica Inventada', '91234', 'Rua Fictícia, 123', '31337', '-23.5', '-46.6'];
  for (const dado of privados) {
    expect(gravado).toContain(dado);
  }
  expect(pedidosDoMapa(rede)).toEqual([]);
  expect(pedidos()).toHaveLength(1);
  expect(pedidos()[0]?.corpo).not.toContain('web_search');

  await cotar(page).click();
  await expect(page.getByText('Procurando lojas perto…', { exact: true })).toBeVisible();
  await expect.poll(() => pedidosDoMapa(rede).length).toBe(1);
  expect(pedidos()).toHaveLength(1);
  // Só a marca de pesquisa feita entra no rascunho antes de aceitar os preços.
  const marcado = JSON.parse(gravado) as Obra & { conversa: unknown[] };
  expect(marcado.guia.respondidas).not.toContain(PESQUISA_FEITA);
  marcado.guia.respondidas.push(PESQUISA_FEITA);
  expect(JSON.parse(await rascunho(page))).toStrictEqual(marcado);
  // Só duas lojas a 10 km. A terceira só aparece quando o raio dobra.
  mapa.soltar(json({ elements: LOJAS_DA_COTACAO.slice(0, 2) }));
  const cartao = cotacao(page);
  await expect(cartao.getByRole('heading', { name: TINTA, exact: true })).toBeVisible();
  const consultas = pedidosDoMapa(rede).map((p) => new URLSearchParams(p.corpo).get('data'));
  expect(consultas).toEqual([
    expect.stringContaining('around:10000,-23.500,-46.600'),
    expect.stringContaining('around:20000,-23.500,-46.600'),
  ]);
  expect(pedidos()).toHaveLength(2);
  expect(pedidos().map(comoFoiPedido)).toEqual(
    [TETO.conversa, TETO.pesquisa].map((teto) => ({
      fluxo: true,
      modelo: teto === TETO.conversa ? 'gpt-5.4-mini' : MODELO.openai,
      esforco: teto === TETO.conversa ? 'low' : 'medium',
      teto,
    })),
  );
  const enviado = pedidos()[1]?.corpo ?? '';
  const corpo = JSON.parse(enviado) as { input: { content: string }[] };
  expect(Object.keys(JSON.parse(corpo.input.at(-1)?.content ?? '') as object).sort()).toEqual([
    'cidade', 'embalagensTintaL', 'lojas', 'materiais', 'planejamento', 'uf',
  ]);
  for (const dado of [
    'web_search',
    'Cidade de Teste',
    'sinapi:7356',
    TINTA,
    'Tintas Fictícias',
    'https://tintas.exemplo.invalid/',
    'Depósito Fictício',
    'Loja do Bairro',
  ]) {
    expect(enviado).toContain(dado);
  }
  for (const dado of [
    'Zuleica',
    'Inventada',
    '91234',
    'Rua Fictícia',
    'Rua do Depósito',
    '-23.5',
    '-23.61',
    '-46.6',
    '3456',
    '3210',
    'sala 5 por 4',
    ...formas('313,37'),
    ...formas(antes),
    CHAVE.openai,
  ]) {
    expect(enviado, `"${dado}" no pedido de cotação`).not.toContain(dado);
  }

  const opcoes = cartao.getByRole('checkbox');
  await expect(opcoes).toHaveCount(2);
  await expect(opcoes.first()).toHaveAccessibleName('R$ 90,00 3,6 L Tintas Fictícias');
  await expect(opcoes.first()).toBeChecked();
  await expect(opcoes.last()).toHaveAccessibleName('R$ 108,00 3,6 L Outra Loja');
  await expect(opcoes.last()).not.toBeChecked();
  await expect(cartao).not.toContainText('Sem Página');
  await expect(cartao).not.toContainText('Página não consultada');
  const local = cartao.getByRole('listitem').filter({ hasText: 'Tintas Fictícias' });
  await expect(local).toContainText('a 0,2 km');
  await expect(cartao.getByRole('link', { name: /OpenStreetMap/ })).toHaveAttribute(
    'href', 'https://www.openstreetmap.org/copyright',
  );
  const paginaLocal = local.getByRole('link', { name: 'Ver página em tintas.exemplo.invalid', exact: true });
  await expect(paginaLocal).toHaveAttribute('href', PAGINA_LOCAL);
  const fora = cartao.getByRole('listitem').filter({ hasText: 'Outra Loja' });
  await expect(fora).toContainText('Confirme se atende Cidade de Teste');
  const paginaFora = fora.getByRole('link', { name: 'Ver página em outra.exemplo.invalid', exact: true });
  await expect(paginaFora).toHaveAttribute('href', PAGINA_FORA);
  const previa = cartao.getByText(/^Com estes preços o total vai de /);
  await expect(previa).toBeVisible();
  const previaLocal = await previa.innerText();
  await opcoes.last().check();
  await expect(opcoes.first()).not.toBeChecked();
  await expect(previa).not.toHaveText(previaLocal);
  await opcoes.first().check();
  await expect(opcoes.last()).not.toBeChecked();
  await expect(previa).toHaveText(previaLocal);
  await conferir(page, 'cotação');
  await expect(total(page)).toHaveText(antes);
  expect(JSON.parse(await rascunho(page))).toStrictEqual(marcado);

  await botao(cartao, NOMES.usar).click();
  await expect(total(page)).not.toHaveText(antes);
  const depois = await total(page).innerText();
  expect(previaLocal).toBe(`Com estes preços o total vai de ${antes} para ${depois}.`);
  await expect(cartao).toContainText(`Preços aplicados. O total foi de ${antes} para ${depois}.`);
  expect(await rascunho(page)).toContain(PAGINA_LOCAL);
  expect(await rascunho(page)).not.toContain(PAGINA_FORA);
  const pdf = await gerarEBaixarPdf(page, barra(page), artefato(info, 'proposta-cotada.pdf'));
  const texto = textoDoPdf(pdf.bytes);
  expect(texto).toContain(depois.replace(/\s/g, ''));
  semCustosInternos(texto);
  expect(texto).not.toMatch(/cotação|pesquisado|TintasFictícias|exemplo\.invalid/i);

  await botao(cartao, NOMES.desfazer).click();
  const desfeito = 'Desfiz: os preços voltaram aos de antes.';
  await expect(lista(page)).toContainText(desfeito);
  await expect(cartao).toHaveCount(0);
  await expect(total(page)).toHaveText(antes);
  expect(JSON.parse(await rascunho(page))).toStrictEqual({
    ...marcado,
    conversa: [...marcado.conversa, { id: expect.any(String), de: 'ia', texto: desfeito }],
  });
  expect(await rascunho(page)).not.toContain(PAGINA_LOCAL);
  expect(pedidos()).toHaveLength(2);
});

test('orçamento da edição avançada sem guia só pesquisa por toque e continua sem guia', async ({
  page,
  rede,
}) => {
  const pedidos = simularIA(rede, 'openai', { texto: 'O total está no resumo.' }, precos('openai'));
  await guardarChave(page, 'openai');
  await novoOrcamento(page);
  await adicionarComodo(page);
  await adicionarServico(page);
  await usarCidade(page);
  const inicial = JSON.parse(await rascunho(page)) as { id: string; servicos: unknown[] };
  expect(inicial.servicos).toHaveLength(1);
  expect(inicial).not.toHaveProperty('guia');
  // A lista reabriria o rascunho na edição avançada.
  await page.evaluate((id) => localStorage.setItem('orc:v1:conversa', id), inicial.id);
  await page.goto('./#/');
  await expect(cotar(page)).toBeEnabled();
  await expect(lista(page)).toBeEmpty();
  expect(pedidos()).toEqual([]);
  await conta(page, 'quanto deu?', 'O total está no resumo.');
  await expect(lista(page).getByRole('group')).toHaveCount(0);
  await expect(botao(page, NOMES.fechar)).toHaveCount(0);
  expect(pedidos()).toHaveLength(1);
  expect(pedidos().map((p) => mensagemOpenAI(p).faltam)).toEqual([[]]);
  expect(pedidosDoMapa(rede)).toEqual([]);
  const gravado = await rascunho(page);
  expect(JSON.parse(gravado)).not.toHaveProperty('guia');
  await cotar(page).click();
  await expect(botao(cotacao(page), NOMES.usar)).toBeEnabled();
  expect(pedidos()).toHaveLength(2);
  expect(pedidos()[1]?.corpo).toContain('web_search');
  expect(await rascunho(page)).toBe(gravado);
});

test('só o app anuncia a pesquisa quando o modelo promete procurar nas lojas', async ({
  page,
  rede,
}) => {
  const promessa = 'Vou procurar nas lojas.';
  const pedidos = simularIA(
    rede,
    'openai',
    { texto: 'Anotei o quarto.', mudancas: [QUARTO, material('profissional')] },
    { texto: promessa, acao: 'cotar' },
  );
  await abrirComIA(page, 'openai');
  await conta(page, 'quarto 4x3, altura 2,50, sem vãos, compro tudo', 'Anotei o quarto.');
  await conta(page, 'cota aí', 'Entendi o pedido de cotação.');
  await expect(perguntaAtiva(page)).toContainText('Em que cidade é a obra?');
  await expect(page.locator('main')).not.toContainText(promessa);
  expect(pedidos()).toHaveLength(2);
  expect(pedidosDoMapa(rede)).toEqual([]);
});

test('"cota aí" pede a cidade e segue sem mapa; descartar e parar preservam a obra', async ({
  page,
  rede,
}) => {
  const parado = preso();
  for (const origem of [ORIGEM.overpass, ORIGEM.overpassReserva]) {
    rede.simular(origem, () => json({}, 503));
  }
  const pedidos = simularIA(
    rede,
    'anthropic',
    { texto: 'Anotei o quarto.', mudancas: [medido('quarto', 4, 3), material('profissional')] },
    { texto: 'Entendi o pedido de cotação.', acao: 'cotar' },
    precos('anthropic'),
    parado.passo,
  );
  await abrirComIA(page, 'anthropic');
  await conta(page, 'quarto 4 por 3, eu compro o material', 'Anotei o quarto.');
  await expect(botao(barra(page), 'Cotar materiais')).toBeVisible();
  await conta(page, 'cota aí', 'Entendi o pedido de cotação.');
  await expect(perguntaAtiva(page)).toContainText('Em que cidade é a obra?');
  await expect(botao(perguntaAtiva(page), 'Deixar para depois')).toBeVisible();
  expect(pedidosDoMapa(rede)).toEqual([]);
  expect(pedidos()).toHaveLength(2);
  await cidade(perguntaAtiva(page));
  const cartao = cotacao(page);
  await expect(cartao).toContainText('Não consegui consultar o mapa. Pesquisei pela cidade.');
  await expect(cartao.getByRole('checkbox', { name: /Tintas Fictícias/ })).toBeChecked();
  await expect(cartao.getByText('Confirme se atende Cidade de Teste')).toHaveCount(2);
  expect(pedidosDoMapa(rede).map((p) => p.origem)).toEqual([
    ORIGEM.overpass,
    ORIGEM.overpassReserva,
  ]);
  expect(pedidos()).toHaveLength(3);
  const enviado = pedidos()[2]?.corpo ?? '';
  expect(enviado).toContain('web_search');
  expect(enviado).toContain('Cidade de Teste');
  expect(enviado).not.toContain('Tintas Fictícias');
  const antes = await total(page).innerText();
  const gravado = await rascunho(page);
  await botao(cartao, NOMES.descartar).click();
  await expect(cartao).toHaveCount(0);
  await expect(total(page)).toHaveText(antes);
  expect(await rascunho(page)).toBe(gravado);

  await cotar(page).click();
  await expect(page.getByText('Pesquisando preços…', { exact: true })).toBeVisible();
  await expect.poll(() => pedidos().length).toBe(4);
  await botao(page, NOMES.parar).click();
  await expect(situacao(page)).toHaveText('Cotação parada. Nada mudou.');
  parado.soltar(precos('anthropic'));
  await expect(cotar(page)).toBeEnabled();
  await expect(cartao).toHaveCount(0);
  await expect(total(page)).toHaveText(antes);
  expect(await rascunho(page)).toBe(gravado);
  expect(pedidos()).toHaveLength(4);
});

// --- 10. Sem chave, e recarregar ------------------------------------------------------------

test('sem chave a tela inicial não fala em IA', async ({ page, rede }) => {
  await page.goto('./');
  await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
  await expect(perguntaAtiva(page)).toBeVisible();
  await expect(formulario(page)).toHaveCount(0);
  await expect(escrever(page)).toHaveCount(0);
  await expect(botao(page, NOMES.fechar)).toHaveCount(0);
  await expect(porBotoes(page)).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/\bIA\b|OpenAI|Anthropic/i);
  expect(rede.pedidos).toEqual([]);
});

test('recarregar a página mantém a conversa', async ({ page, rede }) => {
  const pergunta = 'O quarto fica em que tipo de imóvel?';
  const pedidos = simularIA(rede, 'anthropic', {
    texto: 'Anotei o quarto.',
    mudancas: [PAREDES_DE_DENTRO, medido('quarto', 4, 3)],
    pergunta,
    respostas: ['Casa', 'Apartamento', 'R$ 300,00'],
  });
  await abrirComIA(page, 'anthropic');
  await conta(page, 'paredes de um quarto 4 por 3', 'Anotei o quarto.');
  const valor = await total(page).innerText();
  const gravado = await rascunho(page);
  const endereco = page.url();

  await page.reload();
  await expect(page).toHaveURL(endereco);
  await expect(lista(page)).toContainText('quarto 4 por 3');
  await expect(lista(page)).toContainText('Anotei o quarto.');
  await expect(grupo(page, 'Qual o tipo de imóvel?').getByRole('button')).toHaveText([
    'Casa', 'Apartamento', 'Comércio', 'Outro', 'Não sei',
  ]);
  await expect(grupo(page, pergunta)).toHaveCount(0);
  await expect(grupo(page, NOMES.inicio)).toHaveCount(0);
  await expect(anotei(page)).toContainText('Quarto: 4 × 3 m');
  await expect(total(page)).toHaveText(valor);
  await expect(escrever(page)).toHaveValue('');
  expect(await rascunho(page)).toBe(gravado);
  expect(pedidos()).toHaveLength(1);
});

// --- 11. Celular e acessibilidade -----------------------------------------------------------

const LARGURAS = [320, 390, 1440];

/** Alvos de 44 px e nada passando para os lados, como nas outras telas. */
async function conferir(page: Page, tela: string, abrirDetalhes = false): Promise<void> {
  const inicial = page.viewportSize();
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: 740 });
    expect
      .soft(
        await menoresQue44(page, 'button, input, select, textarea, summary, a[href]', abrirDetalhes),
        `${tela} em ${String(width)}px`,
      )
      .toEqual([]);
    await semRolagemLateral(page, tela, [width]);
  }
  if (inicial) await page.setViewportSize(inicial);
}

/** Confere se alguma barra fixa cobre os controles. */
async function campoEEnvioVisiveis(page: Page): Promise<void> {
  for (const alvo of [escrever(page), enviar(page)]) {
    await expect(alvo).toBeInViewport({ ratio: 1 });
    const livre = await alvo.evaluate((el) => {
      const { x, width, top, bottom } = el.getBoundingClientRect();
      return [top + 1, (top + bottom) / 2, bottom - 1].every((y) =>
        el.contains(document.elementFromPoint(x + width / 2, y)),
      );
    });
    expect(livre, `${alvo.toString()} encoberto`).toBe(true);
  }
}

test('no tamanho do aparelho: campo à vista, foco, anúncio, alvos e sem rolagem lateral', async ({
  page,
  rede,
}, info) => {
  const resposta = 'Anotei a sala.';
  const pergunta = 'A sala fica numa casa ou num apartamento?';
  const pedidos = simularIA(
    rede,
    'openai',
    {
      texto: resposta,
      pergunta,
      respostas: ['Casa', 'Apartamento', 'Outro'],
      mudancas: [medido('sala', 5, 4), material('profissional'), CIDADE],
      suposicoes: ['pé-direito comum'],
    },
    { texto: 'Anotei o quarto.', mudancas: [medido('quarto', 3, 3)] },
  );
  await abrirComIA(page, 'openai');
  await expect(titulo(page, TITULO_CONVERSA)).toBeVisible();
  expect(await escrever(page).evaluate((e) => parseFloat(getComputedStyle(e).fontSize)))
    .toBeGreaterThanOrEqual(16);
  await expect(lista(page)).toContainText(NOMES.inicio);
  for (const nome of [...ELEMENTOS_DA_OBRA, 'Não sei']) {
    await expect(botao(grupo(page, NOMES.inicio), nome)).toBeEnabled();
  }
  await expect(porBotoes(page)).toBeVisible();
  const faixaDeInstalacao = page.locator('.faixa').filter({ hasText: 'Para instalar no iPhone ou iPad:' });
  if (await faixaDeInstalacao.isVisible()) {
    await enviar(page).scrollIntoViewIfNeeded();
    await campoEEnvioVisiveis(page);
    await botao(faixaDeInstalacao, 'Agora não').click();
    await expect(faixaDeInstalacao).toBeHidden();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await campoEEnvioVisiveis(page);
  await conferir(page, 'início com IA');

  await conta(page, 'sala 5 por 4', 'Anotei a sala.');
  await expect(escrever(page)).toBeFocused();
  await expect(page.locator('main > [aria-live="polite"]')).toContainText(resposta);
  // O que se ouve é a pergunta que está na tela.
  await expect(page.locator('main > [aria-live="polite"]')).toContainText(NOMES.inicio);
  await expect(cotar(page)).toBeVisible();
  await expect(botao(barra(page), 'Gerar PDF')).toBeVisible();
  await expect(resultado(page)).toBeHidden();
  await expect(page.locator('main')).not.toContainText(/\btokens?\b|\d+ mensagens?\b/i);
  await campoEEnvioVisiveis(page);
  await conferir(page, 'conversa com Anotei');

  // A sexta linha rola dentro do campo, sem empurrar o botão para fora da tela.
  const linhasVisiveis = () =>
    escrever(page).evaluate((el) => {
      const estilo = getComputedStyle(el);
      const padding = parseFloat(estilo.paddingTop) + parseFloat(estilo.paddingBottom);
      return Math.floor((el.clientHeight - padding) / parseFloat(estilo.lineHeight));
    });
  await escrever(page).fill('sala\nquarto\ncozinha\nbanheiro\ncorredor');
  await expect.poll(linhasVisiveis).toBe(5);
  await escrever(page).fill('sala\nquarto\ncozinha\nbanheiro\ncorredor\ngaragem');
  await expect
    .poll(() => escrever(page).evaluate((el) => el.scrollHeight > el.clientHeight))
    .toBe(true);
  expect(await linhasVisiveis()).toBe(5);
  await campoEEnvioVisiveis(page);

  // Enter envia no computador e quebra a linha no celular.
  await escrever(page).fill('um quarto 3 por 3');
  await escrever(page).press('Enter');
  if (info.project.name !== 'computador') {
    await expect(escrever(page)).toHaveValue('um quarto 3 por 3\n');
    expect(pedidos()).toHaveLength(1);
    await enviar(page).click();
  }
  await expect(lista(page)).toContainText('Anotei o quarto.');
  expect(pedidos()).toHaveLength(2);
  await expect(escrever(page)).toBeFocused();
  await campoEEnvioVisiveis(page);

  await verDetalhes(page).click();
  await expect(resultado(page)).toBeVisible();
  await conferir(page, 'resultado da conversa', true);
});

const TEMAS = [
  ['claro', 'light'],
  ['escuro', 'dark'],
] as const;

/** No artefato "telas" do CI. `inteira`: a página toda, e não só o que se vê. */
async function fotografar(
  page: Page,
  info: TestInfo,
  nome: string,
  { inteira = false } = {},
): Promise<void> {
  const largura = String(page.viewportSize()?.width);
  for (const [tema, colorScheme] of TEMAS) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({
      path: join(info.project.outputDir, 'telas', `${nome}-${tema}-${largura}.png`),
      fullPage: inteira,
      animations: 'disabled',
    });
  }
}

for (const width of [390, 1280]) {
  test(`fotos da conversa com IA em ${String(width)}px`, async ({ page, rede }, info) => {
    test.skip(info.project.name !== 'computador', 'um navegador basta para as fotos');
    rede.simular(ORIGEM.overpass, () => json({ elements: LOJAS_DA_COTACAO.slice(0, 2) }));
    const paredes = {
      texto: 'Anotei as paredes de dentro.',
      mudancas: [PAREDES_DE_DENTRO],
      pergunta: 'Qual o tipo de imóvel?',
      respostas: ['Casa', 'Apartamento', 'Comércio', 'Outro'],
    };
    const obraDaFoto = {
      texto: 'Anotei a sala e o quarto.',
      pergunta: 'Quantas portas e janelas tem cada um?',
      mudancas: [
        CASA,
        medido('sala', 5, 4),
        comodo('quarto', { porte: 'medio' }),
        estado({ comodo: 'quarto', condicoes: ['descascando'], parte: '25' }),
        cor({ corNova: 'areia' }),
        material('profissional'),
        CIDADE,
      ],
      suposicoes: ['descascando em um quarto da parede'],
    };
    simularIA(rede, 'anthropic', paredes, obraDaFoto, precos('anthropic'));
    await page.setViewportSize({ width, height: 844 });
    await abrirComIA(page, 'anthropic');
    await fotografar(page, info, 'ia-01-inicio');

    await botao(grupo(page, NOMES.inicio), 'Paredes de dentro').click();
    await expect(grupo(page, paredes.pergunta).getByRole('button')).toHaveText([
      ...paredes.respostas, 'Não sei',
    ]);
    if (width === 390) {
      await expect(lista(page).getByText(paredes.pergunta, { exact: true })).toBeInViewport();
      await expect(grupo(page, paredes.pergunta)).toBeInViewport({ ratio: 1 });
      await expect(lista(page).getByText(/Faltam [2-9] perguntas/)).toBeInViewport();
      await fotografar(page, info, 'ia-01-entrevista');
    }

    await conta(page, 'casa, sala 5 por 4 e um quarto descascando, tudo areia', 'Anotei a sala');
    await fotografar(page, info, 'ia-02-conversa-com-anotei');

    await botao(page, NOMES.fechar).click();
    await expect(lista(page)).toContainText(NOMES.pesquisar);
    await expect(cotacao(page).getByRole('checkbox', { name: /Tintas Fictícias/ })).toBeChecked();
    await fotografar(page, info, 'ia-03-cotacao', { inteira: true });

    await botao(cotacao(page), NOMES.usar).click();
    await expect(cotacao(page)).toContainText('Preços aplicados.');
    await verDetalhes(page).click();
    await expect(resultado(page)).toBeVisible();
    await fotografar(page, info, 'ia-04-resultado', { inteira: true });
  });
}

// --- 12. A entrevista, item por item --------------------------------------------------------

const OBRA_DITA = `${DESCRICAO} O cliente compra o material, é em Cidade de Teste, SP.`;
const OBRA = [
  CASA, PAREDES_DE_DENTRO, QUARTO, ...PAREDES, ...ACESSO, material('cliente'), CIDADE,
];

// Com 12,00 de transporte: 457,91. Com 50,00 em 2 dias, 76,00 a mais de custo por fora das taxas.
test('valor que a pessoa não disse é recusado; o dito vale só neste orçamento', async ({
  page,
  rede,
}) => {
  const recusado = 'Informe o valor de novo.';
  simularIA(
    rede,
    'openai',
    { texto: 'Anotei a obra.', mudancas: OBRA },
    { texto: 'Anotei um valor.', mudancas: [equipe({ transporteReais: 30 })] },
    { texto: 'Anotei o transporte.', mudancas: [equipe({ transporteReais: 50 })] },
  );
  await abrirComIA(page, 'openai');
  await conta(page, OBRA_DITA, NOMES.semPesquisa);
  await expect(total(page)).toHaveText('R$ 457,91');
  const perfilGuardado = () => page.evaluate(() =>
    JSON.stringify((JSON.parse(localStorage.getItem('orc:v1:config') ?? '') as { perfil: unknown }).perfil));
  const antes = await perfilGuardado();

  await conta(page, 'o transporte é o de sempre', recusado);
  await expect(total(page)).toHaveText('R$ 457,91');

  await conta(page, 'gasto 50 de transporte por dia', 'Anotei o transporte.');
  await expect(anotei(page).last()).toContainText('Transporte por dia: R$ 50,00');
  await expect(lista(page).getByText(recusado)).toHaveCount(1);
  await expect(total(page)).not.toHaveText('R$ 457,91');
  await expect(botao(barra(page), 'Gerar PDF')).toBeEnabled();
  expect(await perfilGuardado()).toBe(antes);
});

const SEM_COMBINAR = OBRA.filter((m) => !COMBINADO.includes(m));

test('ajudantes e cobrança são perguntas de cada obra, e não do perfil', async ({ page, rede }) => {
  const pedidos = simularIA(
    rede,
    'openai',
    { texto: 'Anotei a obra.', mudancas: SEM_COMBINAR },
    { texto: 'Por diária.', mudancas: [{ tipo: 'modalidade', modalidade: 'diaria' }] },
  );
  await abrirComIA(page, 'openai');
  await conta(page, OBRA_DITA, 'Anotei a obra.');
  const turno = perguntaAtiva(page);
  await expect(turno.getByRole('heading', { name: AJUDANTES, exact: true })).toBeFocused();
  await botao(turno, 'Mais: Ajudante').click();
  // Ter dito quantos são não responde quanto cada um ganha.
  await botao(turno, 'Continuar').click();
  await expect(campo(turno, 'Diária de cada ajudante (R$)')).toBeFocused();
  await expect(turno.getByRole('alert')).toHaveText('Falta preencher: Diária de cada ajudante (R$).');
  await campo(turno, 'Diária de cada ajudante (R$)').fill('150');
  await botao(turno, 'Continuar').click();
  expect(pedidos()).toHaveLength(1);

  await botao(grupo(page, COBRANCA), 'Diária').click();
  await expect(lista(page)).toContainText(NOMES.semPesquisa);
  await expect(botao(barra(page), 'Gerar PDF')).toBeEnabled();
  expect((await obra(page)).equipe).toMatchObject({
    modalidade: 'diaria',
    outros: [{ funcao: 'ajudante', quantidade: 1, diaria: 15000 }],
  });

  // A obra seguinte pergunta de novo, a partir de ninguém.
  await page.goto('./#/nova');
  await porBotoes(page).click();
  await conversar(page, [...MEDIDO, ...BASE], { ate: /ajudantes vão com você/ });
  await expect(botao(perguntaAtiva(page), 'Trabalho sozinho')).toBeEnabled();
});

test('ajudante dito sem o valor: a diária é perguntada antes do fim', async ({ page, rede }) => {
  const diaria = 'Qual a diária do ajudante?';
  simularIA(
    rede,
    'openai',
    { texto: 'Anotei a obra.', mudancas: [...OBRA, equipe({ ajudantes: 1 })] },
    { texto: 'Anotei a diária dele.', mudancas: [equipe({ diariaAjudanteReais: 150 })] },
  );
  await abrirComIA(page, 'openai');
  await conta(page, `${OBRA_DITA} Vou com um ajudante.`, 'Anotei a obra.');
  await expect(page.getByRole('heading', { name: diaria, exact: true })).toBeVisible();
  await expect(lista(page)).not.toContainText('Já tenho tudo');
  await expect(barra(page)).toContainText('Total parcial');

  await conta(page, '150', NOMES.semPesquisa);
  await expect(anotei(page).last()).toContainText('Ajudantes: 1 a R$ 150,00 por dia');
  await expect(barra(page)).not.toContainText('Total parcial');
  await expect(botao(barra(page), 'Gerar PDF')).toBeEnabled();
});

// Digitando, o foco continua no campo; tocando, vai para a pergunta. A rolagem é a mesma nos dois.
test('toda resposta da IA aparece inteira acima do campo, digitando ou tocando', async ({
  page,
  rede,
}) => {
  const longo = 'Anotei e vou explicar com calma o que muda na sua obra. '.repeat(8).trim();
  const espera = preso();
  simularIA(
    rede,
    'openai',
    { texto: longo, mudancas: [PAREDES_DE_DENTRO] },
    { texto: longo, mudancas: [CASA] },
    { texto: longo, mudancas: [QUARTO] },
    { texto: longo, mudancas: PAREDES },
    espera.passo,
  );
  await abrirComIA(page, 'openai');
  /** Quanto da pergunta aberta está coberto pelo cabeçalho ou pelo campo de escrever. */
  const coberto = () => page.evaluate(() => {
    const pergunta = document.querySelector('.falas .em-foco')?.getBoundingClientRect();
    const barra = document.querySelector('.conversa > .rodape')?.getBoundingClientRect();
    const topo = document.querySelector('.topo')?.getBoundingClientRect();
    if (!pergunta || !barra || !topo) return Infinity;
    return Math.max(0, pergunta.bottom - barra.top, topo.bottom - pergunta.top);
  });
  const conferir = async (pergunta: string | RegExp) => {
    await expect(page.locator('.falas .em-foco h2')).toHaveText(pergunta);
    await expect.poll(coberto).toBeLessThanOrEqual(1);
  };
  await dizer(page, 'Quero pintar as paredes de dentro');
  await conferir(/tipo de imóvel/);
  await botao(page.locator('.falas .em-foco'), 'Casa').click();
  await conferir(/Quais cômodos/);
  await dizer(page, 'um quarto 4x3, altura 2,50, sem portas nem janelas');
  await conferir(/Como estão as paredes/);
  // Reler a conversa e escrever dali: a resposta traz a tela de volta ao fim.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await dizer(page, 'pintura boa, cor parecida');
  await conferir(/móveis/);

  // Durante a espera a tela acompanha, mas para assim que a pessoa rola.
  await dizer(page, 'está vazio');
  await expect(botao(page, NOMES.parar)).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => {
    window.dispatchEvent(new Event('touchmove'));
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.querySelector<HTMLElement>('.espera-bloco')!.style.minHeight = '40rem';
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  espera.soltar({ texto: longo, mudancas: ACESSO });
  await conferir('Quem compra o material?');
});

test('o que se responde pelos botões perde os botões na conversa e vem a próxima', async ({
  page,
  rede,
}) => {
  // A tela usa o texto da pergunta do guia, com as respostas que a IA sugeriu.
  const daIA = 'Como estão as paredes?';
  const pedidos = simularIA(rede, 'anthropic', {
    texto: 'Anotei o quarto.',
    mudancas: [CASA, PAREDES_DE_DENTRO, QUARTO],
    pergunta: daIA,
    respostas: ['Pintadas e boas', 'Descascando'],
  });
  await abrirComIA(page, 'anthropic');
  await conta(
    page,
    'Casa, pintar as paredes de um quarto 4x3, altura 2,50, sem portas nem janelas',
    'Anotei o quarto.',
  );
  await expect(botao(grupo(page, daIA), 'Descascando')).toBeEnabled();

  await porBotoes(page).click();
  await conversar(page, [[ESTADO, marcar('Pintura em bom estado')], ...BASE], {
    ate: /como a cor vai mudar/,
  });
  await botao(page, NOMES.voltar).click();

  await expect(grupo(page, daIA)).toHaveCount(0);
  await expect(botao(lista(page), 'Descascando')).toHaveCount(0);
  const seguinte = page.getByRole('group', { name: /como a cor vai mudar/ });
  await expect(botao(seguinte, 'Não sei')).toBeEnabled();
  expect(pedidos()).toHaveLength(1);
});

test('citar cômodos e pé-direito não responde o que pintar nem os tamanhos', async ({
  page,
  rede,
}) => {
  const pintar = 'O que vai pintar?';
  const pedidos = simularIA(
    rede,
    'openai',
    {
      texto: 'Anotei os cômodos.',
      mudancas: [
        CASA,
        comodo('quarto', { quantidade: 2, alturaM: 2.6 }),
        comodo('sala', { alturaM: 2.6 }),
      ],
    },
    { texto: 'Só as paredes.', mudancas: [PAREDES_DE_DENTRO] },
  );
  await abrirComIA(page, 'openai');
  await conta(page, 'Casa, 2 quartos e sala, pé-direito 2,60', 'Anotei os cômodos.');
  await expect(grupo(page, pintar).getByRole('button')).toHaveText([...ELEMENTOS_DA_OBRA, 'Não sei']);

  await conta(page, 'só as paredes', 'Só as paredes.');
  await expect(grupo(page, pintar)).toHaveCount(0);
  await expect(page.getByRole('group', { name: /: qual o tamanho\?$/ })).toBeVisible();
  await expect(lista(page)).not.toContainText('Já tenho tudo');
  // Seis perguntas de tamanho e vãos valem dois assuntos: são 11 no total, não 15.
  await expect(lista(page)).toContainText('Faltam 11 perguntas');
  const [, segundo] = pedidos().map(mensagemOpenAI);
  expect(segundo?.faltam.map((p) => p.pergunta)).toEqual(
    expect.arrayContaining([
      pintar,
      'Quarto 1: qual o tamanho?',
      'Quarto 2: qual o tamanho?',
      'Sala: qual o tamanho?',
    ]),
  );
});

test('fechar com o que já tem diz em "Supus" tudo o que assumiu e mexe no preço', async ({
  page,
  rede,
}) => {
  const pedidos = simularIA(
    rede,
    'anthropic',
    {
      texto: 'Anotei os cômodos.',
      mudancas: [
        CASA,
        elementos('paredes-internas', 'tetos'),
        // Pé-direito alto: o andaime também entra na fila.
        comodo('quarto', { alturaM: 3.5 }),
        comodo('banheiro'),
        equipe({ diariaReais: 200 }),
        CIDADE,
      ],
    },
    precos('anthropic'),
  );
  await abrirSemPerfil(page, 'anthropic');
  await conta(
    page,
    'Casa, paredes e teto de um quarto com pé-direito de 3,50 e de um banheiro, ' +
      '200 por dia, Cidade de Teste SP',
    'Anotei os cômodos.',
  );
  await botao(page, NOMES.fechar).click();
  await expect(lista(page)).toContainText(NOMES.pesquisar);
  const suposto = lista(page).getByText(/^Supus: /).last();
  for (const assumido of [
    'tamanho no olho',
    'porta',
    'janela',
    'azulejo',
    'paredes em bom estado',
    'teto em bom estado',
    'cor parecida',
    'lugar sem móveis',
    'sem proteção de piso',
    'acesso normal',
    'sem andaime',
    'sem ajudante',
    'você compra o material',
  ]) {
    await expect(suposto).toContainText(assumido);
  }
  await expect.poll(() => pedidos().length).toBe(2);
});

test('fachada sem medida: nada de "Já tenho tudo" nem pesquisa sozinha', async ({
  page,
  rede,
}) => {
  const pedidos = simularIA(rede, 'openai', {
    texto: 'Anotei a obra.',
    mudancas: [
      CASA,
      elementos('paredes-internas', 'fachada'),
      QUARTO,
      ...PAREDES,
      ...ACESSO,
      material('profissional'),
      CIDADE,
    ],
  });
  await abrirComIA(page, 'openai');
  await conta(
    page,
    `${DESCRICAO} Tem a fachada também. Eu compro tudo, Cidade de Teste, SP.`,
    'Anotei a obra.',
  );
  await botao(page, NOMES.fechar).click();
  const ultima = lista(page).locator(':scope > li').last();
  await expect(ultima).toContainText(/falta/i);
  await expect(ultima).toContainText(/fachada/i);
  await expect(lista(page)).not.toContainText('Já tenho tudo');
  await expect(botao(barra(page), 'Gerar PDF')).toBeDisabled();
  expect((await obra(page)).guia.respondidas).not.toContain(PESQUISA_FEITA);
  expect(pedidos()).toHaveLength(1);
  expect(pedidosDoMapa(rede)).toEqual([]);
});

test('orçamento que já estava completo: "quanto deu?" mostra a resposta e não pesquisa', async ({
  page,
  rede,
}) => {
  const resposta = 'O total está no resumo.';
  const pedidos = simularIA(rede, 'openai', { texto: resposta });
  // Feito pelos botões, antes de haver chave.
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, [[/compra o material/, tocar('Eu compro')], ...MEDIDO, ...BASE]);
  await expect(total(page)).toHaveText('R$ 828,18');

  await guardarChave(page, 'openai');
  await page.goto('./');
  await botao(page, NOMES.voltar).click();
  await conta(page, 'quanto deu?', resposta);
  // A conversa convida ao toque, mas não anuncia nem começa a pesquisa.
  await expect(lista(page)).toContainText('Toque em Cotar materiais para eu pesquisar os preços.');
  await expect(lista(page)).not.toContainText('Vou pesquisar');
  await expect(cotar(page)).toBeEnabled();
  await expect(total(page)).toHaveText('R$ 828,18');
  expect((await obra(page)).guia.respondidas).not.toContain(PESQUISA_FEITA);
  expect(pedidos().map((p) => mensagemOpenAI(p).faltam)).toEqual([[]]);
  expect(pedidosDoMapa(rede)).toEqual([]);
});

test('pergunta do app que um toque não responde só oferece "Não sei"', async ({ page, rede }) => {
  simularIA(rede, 'openai', {
    texto: 'Anotei o quarto.',
    mudancas: [CASA, PAREDES_DE_DENTRO, medido('quarto', 4, 3, { alturaM: 2.5 })],
  });
  await abrirComIA(page, 'openai');
  await conta(page, 'Casa, paredes de um quarto 4x3, altura 2,50', 'Anotei o quarto.');
  await expect(grupo(page, 'Quarto: quantas portas e janelas?').getByRole('button')).toHaveText([
    'Não sei',
  ]);
});

test('sem internet, fechar com o que já tem não gasta a pesquisa', async ({
  page,
  context,
  rede,
}) => {
  const pedidos = simularIA(rede, 'openai', {
    texto: 'Anotei o quarto.',
    mudancas: [CASA, PAREDES_DE_DENTRO, QUARTO, CIDADE],
  });
  await abrirComIA(page, 'openai');
  await conta(
    page,
    'Casa, paredes de um quarto 4x3, altura 2,50, sem vãos, Cidade de Teste, SP',
    'Anotei o quarto.',
  );
  const fechar = botao(page, NOMES.fechar);
  await expect(fechar).toBeEnabled();
  await context.setOffline(true);
  await expect(formulario(page).getByText(NOMES.semInternet, { exact: true })).toBeVisible();
  // Desligar o botão ou fechar sem pesquisar valem; marcar a pesquisa como feita, não.
  if (await fechar.isEnabled()) await fechar.click();
  expect((await obra(page)).guia.respondidas).not.toContain(PESQUISA_FEITA);
  expect(pedidos()).toHaveLength(1);
  expect(pedidosDoMapa(rede)).toEqual([]);
  await context.setOffline(false);
});

// --- 13. Segunda revisão --------------------------------------------------------------------

test('ajudante sem diária: "Não sei" não vira "sem ajudante" e a diária é cobrada', async ({
  page,
  rede,
}) => {
  simularIA(
    rede,
    'openai',
    { texto: 'Anotei a obra.', mudancas: [...OBRA, equipe({ ajudantes: 1 })] },
    { texto: 'Deixei em aberto.', puladas: [1] },
  );
  await abrirComIA(page, 'openai', 30000);
  await conta(page, `${OBRA_DITA} Vou com um ajudante.`, 'Anotei a obra.');
  expect((await obra(page)).equipe).toMatchObject({
    outros: [{ funcao: 'ajudante', quantidade: 1, diaria: null }],
  });

  await dizer(page, 'não sei');
  await expect(lista(page).locator(':scope > li').last()).toContainText(
    /falta[^.]*(diária do ajudante|diária de quem trabalha)/i,
  );
  await expect(lista(page)).not.toContainText(/sem ajudante/i);
  await expect(barra(page)).toContainText('Total parcial');
  await expect(botao(barra(page), 'Gerar PDF')).toBeDisabled();
});

test('fila fechada pelos botões: ao voltar o app manda tocar em Cotar e nada sai sozinho', async ({
  page,
  rede,
}) => {
  const materiais = 'Quem compra o material?';
  const pedidos = simularIA(
    rede,
    'openai',
    {
      texto: 'Anotei o quarto.',
      mudancas: [CASA, PAREDES_DE_DENTRO, QUARTO, ...PAREDES, ...ACESSO, CIDADE],
    },
    precos('openai'),
  );
  await abrirComIA(page, 'openai');
  await conta(page, `${DESCRICAO} É em Cidade de Teste, SP.`, 'Anotei o quarto.');
  await expect(grupo(page, materiais)).toBeVisible();

  await porBotoes(page).click();
  await conversar(page, [[/compra o material/, tocar('Eu compro')], ...BASE]);
  await botao(page, NOMES.voltar).click();

  await expect(lista(page)).toContainText(
    'Já tenho tudo. Toque em Cotar materiais para eu pesquisar os preços.',
  );
  await expect(grupo(page, materiais)).toHaveCount(0);
  await expect(cotar(page)).toBeEnabled();
  expect((await obra(page)).guia.respondidas).not.toContain(PESQUISA_FEITA);
  expect(pedidos()).toHaveLength(1);
  expect(pedidosDoMapa(rede)).toEqual([]);

  await cotar(page).click();
  await expect(botao(cotacao(page), NOMES.usar)).toBeEnabled();
  expect(pedidos()).toHaveLength(2);
  expect(pedidos()[1]?.corpo).toContain('web_search');
});

test('com a cotação aberta, só "Usar estes preços" é botão principal', async ({ page, rede }) => {
  simularIA(
    rede,
    'openai',
    {
      texto: 'Anotei a obra.',
      mudancas: [
        CASA, PAREDES_DE_DENTRO, QUARTO, ...PAREDES, ...ACESSO, material('profissional'), CIDADE,
      ],
    },
    precos('openai'),
  );
  await abrirComIA(page, 'openai');
  await dizer(page, `${DESCRICAO} Eu compro tudo, Cidade de Teste, SP.`);
  await expect(botao(cotacao(page), NOMES.usar)).toBeEnabled();
  await expect(page.locator('.principal:visible')).toHaveText([NOMES.usar]);
});

test('"Supus" diz de qual cômodo é o "bom estado" quando outro tem estado próprio', async ({
  page,
  rede,
}) => {
  simularIA(rede, 'openai', {
    texto: 'Anotei os cômodos.',
    mudancas: [
      CASA,
      PAREDES_DE_DENTRO,
      QUARTO,
      medido('sala', 5, 4, { alturaM: 2.5 }),
      estado({ comodo: 'quarto', condicoes: ['descascando'], parte: '25' }),
      material('cliente'),
      CIDADE,
    ],
  });
  await abrirComIA(page, 'openai');
  await conta(
    page,
    'Casa, paredes de um quarto 4x3 e de uma sala 5x4, altura 2,50. O quarto está descascando. ' +
      'O cliente compra o material, Cidade de Teste, SP',
    'Anotei os cômodos.',
  );
  await botao(page, NOMES.fechar).click();
  await expect(lista(page).getByText(/^Supus: /).last()).toContainText(
    'Sala: paredes em bom estado',
  );
});

// --- Experiência do chat: histórico, cabeçalho, início e campo de escrever --------------------

const topo = (page: Page) => page.locator('header.topo');
const novaNoTopo = (page: Page) =>
  topo(page).getByRole('link', { name: 'Nova conversa', exact: true });
const notaDaAbertura = (page: Page) =>
  page.locator('main').getByText('Seus dados ficam só neste aparelho.');

test('histórico abre a conversa certa, conserva a atual e protege pedido em andamento', async ({
  page,
  rede,
  isMobile,
}) => {
  test.slow();
  const primeira = 'Quero pintar  a sala\ncom tinta lavável e recuperar as paredes do corredor';
  const nomeA = 'Quero pintar a sala com tinta lavável e…';
  const nomeB = 'O quarto fica no apartamento';
  const pendente = preso();
  const pedidos = simularIA(
    rede,
    'openai',
    { texto: 'Anotei a primeira obra.', mudancas: [PAREDES_DE_DENTRO, CASA] },
    { texto: 'Anotei a segunda obra.', mudancas: [PAREDES_DE_DENTRO, { tipo: 'imovel', imovel: 'apartamento' }] },
    pendente.passo,
  );
  const recentes = historico(page);
  const itemA = recentes.getByRole('link', { name: nomeA, exact: true });
  const itemB = recentes.getByRole('link', { name: nomeB, exact: true });
  const links = recentes.getByRole('list').getByRole('link');

  await abrirComIA(page, 'openai');
  await expect(topo(page).getByRole('img', { name: 'Kim Pinturas' })).toBeVisible();
  await expect(novaNoTopo(page)).toHaveAttribute('href', '#/nova');
  await abrirHistorico(page);
  await expect(recentes).toHaveCount(0);
  if (isMobile) await botao(page, 'Fechar menu').click();

  await conta(page, primeira, 'Anotei a primeira obra.');
  await expect(topo(page)).toContainText(nomeA);
  await abrirHistorico(page);
  const rotaA = await rotaDaConversa(itemA);
  const enderecoA = new URL(rotaA, page.url()).href;
  await expect(page).toHaveURL(enderecoA);
  await expect(itemA).toHaveAttribute('aria-current', 'true');
  await expect(itemA).toHaveAttribute('title', nomeA);
  await expect(links).toHaveCount(1);
  if (isMobile) await botao(page, 'Fechar menu').click();

  await novaNoTopo(page).click();
  await expect(page).toHaveURL(/#\/nova$/);
  await expect(topo(page).getByRole('img', { name: 'Kim Pinturas' })).toBeVisible();
  await conta(page, nomeB, 'Anotei a segunda obra.');
  await expect(escrever(page)).toBeFocused();
  await abrirHistorico(page);
  await expect(links).toHaveText([nomeB, nomeA]);
  const rotaB = await rotaDaConversa(itemB);
  const enderecoB = new URL(rotaB, page.url()).href;
  await expect(page).toHaveURL(enderecoB);
  await expect(itemB).toHaveAttribute('aria-current', 'true');
  await expect(itemA).not.toHaveAttribute('aria-current', 'true');
  await itemA.click();
  await expect(page).toHaveURL(enderecoA);
  await expect(lista(page)).toContainText('Anotei a primeira obra.');
  await expect(lista(page)).not.toContainText('Anotei a segunda obra.');
  await expect(topo(page)).toContainText(nomeA);

  await abrirHistorico(page);
  await expect(links).toHaveText([nomeB, nomeA]);
  await itemB.click();
  await expect(page).toHaveURL(enderecoB);
  await expect(lista(page)).toContainText('Anotei a segunda obra.');
  await expect(lista(page)).not.toContainText('Anotei a primeira obra.');
  await expect(topo(page)).toContainText(nomeB);

  // Voltar e Avançar recuperam cada entrada do Histórico.
  await page.goBack();
  await expect(page).toHaveURL(enderecoA);
  await expect(lista(page)).toContainText('Anotei a primeira obra.');
  await expect(lista(page)).not.toContainText('Anotei a segunda obra.');
  await page.goForward();
  await expect(page).toHaveURL(enderecoB);
  await expect(lista(page)).toContainText('Anotei a segunda obra.');
  await expect(lista(page)).not.toContainText('Anotei a primeira obra.');

  // Uma recarga em qualquer um dos endereços mantém a conversa ali indicada.
  await page.reload();
  await expect(page).toHaveURL(enderecoB);
  await expect(lista(page)).toContainText('Anotei a segunda obra.');
  await abrirHistorico(page);
  await itemA.click();
  await expect(page).toHaveURL(enderecoA);
  await page.reload();
  await expect(page).toHaveURL(enderecoA);
  await expect(lista(page)).toContainText('Anotei a primeira obra.');

  // Registra A → B no mesmo documento para testar o Voltar do app com um pedido pendente.
  await abrirHistorico(page);
  await itemB.click();
  await expect(page).toHaveURL(enderecoB);
  await expect(lista(page)).toContainText('Anotei a segunda obra.');

  const conferirGavetaAposRecusa = async () => {
    if (isMobile) {
      const abrir = botao(page, 'Abrir menu');
      await expect(botao(page, 'Fechar menu')).toBeHidden();
      await expect(abrir).toHaveAttribute('aria-expanded', 'false');
      await expect(abrir).toBeFocused();
      await escrever(page).tap();
      await expect(escrever(page)).toBeFocused();
    }
  };
  await dizer(page, 'Também precisa de duas demãos');
  await expect.poll(() => pedidos().length).toBe(3);
  await abrirHistorico(page);
  const voltarRecusado = confirmacao(page, false);
  await page.goBack();
  expect(await voltarRecusado).toMatch(/^Interromper o pedido à IA\?/);
  await expect(page).toHaveURL(enderecoB);
  await conferirGavetaAposRecusa();
  await expect(lista(page)).toContainText('Anotei a segunda obra.');
  await expect(botao(page, 'Parar')).toBeVisible();

  await abrirHistorico(page);
  await itemB.click();
  if (isMobile) await expect(botao(page, 'Fechar menu')).toBeHidden();
  await expect(botao(page, 'Parar')).toBeVisible();
  await expect(dialogo(page)).toHaveCount(0);

  // A mesma proteção impede perder um pedido quando o alvo é outro orçamento.
  await abrirHistorico(page);
  const recusada = confirmacao(page, false);
  await itemA.click();
  expect(await recusada).toMatch(/^Interromper o pedido à IA\?/);
  await expect(page).toHaveURL(enderecoB);
  await expect(topo(page)).toContainText(nomeB);
  await conferirGavetaAposRecusa();
  await botao(page, 'Parar').click();
  pendente.soltar({ texto: 'Resposta cancelada.' });
  await expect(escrever(page)).toHaveValue('Também precisa de duas demãos');

  // A rota abreviada adota o endereço da conversa atual da aba.
  await page.goto('./#/');
  await expect(page).toHaveURL(enderecoB);
  await expect(lista(page)).toContainText('Anotei a segunda obra.');

  // Um endereço colado reabre a conversa indicada mesmo quando outra estava atual.
  await page.goto(enderecoA);
  await expect(page).toHaveURL(enderecoA);
  await expect(lista(page)).toContainText('Anotei a primeira obra.');

  // Um endereço válido na forma, mas inexistente, abre vazia e preserva os dois itens.
  await page.goto('./#/conversa/00000000-0000-4000-8000-000000000000');
  await expect(topo(page).getByRole('img', { name: 'Kim Pinturas' })).toBeVisible();
  await expect(grupo(page, NOMES.inicio)).toBeVisible();
  await expect(lista(page)).not.toContainText('Anotei a primeira obra.');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await abrirHistorico(page);
  await expect(links).toHaveText([nomeB, nomeA]);
  await expect(itemA).not.toHaveAttribute('aria-current', 'true');
  await itemA.click();
  await expect(lista(page)).toContainText('Anotei a primeira obra.');
  expect(pedidos()).toHaveLength(3);
});

test('sair ou recarregar com o pedido no meio devolve a mensagem ao campo', async ({
  page,
  rede,
}) => {
  const pedidos = simularIA(
    rede,
    'openai',
    { texto: 'Anotei o quarto.', mudancas: [medido('quarto', 4, 3)] },
    preso().passo,
    preso().passo,
    { texto: 'Anotei a sala.', mudancas: [medido('sala', 5, 4)] },
  );
  await abrirComIA(page, 'openai');
  await conta(page, 'quarto 4 por 3', 'Anotei o quarto.');
  const endereco = page.url();
  const frase = 'e uma sala 5 por 4';

  await dizer(page, frase);
  await expect.poll(() => pedidos().length).toBe(2);
  await expect(escrever(page)).toHaveValue('');
  const saida = confirmacao(page, true);
  await menu(page, 'Configurações');
  expect(await saida).toContain('a resposta é perdida');
  await expect(titulo(page, 'Configurações')).toBeVisible();
  await page.goto(endereco);
  await expect(escrever(page)).toHaveValue(frase);

  await enviar(page).click();
  await expect.poll(() => pedidos().length).toBe(3);
  // A pergunta de sair é do navegador, e nem todos a mostram.
  page.once('dialog', (pergunta) => void pergunta.accept());
  await page.reload();
  await expect(escrever(page)).toHaveValue(frase);
  await expect(anotei(page)).toHaveCount(1);

  // Aplicada, a mensagem sai do campo e da aba.
  await enviar(page).click();
  await expect(lista(page)).toContainText('Anotei a sala.');
  await expect(escrever(page)).toHaveValue('');
  expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage }))).not.toContain(frase);
});

test('cada conversa guarda seu texto não enviado nesta aba e só o próprio envio o limpa', async ({
  page,
  rede,
}) => {
  const nomeA = 'Quero pintar a sala';
  const nomeB = 'Quero pintar o quarto';
  const textoA = 'A sala mede 5 por 4 e terá tinta lavável.';
  const textoB = 'Preparar o quarto.\nConfirmar a cor antes da pintura.';
  const textoNovo = 'Ainda vou medir a varanda.';
  const respostaA = 'Anotei a primeira obra.';
  const respostaB = 'Anotei a segunda obra.';
  const respostaFinal = 'Anotei as medidas da sala.';
  const pedidos = simularIA(
    rede,
    'openai',
    { texto: respostaA, mudancas: [PAREDES_DE_DENTRO, CASA] },
    { texto: respostaB, mudancas: [PAREDES_DE_DENTRO, { tipo: 'imovel', imovel: 'apartamento' }] },
    { texto: respostaFinal, mudancas: [medido('sala', 5, 4)] },
  );

  await abrirComIA(page, 'openai');
  await conta(page, nomeA, respostaA);
  await expect(topo(page)).toContainText(nomeA);
  await novaNoTopo(page).click();
  await expect(page).toHaveURL(/#\/nova$/);
  await expect(titulo(page, TITULO_CONVERSA)).toBeFocused();
  await conta(page, nomeB, respostaB);
  await expect(topo(page)).toContainText(nomeB);
  expect(rede.pedidos).toHaveLength(2);

  const abrirPeloHistorico = async (nome: string, texto: string) => {
    await abrirHistorico(page);
    const item = historico(page).getByRole('link', { name: nome, exact: true });
    const endereco = new URL(await rotaDaConversa(item), page.url()).href;
    await item.click();
    await expect(page).toHaveURL(endereco);
    await expect(topo(page)).toContainText(nome);
    await expect(titulo(page, TITULO_CONVERSA)).toBeFocused();
    await expect(escrever(page)).toHaveValue(texto);
    return endereco;
  };

  const enderecoA = await abrirPeloHistorico(nomeA, '');
  await escrever(page).fill(textoA);
  await expect(escrever(page)).toHaveValue(textoA);

  const enderecoB = await abrirPeloHistorico(nomeB, '');
  expect(enderecoB).not.toBe(enderecoA);
  await escrever(page).fill(textoB);
  await expect(escrever(page)).toHaveValue(textoB);
  await abrirPeloHistorico(nomeA, textoA);
  await abrirPeloHistorico(nomeB, textoB);

  await irParaTela(page, './#/config', 'Configurações');
  await abrirPeloHistorico(nomeB, textoB);
  await page.reload();
  await expect(page).toHaveURL(enderecoB);
  await expect(escrever(page)).toHaveValue(textoB);

  await novaNoTopo(page).click();
  await expect(page).toHaveURL(/#\/nova$/);
  await expect(topo(page).getByRole('img', { name: 'Kim Pinturas' })).toBeVisible();
  await expect(titulo(page, TITULO_CONVERSA)).toBeFocused();
  await expect(escrever(page)).toHaveValue('');
  await escrever(page).fill(textoNovo);
  await expect(page).toHaveURL(/#\/conversa\/[^/]+$/);
  const enderecoNovo = page.url();
  expect([enderecoA, enderecoB]).not.toContain(enderecoNovo);

  await irParaTela(page, './#/config', 'Configurações');
  await page.goBack();
  await expect(page).toHaveURL(enderecoNovo);
  await expect(escrever(page)).toHaveValue(textoNovo);
  await page.reload();
  await expect(page).toHaveURL(enderecoNovo);
  await expect(escrever(page)).toHaveValue(textoNovo);
  await expect(topo(page).getByRole('img', { name: 'Kim Pinturas' })).toBeVisible();
  await abrirHistorico(page);
  const recentes = historico(page);
  await expect(recentes.getByRole('list').getByRole('link')).toHaveCount(2);
  await expect(recentes.locator(`a[href="${new URL(enderecoNovo).hash}"]`)).toHaveCount(0);

  await abrirPeloHistorico(nomeA, textoA);
  expect(rede.pedidos).toHaveLength(2);
  expect(pedidos().map((pedido) => mensagemOpenAI(pedido).mensagem)).toEqual([nomeA, nomeB]);
  await enviar(page).click();
  await expect(lista(page)).toContainText(respostaFinal);
  await expect(escrever(page)).toHaveValue('');
  expect(pedidos().map((pedido) => mensagemOpenAI(pedido).mensagem)).toEqual([nomeA, nomeB, textoA]);
  expect(rede.pedidos).toHaveLength(3);

  await page.reload();
  await expect(page).toHaveURL(enderecoA);
  await expect(topo(page)).toContainText(nomeA);
  await expect(lista(page)).toContainText(textoA);
  await expect(escrever(page)).toHaveValue('');
  await abrirPeloHistorico(nomeB, textoB);
  await page.reload();
  await expect(page).toHaveURL(enderecoB);
  await expect(topo(page)).toContainText(nomeB);
  await expect(escrever(page)).toHaveValue(textoB);
  expect(rede.pedidos).toHaveLength(3);
});

/** O tamanho do Playwright pode mudar antes de o visualViewport e a ancoragem de rolagem assentarem. */
async function redimensionarConversa(
  page: Page, tamanho: { width: number; height: number },
): Promise<void> {
  await page.setViewportSize(tamanho);
  await expect.poll(() => page.evaluate(async ({ height }) => {
    const raiz = document.documentElement;
    const medir = () => {
      const alturaVisivel = window.visualViewport?.height ?? window.innerHeight;
      const alturaGravada = parseFloat(raiz.style.getPropertyValue('--altura-visivel'));
      const alturaAplicada = Math.abs(alturaVisivel - height) <= 1 &&
        Math.abs(alturaGravada - alturaVisivel) <= 1;
      if (window.innerHeight !== height || !alturaAplicada) return null;

      const caixas = Array.from(document.querySelectorAll(
        'header.topo, main, .conversa, .heroi, .falas, .privacidade-na-conversa, .rodape',
      ), (el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x, y, width, height];
      });
      return JSON.stringify([raiz.scrollHeight, window.scrollY, caixas]);
    };
    const medirNoQuadro = () => new Promise<ReturnType<typeof medir>>((resolver) => {
      requestAnimationFrame(() => resolver(medir()));
    });
    const antes = await medirNoQuadro();
    return antes !== null && antes === (await medirNoQuadro());
  }, tamanho), { message: 'altura visível e layout estáveis após redimensionar a conversa' }).toBe(true);
}

test('abertura com IA fica centrada e continua alcançável em tela baixa', async ({ page, rede }) => {
  simularIA(rede, 'openai', { texto: 'Anotei as paredes.', mudancas: [PAREDES_DE_DENTRO] });
  await abrirComIA(page, 'openai');
  const agoraNao = botao(page, 'Agora não');
  if (await agoraNao.isVisible()) await agoraNao.click();
  const tamanho = page.viewportSize();
  if (!tamanho) throw new Error('viewport sem tamanho');
  const pergunta = grupo(page, NOMES.inicio);
  const privacidade = page.locator('main').getByRole('link', {
    name: 'Privacidade e fontes', exact: true,
  });
  await expect(notaDaAbertura(page)).toBeVisible();
  await expect(privacidade).toHaveAttribute('href', '#/privacidade');
  const medirFolgas = async () => {
    // O bloco vai de "Conversa | Por botões" ao campo de escrever, entre o topo e a nota.
    const cabecalho = await page.locator('header.topo').boundingBox();
    const inicio = await porBotoes(page).boundingBox();
    const fim = await formulario(page).boundingBox();
    const nota = await privacidade.boundingBox();
    if (!cabecalho || !inicio || !fim || !nota) return Infinity;
    const antes = inicio.y - (cabecalho.y + cabecalho.height);
    const depois = nota.y - (fim.y + fim.height);
    return Math.min(antes, depois) < 0 ? Infinity : Math.abs(antes - depois);
  };
  await expect.poll(medirFolgas).toBeLessThanOrEqual(40);

  await redimensionarConversa(page, { width: tamanho.width, height: 300 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  // Em tela baixa o título fica só para o leitor de tela, e a pergunta ganha o espaço.
  await expect(porBotoes(page)).toBeInViewport({ ratio: 1 });
  for (const alvo of [botao(pergunta, 'Portões'),
    escrever(page), enviar(page), porBotoes(page), privacidade]) {
    await alvo.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(alvo).toBeInViewport({ ratio: 1 });
    await expect.poll(() => alvo.evaluate((e) => {
      const { x, y, height, width } = e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    })).toBe(true);
  }
  await redimensionarConversa(page, tamanho);
  await conta(page, 'Quero pintar as paredes de dentro', 'Anotei as paredes.');
  await expect(notaDaAbertura(page)).toHaveCount(0);
  await expect(privacidade).toHaveCount(0);
  await expect(page.locator('footer')).toHaveCount(0);
  await campoEEnvioVisiveis(page);

  // O compositor acompanha o fim da janela depois da primeira resposta.
  await expect.poll(async () => {
    const caixa = await enviar(page).boundingBox();
    return caixa ? tamanho.height - caixa.y - caixa.height : Infinity;
  }).toBeLessThanOrEqual(64);
});

test('uma só pílula envolve campo e botão e recebe o foco nos dois temas', async ({ page }) => {
  await abrirComIA(page, 'openai');
  const medirPilula = () => enviar(page).evaluate((botaoEnviar) => {
    const form = botaoEnviar.closest('form');
    const campoTexto = form?.querySelector('textarea');
    if (!campoTexto) throw new Error('campo de escrever ausente');
    let pilula = botaoEnviar.parentElement;
    while (pilula && (!pilula.contains(campoTexto) ||
      parseFloat(getComputedStyle(pilula).borderTopWidth) === 0)) {
      if (pilula === form) return null;
      pilula = pilula.parentElement;
    }
    if (!pilula) return null;
    const estilo = getComputedStyle(pilula);
    const estiloCampo = getComputedStyle(campoTexto);
    const estiloBotao = getComputedStyle(botaoEnviar);
    const moldura = pilula.getBoundingClientRect();
    const texto = campoTexto.getBoundingClientRect();
    const botao = botaoEnviar.getBoundingClientRect();
    return {
      dentro: [texto, botao].every((r) =>
        r.left >= moldura.left && r.right <= moldura.right &&
        r.top >= moldura.top && r.bottom <= moldura.bottom),
      arredondada: parseFloat(estilo.borderTopLeftRadius) > 0,
      campoTransparente: estiloCampo.backgroundColor === 'rgba(0, 0, 0, 0)' &&
        parseFloat(estiloCampo.borderTopWidth) === 0,
      fonte: parseFloat(estiloCampo.fontSize),
      largura: botao.width,
      altura: botao.height,
      botaoRedondo: Math.abs(botao.width - botao.height) <= 1 &&
        (estiloBotao.borderTopLeftRadius.endsWith('%')
          ? parseFloat(estiloBotao.borderTopLeftRadius) >= 50
          : parseFloat(estiloBotao.borderTopLeftRadius) >= botao.height / 2),
      aDireita: botao.left >= texto.right - 1,
      noPe: botao.top > texto.top && botao.bottom >= texto.bottom - 8,
      foco: [estilo.outline, estilo.boxShadow, estilo.borderColor].join(' '),
    };
  });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await escrever(page).fill('sala\nquarto\ncozinha\nbanheiro\ncorredor');
    await escrever(page).blur();
    await expect.poll(medirPilula).toMatchObject({
      dentro: true, arredondada: true, campoTransparente: true,
      botaoRedondo: true, aDireita: true, noPe: true,
    });
    const normal = await medirPilula();
    expect(normal?.fonte ?? 0).toBeGreaterThanOrEqual(16);
    expect(normal?.largura ?? 0).toBeGreaterThanOrEqual(44);
    expect(normal?.altura ?? 0).toBeGreaterThanOrEqual(44);
    await escrever(page).focus();
    await expect(escrever(page)).toBeFocused();
    await expect.poll(async () => (await medirPilula())?.foco).not.toBe(normal?.foco);
  }
});

for (const modo of ['sem chave', 'Por botões'] as const) {
  test(`abertura ${modo} centra o guia entre o cabeçalho e a barra`, async ({ page, rede }) => {
    const width = page.viewportSize()?.width ?? 360;
    // Em uma coluna estreita, as onze opções e a nota não cabem em 900 px.
    const alturaComFolga = 1200;
    await page.setViewportSize({ width, height: alturaComFolga });
    await comPerfil(page);
    await salvarSimples(page, 'Cliente que já fez um orçamento');
    if (modo === 'Por botões') await guardarChave(page, 'openai');
    await page.goto('./#/nova');
    if (modo === 'Por botões') await porBotoes(page).click();

    const agoraNao = botao(page, 'Agora não');
    if (await agoraNao.isVisible()) await agoraNao.click();
    const marca = topo(page).getByRole('img', { name: 'Kim Pinturas' });
    const tituloDaAbertura = titulo(page, TITULO_CONVERSA);
    const subtitulo = page.locator('main').getByText('Uma pergunta por vez. Dá para mudar qualquer resposta.', {
      exact: true,
    });
    const pergunta = perguntaAtiva(page);
    const portao = opcao(pergunta, 'Portões');
    const guardados = page.locator('main').getByRole('link', { name: 'Seus orçamentos (1)', exact: true });
    const privacidade = page.locator('main').getByRole('link', {
      name: 'Privacidade e fontes', exact: true,
    });
    await expect(guardados).toHaveAttribute('href', '#/orcamentos');
    await expect(privacidade).toHaveAttribute('href', '#/privacidade');

    await expect(portao).toBeVisible();
    await expect(pergunta.getByRole('heading', { level: 2 })).toHaveText(NOMES.inicio);
    for (const nome of ELEMENTOS_DA_OBRA) await expect(opcao(pergunta, nome)).toBeVisible();
    await expect(marca).toBeVisible();
    const alvos = [
      tituloDaAbertura,
      subtitulo,
      pergunta.getByRole('heading', { level: 2 }),
      ...await pergunta.getByRole('button').all(),
      guardados,
      notaDaAbertura(page),
      privacidade,
    ];
    const medirFolgas = async () => {
      const [cabecalho, andamento, ...caixas] = await Promise.all(
        [modo === 'Por botões' ? porBotoes(page) : topo(page), barra(page), ...alvos].map((alvo) => alvo.boundingBox()),
      );
      if (!cabecalho || !andamento || caixas.some((caixa) => !caixa)) return Infinity;
      const inicio = Math.min(...caixas.map((caixa) => caixa?.y ?? Infinity));
      const fim = Math.max(...caixas.map((caixa) => (caixa?.y ?? 0) + (caixa?.height ?? 0)));
      const acima = inicio - cabecalho.y - cabecalho.height;
      const abaixo = andamento.y - fim;
      return Math.min(acima, abaixo) < 0 ? Infinity : Math.abs(acima - abaixo);
    };
    await expect.poll(medirFolgas).toBeLessThanOrEqual(40);

    await redimensionarConversa(page, { width, height: 300 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    // Em tela baixa a barra acompanha o conteúdo, e o título e o subtítulo dão lugar à pergunta.
    for (const alvo of alvos.slice(2)) {
      await alvo.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(alvo).toBeInViewport({ ratio: 1 });
      await expect.poll(async () => {
        const [caixa, cabecalho] = await Promise.all([alvo, topo(page)].map((loc) => loc.boundingBox()));
        return !!caixa && !!cabecalho && caixa.y >= cabecalho.y + cabecalho.height - 1;
      }).toBe(true);
    }
    await redimensionarConversa(page, { width, height: alturaComFolga });
    await marcar('Portões')(pergunta);
    await expect(pergunta).toContainText(/Port(?:ão|ões): quantas peças/i);
    await expect(guardados).toHaveCount(0);
    await expect(notaDaAbertura(page)).toHaveCount(0);
    await expect(privacidade).toHaveCount(0);
    await expect(formulario(page)).toHaveCount(0);
    expect(rede.pedidos).toEqual([]);
  });
}

test('orçamento começado com IA segue pelos botões até o PDF sem chave, inclusive por cópia', async ({
  page,
  rede,
}, info) => {
  test.slow();
  const pedidos = simularIA(rede, 'openai', {
    texto: 'Anotei o quarto.',
    mudancas: [CASA, PAREDES_DE_DENTRO, QUARTO, material('cliente')],
  });
  await abrirComIA(page, 'openai');
  await conta(page, 'Casa, quarto de 4 por 3, pé-direito 2,50, sem vãos; o cliente compra', 'Anotei o quarto.');
  await verDetalhes(page).click();
  const janela = await abrirEdicao(page);
  const nome = 'Cliente da conversa transferida';
  await preencherOpcional(janela, 'Nome do cliente', nome);
  await concluirEdicao(page);
  await guardarVersao(page);

  await menu(page, 'Configurações');
  const copia = await readFile(await (await exportar(page)).path());
  await botao(page, 'Apagar chave da OpenAI').click();
  await expect(botao(page, 'Apagar chave da OpenAI')).toHaveCount(0);

  const terminar = async (nomeDoPdf: string) => {
    await abrirHistorico(page);
    const entrada = historico(page).getByRole('link', { name: nome, exact: true });
    const rota = await rotaDaConversa(entrada);
    await entrada.click();
    await expect(page).toHaveURL(new URL(rota, page.url()).href);
    await expect(topo(page)).toContainText(nome);
    const tipoRespondido = page.getByRole('listitem').filter({
      has: page.getByRole('button', { name: /^Mudar: .*tipo de imóvel/i }),
    });
    await expect(tipoRespondido).toContainText('Casa');
    await expect(perguntaAtiva(page)).toBeVisible();
    await expect(formulario(page)).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/\bIA\b|chave de API/i);
    await expect(page.getByRole('alert')).toHaveCount(0);
    const novas = await conversar(page, [...MEDIDO, ...BASE]);
    expect(novas.length).toBeGreaterThan(0);
    expect(novas.join(' ')).not.toMatch(/tipo de imóvel|quais cômodos|qual o tamanho/i);
    await expect(total(page)).toHaveText('R$ 457,91');
    const pdf = await baixarPdf(page, artefato(info, nomeDoPdf));
    expect(textoDoPdf(pdf.bytes)).toContain('R$457,91');
    expect(pedidos()).toHaveLength(1);
  };
  await terminar('proposta-chave-apagada.pdf');

  // Um aparelho novo começa com armazenamento vazio. O perfil fictício do teste já
  // foi informado neste aparelho; só o orçamento vem da cópia.
  await page.goto('./#/config');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await abrirHistorico(page);
  await expect(historico(page)).toHaveCount(0);
  if (await botao(page, 'Fechar menu').isVisible()) await botao(page, 'Fechar menu').click();
  await expect(botao(page, 'Apagar chave da OpenAI')).toHaveCount(0);
  await campo(page, 'Importar orçamentos (arquivo .json)').setInputFiles({
    name: 'copia.json',
    mimeType: 'application/json',
    buffer: copia,
  });
  await expect(page.getByText('Importados: 1. Ignorados (repetidos ou inválidos): 0.')).toBeVisible();
  await terminar('proposta-copia-sem-chave.pdf');
});

test('orçamento começado por botões pode continuar na IA depois de guardar a chave', async ({
  page,
  rede,
}) => {
  const resposta = 'Anotei o quarto.';
  const pedidos = simularIA(rede, 'openai', { texto: resposta, mudancas: [comodo('quarto')] });
  await comPerfil(page);
  await page.goto('./');
  await conversar(page, BASE, { ate: /Quais cômodos/ });
  await expect(formulario(page)).toHaveCount(0);
  expect(pedidos()).toHaveLength(0);

  await guardarChave(page, 'openai');
  await abrirHistorico(page);
  const rascunhoNoMenu = historico(page).getByRole('link', {
    name: /^Orçamento de \d{2}\/\d{2}\/\d{4}$/,
  });
  const rota = await rotaDaConversa(rascunhoNoMenu);
  await rascunhoNoMenu.click();
  await expect(page).toHaveURL(new URL(rota, page.url()).href);
  await expect(perguntaAtiva(page)).toBeVisible();
  await botao(page, NOMES.voltar).click();
  await expect(escrever(page)).toBeVisible();
  const mensagem = 'Vou pintar um quarto';
  await conta(page, mensagem, resposta);
  expect(pedidos()).toHaveLength(1);
  expect(mensagemOpenAI(pedidos()[0]).mensagem).toBe(mensagem);
  await porBotoes(page).click();
  await expect(perguntaAtiva(page)).toContainText(/Quarto: qual o tamanho/i);
  const tipoRespondido = page.getByRole('listitem').filter({
    has: page.getByRole('button', { name: /^Mudar: .*tipo de imóvel/i }),
  });
  await expect(tipoRespondido).toContainText('Casa');
  expect(pedidos()).toHaveLength(1);
});

test('uma mensagem sobre portão de ferro preenche a peça e segue ao PDF sem imóvel', async ({
  page,
  rede,
}, info) => {
  const mensagem = 'quero orçar um portão de ferro de 3 por 2 com ferrugem';
  const resposta = 'Anotei um portão de ferro de 3 × 2 m com ferrugem.';
  const pedidos = simularIA(
    rede,
    'openai',
    {
      texto: resposta,
      mudancas: [{
        tipo: 'peca', acao: 'incluir', peca: 'portoes', quantidade: 1,
        larguraM: 3, alturaM: 2, material: 'ferro', forma: null,
        estado: 'ferrugem', acabamento: null,
      }],
    },
    { texto: 'Anotei o acesso normal.', mudancas: [{ tipo: 'execucao', execucao: 'normal' }] },
    { texto: 'Por empreita.', mudancas: [{ tipo: 'modalidade', modalidade: 'empreita' }] },
    { texto: 'O cliente compra os materiais.', mudancas: [material('cliente')] },
  );
  const imovelOuComodo = /tipo de imóvel|casa|apartamento|comércio|cômodo|quarto|cozinha/i;
  await abrirComIA(page, 'openai');
  await expect(grupo(page, NOMES.inicio)).toBeVisible();
  const placeholder = await escrever(page).getAttribute('placeholder');
  const exemplos = (await page.locator('main p').allTextContents())
    .filter((texto) => /por exemplo|^\s*ex[.:]/i.test(texto))
    .join(' ');
  for (const texto of [placeholder ?? '', exemplos]) {
    if (/casa|quarto|sala|parede/i.test(texto)) expect(texto).toMatch(/port(?:ão|ões)/i);
  }
  await conta(page, mensagem, resposta);
  await expect(anotei(page)).toContainText('Portões: 1 de ferro, esmalte');
  await expect.poll(async () => JSON.parse(await rascunho(page) || '{}') as unknown).toMatchObject({
    guia: {
      pecas: [expect.objectContaining({
        elemento: 'portoes', quantidade: 1, larguraM: 3, alturaM: 2,
        material: 'ferro', estado: 'ferrugem', acabamento: 'esmalte',
      })],
    },
  });
  await expect(lista(page)).not.toContainText(imovelOuComodo);
  expect(pedidos()).toHaveLength(1);
  expect(mensagemOpenAI(pedidos()[0])).toMatchObject({
    mensagem,
    pergunta: NOMES.inicio,
  });
  const { input } = JSON.parse(pedidos()[0].corpo) as { input: unknown[] };
  expect(input[0]).toMatchObject({
    role: 'developer',
    content: expect.stringMatching(/port(?:ão|ões)/i),
  });

  const acesso = grupo(page, 'Há cantos apertados, muitos recortes ou locais altos para pintar?');
  await botao(acesso, 'Normal').click();
  // Quantos vão com o pintor se responde no formulário, sem gastar um pedido.
  await responderSozinho(page);
  await botao(grupo(page, COBRANCA), 'Empreita').click();
  await botao(grupo(page, 'Quem compra o material?'), 'O cliente compra').click();
  await expect(lista(page)).toContainText(NOMES.semPesquisa);
  expect(pedidos()).toHaveLength(4);
  for (const pedido of pedidos().slice(1)) {
    const { pergunta, faltam } = mensagemOpenAI(pedido);
    expect([pergunta, ...faltam.map((p) => p.pergunta)].join(' ')).not.toMatch(imovelOuComodo);
  }
  await expect(lista(page)).not.toContainText(imovelOuComodo);

  await verDetalhes(page).click();
  const valor = (await total(page).innerText()).replace(/\s/g, '');
  expect(valor).toMatch(/^R\$[1-9]/);
  const detalhes = secao(page, 'Resultado');
  const compras = detalhes.locator('#lista-de-compras');
  await compras.getByText('Lista de compras', { exact: true }).click();
  await expect(compras.getByRole('listitem').filter({
    hasText: /^Portões — Material: ferro · Acabamento: esmalte$/,
  })).toBeVisible();
  const pdf = await gerarEBaixarPdf(page, detalhes, artefato(info, 'proposta-portao-ia.pdf'));
  const texto = textoDoPdf(pdf.bytes);
  expect(texto).toContain(valor);
  expect(texto).toContain('Portões·Material:ferro·Acabamento:esmalte');
  expect(texto).toMatch(/ferrugem/i);
  expect(texto).not.toMatch(imovelOuComodo);
  expect(rede.pedidos.filter((p) => p.origem !== ORIGEM.openai)).toEqual([]);
});
