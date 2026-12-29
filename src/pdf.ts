import type { Content, TableCell, TDocumentDefinitions, TVirtualFileSystem } from 'pdfmake/interfaces';
import { calcular, materiaisPorCor, type MaterialPorCor } from './calculo';
import {
  GRUPOS_DA_LISTA,
  enumerar,
  listaDeCompras,
  nomesDasAreasPersonalizadas,
  nomeSemCor,
  quantidadeDe,
  quantoPrecisa,
} from './compras';
import { exclusoesPorUmidade } from './guia/consistencia';
import { pinturaDoComodo } from './guia/diagnostico';
import { tudoAzulejado } from './guia/medidas';
import { alvosDoGuia } from './guia/montar';
import { perguntarImovel } from './guia/perguntas';
import type { Condicao, Imovel } from './guia/tipos';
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
const reais = (c: Centavos | null): string => (c === null ? 'pendente' : moeda.format(c / 100));

/** AAAA-MM-DD vira DD/MM/AAAA, sem passar por fuso horário; outro texto fica como está. */
function data(texto: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto);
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

/** Palavra sem espaço, maior que a linha, sairia da página. */
const caber = (texto: string): string => texto.replace(/\S{32}(?=\S)/gu, '$& ');

// --- Serviços na linguagem do cliente -------------------------------------------------

interface Frase {
  ordem: number; // a ordem em que se faz: preparos antes do acabamento
  texto: string;
  demaos?: true;
  semDemao?: true; // no detalhado, "1 demão" não diz nada
  semLocal?: true; // o texto já diz onde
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
  'lixamento-parede': lixamento,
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
  `${numero.format(n)} ${n === 1 ? 'demão' : 'demãos'}`;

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
      texto: caber(s.nome),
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
  const ehPreparoParcial = (x: Item) => x.pct < 100 && x.frase.ordem <= PREPARO_ATE;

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
        frase.ordem <= PREPARO_ATE ? ` nos pontos com defeito (${trecho})` : ` em ${trecho}`;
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

const secao = (texto: string): Content => ({ text: texto, style: 'secao' });
const titulo = (texto: string): Content => ({ text: texto, bold: true, margin: [0, 6, 0, 0] });

/**
 * Descrição e valor, separados só por fios finos: o `lightHorizontalLines` do pdfmake
 * engrossa a primeira linha, como se houvesse cabeçalho.
 */
function duasColunas(corpo: TableCell[][]): Content {
  return {
    table: { widths: ['*', 'auto'], body: corpo, dontBreakRows: true },
    layout: {
      hLineWidth: (i: number, no: { table: { body: unknown[] } }) =>
        i === 0 || i === no.table.body.length ? 0 : 1,
      vLineWidth: () => 0,
      hLineColor: () => '#aaaaaa',
      paddingLeft: (i: number) => (i === 0 ? 0 : 8),
      paddingRight: (i: number) => (i === 1 ? 0 : 8),
    },
  };
}

/** Duas colunas: legível na largura de um celular. */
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
      m.paredesM2 === null ? '' : `paredes ${numero.format(m.paredesM2)} m²`,
      m.tetoM2 === null ? '' : `teto e piso ${numero.format(m.tetoM2)} m²`,
    ];
    return `Área informada: ${juntar(areas, ', ')}`;
  }
  let base: string;
  if (m.tipo === 'comodo') {
    // Com azulejo, o pé-direito guardado é só a parede que sobra: não é a altura do cômodo.
    const azulejo = azulejoDe(o, a.id);
    const altura =
      azulejo === null
        ? `pé-direito ${numero.format(m.peDireitoM)} m`
        : `paredes acima do azulejo (${numero.format(azulejo)} m)`;
    base = `${numero.format(m.comprimentoM)} × ${numero.format(m.larguraM)} m, ${altura}`;
  } else {
    base = `Área informada: ${numero.format(m.areaM2)} m²`;
  }
  if (a.vaos.length === 0) return base;
  const vaos = a.vaos.map(
    (v) =>
      `${numero.format(v.quantidade)} de ${numero.format(v.larguraM)} × ${numero.format(v.alturaM)} m`,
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
        caber(s.nome),
        SUPERFICIES[s.superficie],
        area === undefined ? 'área pendente' : `${numero.format(area)} m²`,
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
  }
  const entradas = new Map<string, Entrada>();
  for (const a of o.ambientes) {
    const servicos = o.servicos.filter((s) => s.ambienteId === a.id);
    if (servicos.length === 0) continue;
    const linhas = detalhado ? linhasDetalhadas(r, servicos) : frases(servicos);
    const pintura = pinturaDoComodo(o, a.id);
    const externa = servicos.some((s) => s.catalogoId === 'pintura-parede-externa')
      ? o.guia?.externas.find((x) => x.id === a.id)?.diagnostico?.corNova
      : null;
    const cor = caber(externa ?? pintura.paredes ?? pintura.teto ?? '');
    const chave = detalhado ? a.id : JSON.stringify([linhas, cor]);
    const entrada = entradas.get(chave);
    if (entrada) entrada.nomes.push(a.nome);
    else entradas.set(chave, { ambiente: a, nomes: [a.nome], linhas, cor });
  }
  return [...entradas.values()].flatMap(({ ambiente, nomes, linhas, cor }): Content[] => [
    titulo(caber(enumerar(nomes))),
    ...(detalhado ? [{ text: medidas(o, ambiente), style: 'detalhe' }] : []),
    { ul: linhas },
    ...(cor ? [`Cor: ${cor}`] : []),
  ]);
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
  return itens.length === 0 ? [] : [titulo('Também incluído'), { ul: itens.map(caber) }];
}

