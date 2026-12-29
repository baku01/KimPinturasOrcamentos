// IA opcional: monta o pedido (sem dados do cliente), chama o provedor escolhido e
// aplica a sugestão que o usuário aceitar.
import { areaLiquida } from '../calculo';
import {
  adicionarServico,
  CATALOGO,
  EXTRAS_SUGERIDOS,
  novoOrcamento,
  superficiesDoServico,
} from '../padroes';
import type {
  Ambiente,
  Extra,
  Loja,
  Orcamento,
  Preco,
  Provedor,
  Superficie,
} from '../tipos';
import { pedirAnthropic } from './anthropic';
import {
  chaveParaEnvio,
  ErroIA,
  ESQUEMA_JSON,
  INSTRUCOES,
  lerSugestao,
  MAX_BUSCAS,
  type PedidoIA,
  type Sugestao,
} from './esquema';
import { pedirOpenAI } from './openai';

export { ErroIA };
export type { CodigoErroIA, PedidoIA, Sugestao } from './esquema';
export { MODELO } from './modelo';

export interface RespostaIA {
  sugestao: Sugestao;
  buscas: number;
  tokensEntrada: number;
  tokensSaida: number;
  pensamento?: string;
}

export const MAX_LOJAS = 15;

// Para a IA, o cômodo medido em m² é um cômodo como os outros.
const tipoNoPedido = ({ medidas }: Ambiente): PedidoIA['ambientes'][number]['tipo'] =>
  medidas.tipo === 'area' ? 'area' : 'comodo';

function areasDoAmbiente(a: Ambiente): Partial<Record<Superficie, number>> {
  if (a.medidas.tipo === 'area') return { area: areaLiquida(a, 'area') ?? 0 };
  const paredes = areaLiquida(a, 'paredes');
  const teto = areaLiquida(a, 'teto');
  if (a.medidas.tipo === 'comodo') return { paredes: paredes ?? 0, teto: teto ?? 0 };
  // Medido em m²: a parte sem área informada não é oferecida.
  return { ...(paredes === null ? {} : { paredes }), ...(teto === null ? {} : { teto }) };
}

const PALAVRA = /[\p{L}\p{M}\p{N}]+/gu;
const PREPOSICOES = ['das', 'dos', 'del', 'der', 'van', 'von']; // as de 2 letras nem contam

const semAcento = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');

const ENTRE_DIGITOS = '[\\s().–-]*';
const NUMERO = new RegExp(`\\d(?:${ENTRE_DIGITOS}\\d)*`, 'gu');

/** Tira os telefones do contato escritos com outra pontuação (8 dígitos ou mais). */
function semTelefones(texto: string, contato: string, remover: () => string): string {
  return (contato.match(NUMERO) ?? [])
    .map((numero) => numero.replace(/\D/g, ''))
    .filter((digitos) => digitos.length >= 8)
    .reduce((limpo, digitos) => {
      const padrao = digitos.split('').join(ENTRE_DIGITOS);
      return limpo.replace(new RegExp(`(?<!\\d)[+(]*${padrao}(?!\\d)`, 'gu'), remover);
    }, texto);
}

/** Tira do texto livre o nome, o contato e o endereço do cliente, se foram repetidos nele. */
export function semDadosDoCliente(
  texto: string,
  cliente: Orcamento['cliente'],
  remover = () => '[removido]',
): string {
  let limpo = texto;
  // Contato e endereço antes do nome, que pode fazer parte deles. Do endereço sai também
  // só o logradouro (antes da primeira vírgula).
  const [logradouro = ''] = cliente.enderecoObra.split(',');
  for (const dado of [cliente.contato, cliente.enderecoObra, logradouro, cliente.nome]) {
    const trecho = dado.trim();
    if (trecho.length < 3) continue;
    const literal = trecho.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    limpo = limpo.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, 'giu'),
      remover,
    );
  }
  limpo = semTelefones(limpo, cliente.contato, remover);
  // Depois cada parte do nome ("dona Ana" para "Ana Souza"), só como palavra inteira.
  const partes = new Set(
    semAcento(cliente.nome)
      .match(PALAVRA)
      ?.filter((parte) => parte.length >= 3 && !PREPOSICOES.includes(parte)),
  );
  return limpo.replace(PALAVRA, (palavra) =>
    partes.has(semAcento(palavra)) ? remover() : palavra,
  );
}

/** Cômodo recebe paredes ou teto, nunca serviço externo; ambiente medido por área, só 'area'. */
function servicoCabe(
  catalogoId: string,
  superficie: Superficie,
  tipo: PedidoIA['ambientes'][number]['tipo'],
): boolean {
  const { superficies, ambiente } = superficiesDoServico(catalogoId);
  if ((tipo === 'area') !== (superficie === 'area')) return false;
  if (tipo === 'comodo' && ambiente === 'externo') return false;
  return superficies.includes(superficie);
}

