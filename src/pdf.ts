import type { Content, ContentText, TableCell, TDocumentDefinitions, TVirtualFileSystem } from 'pdfmake/interfaces';
import { calcular, materiaisPorCor, type MaterialPorCor } from './calculo';
import {
  GRUPOS_DA_LISTA,
  detalhesDasPecas,
  enumerar,
  listaDeCompras,
  nomeSemCor,
  quantidadeDe,
  quantoPrecisa,
} from './compras';
import logo from '../docs/marca/icone.svg?raw';
import { exclusoesPorUmidade } from './guia/consistencia';
import { alvosDoGuia, alvosUmidos, pinturaDoComodo, vaiConsertar } from './guia/diagnostico';
import { comAlturaSuposta, tudoAzulejado } from './guia/medidas';
import { perguntarImovel } from './guia/perguntas';
import type { Condicao, Imovel } from './guia/tipos';
import { tintaDe } from './telas/conversa/cores';
import type {
  Ambiente,
  Centavos,
  Linha,
  Orcamento,
  Resultado,
  Servico,
  Superficie,
} from './tipos';

// --- Formatação -----------------------------------------------------------------------

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });

/** Valor ausente aparece como "pendente", nunca como zero. */
const reais = (c: Centavos | null): string =>
  c === null ? 'pendente' : moeda.format(c / 100).replace(/R\$\s/u, 'R$\u00a0');

const comUnidade = (n: number | string, unidade: string): string =>
  `${typeof n === 'number' ? numero.format(n) : n}\u00a0${unidade}`;

// As quantidades da lista de compras já chegam formatadas pelo cálculo.
const quantidadeSemQuebra = (texto: string): string => texto.replace(/(\d) (?=\p{L})/gu, '$1\u00a0');

/** AAAA-MM-DD vira DD/MM/AAAA, sem passar por fuso horário; outro texto fica como está. */
function data(texto: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  return partes ? `${partes[3] ?? ''}/${partes[2] ?? ''}/${partes[1] ?? ''}` : texto;
}

const SUPERFICIES: Record<Superficie, string> = {
  paredes: 'paredes',
  teto: 'teto',
  area: '',
  piso: 'piso',
};

const juntar = (partes: string[], separador = ' · '): string =>
  partes.filter((p) => p.trim() !== '').join(separador);

// --- Serviços na linguagem do cliente -------------------------------------------------

interface Frase {
  ordem: number; // a ordem em que se faz: preparos antes do acabamento
  texto: string;
  demaos?: true;
  semDemao?: true; // no detalhado, "1 demão" não diz nada
  semLocal?: true; // o texto já diz onde
  semDefeito?: true; // em parte da área, mas não é conserto
}

const PREPARO_ATE = 9;
const OUTRO_ORDEM = 12; // serviço digitado pela pessoa

const lixamento: Frase = { ordem: 5, texto: 'Lixamento', semDemao: true };
const selador: Frase = { ordem: 6, texto: 'Selador' };
const preparador: Frase = { ordem: 6, texto: 'Fundo preparador' };
const antiferrugem: Frase = { ordem: 6, texto: 'Fundo contra ferrugem' };
const massa: Frase = { ordem: 7, texto: 'Massa e lixamento' };
const textura: Frase = { ordem: 10, texto: 'Textura acrílica', demaos: true };
const latex: Frase = { ordem: 11, texto: 'Pintura com tinta acrílica', demaos: true };
const esmalte: Frase = { ordem: 11, texto: 'Pintura com esmalte', demaos: true };

const FRASES: Record<string, Frase> = {
  'protecao-piso': {
    ordem: 1,
    texto: 'Proteção do piso com lona',
    semLocal: true,
    semDemao: true,
  },
  'limpeza-parede': { ordem: 2, texto: 'Limpeza', semDemao: true },
  raspagem: { ordem: 3, texto: 'Raspagem da tinta solta', semDemao: true },
  'remocao-madeira': { ordem: 3, texto: 'Remoção do esmalte ou verniz antigo' },
  'remocao-metal': { ordem: 3, texto: 'Remoção da tinta antiga e da ferrugem' },
  'tratamento-mofo': { ordem: 4, texto: 'Tratamento do mofo' },
  'lixamento-parede': { ...lixamento, semDefeito: true },
  'lixamento-madeira': lixamento,
  'lixamento-metal': lixamento,
  'selador-interno': selador,
  'selador-externo': selador,
  'selador-teto': selador,
  'fundo-preparador': preparador,
  'fundo-preparador-teto': preparador,
  'fundo-madeira': { ordem: 6, texto: 'Fundo para madeira' },
  'fundo-metal': antiferrugem,
  'repintura-fundo-metal': antiferrugem,
  'massa-corrida': massa,
  'massa-corrida-teto': massa,
  'massa-acrilica': { ordem: 7, texto: 'Massa acrílica e lixamento' },
  impermeabilizante: { ordem: 8, texto: 'Impermeabilização' },
  'textura-interna': textura,
  'textura-externa': textura,
  'textura-teto': textura,
  'pintura-parede-interna': latex,
  'pintura-teto': latex,
  'pintura-parede-externa': latex,
  'pintura-piso': { ordem: 11, texto: 'Pintura do piso', demaos: true, semLocal: true },
  'esmalte-madeira': esmalte,
  'esmalte-metal': esmalte,
  'repintura-metal': esmalte,
  'verniz-madeira': { ordem: 11, texto: 'Verniz', demaos: true },
  'limpeza-final': {
    ordem: 20,
    texto: 'Limpeza do piso ao final',
    semLocal: true,
    semDemao: true,
  },
};

