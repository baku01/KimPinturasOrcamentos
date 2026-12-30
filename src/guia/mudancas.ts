// Mudanças pedidas por texto: a IA preenche, o app confere e calcula. Contrato em
// docs/conversa-ia.md, seção 3.
import { z } from 'zod';
import { aplicarRegiao } from '../padroes';
import type { Equipe, Orcamento, PerfilProfissional } from '../tipos';
import { CONDICOES_COM_PARTE, SEM_DIAGNOSTICO, TETO_GERAL, tetoDoComodo } from './diagnostico';
import {
  AZULEJO_ATE_O_TETO,
  PECAS_PADRAO,
  PE_DIREITO_M,
  POR_PORTE,
  REFERENCIAS,
  areaComMedidaAvancada,
  areaExterna,
  areasSomaveis,
  dimensoes,
  faltaAreaDoPiso,
} from './medidas';
import { comDiarias, diariasDaEquipe } from '../ajudantes';
import { equipeDoPerfil, montar } from './montar';
import {
  COMODOS,
  CONDICOES,
  EQUIPE_DITA,
  ESTADO_PERDIDO,
  GASTO_EM_ABERTO,
  LADO_MEDIDO,
  PULADA,
  TINTA_CLIENTE,
  TINTA_PROFISSIONAL,
  marcadasDoEstado,
  medidaDaAreaFoiDita,
  novasRespostas,
  perguntas,
  perguntarImovel,
  permiteApartamento,
  quemCompraTinta,
  responder,
  tamanhoEmTexto,
} from './perguntas';
import type {
  AreaExterna,
  Comodo,
  Cor,
  Diagnostico,
  Elemento,
  Imovel,
  Parte,
  Peca,
  RespostasGuia,
  Tamanho,
  Teto,
  TipoComodo,
} from './tipos';

// Sem `new Function`, que a CSP bloquearia.
z.config({ jitless: true });

// --- Formato ------------------------------------------------------------------------------

// Sem limites no JSON Schema (os provedores não aceitam): `refine` confere só na volta.
const numero = (min: number, max: number) => z.number().refine((n) => n >= min && n <= max);
const inteiro = (min: number, max: number) => numero(min, max).refine(Number.isInteger);
const texto = z.string().refine((s) => s.length <= 100);
const metros = numero(0.1, 200).nullable();
const area = numero(0.1, 10_000).nullable();
const reais = numero(0, 1_000_000).nullable();

const tipoDeComodo = z.enum([
  'quarto',
  'sala',
  'cozinha',
  'banheiro',
  'corredor',
  'garagem',
  'outro',
]);
const elemento = z.enum([
  'paredes-internas',
  'tetos',
  'paredes-externas',
  'fachada',
  'muro',
  'portas',
  'janelas',
  'grades',
  'portoes',
  'pisos',
  'outros',
]);
const areaDeFora = z.enum(['paredes-externas', 'fachada', 'muro', 'outros']);
const condicao = z.enum([
  'nova',
  'conservada',
  'pequenas',
  'muitas',
  'descascando',
  'buracos',
  'manchas',
  'mofo',
  'umidade',
  'po',
  'textura',
  'nao-sei',
]);
const nomeDoComodo = texto
  .nullable()
  .describe('Como a pessoa chamou ("quarto 2"); "todos" para todos do tipo; null se não disse.');
/** Qual cômodo; os dois null valem para todos. */
const qualComodo = { comodo: tipoDeComodo.nullable(), nome: nomeDoComodo };

export const mudanca = z.union([
  z.strictObject({
    tipo: z.literal('imovel'),
    imovel: z.enum(['casa', 'apartamento', 'comercio', 'outro']),
  }),
  z.strictObject({
    tipo: z.literal('elementos'),
    ...qualComodo,
    incluir: z.array(elemento),
    tirar: z.array(elemento),
  }).describe('Vale para todos. Se a pessoa restringiu a um cômodo, informe comodo e nome.'),
  z.strictObject({
    tipo: z.literal('comodo'),
    acao: z
      .enum(['incluir', 'mudar', 'tirar'])
      .describe('incluir: cômodo novo. mudar: um que já está na obra, até para dar a medida.'),
    comodo: tipoDeComodo,
    nome: nomeDoComodo.describe(
      'Como está na obra ("Quarto 2"); "todos" para todos do tipo; null em cômodo novo.',
    ),
    quantidade: inteiro(1, 1000)
      .nullable()
      .describe('Com incluir: quantos entram agora (null é 1). Com mudar: quantos são ao todo.'),
    comprimentoM: metros,
    larguraM: metros,
    alturaM: metros.describe('Pé-direito.'),
    paredesM2: area.describe('Só se a pessoa informou a área das paredes em m².'),
    tetoM2: area,
    pisoM2: area.describe('Área do chão a proteger, quando do cômodo só se sabe a área das paredes.'),
    porte: z.enum(['pequeno', 'medio', 'grande']).nullable().describe('Tamanho sem medidas.'),
    portas: inteiro(0, 20).nullable().describe('Vãos de porta do cômodo, para descontar.'),
    janelas: inteiro(0, 20).nullable(),
    azulejoAteM: numero(0, 99).nullable().describe('Altura do azulejo: 0 sem, 99 até o teto.'),
  }),
  z.strictObject({
    tipo: z.literal('estado'),
    onde: z.enum(['paredes', 'teto', 'fora']),
    ...qualComodo,
    nome: nomeDoComodo.describe('Nome do cômodo ou, de fora, o nome da área em obra ("Muro 2").'),
    area: areaDeFora.nullable().describe('Só com onde "fora".'),
    condicoes: z.array(condicao).describe('O que passa a estar marcado.'),
    tirar: z.array(condicao).describe('O que a pessoa disse que não tem.'),
    parte: z
      .enum(['pontos', '25', '50', '75', '100'])
      .nullable()
      .describe('Quanto está assim, em %; "pontos" é um canto ou alguns pontos.'),
    brilho: z.boolean().nullable(),
    liso: z.boolean().nullable(),
    horasBuracos: numero(0, 200).nullable().describe('Horas para fechar os buracos, se a pessoa disse.'),
  }),
  z.strictObject({
    tipo: z.literal('cor'),
    ...qualComodo,
    nome: nomeDoComodo.describe('Nome do cômodo ou, de fora, o nome da área em obra ("Muro 2").'),
    area: areaDeFora.nullable(),
    corNova: texto.nullable().describe('Nome da cor como a pessoa disse.'),
    transicao: z
      .enum(['parecida', 'escura-clara', 'clara-escura', 'viva'])
      .nullable()
      .describe('Como a cor muda; null se a pessoa não disse.'),
  }),
  z.strictObject({
    tipo: z.literal('area-externa'),
    acao: z.enum(['incluir', 'mudar', 'tirar']).describe(
      'incluir soma outra área, salvo se separada. mudar corrige a medida existente. tirar remove a área toda ou, com o nome, só a separada.',
    ),
    area: areaDeFora,
    larguraM: metros.describe('Largura ou comprimento.'),
    alturaM: metros,
    areaM2: area,
    nome: texto.nullable().describe(
      'Ao mudar a medida de um trecho, use o nome atual do alvo em obra, inclusive para muro e fachada (por exemplo, "Muro" ou "Muro 2"). Em "outros", nome é o nome curto na inclusão e identifica o alvo na retirada. Se não houver nome, envie null.',
    ),
    novoNome: texto.nullable().describe('Só para renomear "outros": preserve o nome atual em nome e informe aqui o novo.'),
    material: z.enum(['alvenaria', 'madeira', 'ferro']).nullable(),
    estadoPeca: z.enum(['nova', 'boa', 'ruim', 'ferrugem']).nullable(),
    acabamento: z.enum(['esmalte', 'verniz']).nullable(),
    separada: z.boolean().nullable().describe(
      'Com incluir: true se esta área tem estado ou cor diferente da outra do mesmo tipo. Ela não soma e ganha nome próprio.',
    ),
  }),
  z.strictObject({
    tipo: z.literal('peca'),
    acao: z.enum(['incluir', 'mudar', 'tirar']).describe(
      'incluir acrescenta um lote. mudar e tirar afetam um lote, identificado pelo material.',
    ),
    peca: z.enum(['portas', 'janelas', 'grades', 'portoes']).describe('Peças a pintar.'),
    quantidade: inteiro(1, 100).nullable().describe(
      'Quantidade do lote. Obrigatória para incluir, null se não mudou ou para tirar.',
    ),
    material: z.enum(['madeira', 'ferro']).nullable(),
    acabamento: z.enum(['esmalte', 'verniz']).nullable(),
    estado: z.enum(['nova', 'boa', 'ruim', 'ferrugem']).nullable(),
    forma: z.enum(['com-batente', 'sem-batente', 'veneziana', 'vazada', 'chapa']).nullable(),
    larguraM: metros,
    alturaM: metros,
  }),
  z.strictObject({
    tipo: z.literal('moveis'),
    moveis: z.enum(['vazio', 'poucos', 'muitos']),
    horas: numero(0, 200).nullable().describe('Horas para mover e cobrir, se a pessoa disse.'),
  }),
  z.strictObject({
    tipo: z.literal('piso'),
    areaM2: area.describe('Área de piso a pintar, quando não há cômodos.'),
    proteger: z.boolean().nullable().describe('Cobrir o piso dos cômodos.'),
  }),
  z.strictObject({
    tipo: z.literal('execucao'),
    execucao: z.enum(['normal', 'dificil', 'muito-dificil']),
  }),
  z.strictObject({
    tipo: z.literal('andaime'),
    precisa: z.boolean(),
    alturaM: metros,
    meses: inteiro(1, 24).nullable(),
  }),
  z.strictObject({
    tipo: z.literal('material'),
    quem: z.enum(['profissional', 'cliente']).describe('Quem compra o material.'),
    itens: z.enum(['tudo', 'tinta']).describe(
      'tinta inclui apenas tintas, vernizes e esmaltes. tudo inclui também os preparos e acessórios.',
    ),
  }),
  z.strictObject({
    tipo: z.literal('modalidade'),
    modalidade: z.enum(['empreita', 'diaria']).describe('Como cobra do cliente nesta obra.'),
  }),
  z.strictObject({
    tipo: z.literal('cidade'),
    cidade: texto,
    uf: z
      .string()
      .refine((s) => /^[A-Za-z]{2}$/.test(s))
      .describe('Sigla do estado.'),
  }),
  z.strictObject({
    tipo: z.literal('diarias-ajudantes'),
    valores: z.array(numero(0.01, 1_000_000)).refine(v => v.length > 0 && v.length <= 10),
  }),
  z.strictObject({
    tipo: z.literal('equipe'),
    diariaReais: reais.describe('Quanto o profissional quer ganhar por dia.'),
    ajudantes: inteiro(0, 20).nullable(),
    diariaAjudanteReais: reais,
    transporteReais: reais.describe('Transporte por dia, da equipe toda.'),
    alimentacaoReais: reais,
  }),
  z.strictObject({
    tipo: z.literal('valor-final'),
    reais: reais.describe('Valor fechado com o cliente; null volta ao calculado.'),
  }),
  z.strictObject({
    tipo: z.literal('demaos'),
    superficie: z.enum([
      'paredes',
      'teto',
      'fora',
      'portas',
      'janelas',
      'grades',
      'portoes',
      'piso',
    ]),
    ...qualComodo,
    demaos: inteiro(1, 6),
  }),
]);

export type Mudanca = z.infer<typeof mudanca>;

// --- O que a IA vê da obra ----------------------------------------------------------------

type EstadoParaIA = Omit<Diagnostico, 'corNova'> & { corNova: string | null };