/** Tira os serviços que `aplicarSugestao` ignoraria e conta isso nos avisos da prévia. */
function semServicosQueNaoCabem(s: Sugestao, pedido: PedidoIA): Sugestao {
  const servicos = s.servicos.filter((item) => {
    const ambiente = pedido.ambientes.find((a) => a.id === item.ambienteId);
    return (
      ambiente !== undefined &&
      ambiente.areasM2[item.superficie] !== undefined &&
      servicoCabe(item.catalogoId, item.superficie, ambiente.tipo)
    );
  });
  const fora = s.servicos.filter((item) => !servicos.includes(item));
  if (fora.length === 0) return s;
  // Só nomes do catálogo do app: id inventado pela IA não é repetido.
  const nomes = new Set(
    fora.flatMap((item) => CATALOGO.find((c) => c.id === item.catalogoId)?.nome ?? []),
  );
  const lista = nomes.size > 0 ? ` ${[...nomes].join('; ')}.` : '';
  const texto = `Serviços sugeridos que não servem ao ambiente ou à superfície e ficaram de fora: ${fora.length}.${lista}`;
  return { ...s, servicos, avisos: [...s.avisos, texto] };
}

const chaveDe = (descricao: string) => descricao.trim().toLocaleLowerCase('pt-BR');

// Ida do prestador à obra, que o app calcula: a IA não cria nem muda. Levar carga é outro
// serviço. Os padrões valem sobre o texto sem acentos.
const IDA_A_OBRA =
  /\b(desloca\w*|transport\w*|idas? e voltas?|viage(m|ns)|pedagios?|estacionamentos?|combustive(l|is)|gasolina)\b/;
const QUEM = 'equipes?|pintor(es|as?)?|pessoas?|pessoal|ajudantes?';
const PESSOAS = new RegExp(`\\b(${QUEM})\\b`);
const PELA_EQUIPE = new RegExp(`\\bpel[ao]s?\\s+(${QUEM})\\b`, 'g');
// Estes são carga mesmo levados "pela equipe"; material, só se ninguém for citado.
const VOLUMES = 'andaimes?|equipamentos?|entulhos?|movel|moveis|mobilia';
const VOLUME = new RegExp(`\\b(${VOLUMES})\\b`);
const CARGA = new RegExp(
  `\\b(de|do|da|dos|das|transportar|deslocar)\\s+((os|as|o|todos?|todas?|[a-z]+ e)\\s+)*(${VOLUMES}|material|materiais)\\b`,
);
// Vaga que se pinta e máquina a gasolina não são gasto da ida.
const PINTURA = /\b(demarc\w*|sinaliza\w*|pintura|pintar|faixas?|piso)\b/;
const MAQUINA = /\b(compressor(es)?|gerador(es)?|maquinas?|lavadoras?|equipamentos?)\b/;

function ehDeslocamento(descricao: string): boolean {
  let texto = semAcento(descricao);
  // "pela equipe" diz quem carrega, não quem é levado.
  if (VOLUME.test(texto)) texto = texto.replace(PELA_EQUIPE, '');
  const levaGente = PESSOAS.test(texto);
  if (!levaGente) {
    if (PINTURA.test(texto)) texto = texto.replace(/\bestacionamentos?\b/g, '');
    if (MAQUINA.test(texto)) texto = texto.replace(/\bgasolina\b/g, '');
  }
  return IDA_A_OBRA.test(texto) && (levaGente || !CARGA.test(texto));
}

const ehAndaime = (descricao: string) => /\bandaimes?\b/.test(semAcento(descricao));
const extraDeAndaime = (e: Extra) =>
  e.catalogoId?.startsWith('andaime-') === true || ehAndaime(e.descricao);

/** Quantidade e preço estão na unidade do próprio extra, que a IA não conhece. */
const temUnidadePropria = (e: Extra) => e.unidade !== undefined || e.deslocamento !== undefined;

/** Descrições dos extras escolhidos, sem dados do cliente. */
function descricoesDosExtras(
  { extras, cliente }: Orcamento,
  escolher: (e: Extra) => boolean,
): string[] {
  const doApp = new Set(EXTRAS_SUGERIDOS.map((e) => e.nome));
  return extras
    .filter(escolher)
    .map(({ descricao }) =>
      doApp.has(descricao) ? descricao : semDadosDoCliente(descricao, cliente),
    );
}

const MAX_DESCRICAO_NO_AVISO = 80;

/** Descrição vinda da IA, entre aspas, numa linha só, sem caracteres de controle e curta. */
function citar(descricao: string): string {
  const letras = [...descricao.replace(/[\s\p{C}]+/gu, ' ').trim()];
  const curta =
    letras.length > MAX_DESCRICAO_NO_AVISO
      ? `${letras.slice(0, MAX_DESCRICAO_NO_AVISO - 1).join('')}…`
      : letras.join('');
  return `“${curta}”`;
}