const EM: Record<Superficie, string> = {
  paredes: 'nas paredes',
  teto: 'no teto',
  area: '',
  piso: 'no piso',
};
const DE: Record<Superficie, string> = {
  paredes: 'da parede',
  teto: 'do teto',
  area: 'da área',
  piso: 'do piso',
};

const demaosPorExtenso = (n: number): string =>
  comUnidade(n, n === 1 ? 'demão' : 'demãos');

const ORDEM_DAS_SUPERFICIES: Superficie[] = ['paredes', 'teto', 'area', 'piso'];

const ordemDe = (s: Servico): number => FRASES[s.catalogoId ?? '']?.ordem ?? OUTRO_ORDEM;

/**
 * Uma linha por serviço; parede e teto iguais viram uma só, e os preparos da mesma parte
 * com defeito também.
 */
function frases(servicos: Servico[]): string[] {
  interface Item {
    frase: Frase;
    demaos: number | null;
    pct: number;
    superficies: Set<Superficie>;
  }
  const itens = new Map<string, Item>();
  for (const s of servicos) {
    const frase = FRASES[s.catalogoId ?? ''] ?? {
      ordem: OUTRO_ORDEM,
      texto: s.nome,
      demaos: true as const,
    };
    const demaos = frase.demaos && s.demaos > 0 ? s.demaos : null;
    const pct = frase.semLocal ? 100 : Math.round((s.parteArea ?? 1) * 100);
    const chave = `${frase.texto}|${String(demaos)}|${String(pct)}`;
    const item = itens.get(chave) ?? { frase, demaos, pct, superficies: new Set<Superficie>() };
    item.superficies.add(s.superficie);
    itens.set(chave, item);
  }
  const emOrdem = [...itens.values()].sort((a, b) => a.frase.ordem - b.frase.ordem);
  const ehPreparoParcial = (x: Item) =>
    x.pct < 100 && x.frase.ordem <= PREPARO_ATE && !x.frase.semDefeito;

  return emOrdem.flatMap((item): string[] => {
    const { frase, demaos, pct } = item;
    const grupo = ehPreparoParcial(item)
      ? emOrdem.filter((x) => ehPreparoParcial(x) && x.pct === pct)
      : [item];
    if (grupo[0] !== item) return [];
    const onde = ORDEM_DAS_SUPERFICIES.filter((s) => grupo.some((x) => x.superficies.has(s)));
    const trecho = `cerca de ${String(pct)}% ${onde.map((x) => DE[x]).join(' e ')}`;
    if (grupo.length > 1) {
      const preparos = grupo.map(
        ({ frase: f }) => f.texto.charAt(0).toLowerCase() + f.texto.slice(1),
      );
      return [`Preparo nos pontos com defeito (${trecho}): ${preparos.join(', ')}`];
    }

    let texto = frase.texto;
    if (pct < 100) {
      texto +=
        ehPreparoParcial(item) ? ` nos pontos com defeito (${trecho})` : ` em ${trecho}`;
    } else if (!frase.semLocal) {
      const locais = onde.map((x) => EM[x]).filter(Boolean).join(' e ');
      if (locais) texto += ` ${locais}`;
    }
    return [demaos === null ? texto : `${texto}, ${demaosPorExtenso(demaos)}`];
  });
}

// --- O que veio das respostas do guia -------------------------------------------------

function condicoesVistas(o: Orcamento): Set<Condicao> {
  // Os alvos trazem o diagnóstico que vale em cada superfície, o do teto também.
  const alvos = o.guia ? alvosDoGuia(o.guia) : [];
  return new Set(alvos.flatMap((a) => a.diagnostico.condicoes.map((c) => c.condicao)));
}

const PINTURA_DE: Record<Imovel, string> = {
  casa: 'Pintura de casa',
  apartamento: 'Pintura de apartamento',
  comercio: 'Pintura de comércio',
  outro: '',
};

// --- Blocos ---------------------------------------------------------------------------

const MARINHO = '#0E1F42';
const LARANJA = '#FB7A04';
const LARANJA_CLARO = '#FD9002';
const PAPEL = '#FAF7F6';
const TEXTO = '#14203A';
const CINZA = '#4B5872';
const SOBRE_MARINHO = '#F4F6FB';
const SUAVE_NO_MARINHO = '#B8C5DF';
const AMARELO_AVISO = '#FFF6E0';
const BORDA_AVISO = '#B57B00';
const VERMELHO_ALERTA = '#FEF3F2';
const BORDA_ALERTA = '#B42318';
const FIO = '#D8D3D0';
const MARGEM = 24;
const LARGURA = 419 - 2 * MARGEM; // A5, arredondado para dentro das margens.
// Escala em pontos para A5. O recuo maior separa o conteúdo das bordas.
const ESPACO = { minimo: 2, pequeno: 4, medio: 8, grande: 12 };
const RECUO_CELULA = 6;
const RECUO_CARD = ESPACO.grande;
const CORPO = 11;
const DETALHE = 9.5;

// Larguras fixas deixam o pdfmake quebrar palavras longas sem ampliar a tabela.
const larguraUtilTabela = (colunas: number): number => LARGURA - 2 * RECUO_CELULA * colunas;

const secao = (texto: string): Content => ({ text: texto, style: 'secao', headlineLevel: 1 });
const nomeComDetalhes = (nome: string, detalhes: string): ContentText['text'] =>
  detalhes ? [nome, { text: ` · ${detalhes}`, style: 'detalhe', bold: false }] : nome;
