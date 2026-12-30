// Regras das telas sem React: o que entra, o que sai e o que precisa de confirmação.
import type { Config } from '../../armazenamento';
import {
  aplicarDeslocamento,
  custoDiario,
  estimarKmIdaVolta,
  sugerirDias,
} from '../../deslocamento';
import { montar } from '../../guia/montar';
import { GERADO } from '../../guia/perguntas';
import {
  CATALOGO,
  aplicarRegiao,
  adicionarServico,
  removerServico,
  superficiesDoServico,
} from '../../padroes';
import { efeitoDoValor } from '../../preco';
import type {
  Ambiente,
  Deslocamento,
  Extra,
  Insumo,
  Medidas,
  Orcamento,
  PerfilProfissional,
  Preco,
  Resultado,
  Superficie,
} from '../../tipos';
import { NOME_SUPERFICIE, dataDe, dinheiro, numero } from '../comum';

// Salvar e conversar sem editar a obra não mudam o PDF da proposta nem o da lista.
export const conteudoDoPdf = (o: Orcamento, detalhado = false) =>
  JSON.stringify({ ...o, atualizadoEm: '', conversa: undefined, detalhado });

export const TODOS = 'todos';
export type Onde = 'paredes' | 'teto';

// --- Ambientes ----------------------------------------------------------------------------

export function nomeNovoAmbiente(ambientes: Ambiente[]): string {
  const usados = new Set(ambientes.map((a) => a.nome.trim().toLowerCase()));
  let n = ambientes.length + 1;
  while (usados.has(`ambiente ${n}`)) n += 1;
  return `Ambiente ${n}`;
}

export function temMedidas({ medidas }: Ambiente): boolean {
  const valores =
    medidas.tipo === 'area'
      ? [medidas.areaM2]
      : medidas.tipo === 'direto'
        ? [medidas.paredesM2 ?? 0, medidas.tetoM2 ?? 0, medidas.pisoM2 ?? 0]
        : [medidas.comprimentoM, medidas.larguraM, medidas.peDireitoM];
  return valores.some((v) => v > 0);
}

function semServicosDo(o: Orcamento, ambienteId: string): Orcamento {
  return o.servicos
    .filter((s) => s.ambienteId === ambienteId)
    .reduce((parcial, s) => removerServico(parcial, s.id), o);
}

export function removerAmbiente(o: Orcamento, ambienteId: string): Orcamento {
  const limpo = semServicosDo(o, ambienteId);
  return { ...limpo, ambientes: limpo.ambientes.filter((a) => a.id !== ambienteId) };
}

/** Os serviços do ambiente saem: superfície nunca é movida nem fundida. */
export function trocarMedida(o: Orcamento, ambienteId: string, tipo: Medidas['tipo']): Orcamento {
  const limpo = semServicosDo(o, ambienteId);
  const medidas: Medidas =
    tipo === 'area'
      ? { tipo, areaM2: 0 }
      : tipo === 'direto'
        ? { tipo, paredesM2: null, tetoM2: null }
        : { tipo, comprimentoM: 0, larguraM: 0, peDireitoM: 0 };
  return {
    ...limpo,
    ambientes: limpo.ambientes.map((a) => (a.id === ambienteId ? { ...a, medidas } : a)),
  };
}

const informado = (p: Preco) =>
  p.centavos !== null && (p.origem?.tipo === 'digitado' || p.origem?.tipo === 'loja');

// O de referência volta sozinho; digitado, de loja e da IA não.
const seriaPerdido = (p: Preco) => p.centavos !== null && p.origem !== null && p.origem.tipo !== 'referencia';

