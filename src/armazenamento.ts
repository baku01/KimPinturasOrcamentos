// Tudo fica no navegador: orçamentos, rascunhos e configurações no localStorage.
// A chave de API fica à parte e nunca entra em orçamento,
// configuração ou exportação.
import { z } from 'zod';
import type { Diagnostico, RespostasGuia } from './guia/tipos';
import { MODELO } from './ia/modelo';
import type {
  MensagemConversa,
  Orcamento,
  PerfilProfissional,
  Prestador,
  Provedor,
  Centavos,
  Regiao,
} from './tipos';

export type { PerfilProfissional };

// Sem `Function` na validação: a CSP do site não permite.
z.config({ jitless: true });

export interface Config {
  provedor: Provedor | null;
  prestador: Prestador;
  base: Regiao | null; // de onde o prestador sai para as obras
  veiculo: { consumoKmPorL: number; precoLitro: Centavos; outrosPorDia: Centavos } | null;
  perfil: PerfilProfissional | null; // não vai na cópia de segurança nem para a IA
  avisoIaVisto: boolean; // o aviso de que o texto vai ao provedor já apareceu
}

export class ErroArmazenamento extends Error {
  constructor(mensagem = 'Não foi possível gravar neste aparelho (sem espaço ou bloqueado).') {
    super(mensagem);
    this.name = 'ErroArmazenamento';
  }
}

const PREFIXO_ORCAMENTO = 'orc:v1:orcamento:';
const CHAVE_CONFIG = 'orc:v1:config';
const PREFIXO_RASCUNHO = 'orc:v1:rascunho:';
const chaveDoTextoDaConversa = (id: string) => `orc:v1:texto-conversa:${id}`;
const PREFIXO_PESQUISA = 'orc:v1:pesquisa:';
const FORMATO_COPIA = 'orcamentos-de-pintura';
const MAX_MENSAGENS = 200;
const MAX_TEXTO_MENSAGEM = 2000;
const chaveDe = (provedor: Provedor) => `orc:v1:chave:${provedor}`;

// --- esquemas -------------------------------------------------------------

const texto = z.string();
// O JSON grava NaN (campo numérico vazio) como null: volta a ser NaN, e o cálculo
// o trata como pendência de dado. Assim o orçamento incompleto não se perde.
const numero = z
  .number()
  .nullable()
  .transform((n) => n ?? Number.NaN);
const provedor = z.enum(['anthropic', 'openai']);
// Só http(s): um endereço "javascript:" vindo de arquivo importado vira link nenhum.
const url = z
  .string()
  .nullable()
  .transform((u) => (u !== null && /^https?:\/\//i.test(u) ? u : null));

const origem = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('digitado'), data: texto }),
  z.object({ tipo: z.literal('referencia'), fonte: texto, url, data: texto }),
  z.object({ tipo: z.literal('loja'), nome: texto, url, data: texto }),
  z.object({ tipo: z.literal('ia'), provedor, url, data: texto }),
]);
const centavosOuNulo = z.number().int().nonnegative().nullable();
const preco = z.object({
  centavos: centavosOuNulo,
  origem: origem.nullable(),
});
const medidas = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('comodo'),
    comprimentoM: numero,
    larguraM: numero,
    peDireitoM: numero,
  }),
  z.object({ tipo: z.literal('area'), areaM2: numero }),
  // Aqui null é "não informado" e continua null.
  z.object({
    tipo: z.literal('direto'),
    paredesM2: z.number().nullable(),
    tetoM2: z.number().nullable(),
    pisoM2: z.number().nullable().optional(),
  }),
]);
const prestador = z.object({ nome: texto, documento: texto, contato: texto });

const regiao = z.object({
  cidade: texto,
  uf: texto,
  coords: z.object({ lat: numero, lon: numero }).nullable(),
  centroDaCidade: z.boolean().optional(),
});
// Campo em branco vale NaN, como nas demais medidas; quem usa confere antes de calcular.
const veiculo = z.object({ consumoKmPorL: numero, precoLitro: numero, outrosPorDia: numero });