const titulo = (nome: string, detalhes = ''): Content => ({
  text: nomeComDetalhes(nome, detalhes), style: 'ambiente', headlineLevel: 1,
});

const pincelada = (): Content => ({
  canvas: [
    { type: 'polyline', color: LARANJA, lineWidth: 0, closePath: true, points: [
      { x: 0, y: 2 }, { x: 80, y: 1 }, { x: 284, y: 0 }, { x: LARGURA, y: 2 },
      { x: 349, y: 3 }, { x: 361, y: 4 }, { x: 291, y: 5 }, { x: 34, y: 5 }, { x: 0, y: 4 },
    ] },
    { type: 'line', lineColor: LARANJA_CLARO, lineWidth: 0.8, x1: 268, y1: 6, x2: 347, y2: 6 },
  ],
  margin: [0, 0, 0, 7],
});

const LOGO = 44;
const LARGURA_AO_LADO_DO_LOGO = LARGURA - LOGO - ESPACO.grande;

/** A marca à esquerda e, ao lado, de quem é e o que é o documento. */
const comLogo = (linhas: Content[]): Content => ({
  columns: [
    { width: LOGO, svg: logo, fit: [LOGO, LOGO] },
    { width: LARGURA_AO_LADO_DO_LOGO, stack: linhas },
  ],
  columnGap: ESPACO.grande,
});

const layoutLinhas = {
  hLineWidth: (i: number, no: { table: { body: unknown[] } }) =>
    i === 0 || i === no.table.body.length ? 0 : 0.5,
  vLineWidth: () => 0,
  hLineColor: () => FIO,
  paddingLeft: () => RECUO_CELULA,
  paddingRight: () => RECUO_CELULA,
  paddingTop: () => ESPACO.pequeno,
  paddingBottom: () => ESPACO.pequeno,
};

const layoutAlternado = {
  ...layoutLinhas,
  fillColor: (i: number) => (i % 2 === 0 ? PAPEL : null),
};

function duasColunas(corpo: TableCell[][], larguraValor = 104): Content {
  return {
    table: { widths: [larguraUtilTabela(2) - larguraValor, larguraValor], body: corpo, dontBreakRows: true },
    layout: layoutAlternado,
  };
}

const tabela = (linhas: { descricao: Content[]; valor: string }[]): Content =>
  duasColunas(
    linhas.map((l) => [
      { stack: l.descricao },
      { text: l.valor, alignment: 'right', noWrap: true },
    ]),
  );

/** Até onde vai o azulejo, quando ainda sobra parede acima dele. */
function azulejoDe(o: Orcamento, ambienteId: string): number | null {
  const c = o.guia?.comodos.find((x) => x.id === ambienteId);
  return c && (c.azulejoAteM ?? 0) > 0 && !tudoAzulejado(c) ? c.azulejoAteM : null;
}

function medidas(o: Orcamento, a: Ambiente): string {
  const m = a.medidas;
  if (m.tipo === 'direto') {
    const areas = [
      m.paredesM2 === null ? '' : `paredes ${comUnidade(m.paredesM2, 'm²')}`,
      m.tetoM2 === null ? '' : `teto e piso ${comUnidade(m.tetoM2, 'm²')}`,
      m.tetoM2 === null && m.pisoM2 ? `piso ${comUnidade(m.pisoM2, 'm²')}` : '',
    ];
    return `Área informada: ${juntar(areas, ', ')}`;
  }
  let base: string;
  if (m.tipo === 'comodo') {
    // Com azulejo, o pé-direito guardado é só a parede que sobra: não é a altura do cômodo.
    const azulejo = azulejoDe(o, a.id);
    const altura =
      azulejo === null
        ? `pé-direito ${comUnidade(m.peDireitoM, 'm')}`
        : `paredes acima do azulejo (${comUnidade(azulejo, 'm')})`;
    base = `${numero.format(m.comprimentoM)} × ${comUnidade(m.larguraM, 'm')}, ${altura}`;
  } else {
    base = `Área informada: ${comUnidade(m.areaM2, 'm²')}`;
  }
  if (a.vaos.length === 0) return base;
  const vaos = a.vaos.map(
    (v) =>
      `${numero.format(v.quantidade)} de ${numero.format(v.larguraM)} × ${comUnidade(v.alturaM, 'm')}`,
  );
  return `${base} · vãos: ${vaos.join(', ')}`;
}

/** Preparos antes da pintura, com área e nomes como no orçamento. */
function linhasDetalhadas(r: Resultado, servicos: Servico[]): string[] {
  return [...servicos]
    .sort((a, b) => ordemDe(a) - ordemDe(b))
    .map((s) => {
      const area = r.areas.find((x) => x.servicoId === s.id)?.areaM2;
      const calada = s.demaos === 1 && FRASES[s.catalogoId ?? '']?.semDemao;
      return juntar([
        s.nome,
        SUPERFICIES[s.superficie],
        area === undefined ? 'área pendente' : comUnidade(area, 'm²'),
        calada ? '' : demaosPorExtenso(s.demaos),
      ]);
    });
}

/**
 * Ambientes com serviço. Na proposta, os de mesmo serviço e mesma cor saem numa entrada só;
 * no detalhado, cada um com as suas medidas.
 */
