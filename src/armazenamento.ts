// Tudo fica no navegador: orçamentos, rascunhos e configurações no localStorage.
// A chave de API fica à parte e nunca entra em orçamento,
// configuração ou exportação.
import { z } from 'zod';
import type { Orcamento, Prestador, Provedor, Centavos, Regiao } from './tipos';

// Sem `Function` na validação: a CSP do site não permite.
z.config({ jitless: true });

export interface Config {
  provedor: Provedor | null;
  modelos: Record<Provedor, string>;
  prestador: Prestador;
  base: Regiao | null; // de onde o prestador sai para as obras
  veiculo: { consumoKmPorL: number; precoLitro: Centavos; outrosPorDia: Centavos } | null;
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
const FORMATO_COPIA = 'orcamentos-de-pintura';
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
const preco = z.object({
  centavos: z.number().int().nonnegative().nullable(),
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

const esquemaOrcamento: z.ZodType<Orcamento> = z.object({
  versao: z.literal(1),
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
    }),
  ),
  servicos: z.array(
    z.object({
      id: texto,
      catalogoId: texto.nullable(),
      nome: texto,
      ambienteId: texto,
      superficie: z.enum(['paredes', 'teto', 'area']),
      demaos: numero,
      demaosPadrao: numero,
      consumos: z.array(z.object({ insumoId: texto, porDemaoM2: numero })),
      horas: z.array(z.object({ funcaoId: texto, horasPorM2: numero })),
      maoDeObra: z.discriminatedUnion('modo', [
        z.object({ modo: z.literal('hora') }),
        z.object({ modo: z.literal('m2'), preco }),
      ]),
    }),
  ),
  insumos: z.array(
    z.object({
      id: texto,
      nome: texto,
      unidade: z.enum(['L', 'kg', 'un']),
      perdaPct: numero,
      embalagens: z.array(z.object({ id: texto, tamanho: numero, preco })),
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
    }),
  ),
  percentuais: z.object({ despesasPct: numero, impostoPct: numero, lucroPct: numero }),
  validadeDias: numero,
  condicoesPagamento: texto,
  inicioPrevisto: texto,
  terminoPrevisto: texto,
  observacoes: texto,
});

const esquemaConfig: z.ZodType<Config> = z.object({
  provedor: provedor.nullable(),
  modelos: z.object({ anthropic: texto, openai: texto }),
  prestador,
  // Ausentes em configuração gravada antes: continuam válidas.
  base: regiao.nullable().default(null),
  veiculo: veiculo.nullable().default(null),
});

const esquemaCopia = z.object({
  formato: z.literal(FORMATO_COPIA),
  versao: z.literal(1),
  orcamentos: z.array(z.unknown()),
});

// --- acesso ao navegador --------------------------------------------------

type Onde = 'localStorage' | 'sessionStorage';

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
  } catch {
    throw new ErroArmazenamento();
  }
}

function remover(onde: Onde, chave: string): void {
  try {
    globalThis[onde].removeItem(chave);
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

export function salvar(o: Orcamento): void {
  // Valida o que será lido depois: nada é salvo se não puder ser reaberto.
  const valido = interpretar(JSON.stringify(o), esquemaOrcamento);
  if (!valido) throw new ErroArmazenamento('Orçamento com dados inválidos: não foi salvo.');
  gravar('localStorage', PREFIXO_ORCAMENTO + valido.id, JSON.stringify(valido));
}

export function excluir(id: string): void {
  remover('localStorage', PREFIXO_ORCAMENTO + id);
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
    const texto = JSON.stringify(o);
    if (!interpretar(texto, esquemaOrcamento)) return false;
    gravar('localStorage', PREFIXO_RASCUNHO + o.id, texto);
    return true;
  } catch {
    return false;
  }
}

export function apagarRascunho(id: string): void {
  remover('localStorage', PREFIXO_RASCUNHO + id);
}

/** Rascunhos que não abrem ainda guardam dados do cliente: a tela oferece apagá-los. */
export function rascunhosIlegiveis(): number {
  return carregarTodos(PREFIXO_RASCUNHO).ignorados;
}

export function apagarRascunhosIlegiveis(): void {
  for (const chave of chavesCom(PREFIXO_RASCUNHO)) {
    if (!interpretar(ler('localStorage', chave), esquemaOrcamento)) remover('localStorage', chave);
  }
}

// --- configuração ---------------------------------------------------------

export function lerConfig(): Config {
  return (
    interpretar(ler('localStorage', CHAVE_CONFIG), esquemaConfig) ?? {
      provedor: null,
      modelos: { anthropic: 'claude-sonnet-5-6', openai: 'gpt-6.2-sol' },
      prestador: { nome: '', documento: '', contato: '' },
      base: null,
      veiculo: null,
    }
  );
}

export function salvarConfig(c: Config): void {
  // A validação descarta campos que não são da configuração.
  const valida = interpretar(JSON.stringify(c), esquemaConfig);
  if (!valida) throw new ErroArmazenamento('Configuração inválida: não foi salva.');
  gravar('localStorage', CHAVE_CONFIG, JSON.stringify(valida));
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
 * A configuração (base e veículo) não entra. Do extra de deslocamento saem também os km e os
 * dados do veículo usados na conta; a linha com dias e custo continua.
 */
export function exportarDados(): string {
  const orcamentos = listar().map((o) => ({
    ...o,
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
    const orcamento = esquemaOrcamento.safeParse(item);
    if (!orcamento.success || ler('localStorage', PREFIXO_ORCAMENTO + orcamento.data.id) !== null) {
      ignorados++;
      continue;
    }
    gravar('localStorage', PREFIXO_ORCAMENTO + orcamento.data.id, JSON.stringify(orcamento.data));
    importados++;
  }
  return { importados, ignorados };
}