function materiaisEResponsabilidades(o: Orcamento, r: Resultado): Content[] {
  const nomes = (cliente: boolean): string =>
    r.materiais
      .filter((m) => (m.fornecedor === 'cliente') === cliente)
      .map((m) => caber(nomeSemCor(o, m)))
      .join(', ');
  const doPrestador = nomes(false);
  const doCliente = nomes(true);
  const clienteCompra = doCliente !== '' || (doPrestador === '' && o.materiaisPor === 'cliente');

  let materiais: string[] = [];
  if (doPrestador && doCliente) {
    materiais = [`Incluídos no valor: ${doPrestador}.`, `Por conta do cliente: ${doCliente}.`];
  } else if (doPrestador) {
    materiais = ['Materiais incluídos no valor.'];
  } else if (clienteCompra) {
    materiais = ['Materiais não incluídos no valor: são comprados pelo cliente.'];
    if (doCliente) materiais.push(`São eles: ${doCliente}.`);
  }

  const prestador = doPrestador ? ' e fornecer os materiais incluídos' : '';
  const cliente = [
    ...(clienteCompra ? ['comprar os materiais por sua conta'] : []),
    'deixar os ambientes livres, retirando objetos pessoais e de valor',
    'fornecer energia elétrica e água',
  ];
  return [
    ...(materiais.length > 0 ? [secao('Materiais'), ...materiais] : []),
    secao('Responsabilidades'),
    `Do prestador: executar os serviços listados${prestador}.`,
    `Do cliente: ${cliente.join('; ')}.`,
  ];
}

function quadroDeValores(linhas: [string, Centavos | null][], total: Centavos | null): Content {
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
      ]),
    ],
  };
}