function ambientes(o: Orcamento, r: Resultado, detalhado: boolean): Content[] {
  interface Entrada {
    ambiente: Ambiente;
    nomes: string[];
    linhas: string[];
    cor: string;
    detalhes: string;
  }
  const pecas = new Map(detalhesDasPecas(o).map((p) => [p.id, p.detalhes]));
  const entradas = new Map<string, Entrada>();
  for (const a of o.ambientes) {
    const servicos = o.servicos.filter((s) => s.ambienteId === a.id);
    if (servicos.length === 0) continue;
    const linhas = detalhado ? linhasDetalhadas(r, servicos) : frases(servicos);
    const pintura = pinturaDoComodo(o, a.id);
    const externa = servicos.some((s) => s.catalogoId === 'pintura-parede-externa')
      ? o.guia?.externas.find((x) => x.id === a.id)?.diagnostico?.corNova
      : null;
    const cor = externa ?? pintura.paredes ?? pintura.teto ?? '';
    const detalhes = pecas.get(a.id) ?? '';
    const chave = detalhado ? a.id : JSON.stringify([linhas, cor, detalhes]);
    const entrada = entradas.get(chave);
    if (entrada) entrada.nomes.push(a.nome);
    else entradas.set(chave, { ambiente: a, nomes: [a.nome], linhas, cor, detalhes });
  }
  return [...entradas.values()].map(({ ambiente, nomes, linhas, cor, detalhes }): Content => {
    const nome = enumerar(nomes);
    const medida = detalhado ? medidas(o, ambiente) : '';
    // Blocos pequenos podem passar inteiros. Os maiores ocupam o espaço que sobra na página.
    const curto = linhas.length <= 5 &&
      nome.length + medida.length + cor.length + detalhes.length + linhas.join('').length <= 390;
    return {
      unbreakable: curto,
      stack: [
        titulo(nome, detalhes),
        ...(medida ? [{ text: medida, style: 'detalhe' }] : []),
        ...(cor ? [amostra(cor)] : []),
        { ul: linhas },
      ],
    };
  });
}

function amostra(cor: string): Content {
  const texto: ContentText = { text: `Cor: ${cor}`, style: 'detalhe' };
  const margin: [number, number, number, number] = [0, 0, 0, 2];
  const tinta = tintaDe(cor);
  if (!tinta) return { ...texto, margin };
  const larguraAmostra = 14;
  return {
    margin,
    columns: [
      {
        width: larguraAmostra,
        canvas: [{
          type: 'ellipse', x: 5.5, y: 6, r1: 5, r2: 5,
          color: tinta, lineColor: MARINHO, lineWidth: 0.65,
        }],
      },
      { ...texto, width: LARGURA - larguraAmostra },
    ],
  };
}

/**
 * Trabalhos sem área e itens extras, pelo nome. Na proposta, o deslocamento fica de fora:
 * é custo, não serviço.
 */
function tambemIncluido(o: Orcamento, comExtras: boolean): Content[] {
  const extras = comExtras
    ? o.extras.filter((x) => x.catalogoId !== 'deslocamento' && x.deslocamento === undefined)
    : [];
  const itens = [
    ...(o.horasFixas ?? []).map((h) => h.descricao),
    ...extras.map((x) => x.descricao),
  ].filter((d) => d.trim() !== '');
  return itens.length === 0 ? [] : [titulo('Também incluído'), { ul: itens }];
}

function materiaisDaProposta(o: Orcamento, r: Resultado): Content[] {
  const nomes = (cliente: boolean): string =>
    r.materiais
      .filter((m) => (m.fornecedor === 'cliente') === cliente)
      .map((m) => nomeSemCor(o, m))
      .join(', ');
  const doPrestador = nomes(false);
  const doCliente = nomes(true);
  const clienteCompra = doCliente !== '' || (doPrestador === '' && o.materiaisPor === 'cliente');

  let materiais: string[] = [];
  if (doPrestador && doCliente) {
    materiais = [`Incluídos no valor: ${doPrestador}.`, `Por conta do cliente: ${doCliente}.`];
  } else if (doPrestador) {
    // A frase já diz do que trata: um título só para ela abriria uma página a mais.
    return [{ text: 'Materiais incluídos no valor.', margin: [0, ESPACO.pequeno, 0, 0] }];
  } else if (clienteCompra) {
    materiais = ['Materiais não incluídos no valor: são comprados pelo cliente.'];
    if (doCliente) materiais.push(`São eles: ${doCliente}.`);
  }

  return materiais.length ? [secao('Materiais'), ...materiais] : [];
}

function quadroDeValores(linhas: [string, Centavos | null][], total: Centavos | null): Content {
  const larguraValor = 120; // Comporta valores na casa dos milhões no Total em corpo 15.
  const linha = ([rotulo, valor]: [string, Centavos | null]): TableCell[] => [
    { text: rotulo },
    { text: reais(valor), alignment: 'right', noWrap: true },
  ];
  return {
    unbreakable: true,
    stack: [
      secao('Valor'),
      duasColunas([
        ...linhas.map(linha),
        [
          { text: 'Total', style: 'total' },
          { text: reais(total), style: 'total', alignment: 'right', noWrap: true },
        ],
      ], larguraValor),
    ],
  };
}

// --- PDF detalhado --------------------------------------------------------------------

/** Só os itens do orçamento: transporte e alimentação da equipe são mão de obra. */
const linhasDeExtras = (o: Orcamento, r: Resultado): Linha[] =>
  r.extras.filter((l) => o.extras.some((x) => x.id === l.id));

const somaDe = (linhas: Linha[]): Centavos => linhas.reduce((t, l) => t + (l.subtotal ?? 0), 0);