/** As respostas do guia sem ids internos, perfil, cliente, cidade nem valores. */
export interface ObraParaIA {
  imovel: Imovel | null;
  elementos: Elemento[];
  comodos: {
    nome: string;
    comodo: Comodo['tipo'];
    tamanho: string | null; // em texto: '5 × 4 m, altura 2,6 m'
    portas: number;
    janelas: number;
    azulejoAteM: number | null;
    diferente: EstadoParaIA | null; // null: segue `paredes`
    teto: Teto | null;
    corNova: string | null;
  }[];
  paredes: EstadoParaIA | null;
  teto: Teto | null;
  externas: {
    area: RespostasGuia['externas'][number]['elemento'];
    nome: string;
    tamanho: string | null;
    estado: EstadoParaIA | null;
    separada?: true;
    material?: AreaExterna['material'];
    estadoPeca?: AreaExterna['estadoPeca'];
    acabamento?: AreaExterna['acabamento'];
  }[];
  pecas: Omit<Peca, 'id'>[];
  pisoM2: number | null;
  protegerPiso: boolean | null;
  moveis: RespostasGuia['moveis'];
  horasMoveis: number | null;
  execucao: RespostasGuia['execucao'];
  andaime: RespostasGuia['andaime'];
  modalidade: 'empreita' | 'diaria' | null;
  materiais: RespostasGuia['materiais'];
  tintasDoCliente: boolean;
}

export function obraParaIA(r: RespostasGuia): ObraParaIA {
  const tetoSeparado = r.elementos.includes('tetos') && r.elementos.includes('paredes-internas');
  const estado = (d: Diagnostico | null | undefined): EstadoParaIA | null =>
    d
      ? {
          condicoes: d.condicoes,
          brilho: d.brilho,
          liso: d.liso,
          cor: d.cor,
          corNova: d.corNova ?? null,
        }
      : null;
  return {
    imovel: perguntarImovel(r) ? r.imovel : null,
    elementos: r.elementos,
    comodos: r.comodos.map((c) => ({
      nome: c.nome,
      comodo: c.tipo,
      tamanho: tamanhoEmTexto(c.tamanho) || null,
      portas: c.portas.quantidade,
      janelas: c.janelas.quantidade,
      azulejoAteM: c.azulejoAteM,
      diferente: estado(c.diagnostico),
      teto: tetoSeparado ? c.teto ?? null : null,
      corNova: c.corNova ?? null,
    })),
    paredes: estado(r.paredes),
    teto: tetoSeparado ? r.teto : null,
    externas: r.externas.map((a) => ({
      area: a.elemento,
      nome: a.nome,
      tamanho: medidaDeFora(a),
      estado: estado(a.diagnostico),
      ...(a.separada ? { separada: a.separada } : {}),
      ...(a.elemento === 'outros' ? {
        material: a.material,
        estadoPeca: a.estadoPeca,
        acabamento: a.acabamento,
      } : {}),
    })),
    pecas: r.pecas.map((p) => ({
      elemento: p.elemento,
      quantidade: p.quantidade,
      larguraM: p.larguraM,
      alturaM: p.alturaM,
      material: p.material,
      forma: p.forma,
      estado: p.estado,
      acabamento: p.acabamento,
    })),
    pisoM2: r.pisoM2,
    protegerPiso: r.protegerPiso,
    moveis: r.moveis,
    horasMoveis: r.horasMoveis,
    execucao: r.execucao,
    andaime: r.andaime,
    modalidade: r.modalidade ?? null,
    materiais: r.materiais,
    tintasDoCliente: quemCompraTinta(r) === 'cliente',
  };
}

/**
 * Sem o esquema imposto, a IA omite o que não foi dito: aqui a chave ausente vira null ou lista
 * vazia e a desconhecida sai. Nenhum valor presente é corrigido.
 */
function preencher(item: unknown): unknown {
  if (typeof item !== 'object' || item === null) return item;
  const recebido = item as Record<string, unknown>;
  const variante = mudanca.options.find((v) => v.shape.tipo.safeParse(recebido.tipo).success);
  if (!variante) return item;
  const formatos = Object.entries(variante.shape as Record<string, z.ZodType>);
  return Object.fromEntries(
    formatos.flatMap(([chave, formato]): [string, unknown][] => {
      if (Object.hasOwn(recebido, chave)) return [[chave, recebido[chave]]];
      if (formato.safeParse(null).success) return [[chave, null]];
      return formato.safeParse([]).success ? [[chave, []]] : [];
    }),
  );
}

/** Item fora do formato cai sozinho; quem chama conta `ignoradas` entre as recusadas. */
export function lerMudancas(itens: unknown[]): { mudancas: Mudanca[]; ignoradas: number } {
  const mudancas = itens.flatMap((item) => {
    const lida = mudanca.safeParse(preencher(item));
    return lida.success ? [lida.data] : [];
  });
  return { mudancas, ignoradas: itens.length - mudancas.length };
}

// --- Palavras -----------------------------------------------------------------------------

const decimal = (x: number): string => x.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const duasCasas = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
const emReais = (centavos: number): string =>
  `R$ ${(centavos / 100).toLocaleString('pt-BR', duasCasas)}`;