// --- respostas do orçamento guiado ----------------------------------------
// Toda chave precisa estar aqui: o zod descarta em silêncio o que não conhece.

const medida = z.number().nullable(); // null = ainda não informado
const parte = z.union([
  z.literal('pontos'),
  z.literal(25),
  z.literal(50),
  z.literal(75),
  z.literal(100),
]);
const teto = z.enum(['bom', 'igual', 'mofo', 'descascando', 'umidade']);
const diagnostico: z.ZodType<Diagnostico> = z.object({
  condicoes: z.array(
    z.object({
      condicao: z.enum([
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
      ]),
      parte,
    }),
  ),
  brilho: z.boolean(),
  liso: z.boolean(),
  cor: z.enum(['parecida', 'escura-clara', 'clara-escura', 'viva']),
  corNova: texto.optional(),
});
const tamanho = z.discriminatedUnion('modo', [
  z.object({
    modo: z.literal('medidas'),
    comprimentoM: medida,
    larguraM: medida,
    alturaM: medida,
    alturaSuposta: z.literal(true).optional(),
  }),
  z.object({ modo: z.literal('direto'), paredesM2: medida, tetoM2: medida }),
  z.object({
    modo: z.literal('olho'),
    referencia: texto,
    ajuste: z
      .object({
        comprimentoM: numero,
        larguraM: numero,
        alturaM: numero,
        alturaSuposta: z.literal(true).optional(),
      })
      .optional(),
  }),
]);
const vaos = z.object({ quantidade: numero, larguraM: numero, alturaM: numero });

const respostas: z.ZodType<RespostasGuia> = z.object({
  teto: teto.nullable(),
  tetoParte: parte.optional(),
  imovel: z.enum(['casa', 'apartamento', 'comercio', 'outro']).nullable(),
  elementos: z.array(
    z.enum([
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
    ]),
  ),
  jeitoDeMedir: z.enum(['medidas', 'direto', 'olho']).nullable(),
  comodos: z.array(
    z.object({
      id: texto,
      tipo: z.enum(['quarto', 'sala', 'cozinha', 'banheiro', 'corredor', 'garagem', 'outro']),
      nome: texto,
      tamanho: tamanho.nullable(),
      portas: vaos,
      janelas: vaos,
      azulejoAteM: medida,
      diagnostico: diagnostico.optional(),
      teto: teto.optional(),
      tetoParte: parte.optional(),
      pisoM2: medida.optional(),
      corNova: texto.optional(),
    }),
  ),
  paredes: diagnostico.nullable(),
  externas: z.array(
    z.object({
      id: texto,
      elemento: z.enum(['paredes-externas', 'fachada', 'muro', 'outros']),
      nome: texto,
      larguraM: medida,
      alturaM: medida,
      areaM2: medida,
      diagnostico: diagnostico.nullable(),
      separada: z.literal(true).optional(),
      material: z.enum(['alvenaria', 'madeira', 'ferro']).nullable().optional(),
      estadoPeca: z.enum(['nova', 'boa', 'ruim', 'ferrugem']).optional(),
      acabamento: z.enum(['esmalte', 'verniz']).optional(),
    }),
  ),
  pecas: z.array(
    z.object({
      id: texto,
      elemento: z.enum(['portas', 'janelas', 'grades', 'portoes']),
      quantidade: numero,
      larguraM: numero,
      alturaM: numero,
      material: z.enum(['madeira', 'ferro']),
      forma: z.enum(['com-batente', 'sem-batente', 'veneziana', 'vazada', 'chapa']),
      estado: z.enum(['nova', 'boa', 'ruim', 'ferrugem']),
      acabamento: z.enum(['esmalte', 'verniz']),
    }),
  ),
  pisoM2: medida,
  moveis: z.enum(['vazio', 'poucos', 'muitos']).nullable(),
  horasMoveis: medida,
  consertoAntes: z.boolean(),
  consertos: z.array(texto).optional(),
  horasBuracos: medida,
  protegerPiso: z.boolean().nullable(),
  execucao: z.enum(['normal', 'dificil', 'muito-dificil']).nullable(),
  andaime: z
    .union([z.object({ alturaM: medida, meses: numero }), z.literal('nao')])
    .nullable(),
  materiais: z.enum(['profissional', 'cliente']).nullable(),
  modalidade: z.enum(['empreita', 'diaria']).nullable().optional(),
  respondidas: z.array(texto),
  descartados: z.array(texto),
});