/** Mão de obra e materiais, somando o total. Se não der para separar, só o total. */
function valorDaProposta(r: Resultado): Content {
  const materiais = r.subtotalMateriais;
  const separa = r.total !== null && materiais > 0 && r.total > materiais;
  return quadroDeValores(
    separa
      ? [
          ['Mão de obra', (r.total ?? 0) - materiais],
          ['Materiais', materiais],
        ]
      : [],
    r.total,
  );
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

function linhaMaterial(
  o: Orcamento,
  m: MaterialPorCor,
): { descricao: Content[]; valor: string } {
  const necessario = m.rotulo
    ? `${m.rotulo} – ${quantidadeDe(o, m)}`
    : `Necessário: ${quantoPrecisa(m.consumo)} ${m.unidade}`;
  const descricao: Content[] = [
    { text: caber(nomeSemCor(o, m)), bold: true },
    { text: caber(necessario), style: 'detalhe' },
  ];
  if (m.fornecedor === 'cliente') {
    descricao.push('Comprado pelo cliente');
    return { descricao, valor: '—' };
  }
  for (const e of m.embalagens) {
    // A referência é um preço por unidade, não uma lata à venda.
    const porUnidade = e.origem.tipo === 'referencia' && e.tamanho === 1;
    descricao.push(
      porUnidade
        ? `${numero.format(e.quantidade)} ${m.unidade} × ${reais(e.precoUnitario)} por ${m.unidade}`
        : `${numero.format(e.quantidade)} × embalagem de ${numero.format(e.tamanho)} ${m.unidade} a ${reais(e.precoUnitario)}`,
    );
  }
  // O que já tem e não tem preço conta zero, mas não se mostra como R$ 0,00.
  const semPreco = m.fornecedor === 'jatem' && m.embalagens.length === 0;
  return { descricao, valor: semPreco ? '—' : reais(m.subtotal) };
}

function linhaDeExtra(l: Linha): { descricao: Content[]; valor: string } {
  const unidade = l.unidade === 'dia' && l.quantidade !== 1 ? 'dias' : l.unidade;
  return {
    descricao: [
      { text: caber(l.descricao), bold: true },
      `${numero.format(l.quantidade)} ${unidade} × ${reais(l.precoUnitario)}`,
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
      ? [secao('Materiais'), tabela(materiaisPorCor(r).map((m) => linhaMaterial(o, m)))]
      : []),
    ...(extras.length > 0
      ? [secao('Equipamentos e outros'), tabela(extras.map(linhaDeExtra))]
      : []),
    quadroDeValores(linhas, r.total),
  ];
}

// --- Documentos -----------------------------------------------------------------------

function pagina(tituloDoArquivo: string, content: Content[]): TDocumentDefinitions {
  return {
    info: { title: tituloDoArquivo },
    // A5 com letra 11: lê-se na tela do celular e amplia bem na impressão em A4.
    pageSize: 'A5',
    pageMargins: [24, 24, 24, 32],
    defaultStyle: { fontSize: 11, lineHeight: 1.1 },
    styles: {
      titulo: { fontSize: 18, bold: true },
      secao: { fontSize: 13, bold: true, margin: [0, 10, 0, 3] },
      detalhe: { fontSize: 9.5, color: '#444444' },
      total: { fontSize: 15, bold: true },
    },
    footer: (atual: number, paginas: number): Content => ({
      text: `Página ${String(atual)} de ${String(paginas)}`,
      alignment: 'center',
      fontSize: 9,
    }),
    content,
  };
}

/** Proposta ao cliente; com `detalhado`, mostra também quantidades e preços. */
export function montarDocumento(
  o: Orcamento,
  r: Resultado,
  hoje: string,
  opcoes: { detalhado?: boolean } = {},
): TDocumentDefinitions {
  const detalhado = opcoes.detalhado === true && podeDetalhar(o, r);
  const validade = Number.isFinite(o.validadeDias) && o.validadeDias > 0 ? o.validadeDias : 10;
  const vistas = condicoesVistas(o);
  const visitas = r.prazo?.visitas ?? 0;
  const termino = o.terminoPrevisto.trim();
  const imovel = o.guia && perguntarImovel(o.guia) ? o.guia.imovel : null;
  const subtitulo = imovel ? PINTURA_DE[imovel] : '';

  const content: Content[] = [
    { text: 'Orçamento de pintura', style: 'titulo' },
    ...(subtitulo ? [{ text: subtitulo, fontSize: 13 }] : []),
    {
      text: `Nº ${o.id.slice(0, 8)} · ${data(hoje)} · válido por ${numero.format(validade)} dias`,
      style: 'detalhe',
    },
  ];
  if (r.total === null) {
    content.push({ text: 'ORÇAMENTO INCOMPLETO: há itens pendentes.', bold: true });
  }
  if (r.incertezaPct > 0 || vistas.has('nao-sei')) {
    content.push({
      text: 'Orçamento preliminar, sujeito à confirmação das medidas no local.',
      bold: true,
    });
  }

  // O que não foi informado não vira linha "não informado" na frente do cliente.
  const prestador = caber(
    juntar([o.prestador.nome, o.prestador.documento, o.prestador.contato]),
  );
  const local = o.regiao ? `${o.regiao.cidade}/${o.regiao.uf}` : '';
  const cliente = [
    caber(juntar([o.cliente.nome, o.cliente.contato])),
    caber(juntar([o.cliente.enderecoObra, local], ' - ')),
  ].filter(Boolean);

  content.push(
    ...(prestador ? [secao('Prestador'), prestador] : []),
    ...(cliente.length > 0 ? [secao('Cliente'), ...cliente] : []),
    secao('Ambientes e serviços'),
    ...ambientes(o, r, detalhado),
    ...tambemIncluido(o, !detalhado),
  );
  const exclusoes = exclusoesPorUmidade(o);
  if (exclusoes.length > 0) content.push(...exclusoes);
  else if (vistas.has('umidade')) {
    content.push(
      'O conserto da umidade não está incluído e precisa ser feito antes da pintura.',
    );
  }
  content.push(
    ...materiaisEResponsabilidades(o, r),
    ...(detalhado ? custosDetalhados(o, r) : [valorDaProposta(r)]),
    secao('Condições'),
    ...(visitas > 0
      ? [`Prazo estimado: ${String(visitas)} ${visitas === 1 ? 'dia' : 'dias'} de obra`]
      : []),
    `Condições de pagamento: ${caber(o.condicoesPagamento.trim()) || 'a combinar'}`,
    `Início previsto: ${data(o.inicioPrevisto.trim()) || 'a combinar'}`,
    // Com o prazo calculado, o término só aparece se a pessoa digitou.
    ...(visitas > 0 && !termino ? [] : [`Término previsto: ${data(termino) || 'a combinar'}`]),
    `Validade: ${numero.format(validade)} dias a contar do recebimento deste orçamento.`,
  );
  if (o.observacoes.trim() !== '') content.push(`Observações: ${caber(o.observacoes.trim())}`);
  // A assinatura nunca vai sozinha para outra página: leva junto a frase que fecha.
  content.push({
    unbreakable: true,
    stack: [
      'O que não está listado acima não está incluído e só será feito ou cobrado se as duas ' +
        'partes combinarem.',
      {
        margin: [0, 16, 0, 0],
        stack: [
          'Aprovo este orçamento:',
          { text: '______________________________', margin: [0, 14, 0, 0] },
          'Assinatura do cliente',
          { text: 'Data: ____/____/________', margin: [0, 8, 0, 0] },
        ],
      },
    ],
  });

  return pagina('Orçamento de pintura', content);
}

export function montarLista(o: Orcamento, r: Resultado, hoje: string): TDocumentDefinitions {
  const lista = listaDeCompras(o, r);
  const grupos = GRUPOS_DA_LISTA.flatMap(([chave, nome]): Content[] =>
    lista[chave].length === 0
      ? []
      : [secao(nome), { ul: lista[chave].map((i) => caber(`${i.nome}: ${i.quantidade}`)) }],
  );
  const areas = nomesDasAreasPersonalizadas(o);
  return pagina('Lista de compras', [
    { text: 'Lista de compras', style: 'titulo' },
    ...(areas.length ? [caber(enumerar(areas))] : []),
    { text: data(hoje), style: 'detalhe' },
    caber(
      juntar([
        o.prestador.nome && `Prestador: ${o.prestador.nome}`,
        o.cliente.nome && `Cliente: ${o.cliente.nome}`,
      ]),
    ),
    ...(grupos.length > 0 ? grupos : ['Não há materiais para comprar.']),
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
