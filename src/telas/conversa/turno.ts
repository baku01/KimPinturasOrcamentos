// A conversa, no que é conta e texto: o que a tela mostra e faz, sem tocar no navegador.
import { calcular, materiaisPorCor } from '../../calculo';
import { avisosDaProposta } from '../../guia/consistencia';
import { pinturaDoComodo } from '../../guia/diagnostico';
import { ambienteDoComodo, areaExterna, dimensoes, REFERENCIAS, tudoAzulejado } from '../../guia/medidas';
import { aplicarMudancas, obraParaIA } from '../../guia/mudancas';
import { novasRespostas, perguntas, type Pergunta } from '../../guia/perguntas';
import type { RespostasGuia, Tamanho } from '../../guia/tipos';
import type { PedidoConversa, RespostaConversa } from '../../ia/conversa';
import type { Cotacao, ItemDePreco } from '../../ia/cotacao';
import { aplicarRegiao } from '../../padroes';
import type {
  MensagemConversa,
  Orcamento,
  PerfilProfissional,
  Regiao,
  Resultado,
  Superficie,
} from '../../tipos';
import { PERFIL_INICIAL } from '../perfil';
import { NOMES_DAS_TINTAS } from './cores';

const MAX_HISTORICO = 12;
const PINTURAS = ['pintura-parede-interna', 'pintura-teto', 'pintura-parede-externa'];

/** O formulário reenvia todos os campos, inclusive os ajustados na edição avançada. */
export function respostasDoFormulario(o: Orcamento, p: Pergunta): RespostasGuia {
  const g = o.guia ?? novasRespostas();
  if (p.tipo !== 'tamanho' && p.tipo !== 'area') return g;
  const m = o.ambientes.find((a) => a.id === p.alvo)?.medidas;
  if (p.tipo === 'area') {
    if (m?.tipo !== 'area' || !Number.isFinite(m.areaM2)) return g;
    const atual = g.externas.find((a) => a.id === p.alvo);
    if (!atual || areaExterna(atual) === m.areaM2) return g;
    const externas = g.externas.map((a) =>
      a === atual ? { ...a, larguraM: null, alturaM: null, areaM2: m.areaM2 } : a,
    );
    return { ...g, externas };
  }

  const c = g.comodos.find((x) => x.id === p.alvo);
  if (!c?.tamanho) return g;
  const t = c.tamanho;
  let tamanho: Tamanho;
  if (t.modo === 'direto') {
    if (m?.tipo !== 'direto' || (m.paredesM2 === t.paredesM2 && m.tetoM2 === t.tetoM2)) return g;
    tamanho = { modo: 'direto', paredesM2: m.paredesM2, tetoM2: m.tetoM2 };
  } else {
    const d = dimensoes(c);
    if (!d || m?.tipo !== 'comodo') return g;
    const { comprimentoM, larguraM } = m;
    let alturaM = c.azulejoAteM ? d.alturaM : m.peDireitoM;
    if (c.azulejoAteM && !tudoAzulejado(c)) {
      // A edição avançada ajusta só a faixa acima do azulejo.
      const original = ambienteDoComodo(c)?.medidas;
      if (original?.tipo === 'comodo' && original.peDireitoM !== m.peDireitoM) {
        alturaM = Math.round((m.peDireitoM + c.azulejoAteM) * 100) / 100;
      }
    }
    if (
      Object.is(comprimentoM, d.comprimentoM) &&
      Object.is(larguraM, d.larguraM) &&
      Object.is(alturaM, d.alturaM)
    ) return g;
    const ajuste = { comprimentoM, larguraM, alturaM };
    tamanho = t.modo === 'olho' ? { ...t, ajuste } : { modo: 'medidas', ...ajuste };
  }
  return { ...g, comodos: g.comodos.map((x) => (x === c ? { ...x, tamanho } : x)) };
}

/** O que vai à IA; a mensagem nova, já sem dados pessoais, é a última do histórico. */
export function pedidoDaConversa(
  o: Orcamento,
  mensagem: string,
  perfil: PerfilProfissional | null,
): PedidoConversa {
  const g = o.guia ?? novasRespostas();
  const lista = perguntas(g, { perfil, temRegiao: o.regiao !== null });
  const nova: Pick<MensagemConversa, 'de' | 'texto'> = { de: 'pessoa', texto: mensagem };
  return {
    historico: [...(o.conversa ?? []), nova]
      .slice(-MAX_HISTORICO)
      .map(({ de, texto }) => ({ de, texto })),
    obra: obraParaIA(g),
    faltam: lista.filter((p) => !g.respondidas.includes(p.id)).map((p) => p.texto),
    opcoes: {
      referencias: REFERENCIAS.map(({ id, nome }) => ({ id, nome })),
      cores: NOMES_DAS_TINTAS,
    },
  };
}