// --- orçamento e configuração ---------------------------------------------

const equipe = z.object({
  modalidade: z.enum(['empreita', 'diaria']).optional(),
  voce: centavosOuNulo,
  outros: z.array(
    z.object({
      id: texto,
      funcao: z.enum(['pintor', 'ajudante']),
      quantidade: numero,
      diaria: centavosOuNulo,
    }),
  ),
  transporteDia: numero,
  alimentacaoDia: numero,
  despesasDia: numero,
  jornadaH: numero,
  rendimentoExtraPct: numero,
  diasInformados: z.number().nullable(),
});

// A conversa longa é aparada sem recusar o orçamento.
const mensagem = z.object({
  id: texto,
  de: z.enum(['pessoa', 'ia']),
  texto,
  pergunta: texto.transform((s) => s.slice(0, 200)).optional().catch(undefined),
  // Um id cortado apontaria para outra pergunta: longo demais, sai.
  perguntaId: z.string().max(100).optional().catch(undefined),
  respostas: z.array(texto).transform((lista) => lista.slice(0, 4).map((s) => s.slice(0, 40)))
    .optional().catch(undefined),
  anotado: z.array(texto).optional(),
  supostos: z.array(texto).optional(),
  recusados: z.array(texto).optional(),
});

const esquemaOrcamento: z.ZodType<Orcamento> = z.object({
  tituloChat: texto.max(80).optional(),
  versao: z.union([z.literal(1), z.literal(2)]),
  id: texto.min(1),
  criadoEm: texto,
  atualizadoEm: texto,
  prestador,
  cliente: z.object({ nome: texto, contato: texto, enderecoObra: texto }),
  regiao: regiao.nullable(),
  ambientes: z.array(
    z.object({
      id: texto,
      nome: texto,
      medidas,
      vaos: z.array(z.object({ id: texto, larguraM: numero, alturaM: numero, quantidade: numero })),
      incerteza: z.object({ paredesPct: numero, tetoPct: numero }).optional(),
    }),
  ),
  servicos: z.array(
    z.object({
      id: texto,
      catalogoId: texto.nullable(),
      nome: texto,
      ambienteId: texto,
      superficie: z.enum(['paredes', 'teto', 'area', 'piso']),
      demaos: numero,
      demaosPadrao: numero,
      consumos: z.array(z.object({ insumoId: texto, porDemaoM2: numero })),
      horas: z.array(z.object({ funcaoId: texto, horasPorM2: numero })),
      maoDeObra: z.discriminatedUnion('modo', [
        z.object({ modo: z.literal('hora') }),
        z.object({ modo: z.literal('m2'), preco }),
      ]),
      parteArea: numero.optional(),
      fatorHoras: numero.optional(),
      motivo: texto.optional(),
      guia: texto.optional(),
    }),
  ),
  insumos: z.array(
    z.object({
      id: texto,
      nome: texto,
      unidade: z.enum(['L', 'kg', 'un']),
      perdaPct: numero,
      embalagens: z.array(z.object({ id: texto, tamanho: numero, preco })),
      fornecedor: z.enum(['profissional', 'cliente', 'jatem']).optional(),
    }),
  ),
  funcoes: z.array(z.object({ id: texto, nome: texto, precoHora: preco })),
  extras: z.array(
    z.object({
      id: texto,
      descricao: texto,
      quantidade: numero,
      preco,
      catalogoId: texto.optional(),
      unidade: texto.optional(),
      deslocamento: veiculo.extend({ kmIdaVolta: numero, kmEstimado: z.boolean() }).optional(),
      porVisita: z.literal(true).optional(),
      guia: texto.optional(),
    }),
  ),
  percentuais: z.object({
    despesasPct: numero,
    impostoPct: numero,
    lucroPct: numero,
    reservaPct: numero.optional(),
  }),
  horasFixas: z
    .array(
      z.object({
        id: texto,
        descricao: texto,
        horasPintor: numero,
        horasAjudante: numero,
        motivo: texto.optional(),
        guia: texto.optional(),
      }),
    )
    .optional(),
  equipe: equipe.optional(),
  valorFinal: centavosOuNulo.optional(),
  validadeDias: numero,
  condicoesPagamento: texto,
  inicioPrevisto: texto,
  terminoPrevisto: texto,
  observacoes: texto,
  materiaisPor: z.enum(['profissional', 'cliente']).optional(),
  guia: respostas.optional(),
  // Conversa ilegível é descartada sozinha: o orçamento continua abrindo.
  conversa: z.array(mensagem).optional().catch(undefined),
});