/** Tira os extras que a IA não pode criar nem mudar e diz quais nos avisos da prévia. */
function semExtrasDoApp(s: Sugestao, pedido: PedidoIA): Sugestao {
  const protegidos = new Set(pedido.extrasComUnidade.map(chaveDe));
  const andaimes = new Set(pedido.andaimes.map(chaveDe));
  const extras = s.extras.filter(({ descricao }) => {
    const chave = chaveDe(descricao);
    // Com andaime no orçamento, só passa o que se refere a um dos que já estão lá.
    const outroAndaime = andaimes.size > 0 && ehAndaime(descricao) && !andaimes.has(chave);
    return !ehDeslocamento(descricao) && !protegidos.has(chave) && !outroAndaime;
  });
  const fora = s.extras.filter((e) => !extras.includes(e));
  if (fora.length === 0) return s;
  const citados = fora.map((e) => citar(e.descricao)).join('; ');
  const texto = `Extras sugeridos que ficaram de fora (o app calcula o deslocamento, não muda extra com unidade própria e não repete andaime): ${fora.length}. Se algum for outro custo, inclua à mão: ${citados}.`;
  return { ...s, extras, avisos: [...s.avisos, texto] };
}

/**
 * Insumos e funções dos serviços do catálogo, além dos que o orçamento já tem: sem eles a
 * IA não teria o que precificar para um serviço que ela mesma escolher.
 */
function itensComPreco(o: Orcamento, catalogo: PedidoIA['catalogo']) {
  const ambiente: Ambiente = {
    id: 'catalogo',
    nome: '',
    medidas: { tipo: 'area', areaM2: 1 },
    vaos: [],
  };
  let completo: Orcamento = { ...novoOrcamento('2000-01-01'), ambientes: [ambiente] };
  for (const servico of catalogo) {
    completo = adicionarServico(completo, servico.id, ambiente.id, 'area');
  }
  const porId = <T extends { id: string; nome: string }>(itens: T[]) => [
    ...new Map(itens.map((i) => [i.id, i])).values(),
  ];
  // Nome que veio do catálogo não é limpo: um cliente "Branca" cortaria a "tinta branca".
  const doApp = new Set([...completo.insumos, ...completo.funcoes].map((i) => i.nome));
  const limpar = (nome: string) => (doApp.has(nome) ? nome : semDadosDoCliente(nome, o.cliente));
  return {
    insumos: porId([...completo.insumos, ...o.insumos]).map(({ id, nome, unidade }) => ({
      id,
      nome: limpar(nome),
      unidade,
    })),
    funcoes: porId([...completo.funcoes, ...o.funcoes]).map(({ id, nome }) => ({
      id,
      nome: limpar(nome),
    })),
  };
}

export function montarPedido(o: Orcamento, lojas: Loja[], descricaoServico: string): PedidoIA {
  const ambientes = o.ambientes.map(a => ({
    id: a.id, tipo: tipoNoPedido(a), areasM2: areasDoAmbiente(a),
  }));
  // Envia só o catálogo que cabe em alguma superfície da obra. O app ainda valida a resposta.
  const catalogo = CATALOGO.flatMap(({ id, nome }) => {
    const { superficies, ambiente } = superficiesDoServico(id);
    const disponiveis = superficies.filter(s => s !== 'piso' && ambientes.some(a =>
      a.areasM2[s] !== undefined && servicoCabe(id, s, a.tipo)));
    return disponiveis.length ? [{ id, nome, superficies: disponiveis, ambiente }] : [];
  });
  return {
    cidade: o.regiao?.cidade ?? '',
    uf: o.regiao?.uf ?? '',
    descricaoServico: semDadosDoCliente(descricaoServico, o.cliente),
    ambientes,
    catalogo,
    servicosAtuais: o.servicos.map(({ catalogoId, ambienteId, superficie }) => ({
      catalogoId,
      ambienteId,
      superficie,
    })),
    ...itensComPreco(o, catalogo),
    lojas: lojas
      .flatMap(({ nome, site }) => (nome ? [{ nome, site }] : []))
      .slice(0, MAX_LOJAS),
    extrasComUnidade: descricoesDosExtras(o, temUnidadePropria),
    andaimes: descricoesDosExtras(o, extraDeAndaime),
  };
}