// O que uma resposta pode mudar. Nome e contato digitados enquanto a IA pensa não contam.
const CAMPOS_DA_OBRA = [
  'guia',
  'ambientes',
  'servicos',
  'insumos',
  'funcoes',
  'extras',
  'horasFixas',
  'equipe',
  'percentuais',
  'materiaisPor',
  'regiao',
  'valorFinal',
] as const;

export const mudouAObra = (antes: Orcamento, depois: Orcamento): boolean =>
  CAMPOS_DA_OBRA.some((campo) => antes[campo] !== depois[campo]);

/** "Desfazer": a obra volta ao que era; o que é do cliente e a conversa ficam. */
export const voltarObra = (atual: Orcamento, antes: Orcamento): Orcamento => ({
  ...antes,
  cliente: atual.cliente,
  prestador: atual.prestador,
  validadeDias: atual.validadeDias,
  condicoesPagamento: atual.condicoesPagamento,
  inicioPrevisto: atual.inicioPrevisto,
  terminoPrevisto: atual.terminoPrevisto,
  observacoes: atual.observacoes,
  conversa: atual.conversa,
  atualizadoEm: atual.atualizadoEm,
});

/** "da sala", "do quarto 2", "das portas". */
function doLugar(nome: string): string {
  const [primeira = ''] = nome.toLocaleLowerCase('pt-BR').split(' ');
  const artigo = primeira.endsWith('as')
    ? 'das'
    : primeira.endsWith('os') || primeira.endsWith('ões')
      ? 'dos'
      : primeira.endsWith('a') || primeira === 'garagem'
        ? 'da'
        : 'do';
  return `${artigo} ${nome.charAt(0).toLocaleLowerCase('pt-BR')}${nome.slice(1)}`;
}

// [sem lugar, antes do nome do lugar]
const ROTULOS: Record<string, [string, string?]> = {
  'perfil-diaria': ['Sua diária'],
  'perfil-ajudante': ['Ajudante'],
  'perfil-gastos': ['Condução e comida'],
  imovel: ['Tipo de imóvel'],
  elementos: ['O que pintar'],
  comodos: ['Quais cômodos'],
  tamanho: ['Tamanho', 'Tamanho'],
  vaos: ['Portas e janelas', 'Portas e janelas'],
  azulejo: ['Azulejo', 'Azulejo'],
  estado: ['Estado das paredes', 'Estado'],
  parte: ['Quanto está assim', 'Quanto está assim'],
  teto: ['Estado do teto', 'Teto'],
  'parte-teto': ['Quanto do teto', 'Quanto do teto'],
  cor: ['Troca de cor', 'Troca de cor'],
  'cor-nova': ['Cor nova', 'Cor nova'],
  diferente: ['Cômodos diferentes'],
  area: ['Tamanho', 'Tamanho'],
  peca: ['Medidas', 'Medidas'],
  piso: ['Área do piso'],
  moveis: ['Móveis'],
  'horas-moveis': ['Horas com os móveis'],
  'horas-buracos': ['Horas dos buracos'],
  'conserto-umidade': ['Conserto da umidade'],
  proteger: ['Proteger o piso'],
  execucao: ['Como é trabalhar lá'],
  andaime: ['Andaime'],
  materiais: ['Quem compra o material'],
  regiao: ['Cidade'],
};

const DA_PECA: Record<string, string> = {
  portas: 'das portas',
  janelas: 'das janelas',
  grades: 'das grades',
  portoes: 'dos portões',
};

/** O nome curto de uma pergunta, como "Tamanho da sala". */
export function rotuloDaPergunta(g: RespostasGuia, p: Pergunta): string {
  const [nome = ''] = p.id.split(':');
  const semRotulo: [string, string?] = [p.texto];
  const [sozinho, comLugar] = ROTULOS[nome] ?? semRotulo;
  const lugar = [...g.comodos, ...g.externas].find((x) => x.id === p.alvo);
  const de = lugar ? doLugar(lugar.nome) : DA_PECA[p.alvo ?? ''];
  return de && comLugar ? `${comLugar} ${de}` : sozinho;
}