const perfil: z.ZodType<PerfilProfissional> = z.object({
  diaria: centavosOuNulo,
  rendaMensal: centavosOuNulo,
  diasMes: numero,
  transporteDia: numero,
  alimentacaoDia: numero,
  ajudantes: numero,
  diariaAjudante: centavosOuNulo,
  diariasAjudantes: z.array(centavosOuNulo).max(20).optional(),
  jornadaH: numero,
  despesasMes: z.object({ ferramentas: numero, equipamentos: numero, outras: numero }),
  reservaPct: numero,
  lucroPct: numero,
  impostoPct: numero,
  rendimentoExtraPct: numero,
});

const esquemaConfig: z.ZodType<Config> = z.object({
  provedor: provedor.nullable(),
  prestador,
  // Ausentes em configuração gravada antes: continuam válidas.
  base: regiao.nullable().default(null),
  veiculo: veiculo.nullable().default(null),
  perfil: perfil.nullable().default(null),
  avisoIaVisto: z.boolean().default(false),
});

const esquemaCopia = z.object({
  formato: z.literal(FORMATO_COPIA),
  versao: z.literal(1),
  orcamentos: z.array(z.unknown()),
});

// --- acesso ao navegador --------------------------------------------------

type Onde = 'localStorage' | 'sessionStorage';

const MUDANCA_DE_ORCAMENTOS = 'mudanca-de-orcamentos';
const chaveDeOrcamento = (chave: string) =>
  chave.startsWith(PREFIXO_ORCAMENTO) || chave.startsWith(PREFIXO_RASCUNHO);

export function observarOrcamentos(avisar: () => void): () => void {
  const outraAba = (evento: StorageEvent) => {
    if (evento.key === null || chaveDeOrcamento(evento.key) || evento.key === CHAVE_CONFIG) avisar();
  };
  window.addEventListener(MUDANCA_DE_ORCAMENTOS, avisar);
  window.addEventListener('storage', outraAba);
  return () => {
    window.removeEventListener(MUDANCA_DE_ORCAMENTOS, avisar);
    window.removeEventListener('storage', outraAba);
  };
}

function avisarMudanca(onde: Onde, chave: string): void {
  if (onde === 'localStorage' && (chaveDeOrcamento(chave) || chave === CHAVE_CONFIG)) {
    globalThis.window?.dispatchEvent(new Event(MUDANCA_DE_ORCAMENTOS));
  }
}

// Com cookies bloqueados, o simples acesso ao armazenamento lança erro.
function ler(onde: Onde, chave: string): string | null {
  try {
    return globalThis[onde].getItem(chave);
  } catch {
    return null;
  }
}

function gravar(onde: Onde, chave: string, valor: string): void {
  try {
    globalThis[onde].setItem(chave, valor);
    avisarMudanca(onde, chave);
  } catch {
    throw new ErroArmazenamento();
  }
}