const maiuscula = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const listaOu = (nomes: string[]): string =>
  nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} ou ${nomes.at(-1) ?? ''}` : nomes.join('');

const ELEMENTO: Record<Elemento, string> = {
  'paredes-internas': 'paredes de dentro',
  tetos: 'tetos',
  'paredes-externas': 'paredes de fora',
  fachada: 'fachada',
  muro: 'muro',
  portas: 'portas',
  janelas: 'janelas',
  grades: 'grades',
  portoes: 'portões',
  pisos: 'pisos',
  outros: 'outra área',
};

const rotuloDoComodo = (tipo: TipoComodo): string =>
  (COMODOS.find((o) => o.valor === tipo)?.rotulo ?? 'Cômodo').toLowerCase();

function medidaDeFora(a: AreaExterna): string | null {
  if (a.areaM2 !== null) return `${decimal(a.areaM2)} m²`;
  if (a.larguraM === null || a.alturaM === null) return null;
  return `${decimal(a.larguraM)} × ${decimal(a.alturaM)} m`;
}

function medidaDoComodo(c: Comodo): string {
  const t = c.tamanho;
  if (t?.modo === 'medidas') {
    const lados = [t.comprimentoM, t.larguraM].map((x) => (x === null ? '?' : decimal(x)));
    const altura =
      t.alturaM !== null && t.alturaM !== PE_DIREITO_M ? `, altura ${decimal(t.alturaM)} m` : '';
    return `${lados.join(' × ')} m${altura}`;
  }
  const d = t?.modo === 'olho' ? dimensoes(c) : null;
  const nome = tamanhoEmTexto(t);
  return d && t?.modo === 'olho' && !t.ajuste
    ? `${nome} (${decimal(d.comprimentoM)} × ${decimal(d.larguraM)} m)`
    : nome;
}

const EXTENSAO: Record<Parte, string> = {
  pontos: ' em alguns pontos',
  25: ' em um quarto da área',
  50: ' em metade da área',
  75: ' em três quartos da área',
  100: '',
};

function estadoEmTexto(d: Diagnostico | null | undefined): string {
  const marcas = (d?.condicoes ?? []).map((x) => {
    const nome = CONDICOES.find((o) => o.valor === x.condicao)?.rotulo.toLowerCase() ?? x.condicao;
    if (x.condicao === 'umidade') return `${nome} (sem o conserto não entra pintura)`;
    if (!CONDICOES_COM_PARTE.includes(x.condicao) || x.parte === 100) return nome;
    return nome + EXTENSAO[x.parte];
  });
  if (d?.brilho) marcas.push('com brilho');
  if (d?.liso) marcas.push('quero bem lisa');
  return marcas.join(', ') || 'sem problemas marcados';
}

// --- Qual cômodo --------------------------------------------------------------------------

const simples = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(a|o|as|os|um|uma|da|do|na|no) /, '');

const PLURAL: Record<TipoComodo, string> = {
  quarto: 'quartos',
  sala: 'salas',
  cozinha: 'cozinhas',
  banheiro: 'banheiros',
  corredor: 'corredores',
  garagem: 'garagens',
  outro: 'outros comodos',
};

const numeroNoNome = (nome: string | null): number | null => {
  const achado = /\d+/.exec(nome ?? '');
  return achado ? Number(achado[0]) : null;
};

/** `pergunta`: não dá para saber qual, e o app não chuta. Lista vazia: não existe ainda. */
type Achado = { comodos: Comodo[] } | { pergunta: string };

function acharComodos(r: RespostasGuia, tipo: TipoComodo | null, nome: string | null): Achado {
  const n = simples(nome ?? '');
  const exatos = r.comodos.filter((c) => simples(c.nome) === n);
  if (exatos.length === 1) return { comodos: exatos };
  const doTipo =
    tipo ??
    COMODOS.find((o) => n.split(' ').some((p) => p === o.valor || p === PLURAL[o.valor]))?.valor;
  if (!doTipo) {
    if (n === '' || n === 'todos' || r.comodos.length === 0) return { comodos: r.comodos };
    const nomes = listaOu(r.comodos.map((c) => c.nome));
    return { pergunta: `Não achei "${nome ?? ''}". Qual cômodo: ${nomes}?` };
  }
  const lista = r.comodos.filter((c) => c.tipo === doTipo);
  if (n === 'todos' || n === PLURAL[doTipo]) return { comodos: lista };
  const numero = numeroNoNome(n);
  if (numero !== null) {
    return { comodos: lista.filter((c) => c.id === `${doTipo}-${String(numero)}`) };
  }
  if (lista.length <= 1) return { comodos: lista };
  const nomes = listaOu(lista.map((c) => c.nome));
  return { pergunta: `Qual ${rotuloDoComodo(doTipo)}: ${nomes}?` };
}

// --- Aplicação ----------------------------------------------------------------------------

/** A tela oferece a edição avançada junto deste aviso. */
export const PARTES_POR_COMODO =
  'O guia usa a mesma escolha de paredes e tetos para todos os cômodos. ' +
  'Para pintar partes diferentes, use a edição avançada: inclua cada cômodo e só os serviços dele.';

type De<T extends Mudanca['tipo']> = Extract<Mudanca, { tipo: T }>;

interface Passo {
  o: Orcamento;
  r: RespostasGuia;
  feitas: string[];
  recusadas: string[];
  supostas: string[];
  saidas: number; // quantos cômodos e lotes já saíram nesta mensagem
  nomesAnterioresDasAreas: Map<string, Set<string>>;
}

const semOrdem = (r: RespostasGuia): string =>
  JSON.stringify({ ...r, respondidas: [], jeitoDeMedir: null });

/** Só grava o que muda: repetir uma resposta igual não reordena `respondidas`. */
function gravar(p: Passo, id: string, valor: unknown): void {
  const novo = responder(p.r, id, valor);
  if (semOrdem(novo) !== semOrdem(p.r) || !p.r.respondidas.includes(id)) p.r = novo;
}

const contar = (comodos: readonly Comodo[]): Partial<Record<TipoComodo, number>> => {
  const total: Partial<Record<TipoComodo, number>> = {};
  for (const c of comodos) total[c.tipo] = (total[c.tipo] ?? 0) + 1;
  return total;
};

/** Põe um elemento no que vai ser pintado. */
function garantir(p: Passo, elemento: Elemento): void {
  if (!p.r.elementos.includes(elemento)) gravar(p, 'elementos', [...p.r.elementos, elemento]);
}

function mudarElementos(p: Passo, m: De<'elementos'>): void {
  const antes = p.r.elementos;
  const pedidos = [...new Set([...antes, ...m.incluir])].filter((e) => !m.tirar.includes(e));
  gravar(p, 'elementos', pedidos);
  for (const e of m.incluir) {
    if (p.r.elementos.includes(e)) p.feitas.push(`Vai pintar: ${ELEMENTO[e]}`);
  }
  for (const e of m.tirar) p.feitas.push(`Sem ${ELEMENTO[e]}`);
}

// Serviços, chaves e ajustes acompanham o cômodo ou lote que muda de número.
function renomear(p: Passo, ids: ReadonlyMap<string, string>): void {
  const trocar = (chave: string): string =>
    chave.replace(
      /(^|:)([a-z]+-\d+)(?=:|$)/g,
      (tudo, antes: string, id: string) => (ids.has(id) ? `${antes}${ids.get(id) ?? id}` : tudo),
    );
  const nasRespostas = (r: RespostasGuia): RespostasGuia => ({
    ...r,
    comodos: r.comodos.map((c) => ({ ...c, id: trocar(c.id) })),
    pecas: r.pecas.map((x) => ({ ...x, id: trocar(x.id) })),
    ...(r.consertos ? { consertos: r.consertos.map(trocar) } : {}),
    respondidas: r.respondidas.map(trocar),
    descartados: r.descartados.map(trocar),
  });
  p.r = nasRespostas(p.r);
  p.o = {
    ...p.o,
    ambientes: p.o.ambientes.map((a) => ({
      ...a,
      id: trocar(a.id),
      vaos: a.vaos.map((v) => ({ ...v, id: trocar(v.id) })),
    })),
    servicos: p.o.servicos.map((s) => ({
      ...s,
      ambienteId: trocar(s.ambienteId),
      ...(s.guia === undefined ? {} : { guia: trocar(s.guia) }),
    })),
    ...(p.o.guia ? { guia: nasRespostas(p.o.guia) } : {}),
  };
}

function tirarComodos(p: Passo, saem: ReadonlySet<string>): Map<string, string> {
  const ficam = p.r.comodos.filter((c) => !saem.has(c.id));
  // Quem sai ganha um id que nenhum cômodo usa: `montar` apaga, sem perder preço de insumo.
  const ids = new Map(
    [...saem].map((id) => [id, `${id.replace('-', '~')}~${String((p.saidas += 1))}`]),
  );
  const posicao: Partial<Record<TipoComodo, number>> = {};
  for (const c of ficam) {
    const i = (posicao[c.tipo] ?? 0) + 1;
    posicao[c.tipo] = i;
    ids.set(c.id, `${c.tipo}-${String(i)}`);
  }
  p.r = {
    ...p.r,
    comodos: ficam,
    respondidas: p.r.respondidas.filter((x) => !saem.has(x.split(':')[1] ?? '')),
  };
  renomear(p, ids);
  p.r = responder(p.r, 'comodos', contar(p.r.comodos));
  return ids;
}

/** O nome que mudou de "Quarto" para "Quarto 1" não conta como resposta nova de tamanho. */
function acertarNomes(p: Passo): void {
  const nomes = new Map(p.r.comodos.map((c) => [c.id, c.nome]));
  const guia = p.o.guia;
  if (!guia) return;
  const mudaram = new Map(
    guia.comodos.flatMap((c): [string, string][] => {
      const nome = nomes.get(c.id);
      return nome !== undefined && nome !== c.nome ? [[c.id, nome]] : [];
    }),
  );
  p.o = {
    ...p.o,
    ambientes: p.o.ambientes.map((a) => ({ ...a, nome: mudaram.get(a.id) ?? a.nome })),
    guia: {
      ...guia,
      comodos: guia.comodos.map((c) => ({ ...c, nome: mudaram.get(c.id) ?? c.nome })),
    },
  };
}

const PORTE = { pequeno: 0, medio: 1, grande: 2 } as const;

/** O tamanho que a mudança deixa no cômodo; null = não mexe no que há. */
function tamanhoPedido(p: Passo, c: Comodo, m: De<'comodo'>): Tamanho | null {
  const t = c.tamanho;
  // "Anotei" inclui também os lados não citados. Vale o ajuste manual até a primeira correção.
  const medidas =
    m.acao === 'mudar' && p.o.guia?.comodos.find((x) => x.id === c.id)?.tamanho === t
      ? p.o.ambientes.find((a) => a.id === c.id)?.medidas
      : undefined;
  if (m.paredesM2 !== null || m.tetoM2 !== null) {
    const atual = medidas?.tipo === 'direto' ? medidas : t?.modo === 'direto' ? t : null;
    return {
      modo: 'direto',
      paredesM2: m.paredesM2 ?? atual?.paredesM2 ?? null,
      tetoM2: m.tetoM2 ?? atual?.tetoM2 ?? null,
    };
  }
  const porte = m.porte === null ? 1 : PORTE[m.porte];
  const doPorte = POR_PORTE[c.tipo][porte];
  const suporTamanho = (): void => {
    const nome = REFERENCIAS.find((x) => x.id === doPorte)?.nome ?? '';
    p.supostas.push(`${c.nome}: tamanho no olho (${nome.toLowerCase()})`);
  };

  if (m.comprimentoM === null && m.larguraM === null && m.alturaM === null) {
    if (m.porte === null && t) return null;
    suporTamanho();
    return { modo: 'olho', referencia: doPorte };
  }
  const d = dimensoes(c);
  if (d && medidas?.tipo === 'comodo') {
    d.comprimentoM = medidas.comprimentoM;
    d.larguraM = medidas.larguraM;
    if (!c.azulejoAteM) d.alturaM = medidas.peDireitoM;
  }
  const conhecido = (x: number | undefined): number | null =>
    x !== undefined && Number.isFinite(x) ? x : null;
  const alturaM = m.alturaM ?? conhecido(d?.alturaM) ?? PE_DIREITO_M;
  // Ninguém mediu: nem agora, nem antes, nem na edição avançada.
  const daAntes = t?.modo === 'medidas' ? t : t?.modo === 'olho' ? t.ajuste : undefined;
  const suposta = m.alturaM === null &&
    (!daAntes || daAntes.alturaM === null || !!daAntes.alturaSuposta) && alturaM === PE_DIREITO_M;
  const comAltura = { alturaM, ...(suposta ? { alturaSuposta: true as const } : {}) };
  if (m.alturaM === null && conhecido(d?.alturaM) === null) {
    p.supostas.push(`${c.nome}: pé-direito de ${decimal(PE_DIREITO_M)} m`);
  }
  // Só o pé-direito: os lados continuam como estavam (ou no olho).
  if (m.comprimentoM === null && m.larguraM === null && t?.modo !== 'medidas') {
    if (t?.modo === 'direto') return null;
    if (!t) suporTamanho();
    const referencia = t?.referencia ?? doPorte;
    const base = dimensoes({ ...c, tamanho: { modo: 'olho', referencia } });
    const lados = d ?? base;
    return lados
      ? {
          modo: 'olho',
          referencia,
          ajuste: { comprimentoM: lados.comprimentoM, larguraM: lados.larguraM, ...comAltura },
        }
      : null;
  }
  if ((!t || t.modo === 'olho') && (m.comprimentoM === null || m.larguraM === null)) {
    const referencia = t?.referencia ?? doPorte;
    const base = d ?? dimensoes({ ...c, tamanho: { modo: 'olho', referencia } });
    const falta = m.comprimentoM === null ? 'comprimentoM' : 'larguraM';
    if (base && !p.r.respondidas.includes(`${LADO_MEDIDO}${c.id}:${falta}`)) {
      const lado = falta === 'comprimentoM' ? 'comprimento' : 'largura';
      p.supostas.push(`${lado} de ${decimal(base[falta])} m (${c.nome})`);
      return {
        modo: 'olho',
        referencia,
        ajuste: {
          comprimentoM: m.comprimentoM ?? base.comprimentoM,
          larguraM: m.larguraM ?? base.larguraM,
          ...comAltura,
        },
      };
    }
  }
  return {
    modo: 'medidas',
    comprimentoM: m.comprimentoM ?? conhecido(d?.comprimentoM),
    larguraM: m.larguraM ?? conhecido(d?.larguraM),
    ...comAltura,
  };
}

function medirComodo(p: Passo, id: string, m: De<'comodo'>): void {
  const lido = (): Comodo | undefined => p.r.comodos.find((x) => x.id === id);
  let c = lido();
  if (!c) return;
  const tamanho = tamanhoPedido(p, c, m);
  const lado = m.comprimentoM !== null ? 'comprimentoM' : m.larguraM !== null ? 'larguraM' : null;
  const prefixo = `${LADO_MEDIDO}${id}:`;
  const medido = p.r.respondidas.find((x) => x.startsWith(prefixo));
  if (tamanho) {
    const campos = ['comprimentoM', 'larguraM', 'alturaM', 'paredesM2', 'tetoM2'] as const;
    const ditos = campos.filter((campo) => m[campo] !== null);
    const eraAssim = p.r.respondidas.filter(
      (x) => x === `tamanho:${id}` || x === `${PULADA}tamanho:${id}`,
    );
    p.r = responder(p.r, `tamanho:${id}`, tamanho, ditos);
    // A referência média já permite calcular, mas a pessoa ainda não disse o tamanho,
    // nem quando disse só o pé-direito.
    if (m.porte === null && ditos.every((campo) => campo === 'alturaM')) {
      const resto = p.r.respondidas.filter((x) => x !== `tamanho:${id}`);
      p.r = { ...p.r, respondidas: [...resto, ...eraAssim] };
    }
    const marca = lado ? prefixo + lado : m.porte === null ? medido : undefined;
    if (tamanho.modo === 'olho' && marca) {
      p.r = { ...p.r, respondidas: [...p.r.respondidas, marca] };
    }
  }
  const paredes =
    p.r.elementos.includes('paredes-internas') && lido()?.tamanho?.modo !== 'direto';
  const comVaos = m.portas !== null || m.janelas !== null;
  if (comVaos && paredes) {
    gravar(p, `vaos:${id}`, {
      portas: { ...c.portas, quantidade: m.portas ?? c.portas.quantidade },
      janelas: { ...c.janelas, quantidade: m.janelas ?? c.janelas.quantidade },
    });
  } else if (comVaos) {
    p.recusadas.push(`${c.nome}: portas e janelas só descontam de paredes medidas em metros.`);
  }
  const molhado = c.tipo === 'cozinha' || c.tipo === 'banheiro';
  const comAzulejo = m.azulejoAteM !== null && molhado && paredes;
  if (comAzulejo) gravar(p, `azulejo:${id}`, m.azulejoAteM);
  else if (m.azulejoAteM !== null) {
    p.recusadas.push(`${c.nome}: azulejo só é descontado em cozinha e banheiro com paredes.`);
  }

  c = lido();
  if (!c) return;
  if (tamanho) p.feitas.push(`${c.nome}: ${medidaDoComodo(c)}`);
  if (comVaos && paredes) {
    const portas = String(c.portas.quantidade);
    p.feitas.push(`${c.nome}: portas ${portas}, janelas ${String(c.janelas.quantidade)}`);
  }
  if (comAzulejo) {
    const altura = c.azulejoAteM;
    const texto =
      altura === null
        ? 'sem azulejo'
        : altura >= AZULEJO_ATE_O_TETO
          ? 'azulejo até o teto'
          : `azulejo até ${decimal(altura)} m`;
    p.feitas.push(`${c.nome}: ${texto}`);
  }
}

const MAX_DO_TIPO = 20;

const doTipo = (p: Passo, tipo: TipoComodo): Comodo[] =>
  p.r.comodos.filter((c) => c.tipo === tipo);

/** Leva o tipo até `total` cômodos. Falso: passa do limite, e nada é anotado. */
function completar(p: Passo, tipo: TipoComodo, total: number): boolean {
  if (total > MAX_DO_TIPO) {
    const rotulo = rotuloDoComodo(tipo);
    const limite = String(MAX_DO_TIPO);
    p.recusadas.push(`O app vai até ${limite} de cada tipo (${rotulo}): não anotei.`);
    return false;
  }
  if (!p.r.elementos.some((e) => e === 'paredes-internas' || e === 'tetos')) {
    const dito = p.r.respondidas.includes('elementos');
    garantir(p, 'paredes-internas');
    // Paredes presumidas não respondem "O que vai pintar?".
    if (!dito) {
      p.r = { ...p.r, respondidas: p.r.respondidas.filter((x) => x !== 'elementos') };
    }
  }
  if (total > doTipo(p, tipo).length) {
    gravar(p, 'comodos', { ...contar(p.r.comodos), [tipo]: total });
    acertarNomes(p);
  }
  return true;
}

/** "Quarto 2" já existe: completa o que falta, mas não troca uma medida sem perguntar. */
function incluirNoExistente(p: Passo, c: Comodo, m: De<'comodo'>): void {
  const t = c.tamanho;
  const completo =
    t !== null && !(t.modo === 'medidas' && (t.comprimentoM === null || t.larguraM === null));
  const pedido = completo ? tamanhoPedido({ ...p, supostas: [] }, c, m) : null;
  if (!pedido || JSON.stringify(pedido) === JSON.stringify(t)) {
    medirComodo(p, c.id, m);
    return;
  }
  const d = dimensoes(c);
  const medida =
    d && Number.isFinite(d.comprimentoM) && Number.isFinite(d.larguraM)
      ? `${decimal(d.comprimentoM)} × ${decimal(d.larguraM)} m`
      : medidaDoComodo(c);
  const feminino = c.tipo === 'sala' || c.tipo === 'cozinha' || c.tipo === 'garagem';
  const outro =
    c.tipo === 'outro'
      ? 'outro cômodo'
      : `${feminino ? 'outra' : 'outro'} ${rotuloDoComodo(c.tipo)}`;
  p.recusadas.push(`Já existe ${c.nome} (${medida}). É ${outro} ou mudou a medida?`);
}

/** Sem número no nome, sempre entra um cômodo novo: o que já existe não é tocado. */
function incluirComodo(p: Passo, m: De<'comodo'>): void {
  const tipo = m.comodo;
  const numero = numeroNoNome(m.nome) || null;
  const antes = doTipo(p, tipo).length;
  const id = numero === null ? null : `${tipo}-${String(numero)}`;
  const existente = p.r.comodos.find((c) => c.id === id);
  if (existente) {
    incluirNoExistente(p, existente, m);
    return;
  }
  if (!completar(p, tipo, numero ?? antes + (m.quantidade ?? 1))) return;
  const novos = doTipo(p, tipo).filter((c, i) => (id === null ? i >= antes : c.id === id));
  for (const c of novos) medirComodo(p, c.id, m);
}

/** Muda o que está na obra; o que não existe ainda entra. `quantidade` é o total do tipo. */
function mudarComodo(p: Passo, m: De<'comodo'>): void {
  const tipo = m.comodo;
  const numero = numeroNoNome(m.nome) || null;
  let alvos: string[];
  if (m.quantidade !== null && numero === null) {
    const sobram = doTipo(p, tipo).slice(m.quantidade);
    if (sobram.length > 0) {
      tirarComodos(p, new Set(sobram.map((c) => c.id)));
      acertarNomes(p);
      for (const c of sobram) p.feitas.push(`${c.nome} saiu`);
    }
    if (!completar(p, tipo, m.quantidade)) return;
    alvos = doTipo(p, tipo).map((c) => c.id);
  } else {
    const achado = acharComodos(p.r, tipo, m.nome);
    if ('pergunta' in achado) {
      p.recusadas.push(achado.pergunta);
      return;
    }
    if (achado.comodos.length === 0) {
      const novo = numero ?? doTipo(p, tipo).length + 1;
      if (!completar(p, tipo, novo)) return;
      alvos = [`${tipo}-${String(novo)}`];
    } else {
      alvos = achado.comodos.map((c) => c.id);
    }
  }
  for (const id of alvos) medirComodo(p, id, m);
}

/** Todos de uma vez: cada nome vale como era antes de qualquer um sair. */
function tirarPedidos(p: Passo, pedidos: De<'comodo'>[]): Map<string, string> {
  const saem = new Map<string, string>();
  for (const m of pedidos) {
    const achado = acharComodos(p.r, m.comodo, m.nome);
    if ('pergunta' in achado) p.recusadas.push(achado.pergunta);
    else if (achado.comodos.length === 0) {
      p.recusadas.push(`Não há ${rotuloDoComodo(m.comodo)} no orçamento.`);
    } else for (const c of achado.comodos) saem.set(c.id, c.nome);
  }
  if (saem.size === 0) return new Map();
  const ids = tirarComodos(p, new Set(saem.keys()));
  acertarNomes(p);
  for (const nome of saem.values()) p.feitas.push(`${nome} saiu`);
  return ids;
}

const normalizarNomeDaArea = (nome: string): string =>
  nome.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, '');

const outrasAreas = (r: RespostasGuia): AreaExterna[] =>
  r.externas.filter((a) => a.elemento === 'outros');

const areaVazia = (a: AreaExterna): boolean =>
  a.material === null && !a.nome.trim() &&
  a.areaM2 === null && a.larguraM === null && a.alturaM === null;

function lembrarNomeDaArea(p: Passo, a: AreaExterna): void {
  const nome = normalizarNomeDaArea(a.nome);
  if (!nome) return;
  const ids = p.nomesAnterioresDasAreas.get(nome) ?? new Set();
  ids.add(a.id);
  p.nomesAnterioresDasAreas.set(nome, ids);
}

function acharOutraArea(p: Passo, nome: string | null): AreaExterna | undefined {
  const areas = outrasAreas(p.r);
  if (!areas.length) {
    p.recusadas.push('Não há outra coisa no orçamento.');
    return;
  }
  const dito = normalizarNomeDaArea(nome ?? '');
  const ids = new Set(p.nomesAnterioresDasAreas.get(dito));
  // Uma inclusão ou retirada nesta fala não muda o que “a área” podia significar.
  const anteriores = !dito && p.o.guia ? outrasAreas(p.o.guia) : [];
  for (const a of anteriores.length ? anteriores : areas) {
    if (!dito || normalizarNomeDaArea(a.nome) === dito) ids.add(a.id);
  }
  const alvo = areas.find((a) => ids.has(a.id));
  if (alvo && ids.size === 1) return alvo;
  if (dito && ids.size > 1) {
    p.recusadas.push('Mais de uma área tem esse nome. Dê nomes diferentes em “Por botões”.');
    return;
  }
  const opcoes = listaOu(areas.map((a) => a.nome || 'a área ainda sem nome'));
  const naoAchou = dito && !alvo ? `Não encontrei “${nome?.trim()}”. ` : '';
  p.recusadas.push(`${naoAchou}Qual área você quer alterar: ${opcoes}?`);
}

function mudarOutraArea(p: Passo, m: De<'area-externa'>): void {
  if (m.acao === 'incluir') {
    const jaTinha = outrasAreas(p.r).length > 0;
    garantir(p, 'outros');
    const areas = outrasAreas(p.r);
    const vazia = areas.find(areaVazia);
    const anterior = p.o.guia?.externas.find((a) => a.id === vazia?.id);
    if (vazia && (!anterior || areaVazia(anterior))) {
      ajustarArea(p, m, vazia, m.nome?.trim());
    } else {
      const a: AreaExterna = {
        id: `outros-${crypto.randomUUID()}`, elemento: 'outros', nome: '', material: null,
        larguraM: null, alturaM: null, areaM2: null, diagnostico: null,
      };
      const externas = jaTinha ? p.r.externas : p.r.externas.filter((x) => x !== vazia);
      p.r = { ...p.r, externas: [...externas, a] };
      ajustarArea(p, m, a, m.nome?.trim());
    }
    return;
  }
  const alvo = acharOutraArea(p, m.nome);
  if (!alvo) return;
  lembrarNomeDaArea(p, alvo);
  if (m.acao === 'mudar') {
    ajustarArea(p, m, alvo, m.novoNome?.trim());
  } else {
    const externas = p.r.externas.filter((a) => a.id !== alvo.id);
    p.r = { ...p.r, externas };
    const sobrouOutra = externas.some((a) => a.elemento === 'outros');
    gravar(p, 'elementos', sobrouOutra ? p.r.elementos : p.r.elementos.filter((e) => e !== 'outros'));
    p.feitas.push(`Sem ${alvo.nome || 'outra coisa'}`);
  }
}

function medidaVigente(p: Passo, a: AreaExterna): AreaExterna {
  return medidaDaAreaFoiDita(p.r.respondidas, a.id) ? a : areaComMedidaAvancada(p.o, a);
}

const todasDe = (r: RespostasGuia, elemento: AreaExterna['elemento']): AreaExterna[] =>
  r.externas.filter((a) => a.elemento === elemento);

const nomesDasAreas = (areas: AreaExterna[]): string => listaOu(areas.map((a) => a.nome));

/** Pelo nome mostrado; "Muro 1" é o próprio "Muro". */
function areaPeloNome(areas: AreaExterna[], nome: string | null): AreaExterna | undefined {
  const dito = normalizarNomeDaArea(nome ?? '');
  if (!dito) return;
  return areas.find((a) => normalizarNomeDaArea(a.nome) === dito) ??
    areas.find((a) => `${normalizarNomeDaArea(a.nome)}1` === dito);
}

/** Com estado ou cor próprios, a área não soma com a outra do mesmo tipo. */
function incluirSeparada(p: Passo, m: De<'area-externa'>): void {
  const areas = todasDe(p.r, m.area);
  const [primeira] = areas;
  if (!primeira) return;
  const livre = (n: number): boolean =>
    !p.r.externas.some((a) => a.id === `${m.area}-${String(n)}` ||
      normalizarNomeDaArea(a.nome) === normalizarNomeDaArea(`${primeira.nome} ${String(n)}`));
  let n = 2;
  while (!livre(n)) n += 1;
  const dito = m.nome?.trim();
  const nome = dito && !areaPeloNome(areas, dito) && numeroNoNome(dito) === null
    ? maiuscula(dito)
    : `${primeira.nome.replace(/ \d+$/, '')} ${String(n)}`;
  const nova: AreaExterna = {
    id: `${m.area}-${String(n)}`, elemento: m.area, nome, separada: true,
    larguraM: null, alturaM: null, areaM2: null, diagnostico: null,
  };
  p.r = { ...p.r, externas: [...p.r.externas, nova] };
  ajustarArea(p, m, nova);
}

/** Sai só esta. Se era a primeira, a que fica volta a receber as somas. */
function tirarArea(p: Passo, alvo: AreaExterna): void {
  const externas = p.r.externas.filter((a) => a !== alvo);
  const semDono = areasSomaveis(externas, alvo.elemento).length === 0;
  const herdeira = semDono ? externas.find((a) => a.elemento === alvo.elemento) : undefined;
  const dela = (chave: string): boolean => chave.split(':').includes(alvo.id);
  p.r = {
    ...p.r,
    externas: externas.map((a) => {
      if (a !== herdeira) return a;
      const comum = { ...a };
      delete comum.separada;
      return comum;
    }),
    respondidas: p.r.respondidas.filter((x) => !dela(x)),
    descartados: p.r.descartados.filter((x) => !dela(x)),
  };
  p.feitas.push(`Sem ${alvo.nome}`);
}

function mudarAreaExterna(
  p: Passo,
  m: De<'area-externa'>,
  existe: boolean,
  separada: boolean,
): void {
  const areas = todasDe(p.r, m.area);
  const comSeparada = areas.some((a) => a.separada);
  if (m.acao === 'incluir' && existe && separada) {
    incluirSeparada(p, m);
    return;
  }
  if (m.acao !== 'incluir' && comSeparada) {
    const semMedida = areas.filter((a) => !(areaExterna(medidaVigente(p, a)) > 0));
    const alvo = m.nome?.trim()
      ? areaPeloNome(areas, m.nome)
      : m.acao === 'mudar' && semMedida.length === 1 ? semMedida[0] : undefined;
    if (alvo && m.acao === 'tirar') {
      tirarArea(p, alvo);
      return;
    }
    if (alvo?.separada) {
      ajustarArea(p, m, alvo);
      return;
    }
    // Sem nome, tirar vale para todas; medir precisa saber qual.
    if (!alvo && (m.acao === 'mudar' || m.nome?.trim())) {
      p.recusadas.push(`Qual área você quer ${m.acao}: ${nomesDasAreas(areas)}?`);
      return;
    }
  }
  if (m.acao === 'tirar') {
    if (!p.r.elementos.includes(m.area)) {
      p.recusadas.push(`Não há ${ELEMENTO[m.area]} no orçamento.`);
      return;
    }
    gravar(
      p,
      'elementos',
      p.r.elementos.filter((e) => e !== m.area),
    );
    p.feitas.push(`Sem ${ELEMENTO[m.area]}`);
    return;
  }
  if (m.acao === 'mudar' && !p.r.elementos.includes(m.area)) {
    p.recusadas.push(`Não há ${ELEMENTO[m.area]} no orçamento. Quer incluir?`);
    return;
  }
  garantir(p, m.area);
  const [atual, outra] = areasSomaveis(p.r.externas, m.area);
  if (!atual) return;
  const nome = normalizarNomeDaArea(m.nome ?? '');
  const indicada = m.acao === 'mudar' && nome
    ? [atual, outra].find((a) => a && normalizarNomeDaArea(a.nome) === nome)
    : undefined;
  let alvo = indicada ?? (outra && areaExterna(medidaVigente(p, atual)) > 0 ? outra : atual);
  if (m.acao === 'incluir' && existe) {
    if (outra) {
      p.recusadas.push(`${alvo.nome}: complete a medida antes de incluir outra área.`);
      return;
    }
    alvo = {
      ...atual,
      id: m.area === 'outros' ? `outros-${crypto.randomUUID()}` : `${m.area}-${idLivre(p, m.area)}`,
      nome: `${atual.nome} 2`,
      larguraM: null,
      alturaM: null,
      areaM2: null,
      diagnostico: null,
    };
    p.r = { ...p.r, externas: [...p.r.externas, alvo] };
  }
  ajustarArea(p, m, alvo);
}

function idLivre(p: Passo, elemento: AreaExterna['elemento']): string {
  let n = 2;
  while (p.r.externas.some((a) => a.id === `${elemento}-${String(n)}`)) n += 1;
  return String(n);
}

function aproveitarMedidaDaOutraArea(p: Passo, alvo: AreaExterna): void {
  const areas = areasSomaveis(p.r.externas, alvo.elemento);
  if (!areas.includes(alvo)) return;
  const outra = areas.find((a) => a !== alvo);
  if (!outra) return;
  const ajustada = medidaVigente(p, outra);
  if (ajustada === outra) return;
  p.r = { ...p.r, externas: p.r.externas.map((a) => a === outra ? ajustada : a) };
}

function ajustarArea(p: Passo, m: De<'area-externa'>, alvo: AreaExterna, nome?: string): void {
  const id = `area:${alvo.id}`;
  if (m.area === 'outros' && (nome || m.material || m.estadoPeca || m.acabamento)) {
    const material = m.material ?? (alvo.material === undefined ? 'alvenaria' : alvo.material);
    const estado = m.estadoPeca ?? alvo.estadoPeca ?? 'boa';
    p.r = responder(p.r, id, {
      ...(nome ? { nome } : {}),
      material,
      estadoPeca: material === 'madeira' && estado === 'ferrugem' ? 'ruim' : estado,
      acabamento: material === 'ferro' ? 'esmalte' : m.acabamento ?? alvo.acabamento ?? 'esmalte',
    }, []);
  }
  if (m.areaM2 !== null || m.larguraM !== null || m.alturaM !== null) {
    const atual = p.r.externas.find((a) => a.id === alvo.id) ?? alvo;
    // Corrigir uma área já medida pelo nome não completa outra área do legado.
    const somar = m.area !== 'outros' || !m.nome?.trim() ||
      !(areaExterna(medidaVigente(p, alvo)) > 0);
    if (somar) aproveitarMedidaDaOutraArea(p, atual);
    p.r = responder(p.r, id, {
      larguraM: m.areaM2 === null ? m.larguraM ?? alvo.larguraM : null,
      alturaM: m.areaM2 === null ? m.alturaM ?? alvo.alturaM : null,
      areaM2: m.areaM2,
      somar,
    });
  }
  const a = p.r.externas.find((x) => x.id === alvo.id) ?? areasSomaveis(p.r.externas, m.area)[0];
  if (a) {
    const nome = a.nome || 'Outra coisa';
    const medida = medidaDeFora(a) ?? 'falta o tamanho';
    p.feitas = p.feitas.filter((s) => !s.startsWith(`${nome}: `));
    p.feitas.push(`${nome}: ${a.material ? `${a.material}, ` : ''}${medida}`);
  }
}

function mudarPeca(p: Passo, m: De<'peca'>): void {
  const elemento = m.peca;
  const nome = maiuscula(ELEMENTO[elemento]);
  const antigas = p.r.pecas.filter((x) => x.elemento === elemento);
  const candidatas = m.material ? antigas.filter((x) => x.material === m.material) : antigas;
  const base = m.acao === 'incluir' ? undefined : candidatas[0];
  if (m.acao !== 'incluir' && m.material && !base) {
    p.recusadas.push(`Não há ${ELEMENTO[elemento]} de ${m.material} no orçamento.`);
    return;
  }
  if (m.acao !== 'incluir' && candidatas.length > 1) {
    p.recusadas.push(`Qual lote de ${ELEMENTO[elemento]} você quer ${m.acao}? Informe o material.`);
    return;
  }
  if (m.acao === 'tirar' && !p.r.elementos.includes(elemento)) {
    p.recusadas.push(`Não há ${ELEMENTO[elemento]} no orçamento.`);
    return;
  }
  if (m.acao === 'tirar' && antigas.length <= 1) {
    gravar(p, 'elementos', p.r.elementos.filter((e) => e !== elemento));
    p.feitas.push(`Sem ${ELEMENTO[elemento]}`);
    return;
  }
  if (m.acao === 'mudar' && !base && !p.r.elementos.includes(elemento)) {
    p.recusadas.push(`Não há ${ELEMENTO[elemento]} no orçamento. Quer incluir?`);
    return;
  }
  let novas = antigas.filter((x) => x !== base);
  if (m.acao === 'tirar') {
    // A edição manual acompanha o lote que fica, mesmo se ele mudar de número.
    const ids = new Map(novas.map((x, i) => [x.id, `${elemento}-${String(i + 1)}`]));
    if (base) ids.set(base.id, `${elemento}~${String((p.saidas += 1))}`);
    renomear(p, ids);
  } else {
    const quantidade = m.quantidade ?? base?.quantidade;
    if (!quantidade) {
      p.recusadas.push(`Quantas ${ELEMENTO[elemento]} são?`);
      return;
    }
    garantir(p, elemento);
    const padrao = PECAS_PADRAO[elemento];
    const larguraM = m.larguraM ?? base?.larguraM ?? padrao.larguraM;
    const alturaM = m.alturaM ?? base?.alturaM ?? padrao.alturaM;
    if (!base && (m.larguraM === null || m.alturaM === null)) {
      p.supostas.push(`${nome}: medida comum de ${decimal(larguraM)} × ${decimal(alturaM)} m`);
    }
    if (!base && m.estado === null) p.supostas.push(`${nome}: em bom estado`);
    const material = m.material ?? base?.material ?? padrao.material;
    const lote: Peca = {
      id: base?.id ?? `${elemento}-${String(antigas.length + 1)}`,
      elemento,
      quantidade,
      larguraM,
      alturaM,
      material,
      forma: m.forma ?? base?.forma ?? padrao.forma,
      estado: m.estado ?? base?.estado ?? 'boa',
      acabamento: material === 'ferro' ? 'esmalte' : m.acabamento ?? base?.acabamento ?? 'esmalte',
    };
    novas = base ? antigas.map((x) => (x === base ? lote : x)) : [...antigas, lote];
  }
  gravar(p, `peca:${elemento}`, novas);
  const texto = novas.map((x) => `${String(x.quantidade)} de ${x.material}, ${x.acabamento}`);
  p.feitas = p.feitas.filter((s) => !s.startsWith(`${nome}: `));
  p.feitas.push(`${nome}: ${texto.join(' e ')}`);
}

/** Só com a área das paredes não se sabe a do chão, que a proteção precisa. */
function medirPiso(p: Passo, c: Comodo, areaM2: number): void {
  if (!faltaAreaDoPiso(c)) {
    p.recusadas.push(`${c.nome}: a área do chão já vem do tamanho.`);
    return;
  }
  if (!p.r.protegerPiso) {
    p.recusadas.push(`${c.nome}: a área do chão só entra com a proteção do piso.`);
    return;
  }
  gravar(p, `piso:${c.id}`, areaM2);
  p.feitas.push(`${c.nome}: chão de ${decimal(areaM2)} m²`);
}

function mudarPiso(p: Passo, m: De<'piso'>): void {
  if (m.areaM2 !== null) {
    const abertos = p.r.comodos.filter((c) => faltaAreaDoPiso(c) && !c.pisoM2);
    const [aberto, outro] = abertos;
    if (p.r.comodos.length > 0 && (m.proteger ?? p.r.protegerPiso) && aberto) {
      if (outro) p.recusadas.push(`De qual cômodo é o chão: ${listaOu(abertos.map((c) => c.nome))}?`);
      else {
        if (m.proteger) gravar(p, 'proteger', 'sim');
        medirPiso(p, aberto, m.areaM2);
      }
    } else if (p.r.comodos.length > 0) {
      p.recusadas.push('Com cômodos, a área do piso vem do tamanho de cada um.');
    } else {
      garantir(p, 'pisos');
      gravar(p, 'piso', m.areaM2);
      p.feitas.push(`Piso: ${decimal(m.areaM2)} m²`);
    }
  }
  if (m.proteger !== null) {
    if (p.r.comodos.length === 0) {
      p.recusadas.push('A proteção de piso entra quando houver um cômodo.');
    } else {
      gravar(p, 'proteger', m.proteger ? 'sim' : 'nao');
      p.feitas.push(m.proteger ? 'Proteger o piso' : 'Sem proteção de piso');
    }
  }
}

// --- Estado e cor -------------------------------------------------------------------------

const diagnosticoDe = (r: RespostasGuia, alvo: string | undefined): Diagnostico | null =>
  alvo === undefined
    ? r.paredes
    : (r.comodos.find((c) => c.id === alvo)?.diagnostico ??
      r.externas.find((a) => a.id === alvo)?.diagnostico ??
      null);

const sufixo = (alvo: string | undefined): string => (alvo === undefined ? '' : `:${alvo}`);

/** Mesmo sozinho, o cômodo nomeado guarda o seu estado para quando vier outro. */
function separar(p: Passo, id: string): void {
  if (p.r.comodos.find((c) => c.id === id)?.diagnostico) return;
  const diagnostico = p.r.paredes ?? SEM_DIAGNOSTICO;
  const proprias = ['estado', 'parte', 'cor', 'cor-nova']
    .filter((nome) => p.r.respondidas.includes(nome))
    .map((nome) => `${nome}:${id}`);
  // O que foi pulado no geral continua pulado no cômodo, inclusive o teto.
  const puladas = ['estado', 'parte', 'teto', 'parte-teto', 'cor']
    .filter((nome) => p.r.respondidas.includes(PULADA + nome))
    .map((nome) => `${PULADA}${nome}:${id}`);
  p.r = {
    ...p.r,
    comodos: p.r.comodos.map((c) => (c.id === id ? { ...c, diagnostico } : c)),
    respondidas: [...p.r.respondidas, ...proprias, ...puladas],
  };
  if (p.r.comodos.length > 1) {
    gravar(p, 'diferente', p.r.comodos.filter((c) => c.diagnostico).map((c) => c.id));
  }
}

/** Sem nome nem tipo, vale para todos. Lista vazia: já foi recusada. */
function alvosDoComodo(
  p: Passo,
  tipo: TipoComodo | null,
  nome: string | null,
): (string | undefined)[] {
  if (tipo === null && (nome === null || simples(nome) === 'todos')) {
    const proprios = p.r.comodos.filter((c) => c.diagnostico).map((c) => c.id);
    return p.r.comodos.length === 1 && proprios.length ? proprios : [undefined, ...proprios];
  }
  const achado = acharComodos(p.r, tipo, nome);
  if ('pergunta' in achado) {
    p.recusadas.push(achado.pergunta);
    return [];
  }
  if (achado.comodos.length === 0) {
    const quem = tipo ? rotuloDoComodo(tipo) : 'esse cômodo';
    p.recusadas.push(`Não há ${quem} no orçamento. Quer incluir?`);
    return [];
  }
  return achado.comodos.map((c) => c.id);
}

function alvoDeFora(p: Passo, area: AreaExterna['elemento'] | null, nome: string | null): string | null {
  if (area === 'outros' && (
    p.nomesAnterioresDasAreas.has(normalizarNomeDaArea(nome ?? '')) ||
    outrasAreas(p.r).some((a) => a.material !== undefined) ||
    p.o.guia?.externas.some((a) => a.elemento === 'outros' && a.material !== undefined)
  )) {
    return acharOutraArea(p, nome)?.id ?? null;
  }
  const lista = p.r.externas.filter((a) => area === null || a.elemento === area);
  const achada = areaPeloNome(lista, nome);
  if (achada) {
    // Com estado ou cor só dela, deixa de esperar a medida para somar.
    const [primeira, segunda] = areasSomaveis(p.r.externas, achada.elemento);
    if (primeira && achada === segunda && achada.elemento !== 'outros') {
      p.r = {
        ...p.r,
        externas: p.r.externas.map((a) => (a === achada ? { ...a, separada: true } : a)),
      };
    }
    return achada.id;
  }
  const [unica, outra] = lista;
  const numerada = numeroNoNome(nome);
  if (unica && !outra && unica.elemento !== 'outros' && numerada !== null && numerada > 1) {
    p.recusadas.push(
      `“${nome?.trim() ?? ''}” está somado em ${unica.nome}. Diga a medida de cada um para eu separar.`,
    );
    return null;
  }
  if (unica && !outra) return unica.id;
  p.recusadas.push(
    unica
      ? `Qual parte de fora: ${listaOu(lista.map((a) => a.nome))}?`
      : `Não há ${area ? ELEMENTO[area] : 'área de fora'} no orçamento.`,
  );
  return null;
}

const nomeDoAlvo = (r: RespostasGuia, alvo: string | undefined, geral: string): string =>
  [...r.comodos, ...r.externas].find((x) => x.id === alvo)?.nome ?? geral;

const parteDe = (parte: NonNullable<De<'estado'>['parte']>): Parte =>
  parte === 'pontos' ? 'pontos' : (Number(parte) as Parte);

function marcar(p: Passo, alvo: string | undefined, m: De<'estado'>, geral: string): void {
  const antes = diagnosticoDe(p.r, alvo);
  const marcas = new Set([...marcadasDoEstado(antes), ...m.condicoes]);
  for (const c of m.tirar) marcas.delete(c);
  for (const [nome, valor] of [
    ['brilho', m.brilho],
    ['liso', m.liso],
  ] as const) {
    if (valor === true) marcas.add(nome);
    if (valor === false) marcas.delete(nome);
  }
  gravar(p, `estado${sufixo(alvo)}`, [...marcas]);

  const nome = nomeDoAlvo(p.r, alvo, geral);
  // “Metade” responde à pergunta de extensão sem repetir o problema.
  const condicoes = m.parte !== null && !m.condicoes.length
    ? (antes?.condicoes ?? []).map((x) => x.condicao)
    : m.condicoes;
  const comParte = condicoes.filter((c) => CONDICOES_COM_PARTE.includes(c));
  if (m.parte !== null && comParte.length > 0) {
    const parte = parteDe(m.parte);
    gravar(p, `parte${sufixo(alvo)}`, Object.fromEntries(comParte.map((c) => [c, parte])));
  } else if (comParte.some((c) => !antes?.condicoes.some((x) => x.condicao === c))) {
    p.supostas.push(`${nome}: o problema na superfície toda`);
  }
  p.feitas.push(`${nome}: ${estadoEmTexto(diagnosticoDe(p.r, alvo))}`);
}

function tetoPedido(m: De<'estado'>): Teto | null {
  const problema = (['umidade', 'mofo', 'descascando'] as const).find((c) =>
    m.condicoes.includes(c),
  );
  if (problema) return problema;
  const bom = m.condicoes.some((c) => c === 'conservada' || c === 'nova');
  return bom || (m.condicoes.length === 0 && m.tirar.length > 0) ? 'bom' : null;
}

/** Com paredes e teto, o teto tem a sua própria pergunta, mais curta. */
function marcarTeto(p: Passo, alvo: string | undefined, m: De<'estado'>): void {
  const c = p.r.comodos.find((x) => x.id === alvo);
  const atual = c?.teto ?? p.r.teto;
  const teto = tetoPedido(m) ??
    (m.parte !== null && (atual === 'mofo' || atual === 'descascando') ? atual : null);
  if (teto === null) {
    p.recusadas.push('No teto o app anota mofo, descascando ou umidade.');
    return;
  }
  const molhado = (x: Comodo): boolean =>
    tetoDoComodo(p.r, x).condicoes.some((y) => y.condicao === 'umidade');
  const temUmidade = c
    ? molhado(c)
    : p.r.teto === 'umidade' || p.r.comodos.some((x) => !x.teto && molhado(x));
  if (temUmidade && teto !== 'umidade') {
    p.recusadas.push(CONFIRMAR_UMIDADE);
    return;
  }
  if (alvo !== undefined) {
    separar(p, alvo);
  } else if (teto !== 'bom') {
    const locais = p.r.comodos.filter((x) => x.teto).map((x) => TETO_GERAL + x.id);
    if (locais.length) {
      p.r = { ...p.r, respondidas: [...new Set([...p.r.respondidas, ...locais])] };
    }
  }
  const lido = (): { teto: Teto | null | undefined; parte: Parte | undefined } => {
    const c = p.r.comodos.find((x) => x.id === alvo);
    return alvo === undefined
      ? { teto: p.r.teto, parte: p.r.tetoParte }
      : { teto: c?.teto, parte: c?.tetoParte };
  };
  const antes = lido().teto;
  const nome = alvo === undefined ? 'Teto' : `${nomeDoAlvo(p.r, alvo, '')}, teto`;
  gravar(p, `teto${sufixo(alvo)}`, teto);
  if (teto === 'mofo' || teto === 'descascando') {
    if (m.parte !== null) {
      gravar(p, `parte-teto${sufixo(alvo)}`, { [teto]: parteDe(m.parte) });
    } else if (antes !== teto) {
      p.supostas.push(`${nome}: o problema no teto todo`);
    }
  }
  const { parte } = lido();
  const quanto = EXTENSAO[parte ?? 100];
  const rotulo = teto === 'umidade' ? 'umidade (sem o conserto não entra pintura)' : teto;
  p.feitas.push(`${nome}: ${rotulo}${quanto}`);
}

const CONFIRMAR_UMIDADE =
  'Confirme o conserto no botão da umidade ou corrija o estado em “Por botões”.';

function mudarEstado(p: Passo, m: De<'estado'>): void {
  if (m.tirar.includes('umidade')) {
    p.recusadas.push(CONFIRMAR_UMIDADE);
    return;
  }
  if (m.onde === 'fora') {
    const alvo = alvoDeFora(p, m.area, m.nome);
    if (alvo !== null) marcar(p, alvo, m, 'Fora');
    return;
  }
  if (m.onde === 'teto' && !p.r.elementos.includes('tetos')) {
    garantir(p, 'tetos');
    p.supostas.push('Pintar o teto de todos os cômodos');
  }
  if (m.onde === 'paredes') garantir(p, 'paredes-internas');
  const paredes = p.r.elementos.includes('paredes-internas');
  const alvos = alvosDoComodo(p, m.comodo, m.nome);
  for (const alvo of alvos) {
    if (m.onde === 'teto' && paredes) {
      if (alvo !== undefined && alvos.includes(undefined)) continue;
      marcarTeto(p, alvo, m);
      continue;
    }
    if (alvo !== undefined) separar(p, alvo);
    marcar(p, alvo, m, m.onde === 'teto' ? 'Tetos' : 'Paredes');
  }
}

const COR: Record<Cor, string> = {
  parecida: 'cor parecida',
  'escura-clara': 'de escura para clara',
  'clara-escura': 'de clara para escura',
  viva: 'cor forte',
};

/** Muda o nome da cor direto no cômodo, como no resultado: não separa o diagnóstico. */
function corNoComodo(p: Passo, id: string, nome: string): void {
  p.r = {
    ...p.r,
    comodos: p.r.comodos.map((c) => (c.id === id ? { ...c, corNova: nome } : c)),
  };
}

function corDeFora(p: Passo, id: string, m: De<'cor'>): void {
  if (m.transicao !== null) gravar(p, `cor:${id}`, m.transicao);
  const corNova = maiuscula(m.corNova?.trim() ?? '');
  if (!corNova) return;
  p.r = {
    ...p.r,
    externas: p.r.externas.map((a) =>
      a.id === id ? { ...a, diagnostico: { ...(a.diagnostico ?? SEM_DIAGNOSTICO), corNova } } : a,
    ),
  };
}

const nomeDaCor = (m: De<'cor'>): string => maiuscula(m.corNova?.trim() ?? '');

function corDeTodos(p: Passo, m: De<'cor'>): boolean {
  const interno = p.r.elementos.some((e) => e === 'paredes-internas' || e === 'tetos');
  if (!interno && p.r.externas.length === 0) {
    p.recusadas.push('Diga primeiro o que vai pintar; a cor entra junto.');
    return false;
  }
  const nome = nomeDaCor(m);
  if (interno && m.transicao !== null) {
    gravar(p, 'cor', m.transicao);
    for (const c of p.r.comodos) {
      if (c.diagnostico) gravar(p, `cor:${c.id}`, m.transicao);
    }
  }
  if (interno && nome) {
    // A cor de todos vale mais que a que um cômodo tinha só para ele.
    p.r = {
      ...p.r,
      paredes: { ...(p.r.paredes ?? SEM_DIAGNOSTICO), corNova: nome },
      comodos: p.r.comodos.map((c) => {
        const semCor = { ...c };
        delete semCor.corNova;
        return c.diagnostico ? { ...semCor, corNova: nome } : semCor;
      }),
    };
  }
  for (const a of p.r.externas) corDeFora(p, a.id, m);
  return true;
}

function mudarCor(p: Passo, m: De<'cor'>): void {
  const nome = nomeDaCor(m);
  const texto = [nome, m.transicao ? COR[m.transicao] : ''].filter(Boolean).join(', ');
  if (!texto) return;

  if (m.area !== null) {
    const alvo = alvoDeFora(p, m.area, m.nome);
    if (alvo === null) return;
    corDeFora(p, alvo, m);
    p.feitas.push(`${nomeDoAlvo(p.r, alvo, 'Fora')}: ${texto}`);
    return;
  }
  if (m.comodo === null && (m.nome === null || simples(m.nome) === 'todos')) {
    if (corDeTodos(p, m)) p.feitas.push(`Cor: ${texto}`);
    return;
  }
  for (const alvo of alvosDoComodo(p, m.comodo, m.nome)) {
    const c = p.r.comodos.find((x) => x.id === alvo);
    if (!c) continue;
    const propria = c.diagnostico || p.r.comodos.length === 1;
    if (m.transicao !== null && (propria || p.r.paredes?.cor !== m.transicao)) {
      separar(p, c.id);
      gravar(p, `cor:${c.id}`, m.transicao);
    }
    if (nome) corNoComodo(p, c.id, nome);
    p.feitas.push(`${c.nome}: ${texto}`);
  }
}

// --- O resto ------------------------------------------------------------------------------

function mudarAndaime(p: Passo, m: De<'andaime'>): void {
  const atual = p.r.andaime === 'nao' ? null : p.r.andaime;
  const meses = m.meses ?? atual?.meses ?? 1;
  gravar(
    p,
    'andaime',
    m.precisa ? { alturaM: m.alturaM ?? atual?.alturaM ?? null, meses } : 'nao',
  );
  const ficou = p.r.andaime;
  if (ficou === null) {
    p.recusadas.push('Andaime entra quando há área de fora ou pé-direito acima de 3 m.');
    return;
  }
  if (ficou !== 'nao' && m.meses === null && !atual) p.supostas.push('Andaime por 1 mês');
  p.feitas.push(
    ficou === 'nao' ? 'Sem andaime' : `Andaime: ${String(ficou.meses)} mês(es) de aluguel`,
  );
}

const PINTURA_DAS_PECAS = ['esmalte-madeira', 'verniz-madeira', 'esmalte-metal', 'repintura-metal'];
const PINTURA: Record<De<'demaos'>['superficie'], string[]> = {
  paredes: ['pintura-parede-interna'],
  teto: ['pintura-teto'],
  fora: ['pintura-parede-externa'],
  portas: PINTURA_DAS_PECAS,
  janelas: PINTURA_DAS_PECAS,
  grades: PINTURA_DAS_PECAS,
  portoes: PINTURA_DAS_PECAS,
  piso: ['pintura-piso'],
};

/** Os nomes valem antes das remoções, mas as demãos só entram depois da montagem. */
function alvoDasDemaos(p: Passo, m: De<'demaos'>): string[] | null {
  const { superficie } = m;
  if (superficie === 'fora') return null;
  if (superficie !== 'paredes' && superficie !== 'teto' && superficie !== 'piso') {
    const lotes = p.r.pecas.filter((x) => x.elemento === superficie);
    if (!lotes.length) p.recusadas.push(`Não há pintura de ${ELEMENTO[superficie]} para mudar as demãos.`);
    return lotes.map((x) => x.id);
  }
  if (m.comodo === null && m.nome === null) return null;
  const achado = acharComodos(p.r, m.comodo, m.nome);
  if ('pergunta' in achado) {
    p.recusadas.push(achado.pergunta);
    return [];
  }
  if (!achado.comodos.length) p.recusadas.push('Não achei esse cômodo para mudar as demãos.');
  return achado.comodos.map((c) => c.id);
}

function mudarDemaos(p: Passo, m: De<'demaos'>, lugares: string[] | null): void {
  if (lugares?.length === 0) return;
  const { superficie, demaos } = m;
  const nomes = p.r.comodos.filter((c) => lugares?.includes(c.id)).map((c) => c.nome);
  const onde = nomes.length ? `${nomes.join(', ')}: ` : '';
  const vale = (s: Orcamento['servicos'][number]): boolean =>
    PINTURA[superficie].includes(s.catalogoId ?? '') &&
    (lugares === null || lugares.includes(s.ambienteId));
  const nome =
    superficie === 'fora' ? 'área de fora' : superficie === 'portoes' ? 'portões' : superficie;
  if (!p.o.servicos.some(vale)) {
    p.recusadas.push(`Não há pintura de ${nome} para mudar as demãos.`);
    return;
  }
  p.o = { ...p.o, servicos: p.o.servicos.map((s) => (vale(s) ? { ...s, demaos } : s)) };
  p.feitas.push(`${onde}${String(demaos)} demãos (${nome})`);
}

function mudarEquipe(p: Passo, m: De<'equipe'>, perfil: PerfilProfissional, individuais?: number[]): void {
  const comDiaria = m.diariaReais !== null;
  const comAjudante = m.ajudantes !== null || m.diariaAjudanteReais !== null;
  const comGastos = m.transporteReais !== null || m.alimentacaoReais !== null;
  if (!comDiaria && !comAjudante && !comGastos) return;
  const centavos = (x: number | null): number | null => (x === null ? null : Math.round(x * 100));
  const e = p.o.equipe ?? equipeDoPerfil(perfil);
  const ajudante = e.outros.find((x) => x.funcao === 'ajudante');
  const diaria = centavos(m.diariaAjudanteReais);
  // "Levo um ajudante a 150" conta uma pessoa mesmo sem o número.
  const quantidade = m.ajudantes ?? (diariasDaEquipe(e).length || (diaria === null ? 0 : 1));
  const anteriores = diariasDaEquipe(e);
  const valores = individuais?.map(centavos) ?? Array.from({ length: quantidade }, (_, i) =>
    diaria ?? (i < anteriores.length ? anteriores[i] ?? null : perfil.diariaAjudante),
  );
  const outros = comDiarias(e, valores).outros;
  if (!quantidade && ajudante) outros.push({ ...ajudante, quantidade: 0 });
  const equipe: Equipe = {
    ...e,
    voce: centavos(m.diariaReais) ?? e.voce,
    outros: comAjudante ? outros : e.outros,
    transporteDia: centavos(m.transporteReais) ?? e.transporteDia,
    alimentacaoDia: centavos(m.alimentacaoReais) ?? e.alimentacaoDia,
  };
  const guia = p.o.guia ?? novasRespostas();
  // Quem já tem perfil não passa a ouvir as três perguntas por ter dito uma coisa na conversa.
  const temPerfil = perfil.diaria !== null || perfil.rendaMensal !== null;
  const cobertas = [
    ...(comDiaria ? ['perfil-diaria'] : []),
    ...(comAjudante ? ['perfil-ajudante'] : []),
    ...(comGastos ? ['perfil-gastos'] : []),
  ].filter((id) => !guia.respondidas.includes(id));
  // A conversa pergunta um gasto por vez: anota qual dos dois a pessoa ainda não disse.
  const antes = guia.respondidas;
  const nuncaDito =
    !antes.includes('perfil-gastos') &&
    perguntas(guia, { perfil: temPerfil ? perfil : null, temRegiao: false }).some(
      (q) => q.id === 'perfil-gastos',
    );
  const emAberto = (
    [
      ['transporte', m.transporteReais],
      ['alimentacao', m.alimentacaoReais],
    ] as const
  )
    .filter(
      ([gasto, dito]) =>
        dito === null &&
        !antes.includes(PULADA + 'perfil-gastos') &&
        (nuncaDito || antes.includes(GASTO_EM_ABERTO + gasto)),
    )
    .map(([gasto]) => GASTO_EM_ABERTO + gasto);
  const marcas = [
    EQUIPE_DITA,
    ...cobertas.flatMap((id) => (temPerfil ? [id, `${EQUIPE_DITA}:${id}`] : [id])),
  ].filter((id) => !guia.respondidas.includes(id));
  const respondidas = [
    ...antes.filter(
      (x) =>
        !cobertas.some((id) => x === PULADA + id) &&
        !(comGastos && x.startsWith(GASTO_EM_ABERTO)),
    ),
    ...marcas,
    ...(comGastos ? emAberto : []),
  ];
  p.o = { ...p.o, versao: 2, equipe, guia: { ...guia, respondidas } };

  if (m.diariaReais !== null && equipe.voce !== null) {
    p.feitas.push(`Sua diária: ${emReais(equipe.voce)}`);
  }
  if (m.ajudantes !== null || diaria !== null) {
    const valor = outros.find((x) => x.funcao === 'ajudante')?.diaria ?? null;
    const cada = quantidade > 0 && valor !== null && new Set(diariasDaEquipe(equipe)).size === 1 ? ` a ${emReais(valor)} por dia` : '';
    const detalhe = individuais ? ' · ' + individuais.map(v => emReais(Math.round(v * 100))).join(', ') : cada;
    p.feitas.push(`Ajudantes: ${String(quantidade)}${detalhe}`);
  }
  if (m.transporteReais !== null) {
    p.feitas.push(`Transporte por dia: ${emReais(equipe.transporteDia)}`);
  }
  if (m.alimentacaoReais !== null) {
    p.feitas.push(`Alimentação por dia: ${emReais(equipe.alimentacaoDia)}`);
  }
}

function mudarCidade(p: Passo, m: De<'cidade'>): void {
  const cidade = m.cidade.trim();
  const uf = m.uf.toUpperCase();
  if (!cidade) return;
  if (p.r.respondidas.includes(PULADA + 'regiao')) {
    p.r = { ...p.r, respondidas: p.r.respondidas.filter((id) => id !== PULADA + 'regiao') };
  }
  const atual = p.o.regiao;
  if (!atual || simples(atual.cidade) !== simples(cidade) || atual.uf !== uf) {
    const cotados =
      p.o.insumos.some((i) => i.embalagens.some((e) => e.preco.origem?.tipo === 'ia')) ||
      p.o.extras.some((e) => e.preco.origem?.tipo === 'ia') ||
      p.o.funcoes.some((f) => f.precoHora.origem?.tipo === 'ia') ||
      p.o.servicos.some((s) => s.maoDeObra.modo === 'm2' && s.maoDeObra.preco.origem?.tipo === 'ia');
    p.o = aplicarRegiao(p.o, { cidade, uf, coords: null });
    if (cotados) p.feitas.push('Os preços cotados saíram: cote de novo.');
  }
  p.feitas.push(`Cidade: ${p.o.regiao?.cidade ?? cidade} - ${uf}`);
}

/**
 * Aplica o que a pessoa pediu numa mensagem, num passo só. A ordem em que a IA listou só
 * decide o número de cômodos iguais que entram juntos. `feitas` diz o que ficou gravado;
 * `supostas`, o que o app assumiu; `recusadas`, o que não deu para fazer ou falta perguntar.
 */
export function aplicarMudancas(
  o: Orcamento,
  mudancas: Mudanca[],
  perfil: PerfilProfissional,
): { orcamento: Orcamento; feitas: string[]; recusadas: string[]; supostas: string[] } {
  const de = <T extends Mudanca['tipo']>(tipo: T): De<T>[] =>
    mudancas.filter((m): m is De<T> => m.tipo === tipo);
  const inicial = o.guia ?? novasRespostas();
  const p: Passo = {
    o, r: inicial, feitas: [], recusadas: [], supostas: [], saidas: 0, nomesAnterioresDasAreas: new Map(),
  };

  const comodos = de('comodo');
  for (const m of de('cidade')) mudarCidade(p, m);
  const elementos = de('elementos');
  const mudancasDeArea = de('area-externa');
  const alteraOutraArea = mudancasDeArea.some((m) => m.area === 'outros' && m.acao !== 'incluir');
  // Uma troca em dois itens não pode apagar o cômodo entre tirar as paredes e incluir o teto.
  const incluir = elementos.flatMap((m) => m.incluir);
  const tirar = elementos.flatMap((m) => m.tirar).filter((e) => e !== 'outros' || !alteraOutraArea);
  if (elementos.length > 0 && (incluir.length > 0 || tirar.length > 0 || !alteraOutraArea)) {
    mudarElementos(p, { tipo: 'elementos', comodo: null, nome: null, incluir, tirar });
  }

  // Primeiro o que muda o que já está na obra; depois o que entra, com número antes dos sem.
  const vez = (m: De<'comodo'>): number => {
    if (m.acao === 'incluir') return numeroNoNome(m.nome) ? 1 : 2;
    const achado = acharComodos(p.r, m.comodo, m.nome);
    return 'pergunta' in achado || achado.comodos.length > 0 ? 0 : 3;
  };
  const entram = comodos
    .filter((m) => m.acao !== 'tirar')
    .map((m) => ({ m, ordem: vez(m) }))
    .sort((a, b) => a.ordem - b.ordem);
  for (const { m } of entram) {
    if (m.acao === 'incluir') incluirComodo(p, m);
    else mudarComodo(p, m);
  }
  for (const m of elementos) {
    if (m.comodo === null && (m.nome === null || simples(m.nome) === 'todos')) continue;
    const alvo = acharComodos(p.r, m.comodo, m.nome);
    if (p.r.comodos.length === 1 && 'comodos' in alvo && alvo.comodos.length === 1) continue;
    return { orcamento: o, feitas: [], recusadas: [PARTES_POR_COMODO], supostas: [] };
  }
  // Com a segunda ainda pendente, anote a correção nomeada da primeira antes de somar.
  const corrigePrimeira = (m: De<'area-externa'>): number => {
    if (m.acao !== 'mudar' || !m.nome?.trim() ||
        (m.areaM2 === null && m.larguraM === null && m.alturaM === null)) return 0;
    const [primeira, segunda] = areasSomaveis(inicial.externas, m.area);
    return primeira && segunda && normalizarNomeDaArea(primeira.nome) === normalizarNomeDaArea(m.nome) &&
      areaExterna(areaComMedidaAvancada(o, primeira)) > 0 &&
      !(areaExterna(areaComMedidaAvancada(o, segunda)) > 0) ? 1 : 0;
  };
  mudancasDeArea.sort((a, b) => corrigePrimeira(b) - corrigePrimeira(a));
  // Marcar "muro" em elementos e dar a medida na mesma fala é uma única inclusão.
  const areas = new Set(inicial.externas.map((a) => a.elemento));
  const outras = outrasAreas(inicial);
  const legadas = areasSomaveis(inicial.externas, 'outros');
  const nomeadas: De<'area-externa'>[] = [];
  // Estado ou cor com o nome da segunda área também mostra que ela não soma com a primeira.
  const nomeSeparado = (m: De<'area-externa'>): string | null => {
    const primeira = todasDe(p.r, m.area)[0];
    if (m.area === 'outros' || !primeira) return null;
    return [...de('estado'), ...de('cor')].find((x) =>
      x.area === m.area && !!x.nome?.trim() && !areaPeloNome(todasDe(p.r, m.area), x.nome),
    )?.nome ?? null;
  };
  for (const m of mudancasDeArea) {
    const semIdentificacao = !m.nome?.trim() && !m.material && !m.novoNome && !m.estadoPeca && !m.acabamento;
    const medidaLegada = semIdentificacao && (
      (m.acao === 'mudar' && (legadas.length > 1 || (legadas.length === 1 && outras.length === 1))) ||
      (m.acao === 'incluir' && legadas.length > 0)
    );
    if (m.area === 'outros' && !medidaLegada) {
      nomeadas.push(m);
      continue;
    }
    const outroNome = m.acao === 'incluir' ? nomeSeparado(m) : null;
    const comNome = outroNome && !m.nome?.trim() ? { ...m, nome: outroNome } : m;
    mudarAreaExterna(p, comNome, areas.has(m.area), m.separada === true || outroNome !== null);
    if (p.r.elementos.includes(m.area)) areas.add(m.area);
    else areas.delete(m.area);
  }
  // Cria IDs e resolve os nomes antes das correções, retiradas e do diagnóstico.
  const ordemDaArea = (m: De<'area-externa'>): number => {
    if (m.acao === 'incluir') return 0;
    if (m.acao === 'tirar') return 3;
    return m.novoNome?.trim() ? 1 : 2;
  };
  const cartaoVazio = outras.length === 1 ? outras.find(areaVazia) : undefined;
  const incluirNoCartao = cartaoVazio && nomeadas.some((m) => m.acao === 'incluir');
  for (const m of nomeadas.sort((a, b) => ordemDaArea(a) - ordemDaArea(b))) {
    // A inclusão reaproveitou o cartão, por isso a retirada do espaço vazio já foi atendida.
    if (incluirNoCartao && m.acao === 'tirar' && !m.nome?.trim() &&
        p.r.externas.some((a) => a.id === cartaoVazio?.id && !areaVazia(a))) continue;
    mudarOutraArea(p, m);
  }
  for (const m of de('peca')) mudarPeca(p, m);
  for (const m of de('piso')) mudarPiso(p, m);
  for (const m of comodos) {
    if (m.pisoM2 === null || m.acao === 'tirar') continue;
    const achado = acharComodos(p.r, m.comodo, m.nome);
    if ('pergunta' in achado) p.recusadas.push(achado.pergunta);
    else for (const c of achado.comodos) medirPiso(p, c, m.pisoM2);
  }

  // Paredes antes do teto: um cômodo que vira diferente pelo teto copia as paredes.
  const estados = de('estado');
  // Só as horas dos buracos: o estado não foi dito de novo.
  const soHoras = (m: De<'estado'>): boolean =>
    m.horasBuracos !== null && !m.condicoes.length && !m.tirar.length &&
    m.parte === null && m.brilho === null && m.liso === null;
  for (const m of estados) if (m.onde !== 'teto' && !soHoras(m)) mudarEstado(p, m);
  for (const m of estados) if (m.onde === 'teto' && !soHoras(m)) mudarEstado(p, m);
  const horas = estados.findLast((m) => m.horasBuracos !== null)?.horasBuracos ?? null;
  if (horas !== null) {
    gravar(p, 'horas-buracos', horas);
    if (p.r.horasBuracos === horas) p.feitas.push(`Fechar os buracos: ${decimal(horas)} h`);
    else p.recusadas.push('Diga onde há buracos para eu somar as horas de fechar.');
  }
  for (const m of de('cor')) mudarCor(p, m);
  // Por último: tirar renumera os cômodos, e o resto da mensagem usa os nomes de antes.
  const demaos = de('demaos').map((m) => ({ m, alvos: alvoDasDemaos(p, m) }));
  const ids = tirarPedidos(
    p,
    comodos.filter((m) => m.acao === 'tirar'),
  );
  for (const e of ['paredes-internas', 'tetos'] as const) {
    if (inicial.elementos.includes(e) || !p.r.elementos.includes(e)) continue;
    if (!p.r.respondidas.includes(ESTADO_PERDIDO + e)) continue;
    p.recusadas.push(
      e === 'paredes-internas'
        ? 'As paredes voltaram ao orçamento. Diga de novo como elas estão.'
        : 'Os tetos voltaram ao orçamento. Diga de novo como eles estão.',
    );
  }

  for (const m of de('moveis')) {
    if (p.r.comodos.length === 0) {
      p.recusadas.push('Os móveis entram quando houver um cômodo.');
      continue;
    }
    gravar(p, 'moveis', m.moveis);
    if (m.horas !== null && m.moveis !== 'vazio') gravar(p, 'horas-moveis', m.horas);
    p.feitas.push(m.moveis === 'vazio' ? 'Lugar vazio' : `Móveis: ${m.moveis}`);
  }
  for (const m of de('execucao')) {
    gravar(p, 'execucao', m.execucao);
    const nomes = { normal: 'normal', dificil: 'difícil', 'muito-dificil': 'muito difícil' };
    p.feitas.push(`Trabalho: ${nomes[m.execucao]}`);
  }
  for (const m of de('material')) {
    const quem = m.quem === 'cliente' ? 'O cliente' : 'Você';
    if (m.itens === 'tinta') {
      const restante = p.r.materiais ?? 'profissional';
      p.r = responder(p.r, 'materiais', restante);
      if (m.quem !== restante) {
        const excecao = m.quem === 'cliente' ? TINTA_CLIENTE : TINTA_PROFISSIONAL;
        p.r = { ...p.r, respondidas: [...p.r.respondidas, excecao] };
      }
      p.feitas.push(`${quem} compra as tintas, os vernizes e os esmaltes.`);
    } else {
      p.r = responder(p.r, 'materiais', m.quem);
      p.feitas.push(`${quem} compra todo o material.`);
    }
  }
  for (const m of de('modalidade')) {
    gravar(p, 'modalidade', m.modalidade);
    p.feitas.push(m.modalidade === 'empreita' ? 'Cobrança por empreita' : 'Cobrança por diária');
  }
  for (const m of de('andaime')) mudarAndaime(p, m);

  for (const m of de('imovel')) {
    if (m.imovel === 'apartamento' && !permiteApartamento(p.r)) {
      if (perguntarImovel(p.r)) p.recusadas.push('Escolha outro tipo de imóvel para o que vai pintar.');
      continue;
    }
    if (p.r.elementos.length > 0 && !perguntarImovel(p.r)) continue;
    gravar(p, 'imovel', m.imovel);
    if (perguntarImovel(p.r)) p.feitas.push(`Imóvel: ${m.imovel === 'comercio' ? 'comércio' : m.imovel}`);
  }
  if (inicial.imovel === 'apartamento' && p.r.imovel === null && perguntarImovel(p.r)) {
    p.feitas.push('Mantive o que vai pintar. Escolha o tipo de imóvel de novo.');
  }
  if (p.r !== inicial) p.o = montar(p.o, p.r, perfil);

  if (demaos.length > 0) {
    const antes = p.o;
    for (const { m, alvos } of demaos) {
      mudarDemaos(p, m, alvos?.map((id) => ids.get(id) ?? id) ?? null);
    }
    // A fita é dividida pelas demãos: montar de novo acerta.
    if (p.o !== antes && p.o.guia) p.o = montar(p.o, p.o.guia, perfil);
  }
  for (const m of de('equipe')) mudarEquipe(p, m, perfil);
  for (const { valores } of de('diarias-ajudantes')) {
    mudarEquipe(p, {
      tipo: 'equipe', ajudantes: valores.length, diariaReais: null, diariaAjudanteReais: null,
      transporteReais: null, alimentacaoReais: null,
    }, perfil, valores);
  }
  for (const m of de('valor-final')) {
    const valorFinal = m.reais === null ? null : Math.round(m.reais * 100);
    p.o = { ...p.o, valorFinal };
    p.feitas.push(
      valorFinal === null ? 'Valor: volta ao calculado' : `Valor fechado: ${emReais(valorFinal)}`,
    );
  }

  return {
    orcamento: p.o,
    feitas: [...new Set(p.feitas)],
    recusadas: [...new Set(p.recusadas)],
    supostas: [...new Set(p.supostas)],
  };
}