/** Preços informados pela pessoa ou pela IA que existem em `antes` e somem em `depois`. */
export function precosPerdidos(antes: Orcamento, depois: Orcamento): string[] {
  const perdas: string[] = [];
  for (const insumo of antes.insumos) {
    if (depois.insumos.some((i) => i.id === insumo.id)) continue;
    for (const e of insumo.embalagens) {
      if (seriaPerdido(e.preco)) {
        perdas.push(`preço de ${insumo.nome} (${numero(e.tamanho)} ${insumo.unidade})`);
      }
    }
  }
  for (const funcao of antes.funcoes) {
    if (!depois.funcoes.some((f) => f.id === funcao.id) && seriaPerdido(funcao.precoHora)) {
      perdas.push(`valor por hora de ${funcao.nome}`);
    }
  }
  for (const servico of antes.servicos) {
    if (depois.servicos.some((s) => s.id === servico.id)) continue;
    if (servico.maoDeObra.modo === 'm2' && seriaPerdido(servico.maoDeObra.preco)) {
      perdas.push(`preço por m² de ${servico.nome}`);
    }
  }
  return perdas;
}

// --- Serviços -----------------------------------------------------------------------------

// Preparo de parede que tem serviço próprio de teto no catálogo. A pintura é oferecida à parte.
const NO_TETO: Partial<Record<string, string>> = {
  'selador-interno': 'selador-teto',
  'massa-corrida': 'massa-corrida-teto',
  'textura-interna': 'textura-teto',
  'fundo-preparador': 'fundo-preparador-teto',
};

/** Superfícies do cômodo em que o serviço cabe. Serviço externo só cabe nas paredes. */
function superficiesNoComodo(catalogoId: string): Superficie[] {
  const { superficies, ambiente } = superficiesDoServico(catalogoId);
  if (ambiente === 'externo') return ['paredes'];
  const noComodo = superficies.filter((s) => s !== 'area');
  return NO_TETO[catalogoId] === undefined ? noComodo : [...noComodo, 'teto'];
}

/** Só há o que escolher quando algum serviço cabe tanto na parede quanto no teto. */
export function precisaEscolherSuperficie(catalogoIds: string[]): boolean {
  return catalogoIds.some((id) => superficiesNoComodo(id).length > 1);
}

export interface ItemPlanejado {
  catalogoId: string;
  ambienteId: string;
  superficie: Superficie;
}

export interface Plano {
  itens: ItemPlanejado[];
  adicionados: string[]; // um texto por item
  confirmar: string[]; // dúvidas que o usuário precisa aceitar antes
  ignorados: string[]; // o que ficou de fora e por quê
  oferta: string | null; // pergunta para pôr a pintura de teto no lugar da de parede
}

const catalogo = (id: string) => CATALOGO.find((c) => c.id === id);

/** Madeira, metal, piso: não é certo que todo ambiente do lote seja desse material. */
function emVariosAmbientes(o: Orcamento, itens: ItemPlanejado[]): string[] {
  const porLugares = new Map<string, string[]>(); // ambientes -> serviços
  for (const catalogoId of new Set(itens.map((i) => i.catalogoId))) {
    const { superficies, ambiente } = superficiesDoServico(catalogoId);
    // Preparo de parede ou teto serve a qualquer cômodo: não há o que confirmar.
    if (ambiente !== 'qualquer' || superficies.includes('paredes')) continue;
    const ids = new Set(itens.filter((i) => i.catalogoId === catalogoId).map((i) => i.ambienteId));
    if (ids.size < 2) continue;
    const lugares = o.ambientes
      .filter((a) => ids.has(a.id))
      .map((a) => a.nome || 'ambiente sem nome')
      .join(', ');
    porLugares.set(lugares, [...(porLugares.get(lugares) ?? []), catalogo(catalogoId)?.nome ?? catalogoId]);
  }
  return Array.from(
    porLugares,
    ([lugares, servicos]) =>
      `${servicos.join(', ')}: vai entrar em ${lugares}. Para incluir em um só, cancele e escolha o ambiente.`,
  );
}