/** No detalhado, o que não é material nem item extra é mão de obra, numa linha só. */
const maoDeObraDetalhada = (o: Orcamento, r: Resultado): Centavos | null =>
  r.total === null ? null : r.total - r.subtotalMateriais - somaDe(linhasDeExtras(o, r));

/** Falso quando o valor cobrado não cobre materiais e extras: só sai a proposta. */
export const podeDetalhar = (o: Orcamento, r: Resultado): boolean =>
  (maoDeObraDetalhada(o, r) ?? 1) > 0;

function linhaMaterial(o: Orcamento, m: MaterialPorCor): TableCell[] {
  const necessario = m.rotulo
    ? `${m.rotulo} – ${quantidadeSemQuebra(quantidadeDe(o, m))}`
    : `Necessário: ${comUnidade(quantoPrecisa(m.consumo), m.unidade)}`;
  const doCliente = m.fornecedor === 'cliente';
  const semPreco = m.fornecedor === 'jatem' && m.embalagens.length === 0;
  const quantidades = doCliente
    ? ['Comprado pelo cliente']
    : m.embalagens.map((e) => {
        // A referência é um preço por unidade, não uma lata à venda.
        const porUnidade = e.origem.tipo === 'referencia' && e.tamanho === 1;
        return porUnidade
          ? `${comUnidade(e.quantidade, m.unidade)} × ${reais(e.precoUnitario)} por ${m.unidade}`
          : `${numero.format(e.quantidade)} × embalagem de ${comUnidade(e.tamanho, m.unidade)} a ${reais(e.precoUnitario)}`;
      });
  return [
    {
      stack: [
        { text: nomeSemCor(o, m), bold: true, fontSize: 10 },
        { text: necessario, style: 'detalhe' },
      ],
    },
    { stack: quantidades, fontSize: 9.5 },
    { text: doCliente || semPreco ? '—' : reais(m.subtotal), alignment: 'right', noWrap: true, fontSize: 10 },
  ];
}

function tabelaDeMateriais(o: Orcamento, r: Resultado): Content {
  const larguraQuantidade = 112;
  const larguraValor = 82;
  return {
    table: {
      widths: [larguraUtilTabela(3) - larguraQuantidade - larguraValor, larguraQuantidade, larguraValor],
      dontBreakRows: true,
      headerRows: 1,
      keepWithHeaderRows: 1,
      body: [
        [
          { text: 'Material', style: 'cabecaTabela' },
          { text: 'Quantidade e preço', style: 'cabecaTabela' },
          { text: 'Valor', style: 'cabecaTabela', alignment: 'right' },
        ],
        ...materiaisPorCor(r).map((m) => linhaMaterial(o, m)),
      ],
    },
    layout: layoutAlternado,
  };
}

function linhaDeExtra(l: Linha): { descricao: Content[]; valor: string } {
  const unidade = l.unidade === 'dia' && l.quantidade !== 1 ? 'dias' : l.unidade;
  return {
    descricao: [
      { text: l.descricao, bold: true },
      `${comUnidade(l.quantidade, unidade)} × ${reais(l.precoUnitario)}`,
    ],
    valor: reais(l.subtotal),
  };
}

/** Subtotal de um grupo com item sem preço fica "pendente", para não parecer zero. */
const grupo = (linhas: { subtotal: Centavos | null }[], soma: Centavos): Centavos | null =>
  linhas.some((l) => l.subtotal === null) ? null : soma;

function custosDetalhados(o: Orcamento, r: Resultado): Content[] {
  const extras = linhasDeExtras(o, r);
  const pagos = r.materiais.filter((m) => m.fornecedor !== 'cliente');
  const linhas: [string, Centavos | null][] = [];
  if (pagos.length > 0) linhas.push(['Materiais', grupo(pagos, r.subtotalMateriais)]);
  if (extras.length > 0) linhas.push(['Equipamentos e outros', grupo(extras, somaDe(extras))]);
  linhas.push(['Mão de obra', maoDeObraDetalhada(o, r)]);

  return [
    ...(r.materiais.length > 0
      ? [secao('Custo dos materiais'), tabelaDeMateriais(o, r)]
      : []),
    ...(extras.length > 0
      ? [secao('Equipamentos e outros'), tabela(extras.map(linhaDeExtra))]
      : []),
    quadroDeValores(linhas, r.total),
  ];
}

// --- Documentos -----------------------------------------------------------------------