function remover(onde: Onde, chave: string): void {
  try {
    globalThis[onde].removeItem(chave);
    avisarMudanca(onde, chave);
  } catch {
    // Armazenamento indisponível: não há o que apagar.
  }
}

function interpretar<T>(bruto: string | null, esquema: z.ZodType<T>): T | null {
  if (bruto === null) return null;
  try {
    const resultado = esquema.safeParse(JSON.parse(bruto));
    return resultado.success ? resultado.data : null;
  } catch {
    return null;
  }
}

// --- orçamentos -----------------------------------------------------------

/** Item corrompido é contado e deixado onde está, nunca apagado. */
function chavesCom(prefixo: string): string[] {
  try {
    const chaves = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    return chaves.filter((chave) => chave !== null).filter((chave) => chave.startsWith(prefixo));
  } catch {
    return []; // Armazenamento indisponível: lista vazia.
  }
}

function carregarTodos(prefixo: string): { orcamentos: Orcamento[]; ignorados: number } {
  const orcamentos: Orcamento[] = [];
  let ignorados = 0;
  for (const chave of chavesCom(prefixo)) {
    const orcamento = interpretar(ler('localStorage', chave), esquemaOrcamento);
    if (orcamento) orcamentos.push(orcamento);
    else ignorados++;
  }
  orcamentos.sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
  return { orcamentos, ignorados };
}

export function listar(): Orcamento[] {
  return carregarTodos(PREFIXO_ORCAMENTO).orcamentos;
}

/** Quantos orçamentos salvos não puderam ser lidos (a tela deve avisar). */
export function itensIgnorados(): number {
  return carregarTodos(PREFIXO_ORCAMENTO).ignorados;
}

export function obter(id: string): Orcamento | null {
  return interpretar(ler('localStorage', PREFIXO_ORCAMENTO + id), esquemaOrcamento);
}

/**
 * Algum campo do orçamento guiado, que uma versão antiga do app ignoraria, mostrando outro
 * preço. Ela recusa a versão 2.
 */
function usaCampoNovo(o: Orcamento): boolean {
  const presente = (...valores: unknown[]) => valores.some((v) => v !== undefined);
  return (
    presente(o.equipe, o.materiaisPor, o.guia, o.percentuais.reservaPct) ||
    (o.valorFinal ?? null) !== null ||
    (o.horasFixas?.length ?? 0) > 0 ||
    o.ambientes.some((a) => a.medidas.tipo === 'direto' || presente(a.incerteza)) ||
    o.servicos.some(
      (s) => s.superficie === 'piso' || presente(s.parteArea, s.fatorHoras, s.motivo, s.guia),
    ) ||
    o.insumos.some((i) => presente(i.fornecedor)) ||
    o.extras.some((x) => presente(x.porVisita, x.guia))
  );
}

/** A conversa longa perde as mensagens mais antigas e o fim de um texto enorme. */
const aparar = (conversa: MensagemConversa[]): MensagemConversa[] =>
  conversa
    .slice(-MAX_MENSAGENS)
    .map((m) => ({ ...m, texto: m.texto.slice(0, MAX_TEXTO_MENSAGEM) }));

const paraGravar = (o: Orcamento): string =>
  JSON.stringify({
    ...o,
    versao: usaCampoNovo(o) ? 2 : o.versao,
    conversa: o.conversa && aparar(o.conversa),
  });

export function salvar(o: Orcamento): void {
  // Valida o que será lido depois: nada é salvo se não puder ser reaberto.
  const valido = interpretar(paraGravar(o), esquemaOrcamento);
  if (!valido) throw new ErroArmazenamento('Orçamento com dados inválidos: não foi salvo.');
  gravar('localStorage', PREFIXO_ORCAMENTO + valido.id, JSON.stringify(valido));
}