// Primeiro o que falta para haver conta.
const URGENCIA: Record<Pergunta['grupo'], number> = {
  obra: 0,
  tamanho: 1,
  voce: 2,
  estado: 3,
  execucao: 4,
  final: 5,
};

/** Até três perguntas sem resposta, para caberem numa frase. */
export const oQueFalta = (g: RespostasGuia, lista: Pergunta[]): Pergunta[] =>
  lista
    .filter((p) => !p.opcional && !g.respondidas.includes(p.id))
    .sort((a, b) => URGENCIA[a.grupo] - URGENCIA[b.grupo])
    .slice(0, 3);

interface DesenhoDoLugar {
  fachada: boolean;
  portas: number;
  janelas: number;
  corNova: string | undefined;
  corTeto: string | undefined;
  parede: number; // demãos; 0 = não vai ser pintada
  teto: number;
}

/** A parede de um cômodo ou área como vai ficar; null se ali não se pinta parede nem teto. */
export function desenhoDoLugar(o: Orcamento, id: string): DesenhoDoLugar | null {
  const g = o.guia;
  const comodo = g?.comodos.find((c) => c.id === id);
  const area = g?.externas.find((a) => a.id === id);
  if (!g || (!comodo && !area)) return null;
  const demaos = (superficie: Superficie): number =>
    Math.max(
      0,
      ...o.servicos
        .filter(
          (s) =>
            s.ambienteId === id &&
            s.superficie === superficie &&
            PINTURAS.includes(s.catalogoId ?? ''),
        )
        .map((s) => s.demaos),
    );
  const parede = demaos(area ? 'area' : 'paredes');
  const teto = area ? 0 : demaos('teto');
  if (parede === 0 && teto === 0) return null;
  const cores = comodo ? pinturaDoComodo(o, id) : null;
  return {
    fachada: area !== undefined,
    portas: comodo?.portas.quantidade ?? 0,
    janelas: comodo?.janelas.quantidade ?? 0,
    corNova: cores?.paredes ?? cores?.teto ?? area?.diagnostico?.corNova,
    corTeto: cores?.teto ?? undefined,
    parede,
    teto,
  };
}

const minuscula = (s: string): string => s.charAt(0).toLocaleLowerCase('pt-BR') + s.slice(1);
const semPonto = (s: string): string => s.replace(/[.\s]+$/, '');

/** "Ainda falta: tamanho da sala, sua diária." */
export function linhaDoQueFalta(g: RespostasGuia, lista: Pergunta[]): string | null {
  const nomes = oQueFalta(g, lista).map((p) => minuscula(semPonto(rotuloDaPergunta(g, p))));
  return nomes.length === 0 ? null : `Ainda falta: ${nomes.join(', ')}.`;
}

export const linhaDoSuposto = (supostos: string[]): string =>
  `Supus: ${supostos.map(semPonto).join('; ')}. Se não for assim, é só escrever.`;

/** O desenho do cartão "Anotei": o lugar citado nas frases; sem citação, o primeiro. */
export function desenhoDaMensagem(o: Orcamento, anotado: string[]): DesenhoDoLugar | null {
  const lugares = [...(o.guia?.comodos ?? []), ...(o.guia?.externas ?? [])];
  const frases = anotado.join('\n').toLocaleLowerCase('pt-BR');
  // O nome mais comprido primeiro: "Sala 2" não é a "Sala".
  const citado = [...lugares]
    .sort((a, b) => b.nome.length - a.nome.length)
    .find((x) => frases.includes(x.nome.toLocaleLowerCase('pt-BR')));
  for (const x of citado ? [citado, ...lugares] : lugares) {
    const desenho = desenhoDoLugar(o, x.id);
    if (desenho) return desenho;
  }
  return null;
}

export const pendenciasDoPdf = (r: Resultado): string | null =>
  r.total === null
    ? `Para o PDF ainda falta: ${r.pendencias.map((p) => p.descricao).join('; ')}.`
    : null;

/** O que impede o PDF agora, numa frase; null se já dá para gerar. */
export function faltaParaOPdf(g: RespostasGuia, lista: Pergunta[], r: Resultado, haConta: boolean) {
  if (haConta) return pendenciasDoPdf(r);
  const faltas = oQueFalta(g, lista).map((p) => rotuloDaPergunta(g, p));
  return `Para o PDF ainda falta: ${faltas.join('; ') || 'dizer o que vai pintar'}.`;
}