function pagina(tituloDoArquivo: string, id: string, content: Content[]): TDocumentDefinitions {
  return {
    info: { title: tituloDoArquivo },
    // A5 com letra 11: lê-se na tela do celular e amplia bem na impressão em A4.
    pageSize: 'A5',
    pageMargins: [MARGEM, 19, MARGEM, 32],
    defaultStyle: { fontSize: CORPO, lineHeight: 1.1, color: TEXTO },
    styles: {
      titulo: { fontSize: 18, bold: true, color: MARINHO },
      prestador: { fontSize: 17, bold: true, color: MARINHO },
      subtitulo: { fontSize: 13, bold: true, color: MARINHO, margin: [0, 4, 0, 0] },
      secao: { fontSize: 12, bold: true, color: MARINHO, margin: [0, ESPACO.medio, 0, ESPACO.pequeno] },
      ambiente: { bold: true, color: MARINHO, margin: [0, ESPACO.pequeno, 0, ESPACO.minimo] },
      detalhe: { fontSize: DETALHE, color: CINZA },
      total: { fontSize: 15, bold: true, color: MARINHO },
      totalResumo: { fontSize: 24, bold: true, color: SOBRE_MARINHO },
      resumoRotulo: { fontSize: 10, bold: true, color: SUAVE_NO_MARINHO },
      resumoValor: { fontSize: DETALHE, color: SOBRE_MARINHO },
      cabecaTabela: { fontSize: 10, bold: true, color: MARINHO },
    },
    pageBreakBefore: (no, paginaAtual) =>
      no.headlineLevel === 1 &&
      paginaAtual.getFollowingNodesOnPage().every((seguinte) => seguinte.headlineLevel === 1),
    footer: (atual, paginas): Content => ({
      margin: [MARGEM, 3, MARGEM, 0],
      style: 'detalhe',
      stack: [
        {
          canvas: [{ type: 'line', x1: 0, y1: 0, x2: LARGURA, y2: 0, lineWidth: 0.5, lineColor: FIO }],
          margin: [0, 0, 0, 5],
        },
        {
          columns: [
            { text: `Nº ${id}`, width: LARGURA / 2 },
            { text: `Página ${String(atual)} de ${String(paginas)}`, width: LARGURA / 2, alignment: 'right' },
          ],
        },
      ],
    }),
    content,
  };
}

function resumo(o: Orcamento, r: Resultado, prazo: string, validade: string, detalhado: boolean): Content {
  const larguraCondicoes = 86;
  const largura = LARGURA - 4 * RECUO_CARD - larguraCondicoes;
  const modo = o.equipe?.modalidade;
  const dias = r.prazo?.dias ?? 0;
  const materiais = r.subtotalMateriais;
  const maoDeObra = r.total === null ? null : r.total - materiais;
  const diaria = modo === 'diaria' && dias > 0 && maoDeObra !== null && maoDeObra >= 0;
  const linha = (rotulo: string, valor: Centavos): Content => ({
    columns: [
      { text: rotulo, width: largura - 108 - ESPACO.medio },
      { text: reais(valor), width: 108, alignment: 'right', noWrap: true },
    ],
    columnGap: ESPACO.medio,
    style: 'resumoValor',
    margin: [0, ESPACO.minimo, 0, 0],
  });
  const total: Content[] = [
    { text: 'Total', style: 'resumoRotulo' },
    { text: reais(r.total), style: 'totalResumo', noWrap: true },
  ];
  if (diaria) {
    total.push(
      { text: 'Cobrança por diária', style: 'resumoRotulo', margin: [0, ESPACO.pequeno, 0, 0] },
      linha('Valor por dia de trabalho', Math.round(maoDeObra / dias)),
      linha(`Serviço em ${comUnidade(dias, dias === 1 ? 'dia' : 'dias')}`, maoDeObra),
      linha('Materiais', materiais),
    );
  } else {
    if (modo === 'empreita') total.push({ text: 'Preço pelo serviço completo', style: 'resumoRotulo' });
    if (!detalhado && maoDeObra !== null && maoDeObra > 0 && materiais > 0) {
      total.push(linha('Mão de obra', maoDeObra), linha('Materiais', materiais));
    }
  }
  const condicao = (rotulo: string, valor: string, espaco = 0): Content => ({
    margin: [0, 0, 0, espaco],
    stack: [{ text: rotulo, style: 'cabecaTabela' }, { text: valor }],
  });
  return {
    margin: [0, ESPACO.medio, 0, ESPACO.pequeno],
    table: {
      widths: [largura, larguraCondicoes],
      body: [[
        { stack: total, fillColor: MARINHO },
        {
          fillColor: PAPEL,
          stack: [
            ...(prazo ? [condicao('Prazo estimado', prazo, ESPACO.pequeno)] : []),
            condicao('Validade', validade),
          ],
        },
      ]],
      dontBreakRows: true,
    },
    layout: {
      ...layoutLinhas,
      paddingLeft: () => RECUO_CARD,
      paddingRight: () => RECUO_CARD,
      paddingTop: () => ESPACO.medio,
      paddingBottom: () => ESPACO.medio,
    },
  };
}

function aviso(texto: string, pendencia = false): Content {
  const faixa = 2;
  return {
    margin: [0, ESPACO.pequeno, 0, ESPACO.minimo],
    table: {
      widths: [LARGURA - 2 * RECUO_CARD - faixa],
      body: [[{ text: texto, fontSize: DETALHE, bold: true }]],
      dontBreakRows: true,
    },
    layout: {
      ...layoutLinhas,
      vLineWidth: (i: number) => (i === 0 ? faixa : 0),
      vLineColor: () => pendencia ? BORDA_ALERTA : BORDA_AVISO,
      fillColor: () => pendencia ? VERMELHO_ALERTA : AMARELO_AVISO,
      paddingLeft: () => RECUO_CARD,
      paddingRight: () => RECUO_CARD,
      paddingTop: () => ESPACO.medio,
      paddingBottom: () => ESPACO.medio,
    },
  };
}

/** Mantém identificadores juntos mesmo ao fim de uma linha. O restante usa a quebra do pdfmake. */
function copiavel(texto: string, largura: number, fontSize: number): ContentText {
  const partes = texto.split(/(\S+)/u).filter(Boolean).map((trecho) => {
    if (!/^[!-~]+$/.test(trecho) || !/[a-z0-9]/i.test(trecho) || !/[@./:+-]/.test(trecho)) return trecho;
    // Limites conservadores da Roboto regular: até 0,7 em no grupo estreito, 1 em no restante ASCII.
    const em = [...trecho].reduce((soma, c) => soma + (/[a-ln-vx-z0-9./_:-]/.test(c) ? 0.7 : 1), 0);
    return em * fontSize <= largura ? { text: trecho, noWrap: true } : trecho;
  });
  return { fontSize, text: partes.some((parte) => typeof parte !== 'string') ? partes : texto };
}