export function excluir(id: string): void {
  guardarTextoDaConversa(id, '');
  guardarPesquisaDaAba(id, null);
  remover('localStorage', PREFIXO_ORCAMENTO + id);
}

// O texto ainda não enviado fica separado do orçamento e só dura nesta aba.
export function lerTextoDaConversa(id: string): string {
  return ler('sessionStorage', chaveDoTextoDaConversa(id)) ?? '';
}

export function guardarTextoDaConversa(id: string, texto: string): void {
  const chave = chaveDoTextoDaConversa(id);
  if (texto === '') {
    remover('sessionStorage', chave);
    return;
  }
  try {
    gravar('sessionStorage', chave, texto);
  } catch {
    // Se a sessão não puder gravar, o campo continua funcionando em memória.
  }
}

// A cotação já paga também só dura nesta aba. Recarregar, ou o celular descartar a página em
// segundo plano, não a perde. Quem confere o conteúdo é a tela da conversa.
export function lerPesquisasDaAba(): { id: string; texto: string }[] {
  try {
    return Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i))
      .filter((chave) => chave !== null)
      .filter((chave) => chave.startsWith(PREFIXO_PESQUISA))
      .map((chave) => ({
        id: chave.slice(PREFIXO_PESQUISA.length),
        texto: ler('sessionStorage', chave) ?? '',
      }));
  } catch {
    return []; // sem acesso à sessão
  }
}

export function guardarPesquisaDaAba(id: string, texto: string | null): void {
  if (texto === null) {
    remover('sessionStorage', PREFIXO_PESQUISA + id);
    return;
  }
  try {
    gravar('sessionStorage', PREFIXO_PESQUISA + id, texto);
  } catch {
    // Sem espaço ou bloqueado: a cotação continua em memória até fechar a página.
  }
}

// --- rascunhos ------------------------------------------------------------
// Um por orçamento, para sobreviver a aba fechada ou app encerrado no celular. Ficam à
// parte dos salvos: não aparecem em listar() nem na cópia de segurança.

export function listarRascunhos(): Orcamento[] {
  return carregarTodos(PREFIXO_RASCUNHO).orcamentos;
}

export function lerRascunho(id: string): Orcamento | null {
  return interpretar(ler('localStorage', PREFIXO_RASCUNHO + id), esquemaOrcamento);
}

/**
 * Devolve false se não gravou, para a tela avisar: sem espaço, bloqueado ou com valor que
 * não poderia ser lido de volta. Nesse caso o rascunho anterior fica como estava.
 */
export function gravarRascunho(o: Orcamento): boolean {
  try {
    const texto = paraGravar(o);
    if (!interpretar(texto, esquemaOrcamento)) return false;
    gravar('localStorage', PREFIXO_RASCUNHO + o.id, texto);
    return true;
  } catch {
    return false;
  }
}

export function apagarRascunho(id: string): void {
  // Salvar ou descartar alterações mantém a conversa se o orçamento ainda existe.
  if (ler('localStorage', PREFIXO_ORCAMENTO + id) === null) {
    guardarTextoDaConversa(id, '');
    guardarPesquisaDaAba(id, null);
  }
  remover('localStorage', PREFIXO_RASCUNHO + id);
}

/** Rascunhos que não abrem ainda guardam dados do cliente: a tela oferece apagá-los. */
export function rascunhosIlegiveis(): number {
  return carregarTodos(PREFIXO_RASCUNHO).ignorados;
}

export function apagarRascunhosIlegiveis(): void {
  for (const chave of chavesCom(PREFIXO_RASCUNHO)) {
    if (!interpretar(ler('localStorage', chave), esquemaOrcamento)) {
      apagarRascunho(chave.slice(PREFIXO_RASCUNHO.length));
    }
  }
}

// --- configuração ---------------------------------------------------------

export function lerConfig(): Config {
  return (
    interpretar(ler('localStorage', CHAVE_CONFIG), esquemaConfig) ?? {
      provedor: null,
      prestador: { nome: '', documento: '', contato: '' },
      base: null,
      veiculo: null,
      perfil: null,
      avisoIaVisto: false,
    }
  );
}