/** No computador Enter envia; no celular, quebra a linha. */
export const enviaComEnter = (
  tecla: { key: string; shiftKey: boolean; isComposing: boolean },
  toque: boolean,
): boolean => tecla.key === 'Enter' && !tecla.shiftKey && !tecla.isComposing && !toque;

/** Há o que somar: antes disso não existe resultado. */
export const temConta = (o: Orcamento): boolean =>
  o.servicos.length > 0 || o.extras.length > 0 || (o.horasFixas?.length ?? 0) > 0;

const aComprar = (r: Resultado) =>
  materiaisPorCor(r).filter((m) => m.fornecedor !== 'cliente' && m.consumo > 0);

export const haMaterialParaCotar = (r: Resultado): boolean => aComprar(r).length > 0;

/** A busca só vale enquanto a pergunta da cidade continua aberta. */
export function regiaoRecebida(atual: Orcamento, regiao: Regiao, pergunta: 'regiao' | 'cotar' | null) {
  if (!pergunta) return null;
  return { base: aplicarRegiao(atual, regiao), cotar: pergunta === 'cotar' };
}

/** O que a cotação pressupõe: se a cidade ou o material mudar, ela não vale mais. */
export const premissasDaCotacao = (o: Orcamento): string =>
  JSON.stringify([
    o.regiao?.cidade,
    o.regiao?.uf,
    aComprar(calcular(o)).map((m) => [
      m.consumo,
      m.cor,
      o.insumos.find((i) => i.id === m.insumoId),
    ]),
  ]);

export const temPrecoCotado = (r: Resultado): boolean =>
  r.materiais.some((m) => m.embalagens.some((e) => e.origem.tipo === 'ia'));

/** A opção marcada vem primeiro; as outras seguem como vieram, da mais barata à mais cara. */
export const ordemDasOpcoes = <T extends Pick<ItemDePreco, 'marcado'>>(opcoes: readonly T[]): T[] => [
  ...opcoes.filter((x) => x.marcado),
  ...opcoes.filter((x) => !x.marcado),
];

/** Um preço por embalagem: marcar outra loja do mesmo tamanho desmarca a anterior. */
export function alternarOpcao(cotacao: Cotacao, insumoId: string, n: number): Cotacao {
  const materiais = cotacao.materiais.map((m) => {
    const escolhida = m.opcoes[n];
    if (m.insumoId !== insumoId || !escolhida) return m;
    const opcoes = m.opcoes.map((x, i) => {
      if (i !== n && (!x.marcado || x.tamanho !== escolhida.tamanho)) return x;
      // O controle que recebeu o toque ou perdeu a marca continua à vista.
      return { ...x, marcado: i === n && !x.marcado, exibida: true };
    });
    return { ...m, opcoes };
  });
  return { ...cotacao, materiais };
}

/** `tel:` do primeiro número; null se o que veio do mapa não é um telefone. */
export function linkTelefone(telefone: string): string | null {
  const [primeiro = ''] = telefone.split(/[;,/]/);
  const numeros = primeiro.replace(/[^\d+]/g, '');
  return numeros.replace(/\D/g, '').length < 8 ? null : `tel:${numeros}`;
}

/** A obra antes e depois de um passo: é o que "Desfazer" reverte. */
export interface Passo {
  id: string; // a mensagem da IA; 'precos' para os preços pesquisados
  antes: Orcamento;
  depois: Orcamento;
}

export const DESFEITO = 'Desfiz: a obra voltou ao que era antes daquela mensagem.';
const desfeito = (passo: Passo) =>
  passo.id === 'precos' ? 'Desfiz: os preços voltaram aos de antes.' : DESFEITO;

const falaDaIA = (
  id: string,
  texto: string,
  anotado: string[] = [],
  supostos: string[] = [],
  recusados: string[] = [],
): MensagemConversa => ({
  id,
  de: 'ia',
  texto,
  ...(anotado.length > 0 ? { anotado } : {}),
  ...(supostos.length > 0 ? { supostos } : {}),
  ...(recusados.length > 0 ? { recusados } : {}),
});