function informacoes(o: Orcamento): Content[] {
  const larguraRotulo = 112;
  const larguraValor = larguraUtilTabela(2) - larguraRotulo;
  const pares: [string, string, boolean?][] = [
    ['Condições de pagamento:', o.condicoesPagamento, true],
    ['Início previsto:', data(o.inicioPrevisto)],
    ['Término previsto:', data(o.terminoPrevisto)],
    ['Observações:', o.observacoes, true],
  ];
  const preenchidos = pares.filter(([, valor]) => valor.trim());
  if (preenchidos.length === 0) return [];
  return [{
    table: {
      // Colunas fixas deixam o pdfmake quebrar pelo espaço real, mesmo com uma palavra muito longa.
      widths: [larguraRotulo, larguraValor],
      headerRows: 1,
      keepWithHeaderRows: 1,
      dontBreakRows: true,
      body: [
        [{ text: 'Informações', style: 'secao', margin: [-RECUO_CELULA, 8, 0, 3], colSpan: 2 }, {}],
        ...preenchidos.map(([rotulo, valor, larguraToda]): TableCell[] => {
          const cabeca: ContentText = { text: rotulo, bold: true, color: MARINHO, fontSize: 10 };
          return larguraToda
            ? [{ colSpan: 2, stack: [cabeca, copiavel(valor, larguraUtilTabela(1), CORPO)] }, {}]
            : [cabeca, { text: valor }];
        }),
      ],
    },
    layout: layoutLinhas,
  }];
}

/** Proposta ao cliente; com `detalhado`, mostra também quantidades e preços. */
export function montarDocumento(
  o: Orcamento,
  r: Resultado,
  hoje: string,
  opcoes: { detalhado?: boolean } = {},
): TDocumentDefinitions {
  const detalhado = opcoes.detalhado === true && podeDetalhar(o, r);
  const dias = Number.isFinite(o.validadeDias) && o.validadeDias > 0 ? o.validadeDias : 10;
  const validade = comUnidade(dias, 'dias');
  const vistas = condicoesVistas(o);
  const visitas = r.prazo?.visitas ?? 0;
  const prazo = visitas > 0 ? `${comUnidade(visitas, visitas === 1 ? 'dia' : 'dias')} de obra` : '';
  const imovel = o.guia && perguntarImovel(o.guia) ? o.guia.imovel : null;
  const subtitulo = imovel ? PINTURA_DE[imovel] : '';
  const id = o.id.slice(0, 8);
  const prestador = o.prestador.nome.trim();
  const contato = juntar([o.prestador.documento, o.prestador.contato]);
  const local = o.regiao ? `${o.regiao.cidade}/${o.regiao.uf}` : '';
  const cliente = [
    juntar([o.cliente.nome, o.cliente.contato]),
    juntar([o.cliente.enderecoObra, local], ' - '),
  ].filter(Boolean);
  const exclusoes = exclusoesPorUmidade(o);
  const { guia } = o;
  const temConserto = guia !== undefined && alvosUmidos(guia).some((a) => vaiConsertar(guia, a));
  const tituloDoArquivo = 'Orçamento de pintura';
  const contatoDoPrestador: Content = { ...copiavel(contato, LARGURA_AO_LADO_DO_LOGO, DETALHE), style: 'detalhe' };
  const cabecalho: Content[] = prestador ? [
    { text: prestador, style: 'prestador' },
    ...(contato ? [contatoDoPrestador] : []),
    {
      text: [tituloDoArquivo, ...(subtitulo ? [' · ', { text: subtitulo, fontSize: CORPO, bold: false }] : [])],
      style: 'subtitulo',
    },
  ] : [
    { text: tituloDoArquivo, style: 'titulo' },
    ...(contato ? [contatoDoPrestador] : []),
    ...(subtitulo ? [{ text: subtitulo, color: MARINHO }] : []),
  ];

  return pagina(tituloDoArquivo, id, [
    pincelada(),
    comLogo([...cabecalho, { text: `Nº ${id} · ${data(hoje)}`, style: 'detalhe' }]),
    resumo(o, r, prazo, validade, detalhado),
    ...(r.total === null ? [aviso('ORÇAMENTO INCOMPLETO: há itens pendentes.', true)] : []),
    ...(r.incertezaPct > 0 || vistas.has('nao-sei') || comAlturaSuposta(o).length > 0
      ? [aviso('Orçamento preliminar, sujeito à confirmação das medidas no local.')]
      : []),
    ...(cliente.length ? [{
      unbreakable: cliente.join('').length <= 180,
      stack: [secao('Cliente'), ...cliente.map((linha) => copiavel(linha, LARGURA, CORPO))],
    }] : []),
    secao('Ambientes e serviços'),
    ...ambientes(o, r, detalhado),
    ...tambemIncluido(o, !detalhado),
    ...exclusoes,
    ...(temConserto
      ? ['O conserto da umidade não está incluído e precisa ser feito antes da pintura.']
      : []),
    ...materiaisDaProposta(o, r),
    ...(detalhado ? custosDetalhados(o, r) : []),
    ...informacoes(o),
  ]);
}