export function salvarConfig(c: Config): void {
  // A validação descarta campos que não são da configuração.
  const valida = interpretar(JSON.stringify(c), esquemaConfig);
  if (!valida) throw new ErroArmazenamento('Configuração inválida: não foi salva.');
  // Uma aba ainda na versão anterior exige `modelos`: sem ele, descartaria tudo.
  const modelos = { anthropic: MODELO.anthropic.id, openai: MODELO.openai.id };
  gravar('localStorage', CHAVE_CONFIG, JSON.stringify({ ...valida, modelos }));
}

// --- menu lateral ---------------------------------------------------------

const CHAVE_MENU = 'orc:v1:menu';

/** Menu recolhido no computador. É do aparelho: não entra na configuração nem na cópia. */
export function lerMenuRecolhido(): boolean {
  return ler('localStorage', CHAVE_MENU) === 'recolhido';
}

export function guardarMenuRecolhido(recolhido: boolean): void {
  try {
    gravar('localStorage', CHAVE_MENU, recolhido ? 'recolhido' : 'aberto');
  } catch {
    // Armazenamento bloqueado: a escolha vale só enquanto a página estiver aberta.
  }
}

// --- chave de API ---------------------------------------------------------

export function lerChave(p: Provedor): string | null {
  return ler('sessionStorage', chaveDe(p)) ?? ler('localStorage', chaveDe(p));
}

/** Por padrão dura só a sessão; `lembrar` é a escolha explícita de guardar no aparelho. */
export function guardarChave(p: Provedor, chave: string, lembrar: boolean): void {
  apagarChave(p);
  const limpa = chave.trim();
  if (limpa) gravar(lembrar ? 'localStorage' : 'sessionStorage', chaveDe(p), limpa);
}

export function apagarChave(p: Provedor): void {
  remover('sessionStorage', chaveDe(p));
  remover('localStorage', chaveDe(p));
}

export function chaveLembrada(p: Provedor): boolean {
  return ler('localStorage', chaveDe(p)) !== null;
}

// --- cópia de segurança ---------------------------------------------------

/**
 * A configuração (base e veículo) e a conversa não entram. Do extra de deslocamento saem também
 * os km e os dados do veículo usados na conta; a linha com dias e custo continua.
 */
export function exportarDados(): string {
  const orcamentos = listar().map((o) => ({
    ...o,
    conversa: undefined,
    extras: o.extras.map((x) => ({ ...x, deslocamento: undefined })),
  }));
  return JSON.stringify({ formato: FORMATO_COPIA, versao: 1, orcamentos }, null, 2);
}

/**
 * Importa só orçamentos válidos e nunca sobrescreve um que já existe no aparelho:
 * repetidos e inválidos contam como ignorados.
 */
export function importarDados(json: string): { importados: number; ignorados: number } {
  let dados: unknown;
  try {
    dados = JSON.parse(json);
  } catch {
    throw new ErroArmazenamento('O arquivo não é um JSON válido.');
  }
  const copia = esquemaCopia.safeParse(dados);
  if (!copia.success) {
    throw new ErroArmazenamento('O arquivo não é uma cópia de segurança deste aplicativo.');
  }
  let importados = 0;
  let ignorados = 0;
  for (const item of copia.data.orcamentos) {
    // A conversa não vem de arquivo: o que vier é ignorado.
    const semConversa =
      typeof item === 'object' && item !== null ? { ...item, conversa: undefined } : item;
    const orcamento = esquemaOrcamento.safeParse(semConversa);
    if (!orcamento.success || ler('localStorage', PREFIXO_ORCAMENTO + orcamento.data.id) !== null) {
      ignorados++;
      continue;
    }
    gravar('localStorage', PREFIXO_ORCAMENTO + orcamento.data.id, paraGravar(orcamento.data));
    importados++;
  }
  return { importados, ignorados };
}