export function planejarServicos(
  o: Orcamento,
  alvo: string, // id do ambiente ou TODOS
  catalogoIds: string[],
  onde: Onde,
  pinturaDeTeto = false, // a oferta foi aceita
): Plano {
  const plano: Plano = { itens: [], adicionados: [], confirmar: [], ignorados: [], oferta: null };
  const escolheSuperficie = precisaEscolherSuperficie(catalogoIds);

  for (const ambiente of o.ambientes.filter((a) => alvo === TODOS || a.id === alvo)) {
    for (const escolhido of catalogoIds) {
      let catalogoId = escolhido;
      const paredeNoTeto =
        ambiente.medidas.tipo !== 'area' &&
        escolheSuperficie &&
        onde === 'teto' &&
        escolhido === 'pintura-parede-interna';
      const parDeTeto =
        ambiente.medidas.tipo !== 'area' && escolheSuperficie && onde === 'teto'
          ? NO_TETO[escolhido]
          : undefined;
      if (parDeTeto) catalogoId = parDeTeto;
      if (paredeNoTeto && pinturaDeTeto) catalogoId = 'pintura-teto';
      else if (paredeNoTeto) {
        const temPintura = o.servicos.some(
          (s) => s.ambienteId === ambiente.id && s.catalogoId === 'pintura-teto',
        );
        if (!temPintura) {
          plano.oferta = `"${catalogo(escolhido)?.nome ?? escolhido}" não vai no teto. Incluir "${catalogo('pintura-teto')?.nome ?? 'Pintura de teto'}" no lugar?`;
        }
      }
      const servico = catalogo(catalogoId);
      if (!servico) continue;
      const { superficies, ambiente: uso } = superficiesDoServico(catalogoId);
      const em = `${servico.nome} em ${ambiente.nome || 'ambiente sem nome'}`;
      const ignorar = (motivo: string) => plano.ignorados.push(`${em}: ${motivo}`);
      let superficie: Superficie = 'area';
      let duvida = '';

      const medidas = ambiente.medidas;
      if (medidas.tipo !== 'area') {
        const possiveis = superficiesNoComodo(catalogoId);
        const primeira = possiveis[0];
        if (!primeira) {
          ignorar('precisa de um ambiente medido por área');
          continue;
        }
        // Serviço só de piso não depende da escolha entre parede e teto.
        const escolhe = escolheSuperficie && !(possiveis.length === 1 && primeira === 'piso');
        if (escolhe && !possiveis.includes(onde)) {
          ignorar(onde === 'teto' ? 'é de parede, não vai no teto' : 'é de teto, não vai na parede');
          continue;
        }
        superficie = escolhe ? onde : primeira;
        // Medido em m²: sem a área daquela parte não há o que calcular. O piso sem área própria usa a do teto.
        if (medidas.tipo === 'direto') {
          if (superficie === 'paredes' && medidas.paredesM2 === null) {
            ignorar('o ambiente não tem área de parede informada');
            continue;
          }
          if (superficie === 'piso' && (medidas.pisoM2 ?? medidas.tetoM2) === null) {
            ignorar('o ambiente não tem área de piso informada');
            continue;
          }
          if (superficie === 'teto' && medidas.tetoM2 === null) {
            ignorar('o ambiente não tem área de teto informada');
            continue;
          }
        }
        if (uso === 'externo') duvida = 'é serviço de área externa e o ambiente é um cômodo';
      } else {
        if (!superficies.includes('area')) {
          ignorar(`é de ${superficies.includes('piso') ? 'piso' : 'teto'} e só entra em cômodo`);
          continue;
        }
        if (uso === 'interno') {
          duvida = 'é serviço de área interna e o ambiente é medido por área';
        }
      }

      const noMesmoLugar = [...o.servicos, ...plano.itens].filter(
        (s) => s.ambienteId === ambiente.id && s.superficie === superficie,
      );
      if (noMesmoLugar.some((s) => s.catalogoId === catalogoId)) {
        ignorar('já está no orçamento');
        continue;
      }
      // "Todos os ambientes" só aplica onde o serviço combina.
      if (duvida && alvo === TODOS) {
        ignorar(`${duvida}. Para incluir, escolha só esse ambiente`);
        continue;
      }

      const rotulo = `${em} (${NOME_SUPERFICIE[superficie]})`;
      if (duvida) plano.confirmar.push(`${rotulo}: ${duvida}`);
      if (servico.categoria === 'acabamento') {
        const outros = noMesmoLugar
          .map((s) => catalogo(s.catalogoId ?? ''))
          .filter((c) => c?.categoria === 'acabamento')
          .map((c) => c?.nome ?? '');
        if (outros.length > 0) {
          plano.confirmar.push(
            `${rotulo}: já há outro acabamento nessa superfície (${outros.join(', ')}), e os dois serão cobrados`,
          );
        }
      }
      plano.itens.push({ catalogoId, ambienteId: ambiente.id, superficie });
      plano.adicionados.push(rotulo);
    }
  }
  if (alvo === TODOS) plano.confirmar.push(...emVariosAmbientes(o, plano.itens));
  return plano;
}