export function montarLista(o: Orcamento, r: Resultado, hoje: string): TDocumentDefinitions {
  const lista = listaDeCompras(o, r);
  const larguraCaixa = 12;
  const larguraQuantidade = 132;
  const grupos = GRUPOS_DA_LISTA.flatMap(([chave, nome]): Content[] => {
    if (!lista[chave].length) return [];
    return [{
      margin: [0, 5, 0, 0],
      table: {
        widths: [larguraCaixa, larguraUtilTabela(3) - larguraCaixa - larguraQuantidade, larguraQuantidade],
        headerRows: 1,
        keepWithHeaderRows: 1,
        dontBreakRows: true,
        body: [
          [{ text: nome, style: 'secao', colSpan: 3 }, {}, {}],
          ...lista[chave].map((i): TableCell[] => [
            {
              canvas: [{ type: 'rect', x: 1, y: 2, w: 8, h: 8, lineColor: MARINHO, lineWidth: 0.7 }],
            },
            { text: i.nome },
            { text: quantidadeSemQuebra(i.quantidade), bold: true, color: MARINHO },
          ]),
        ],
      },
      layout: layoutAlternado,
    }];
  });
  const metadados = juntar([
    o.prestador.nome && `Prestador: ${o.prestador.nome}`,
    o.cliente.nome && `Cliente: ${o.cliente.nome}`,
  ]);
  const areas = detalhesDasPecas(o).map(({ nome, detalhes }): Content => ({
    text: nomeComDetalhes(nome, detalhes),
  }));
  return pagina('Lista de compras', o.id.slice(0, 8), [
    pincelada(),
    comLogo([
      { text: 'Lista de compras', style: 'titulo' },
      ...areas,
      { text: data(hoje), style: 'detalhe' },
      ...(metadados ? [{ text: metadados }] : []),
    ]),
    ...(grupos.length ? grupos : ['Não há materiais para comprar.']),
  ]);
}

// --- Geração e entrega ----------------------------------------------------------------

/** O pacote é CommonJS: conforme o empacotador, vem em `default` ou na raiz. */
const padrao = <T>(modulo: T): T => (modulo as T & { default?: T }).default ?? modulo;

/** Com a hora local: uma versão nova não se confunde com a antiga na pasta de downloads. */
function nomeDoArquivo(prefixo: string, o: Orcamento, hoje: string, agora: Date): string {
  const hora = [agora.getHours(), agora.getMinutes(), agora.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join('');
  const cliente = o.cliente.nome
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-|-$/g, '');
  return `${[prefixo, cliente, hoje, hora].filter(Boolean).join('-')}.pdf`;
}

/** Carregados sob demanda; as fontes vão dentro do pacote, então funciona sem internet. */
async function carregarGerador() {
  try {
    return await Promise.all([
      import('pdfmake/build/pdfmake'),
      import('pdfmake/build/vfs_fonts'),
    ]);
  } catch (erro) {
    // Versão antiga aberta depois de uma atualização, ou pacote ainda não guardado.
    throw new Error(
      'Não foi possível carregar o gerador de PDF. Recarregue o aplicativo e tente de novo.',
      { cause: erro },
    );
  }
}

async function gerarArquivo(documento: TDocumentDefinitions, nome: string): Promise<File> {
  const [biblioteca, fontes] = await carregarGerador();
  const pdfMake = padrao(biblioteca);
  pdfMake.addVirtualFileSystem(padrao(fontes) as unknown as TVirtualFileSystem);
  const blob = await pdfMake.createPdf(documento).getBlob();
  return new File([blob], nome, { type: 'application/pdf' });
}

export async function gerarPdf(
  o: Orcamento,
  hoje: string,
  opcoes: { detalhado?: boolean; agora?: Date } = {},
): Promise<File> {
  const r = calcular(o);
  if (r.total === null) {
    throw new Error('Há itens pendentes. Preencha o que falta antes de gerar o PDF.');
  }
  const nome = nomeDoArquivo('orcamento', o, hoje, opcoes.agora ?? new Date());
  return gerarArquivo(montarDocumento(o, r, hoje, opcoes), nome);
}

/** A lista não tem preço: só falha se faltar dado que mude as quantidades. */
export async function gerarPdfLista(
  o: Orcamento,
  hoje: string,
  agora = new Date(),
): Promise<File> {
  const r = calcular(o);
  const quantidades = new Set([...o.servicos, ...o.insumos].map((x) => x.id));
  if (r.pendencias.some((p) => p.motivo === 'dado' && quantidades.has(p.itemId))) {
    throw new Error('Confira as medidas e as quantidades antes de gerar a lista.');
  }
  const nome = nomeDoArquivo('lista-de-compras', o, hoje, agora);
  return gerarArquivo(montarLista(o, r, hoje), nome);
}

export function baixarArquivo(f: File): void {
  const url = URL.createObjectURL(f);
  const ancora = document.createElement('a');
  ancora.href = url;
  ancora.download = f.name;
  document.body.append(ancora);
  ancora.click();
  ancora.remove();
  // Revogar na hora cancela o download em alguns navegadores de celular.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

export function podeCompartilhar(f: File): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [f] })
  );
}

/** `false` quando a pessoa fecha a lista de compartilhar, o que não é erro. */
export async function compartilhar(f: File): Promise<boolean> {
  try {
    await navigator.share({ files: [f], title: f.name });
    return true;
  } catch (erro) {
    if (erro instanceof Error && erro.name === 'AbortError') return false;
    throw erro;
  }
}