export async function pedirSugestao(a: {
  provedor: Provedor;
  chave: string;
  modelo: string;
  pedido: PedidoIA;
  sinal: AbortSignal;
  aoPensar?: (pensamento: string) => void;
  aoEtapa?: (etapa: string) => void;
}): Promise<RespostaIA> {
  const { provedor, modelo, pedido, sinal, aoPensar, aoEtapa } = a;
  const chave = chaveParaEnvio(a.chave, sinal);

  const pedir = provedor === 'anthropic' ? pedirAnthropic : pedirOpenAI;
  const { texto, urls, ...consumo } = await pedir({
    chave,
    modelo,
    nome: 'orcamento',
    sistema: INSTRUCOES,
    esquema: ESQUEMA_JSON,
    mensagem: JSON.stringify(pedido),
    local: pedido,
    maxBuscas: MAX_BUSCAS,
    sinal,
    aoPensar,
    aoEtapa,
  });
  const cabem = semServicosQueNaoCabem(lerSugestao(texto, urls), pedido);
  return { sugestao: semExtrasDoApp(cabem, pedido), ...consumo };
}

/** Preço nulo ou de tabela de referência pode ser trocado; os demais ficam. */
const podeTrocar = (p: Preco) => p.centavos === null || p.origem?.tipo === 'referencia';

export const precoDoUsuario = (p: Preco) =>
  p.centavos !== null && (p.origem?.tipo === 'digitado' || p.origem?.tipo === 'loja');

export function aplicarSugestao(
  o: Orcamento,
  s: Sugestao,
  p: Provedor,
  hoje: string,
): Orcamento {
  const precoIA = (reais: number, url: string | null): Preco => ({
    centavos: Math.round(reais * 100),
    origem: { tipo: 'ia', provedor: p, url, data: hoje },
  });

  let novo = o;

  // Serviços primeiro: são eles que trazem os insumos e as funções a precificar.
  for (const item of s.servicos) {
    const ambiente = novo.ambientes.find((a) => a.id === item.ambienteId);
    if (!ambiente || !servicoCabe(item.catalogoId, item.superficie, tipoNoPedido(ambiente))) {
      continue;
    }
    const repetido = novo.servicos.some(
      (x) =>
        x.catalogoId === item.catalogoId &&
        x.ambienteId === item.ambienteId &&
        x.superficie === item.superficie,
    );
    if (repetido) continue;

    const anteriores = new Set(novo.servicos.map((x) => x.id));
    const comServico = adicionarServico(novo, item.catalogoId, item.ambienteId, item.superficie);
    novo = {
      ...comServico,
      servicos: comServico.servicos.map((x) =>
        anteriores.has(x.id) ? x : { ...x, demaos: item.demaos },
      ),
    };
  }

  for (const item of s.embalagens) {
    if (item.precoReais === null) continue;
    const preco = precoIA(item.precoReais, item.fonteUrl);
    novo = {
      ...novo,
      insumos: novo.insumos.map((insumo) => {
        if (insumo.id !== item.insumoId) return insumo;
        // Com preço do usuário em qualquer embalagem, a IA não toca no insumo: outro
        // tamanho (ou a referência, antes ignorada) passaria a entrar no cálculo.
        if (insumo.embalagens.some((e) => precoDoUsuario(e.preco))) return insumo;
        const atual = insumo.embalagens.find((e) => e.tamanho === item.tamanho);
        const embalagens = atual
          ? insumo.embalagens.map((e) =>
              e === atual && podeTrocar(e.preco) ? { ...e, preco } : e,
            )
          : [...insumo.embalagens, { id: crypto.randomUUID(), tamanho: item.tamanho, preco }];
        return { ...insumo, embalagens };
      }),
    };
  }

  for (const item of s.funcoes) {
    if (item.precoHoraReais === null) continue;
    const precoHora = precoIA(item.precoHoraReais, item.fonteUrl);
    novo = {
      ...novo,
      funcoes: novo.funcoes.map((f) =>
        f.id === item.funcaoId && podeTrocar(f.precoHora) ? { ...f, precoHora } : f,
      ),
    };
  }

  const jaTemAndaime = o.extras.some(extraDeAndaime);
  for (const item of s.extras) {
    const descricao = item.descricao.trim();
    if (!descricao || ehDeslocamento(descricao)) continue;
    const preco: Preco =
      item.precoReais === null
        ? { centavos: null, origem: null }
        : precoIA(item.precoReais, item.fonteUrl);
    const atual = novo.extras.find((e) => chaveDe(e.descricao) === chaveDe(descricao));
    if (atual && temUnidadePropria(atual)) continue;
    if (!atual && jaTemAndaime && ehAndaime(descricao)) continue;
    novo = {
      ...novo,
      extras: atual
        ? novo.extras.map((e) =>
            e === atual && preco.centavos !== null && podeTrocar(e.preco) ? { ...e, preco } : e,
          )
        : [
            ...novo.extras,
            { id: crypto.randomUUID(), descricao, quantidade: item.quantidade, preco },
          ],
    };
  }

  return novo;
}