export function aplicarPlano(o: Orcamento, itens: ItemPlanejado[]): Orcamento {
  return itens.reduce(
    (parcial, i) => adicionarServico(parcial, i.catalogoId, i.ambienteId, i.superficie),
    o,
  );
}

export function mensagemDoPlano({ adicionados, ignorados }: Plano): string {
  const entrou =
    adicionados.length > 0 ? `Adicionado: ${adicionados.join('; ')}.` : 'Nada foi adicionado.';
  return ignorados.length > 0 ? `${entrou} Ignorado: ${ignorados.join('; ')}.` : entrou;
}

/** Selador e massa no teto: a tabela só tem a produtividade de parede. */
export const usaHorasDeParede = (s: { catalogoId: string | null; superficie: Superficie }): boolean =>
  s.superficie === 'teto' && (s.catalogoId === 'massa-corrida' || s.catalogoId === 'selador-interno');

// --- Materiais ----------------------------------------------------------------------------

/** Preço de referência por L, kg ou unidade; `null` sem região ou sem preço publicado. */
export function referenciaPorUnidade(o: Orcamento, insumoId: string): number | null {
  if (!o.regiao) return null;
  const vazio: Orcamento = {
    ...o,
    insumos: o.insumos.map((i) => ({
      ...i,
      embalagens: [{ id: 'referencia', tamanho: 1, preco: { centavos: null, origem: null } }],
    })),
  };
  const insumo = aplicarRegiao(vazio, o.regiao).insumos.find((i) => i.id === insumoId);
  return insumo?.embalagens[0]?.preco.centavos ?? null;
}

/** Preço por unidade a partir do dobro da referência: pode ser o preço da lata. */
export function pareceLataNoCampoPorUnidade(preco: Preco, referencia: number | null): boolean {
  return informado(preco) && referencia !== null && referencia > 0 && (preco.centavos ?? 0) >= 2 * referencia;
}

/** Um tamanho por vez: informar de novo o mesmo tamanho troca o preço. */
export function definirEmbalagem(insumo: Insumo, tamanho: number, preco: Preco): Insumo {
  const existe = insumo.embalagens.some((e) => e.tamanho === tamanho);
  return {
    ...insumo,
    embalagens: existe
      ? insumo.embalagens.map((e) => (e.tamanho === tamanho ? { ...e, preco } : e))
      : [...insumo.embalagens, { id: crypto.randomUUID(), tamanho, preco }],
  };
}

// --- Resumo e rascunho --------------------------------------------------------------------

/** Grupos cujo subtotal não pode ser mostrado como valor fechado. */
export function gruposPendentes(
  o: Orcamento,
  r: Resultado,
): { materiais: boolean; maoDeObra: boolean; extras: boolean } {
  const comDado = new Set(r.pendencias.filter((p) => p.motivo === 'dado').map((p) => p.itemId));
  const algum = (itens: { id: string }[]) => itens.some((i) => comDado.has(i.id));
  const semValor = (linhas: { subtotal: number | null }[]) =>
    linhas.some((l) => l.subtotal === null);
  const servico = algum(o.servicos);
  return {
    // O material do cliente fica fora do preço: não ter subtotal não é pendência.
    materiais:
      servico || algum(o.insumos) || semValor(r.materiais.filter((m) => m.fornecedor !== 'cliente')),
    maoDeObra:
      servico ||
      algum(o.funcoes) ||
      semValor(r.maoDeObra) ||
      [...comDado].some((id) => id.startsWith('equipe:')),
    extras: algum(o.extras) || semValor(r.extras),
  };
}