/** Volta o passo inteiro e deixa dito na conversa. */
export const desfazerPasso = (o: Orcamento, passo: Passo, id: string): Orcamento => ({
  ...voltarObra(o, passo.antes),
  conversa: [...(o.conversa ?? []), falaDaIA(id, desfeito(passo))],
});

export interface Turno {
  orcamento: Orcamento; // já com as duas mensagens
  passo: Passo | null;
  abrir: 'pdf' | 'avisos' | 'conta' | 'lista' | null;
  cotar: boolean; // o pedido já é a confirmação; sem cidade, quem chama pergunta antes
  anuncio: string;
}

/** Aplica o que a IA devolveu sobre o orçamento como está agora. */
export function fecharTurno(a: {
  o: Orcamento;
  mensagem: string; // já sem dados pessoais
  resposta: RespostaConversa;
  perfil: PerfilProfissional | null;
  passo: Passo | null;
  ids: [pessoa: string, ia: string];
  aguardandoCidade?: boolean;
}): Turno {
  const { o, mensagem, resposta, perfil, passo, ids } = a;
  let novo = o;
  let feitas: string[] = [];
  let supostas: string[] = [];
  const notas: string[] = [];
  let proximo = passo;

  if (resposta.acao === 'desfazer') {
    if (passo && !mudouAObra(passo.depois, o)) {
      novo = voltarObra(o, passo.antes);
      proximo = null;
      notas.push(desfeito(passo));
    } else {
      notas.push('Não há o que desfazer.');
    }
  } else {
    const r = aplicarMudancas(o, resposta.mudancas, perfil ?? PERFIL_INICIAL);
    novo = r.orcamento;
    feitas = r.feitas;
    supostas = [...new Set([...r.supostas, ...resposta.suposicoes])];
    notas.push(...r.recusadas);
    if (mudouAObra(o, novo)) proximo = { id: ids[1], antes: o, depois: novo };
  }
  if (resposta.ignoradas > 0) {
    notas.push('Uma parte eu não entendi. Pode escrever de outro jeito?');
  }

  const g = novo.guia ?? novasRespostas();
  let abrir: Turno['abrir'] = null;
  let cotar = false;
  const pedidoIncompleto = notas.length > 0;
  if (resposta.acao === 'gerar-pdf') {
    const lista = perguntas(g, { perfil, temRegiao: novo.regiao !== null });
    const r = calcular(novo);
    const falta = faltaParaOPdf(g, lista, r, temConta(novo));
    if (pedidoIncompleto) {
      notas.push(
        'Não gerei o PDF porque parte do pedido não entrou. Se estiver certo assim, toque em Gerar PDF.',
      );
      if (temConta(novo)) abrir = 'conta';
    } else if (!falta) {
      abrir = avisosDaProposta(novo, r).length ? 'avisos' : 'pdf';
    }
    if (falta) notas.push(falta);
  } else if (resposta.acao === 'lista-de-compras') {
    if (temConta(novo)) abrir = 'lista';
    else notas.push('A lista de compras aparece quando houver serviço no orçamento.');
  } else if (
    resposta.acao === 'cotar' ||
    (a.aguardandoCidade && novo.regiao && resposta.acao === 'nenhuma')
  ) {
    const r = calcular(novo);
    if (!haMaterialParaCotar(r)) {
      notas.push(
        r.materiais.some((m) => m.consumo > 0 && m.fornecedor === 'cliente')
          ? 'Todo o material está por conta do cliente. Não há o que cotar.'
          : 'Ainda não há material para cotar: conte o que vai pintar.',
      );
    } else if (pedidoIncompleto) {
      notas.push(
        'Não cotei porque parte do pedido não entrou. Se estiver certo assim, toque em Cotar materiais.',
      );
      abrir = 'conta';
    } else {
      cotar = true;
    }
  }

  const [pessoa, ia] = ids;
  const conversa: MensagemConversa[] = [
    ...(o.conversa ?? []),
    { id: pessoa, de: 'pessoa', texto: mensagem },
    falaDaIA(ia, resposta.texto, feitas, supostas, notas),
  ];
  return {
    orcamento: { ...novo, conversa },
    passo: proximo,
    abrir,
    cotar,
    anuncio: [resposta.texto, ...feitas, supostas.length ? linhaDoSuposto(supostas) : '', ...notas]
      .filter(Boolean)
      .join('. ')
      .replace(/([.!?…])\. /g, '$1 '),
  };
}