/** Texto com as chaves em ordem, para comparar orçamentos de origens diferentes. */
const emOrdem = (valor: unknown) =>
  JSON.stringify(valor, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

/** Qualquer campo preenchido ou mudado em relação a um orçamento em branco. */
export function rascunhoTemConteudo(o: Orcamento, branco: Orcamento): boolean {
  const conteudo = (x: Orcamento) => emOrdem({ ...x, versao: 1, id: '', criadoEm: '', atualizadoEm: '' });
  return conteudo(o) !== conteudo(branco);
}

export const nomeDoCliente = (o: Orcamento) => o.cliente.nome.trim() || 'Cliente sem nome';

/** O que distingue um rascunho: data, cidade e quantos ambientes. */
export function detalheDoRascunho(o: Orcamento): string {
  const cidade = o.regiao ? `${o.regiao.cidade} - ${o.regiao.uf}` : 'sem cidade';
  const n = o.ambientes.length;
  return `criado em ${dataDe(o.criadoEm)}, ${cidade}, ${n} ${n === 1 ? 'ambiente' : 'ambientes'}`;
}

/** Nome para botões e perguntas: sem nome de cliente, ou repetido, leva o detalhe junto. */
export function rotuloDoRascunho(o: Orcamento, todos: Orcamento[]): string {
  const nome = nomeDoCliente(o);
  const unico = o.cliente.nome.trim() !== '' && todos.filter((x) => nomeDoCliente(x) === nome).length === 1;
  return unico ? nome : `${nome}, ${detalheDoRascunho(o)}`;
}

// --- Deslocamento -------------------------------------------------------------------------

type Viagem = Pick<Config, 'base' | 'veiculo'>;

const SEM_DADOS: Deslocamento = {
  kmIdaVolta: Number.NaN,
  kmEstimado: false,
  consumoKmPorL: Number.NaN,
  precoLitro: Number.NaN,
  outrosPorDia: Number.NaN,
};

/** O mesmo extra que `aplicarDeslocamento` substitui. */
export const acharDeslocamento = (o: Orcamento): Extra | undefined =>
  o.extras.find((x) => x.deslocamento !== undefined) ??
  o.extras.find((x) => x.catalogoId === 'deslocamento');

export const dadosDaViagem = (x: Extra | undefined): Deslocamento => x?.deslocamento ?? SEM_DADOS;

/** Valor por dia posto pela pessoa, e não o que a conta daria. */
export function custoDigitado(x: Extra | undefined): boolean {
  return x !== undefined && x.preco.centavos !== null && x.preco.centavos !== custoDiario(dadosDaViagem(x));
}

export function kmEstimadoPara(o: Orcamento, base: Config['base']): number | null {
  return base?.coords && o.regiao?.coords ? estimarKmIdaVolta(base.coords, o.regiao.coords) : null;
}

function comPreco(o: Orcamento, preco: Preco): Orcamento {
  const id = acharDeslocamento(o)?.id;
  return { ...o, extras: o.extras.map((x) => (x.id === id ? { ...x, preco } : x)) };
}

/** Sem km, dias nem custo não há o que cobrar, e a linha pendente travaria o PDF. */
function semLinhaVazia(o: Orcamento): Orcamento {
  const x = acharDeslocamento(o);
  if (!x || x.preco.centavos !== null || x.quantidade > 0 || dadosDaViagem(x).kmIdaVolta > 0) return o;
  return { ...o, extras: o.extras.filter((e) => e.id !== x.id) };
}

/** Desfaz o que foi digitado no bloco desde que o campo recebeu o foco. */
export function restaurarDeslocamento(o: Orcamento, anterior: Extra | undefined): Orcamento {
  // A linha pode ter sido apagada e recriada no mesmo foco, já com outro id.
  const atual = acharDeslocamento(o)?.id;
  const outros = o.extras.filter((e) => e.id !== atual);
  if (!anterior) return { ...o, extras: outros };
  const extras = atual
    ? o.extras.map((e) => (e.id === atual ? anterior : e))
    : [...outros, anterior];
  return { ...o, extras };
}

/** Um campo digitado no bloco. O custo por dia informado à mão não é refeito pela conta. */
export function editarDeslocamento(
  o: Orcamento,
  parte: { km?: number; dias?: number; centavos?: number | null },
  hoje: string,
): Orcamento {
  const antes = acharDeslocamento(o);
  const dados = dadosDaViagem(antes);
  const d = parte.km === undefined ? dados : { ...dados, kmIdaVolta: parte.km, kmEstimado: false };
  // Dias digitados valem como estão; mexendo só no resto, continua seguindo o prazo.
  const acompanhar = parte.dias === undefined && antes?.porVisita === true;
  const dias = parte.dias ?? antes?.quantidade ?? 0;
  const novo = aplicarDeslocamento(o, d, dias, hoje, acompanhar);
  if (parte.centavos !== undefined) {
    return semLinhaVazia(
      comPreco(
        novo,
        parte.centavos === null
          ? { centavos: null, origem: null }
          : { centavos: parte.centavos, origem: { tipo: 'digitado', data: hoje } },
      ),
    );
  }
  return semLinhaVazia(antes && custoDigitado(antes) ? comPreco(novo, antes.preco) : novo);
}

/**
 * O que "Usar minhas configurações" e "Recalcular" colocam no orçamento; null sem os dados
 * do veículo. Km e custo por dia digitados são mantidos; os dias seguem a sugestão, porque
 * o que se salva não diz se foram digitados. "Outros gastos" em branco conta como zero.
 */
export function calcularViagem(
  o: Orcamento,
  r: Resultado,
  config: Viagem,
  hoje: string,
): { orcamento: Orcamento; extra: Extra } | null {
  const v = config.veiculo;
  if (!v || !(v.consumoKmPorL > 0) || !(v.precoLitro > 0)) return null;
  const antes = acharDeslocamento(o);
  const dados = dadosDaViagem(antes);
  const digitouKm = !dados.kmEstimado && dados.kmIdaVolta > 0;
  const estimado = kmEstimadoPara(o, config.base);
  const d: Deslocamento = {
    kmIdaVolta: digitouKm ? dados.kmIdaVolta : (estimado ?? Number.NaN),
    kmEstimado: !digitouKm && estimado !== null,
    consumoKmPorL: v.consumoKmPorL,
    precoLitro: v.precoLitro,
    outrosPorDia: v.outrosPorDia || 0,
  };
  const sugerido = sugerirDias(r);
  const dias = sugerido ?? antes?.quantidade ?? 0;
  let orcamento = aplicarDeslocamento(o, d, dias, hoje, sugerido !== null);
  if (antes && custoDigitado(antes)) orcamento = comPreco(orcamento, antes.preco);
  const extra = acharDeslocamento(orcamento);
  return extra ? { orcamento, extra } : null;
}

/** O que muda ao recalcular, em frases para a confirmação. */
export function mudancasDaViagem(antes: Extra | undefined, depois: Extra): string[] {
  const a = dadosDaViagem(antes);
  const d = dadosDaViagem(depois);
  const linha = (
    nome: string,
    de: number | null,
    para: number | null,
    escrever: (n: number) => string,
  ) => {
    const texto = (n: number | null) => (n === null || Number.isNaN(n) ? 'vazio' : escrever(n));
    return texto(de) === texto(para) ? [] : [`${nome}: de ${texto(de)} para ${texto(para)}`];
  };
  const veiculoMudou =
    !Object.is(a.consumoKmPorL, d.consumoKmPorL) ||
    !Object.is(a.precoLitro, d.precoLitro) ||
    !Object.is(a.outrosPorDia, d.outrosPorDia);
  return [
    ...linha('km de ida e volta', a.kmIdaVolta, d.kmIdaVolta, numero),
    ...linha('dias', antes?.quantidade || null, depois.quantidade || null, numero),
    ...linha('custo por dia', antes?.preco.centavos ?? null, depois.preco.centavos, dinheiro),
    ...(veiculoMudou ? ['dados do veículo atualizados'] : []),
  ];
}

export function perguntaDeRecalculo(antes: Extra | undefined, depois: Extra): string {
  const avisos = [
    ...(antes && antes.quantidade > 0 && antes.quantidade !== depois.quantidade
      ? ['Se você digitou os dias, eles serão trocados pela sugestão dos serviços.']
      : []),
    ...(custoDigitado(antes) ? ['O custo por dia que você digitou continua.'] : []),
  ];
  const lista = mudancasDaViagem(antes, depois).map((m) => `- ${m}`);
  return [lista.join('\n'), ...avisos].join('\n\n');
}

// Km estimados para uma posição que já não é a atual não podem passar por estimativa.

export function kmDesatualizado(x: Extra | undefined, estimado: number | null): boolean {
  const { kmEstimado, kmIdaVolta } = dadosDaViagem(x);
  return kmEstimado && kmIdaVolta > 0 && kmIdaVolta !== estimado;
}

export function alertaDeKm(estimado: number | null, podeRecalcular: boolean): string {
  const agora =
    estimado === null
      ? 'Agora não há estimativa.'
      : `A estimativa agora é de ${numero(estimado)} km.`;
  const fazer = !podeRecalcular
    ? 'Digite os km ou complete o veículo em Configurações.'
    : estimado === null
      ? 'Toque em Recalcular e digite os km.'
      : 'Toque em Recalcular.';
  return `Atenção: estes km são da região ou do local de saída anterior. ${agora} ${fazer}`;
}

/**
 * Do custo ao valor cobrado (o final, ou o recomendado): reserva, lucro, margem e imposto são os
 * desse valor. `falta` é quanto ele fica abaixo do custo e das despesas.
 */
export function composicaoDoPreco(
  o: Orcamento,
  r: Resultado,
): { linhas: [string, string][]; falta: number } {
  const valor = o.valorFinal ?? r.recomendado;
  const efeito = efeitoDoValor(o, r, valor);
  const pendente = gruposPendentes(o, r);
  const grupo = (falta: boolean, centavos: number) => (falta ? 'Pendente' : dinheiro(centavos));
  const linhas: [string, string][] = [
    ['Materiais', grupo(pendente.materiais, r.subtotalMateriais)],
    ['Mão de obra', grupo(pendente.maoDeObra, r.subtotalMaoDeObra)],
    ['Extras', grupo(pendente.extras, r.subtotalExtras)],
    ['Gastos da obra', dinheiro(r.custoDireto)],
    ['Despesas', dinheiro(r.despesas)],
    ['Reserva para imprevistos', dinheiro(efeito.reserva)],
    ['Lucro', dinheiro(efeito.lucro)],
    ['Margem', `${numero(efeito.margemPct)}%`],
    ['Imposto', dinheiro(valor - efeito.liquido)],
  ];
  if (r.pendencias.length === 0 && efeito.remuneracaoDia !== null) {
    linhas.push(['Sua diária nesse valor', dinheiro(efeito.remuneracaoDia)]);
  }
  return { linhas, falta: Math.max(0, -efeito.sobra) };
}

// --- Avisos da conversa -------------------------------------------------------------------

/**
 * "Incluir" de um aviso. O serviço que a pessoa tinha tirado volta pelo guia, com a parte, as
 * horas, as demãos e o motivo dele; o que o guia não planeja entra como item comum.
 */
export function incluirDoAviso(
  o: Orcamento,
  catalogoId: string,
  ambienteId: string,
  superficie: Superficie,
  perfil: PerfilProfissional,
): Orcamento {
  if (o.guia) {
    // A mesma chave que `montar` usa para o item.
    const chave = `serv:${ambienteId}:${superficie}:${catalogoId}`;
    const guia = {
      ...o.guia,
      respondidas: o.guia.respondidas.filter((x) => x !== `${GERADO}${chave}`),
      descartados: o.guia.descartados.filter((x) => x !== chave),
    };
    const montado = montar({ ...o, guia }, guia, perfil);
    if (montado.servicos.some((s) => s.guia === chave)) return montado;
  }
  return adicionarServico(o, catalogoId, ambienteId, superficie);
}

/**
 * Cor nova de um cômodo ou área, escolhida no resultado; '' = definir depois. Não muda o preço.
 * No cômodo ela fica só nele (`Comodo.corNova`), que continua seguindo as paredes em geral.
 */
export function definirCor(o: Orcamento, lugarId: string, nome: string): Orcamento {
  const g = o.guia;
  if (!g) return o;
  const comodos = g.comodos.map((c) => (c.id === lugarId ? { ...c, corNova: nome } : c));
  const externas = g.externas.map((a) => {
    if (a.id !== lugarId || !a.diagnostico) return a;
    const diagnostico = { ...a.diagnostico };
    delete diagnostico.corNova;
    return { ...a, diagnostico: nome ? { ...diagnostico, corNova: nome } : diagnostico };
  });
  return { ...o, guia: { ...g, comodos, externas } };
}

// --- O que se resolveu no resultado ---------------------------------------------------------

export interface Resolvido {
  id: string; // do insumo ou do extra
  nome: string;
  como: string;
}

const foiDigitado = (p: Preco): boolean => p.centavos !== null && p.origem?.tipo === 'digitado';

/** 'cliente' ou 'jatem' só neste item, diferente da resposta de "Quem compra o material?". */
const marcadoAMao = (o: Orcamento, i: Insumo): boolean => {
  const dele = i.fornecedor ?? 'profissional';
  return dele !== 'profissional' && dele !== (o.materiaisPor ?? 'profissional');
};

/**
 * O que a pessoa respondeu à falta de um preço: quem fornece ou o valor digitado. Sai do
 * próprio orçamento, para o "Desfazer" continuar ali depois de recarregar.
 */
export function resolvidos(o: Orcamento, r: Resultado): Resolvido[] {
  const usados = new Set(r.materiais.map((m) => m.insumoId));
  const materiais = o.insumos.flatMap((i): Resolvido[] => {
    if (!usados.has(i.id)) return [];
    if (marcadoAMao(o, i)) {
      const como = i.fornecedor === 'cliente' ? 'o cliente compra' : 'já tenho';
      return [{ id: i.id, nome: i.nome, como }];
    }
    if (i.fornecedor === 'cliente') return []; // do cliente, o preço nem entra
    const preco = i.embalagens.find((e) => foiDigitado(e.preco))?.preco.centavos ?? null;
    return preco === null ? [] : [{ id: i.id, nome: i.nome, como: `preço ${dinheiro(preco)}` }];
  });
  // O deslocamento tem o seu bloco, com recálculo.
  const extras = o.extras.flatMap((x): Resolvido[] =>
    x.deslocamento || x.preco.centavos === null || x.preco.origem?.tipo !== 'digitado'
      ? []
      : [{ id: x.id, nome: x.descricao, como: `preço ${dinheiro(x.preco.centavos)}` }],
  );
  return [...materiais, ...extras];
}

/** Volta o item ao que era: quem fornece segue a resposta geral; o preço digitado sai. */
export function desfazerResolvido(o: Orcamento, id: string): Orcamento {
  const semValor: Preco = { centavos: null, origem: null };
  return {
    ...o,
    insumos: o.insumos.map((i) => {
      if (i.id !== id) return i;
      if (!marcadoAMao(o, i)) {
        const embalagens = i.embalagens.map((e) =>
          foiDigitado(e.preco) ? { ...e, preco: semValor } : e,
        );
        return { ...i, embalagens };
      }
      const novo: Insumo = { ...i };
      delete novo.fornecedor;
      if (o.materiaisPor === 'cliente') novo.fornecedor = 'cliente';
      return novo;
    }),
    extras: o.extras.map((x) => (x.id === id ? { ...x, preco: semValor } : x)),
  };
}
