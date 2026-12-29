// Estado da superfície -> serviços. Regras: docs/orcamento-guiado.md, seção 6, sobre a
// tabela da seção 8 de docs/pesquisa/diagnostico-superficies.md.
import type { Orcamento, Superficie } from '../tipos';
import { areaDeAlvenaria, tudoAzulejado } from './medidas';
import type { Comodo, Condicao, Cor, Diagnostico, Parte, RespostasGuia, Teto } from './tipos';

export type Onde = 'parede' | 'teto' | 'externa';

export interface ServicoPlanejado {
  catalogoId: string;
  parteArea: number;
  fatorHoras: number;
  demaos?: number; // só na pintura, quando a cor pede
  motivo: string;
}

export const SEM_DIAGNOSTICO: Diagnostico = {
  condicoes: [],
  brilho: false,
  liso: false,
  cor: 'parecida',
};

/** O teto só copia as paredes se a pessoa disser, e a cor delas não muda as demãos dele. */
export function diagnosticoDoTeto(
  teto: Teto | null,
  parte: Parte | undefined,
  paredes: Diagnostico,
): Diagnostico {
  if (teto === 'igual') return { ...paredes, cor: 'parecida' };
  if (teto === null || teto === 'bom') return SEM_DIAGNOSTICO;
  return { ...SEM_DIAGNOSTICO, condicoes: [{ condicao: teto, parte: parte ?? 100 }] };
}

export const TETO_GERAL = 'teto-geral:';

/** Um problema dito para todos os tetos se soma ao que já era próprio do cômodo. */
export function tetoDoComodo(r: RespostasGuia, c: Comodo): Diagnostico {
  const paredes = c.diagnostico ?? r.paredes ?? SEM_DIAGNOSTICO;
  const geral = diagnosticoDoTeto(r.teto, r.tetoParte, paredes);
  if (!c.diagnostico || !c.teto) return geral;
  const local = diagnosticoDoTeto(c.teto, c.tetoParte, paredes);
  if (!r.respondidas.includes(TETO_GERAL + c.id)) return local;
  const outras = local.condicoes.filter((x) => !geral.condicoes.some((y) => y.condicao === x.condicao));
  return { ...local, condicoes: [...outras, ...geral.condicoes] };
}

/** A cor escolhida só para o cômodo passa na frente da do diagnóstico; '' = definir depois. */
export function corDoComodo(r: RespostasGuia, c: Comodo): string | undefined {
  return c.corNova ?? (c.diagnostico ?? r.paredes)?.corNova;
}

/** null = sem pintura, '' = cor a definir. Só o teto pintado recebe a cor do cômodo. */
export function pinturaDoComodo(
  o: Orcamento,
  ambienteId: string,
): { paredes: string | null; teto: string | null } {
  const g = o.guia;
  const c = g?.comodos.find((x) => x.id === ambienteId);
  const cor = (g && c && corDoComodo(g, c)?.trim()) ?? '';
  const pinta = (catalogoId: string): boolean =>
    o.servicos.some((s) => s.ambienteId === ambienteId && s.catalogoId === catalogoId);
  const paredes = pinta('pintura-parede-interna') ? cor : null;
  const teto = pinta('pintura-teto') ? (paredes === null ? cor : 'branca') : null;
  return { paredes, teto };
}

/** Condições em que se pergunta quanto da superfície está afetado. */
export const CONDICOES_COM_PARTE: readonly Condicao[] = [
  'pequenas',
  'descascando',
  'buracos',
  'manchas',
  'mofo',
  'po',
];

// Hipótese: remendo espalhado rende menos que área contínua. O teto de 1 ÷ parte faz corrigir
// uma parte nunca custar mais que corrigir tudo.
export const fatorDoRemendo = (parte: number): number => Math.min(1.5, 1 / parte);

export const fracaoDaParte = (parte: Parte): number => (parte === 'pontos' ? 0.05 : parte / 100);

export const DEMAOS_POR_COR: Record<Cor, number> = {
  parecida: 2,
  'escura-clara': 3,
  'clara-escura': 2,
  viva: 3,
};

const IDS: Record<Onde, { pintura: string; massa: string; selador: string; fundo: string }> = {
  parede: {
    pintura: 'pintura-parede-interna',
    massa: 'massa-corrida',
    selador: 'selador-interno',
    fundo: 'fundo-preparador',
  },
  teto: {
    pintura: 'pintura-teto',
    massa: 'massa-corrida-teto',
    selador: 'selador-teto',
    fundo: 'fundo-preparador-teto',
  },
  externa: {
    pintura: 'pintura-parede-externa',
    massa: 'massa-acrilica',
    selador: 'selador-externo',
    fundo: 'fundo-preparador',
  },
};

/** Umidade não gera nada: primeiro o conserto (quem confirma o conserto tira a condição). */
export function servicosDaParede(d: Diagnostico, onde: Onde): ServicoPlanejado[] {
  const partes = new Map<Condicao, number>(
    d.condicoes.map((c) => [c.condicao, fracaoDaParte(c.parte)]),
  );
  if (partes.has('umidade')) return [];
  const ids = IDS[onde];

  // Mesmo serviço pedido por várias condições entra uma vez, com a maior parte.
  const pedidos = new Map<string, { parte: number; motivo: string }>();
  const pedir = (catalogoId: string, parte: number | undefined, motivo: string): void => {
    if (parte === undefined) return;
    const atual = pedidos.get(catalogoId);
    if (!atual || parte > atual.parte) pedidos.set(catalogoId, { parte, motivo });
  };
  const inteira = (condicao: Condicao): number | undefined =>
    partes.has(condicao) ? 1 : undefined;

  // Conservada, com textura ou 'não sei' só pede a pintura: limpar sem sujeira só encarece.
  pedir('limpeza-parede', partes.get('manchas'), 'Sem limpar, a mancha pode voltar.');

  pedir('raspagem', partes.get('descascando'), 'Tinta nova sobre tinta solta cai junto.');
  pedir('raspagem', partes.get('po'), 'Tirar o que está solto antes do fundo.');
  pedir('tratamento-mofo', partes.get('mofo'), 'O mofo volta se só for coberto.');
  pedir(ids.fundo, partes.get('descascando'), 'O fundo firma a parede para a tinta grudar.');
  pedir(ids.fundo, partes.get('po'), 'O fundo segura o pó para a tinta grudar.');
  pedir(ids.fundo, partes.get('mofo'), 'O fundo protege a parede tratada antes da tinta.');

  // Selador e fundo nunca na mesma área: o selador fica com o que o fundo não cobre.
  if (partes.has('nova')) {
    const resto = Math.round((1 - (pedidos.get(ids.fundo)?.parte ?? 0)) * 100) / 100;
    pedir(
      ids.selador,
      resto > 0 ? resto : undefined,
      'Reboco novo chupa a tinta e precisa ser selado.',
    );
  }

  pedir(ids.massa, partes.get('pequenas'), 'Corrige os defeitos antes de pintar.');
  pedir(ids.massa, partes.get('buracos'), 'Acerta os buracos para não aparecerem.');
  pedir(ids.massa, partes.get('descascando'), 'Nivela onde a tinta velha saiu.');
  pedir(ids.massa, inteira('muitas'), 'Retocar só pedaços deixaria marcas.');
  pedir(ids.massa, d.liso ? 1 : undefined, 'A massa deixa a parede lisa.');

  // A massa já inclui o lixamento: o que tira o brilho fica só com o resto da área.
  if (d.brilho) {
    const resto = Math.round((1 - (pedidos.get(ids.massa)?.parte ?? 0)) * 100) / 100;
    pedir(
      'lixamento-parede',
      resto > 0 ? resto : undefined,
      'Tira o brilho para a tinta grudar.',
    );
  }

  const correcoes = new Set([
    'limpeza-parede',
    'raspagem',
    'tratamento-mofo',
    ids.fundo,
    ids.massa,
  ]);
  const preparo = [...pedidos].map(([catalogoId, p]) => ({
    catalogoId,
    parteArea: p.parte,
    fatorHoras: correcoes.has(catalogoId) ? fatorDoRemendo(p.parte) : 1,
    motivo: p.motivo,
  }));
  const demaos = DEMAOS_POR_COR[d.cor];
  const pintura: ServicoPlanejado = {
    catalogoId: ids.pintura,
    parteArea: 1,
    fatorHoras: 1,
    ...(demaos > 2 ? { demaos } : {}),
    motivo:
      demaos > 2 ? 'Mudança forte de cor: uma demão a mais.' : 'Acabamento na cor escolhida.',
  };
  return [...preparo, pintura];
}

// --- As superfícies da obra ---------------------------------------------------------------

export interface Alvo {
  ambienteId: string;
  superficie: Superficie;
  onde: Onde;
  diagnostico: Diagnostico; // o teto já com a sua regra
}

export function alvosDoGuia(r: RespostasGuia): Alvo[] {
  const paredes = r.elementos.includes('paredes-internas');
  const comodos = r.comodos.flatMap((c): Alvo[] => {
    const d = c.diagnostico ?? r.paredes ?? SEM_DIAGNOSTICO;
    const alvos: Alvo[] = [];
    if (paredes && !tudoAzulejado(c)) {
      alvos.push({ ambienteId: c.id, superficie: 'paredes', onde: 'parede', diagnostico: d });
    }
    if (r.elementos.includes('tetos')) {
      // Sem pintar as paredes, o diagnóstico geral já é o do teto.
      const doTeto = paredes ? tetoDoComodo(r, c) : d;
      alvos.push({ ambienteId: c.id, superficie: 'teto', onde: 'teto', diagnostico: doTeto });
    }
    return alvos;
  });
  const externas = r.externas
    .filter(areaDeAlvenaria)
    .map((a): Alvo => ({
      ambienteId: a.id, superficie: 'area', onde: 'externa',
      diagnostico: a.diagnostico ?? SEM_DIAGNOSTICO,
    }));
  return [...comodos, ...externas];
}

/** Quarto com parede e teto úmidos são dois consertos: um pode ser feito e o outro não. */
export const chaveDoAlvo = (a: Pick<Alvo, 'ambienteId' | 'superficie'>): string =>
  `${a.ambienteId}:${a.superficie}`;

export const alvosUmidos = (r: RespostasGuia): Alvo[] =>
  alvosDoGuia(r).filter((a) => a.diagnostico.condicoes.some((c) => c.condicao === 'umidade'));

/** `consertoAntes` vale para todas, como nos orçamentos de antes da escolha por superfície. */
export const vaiConsertar = (r: RespostasGuia, a: Pick<Alvo, 'ambienteId' | 'superficie'>): boolean =>
  r.consertoAntes || (r.consertos?.includes(chaveDoAlvo(a)) ?? false);

/** Com umidade, nada até a pessoa confirmar que o conserto será feito antes. */
export function servicosDoAlvo(alvo: Alvo, r: RespostasGuia): ServicoPlanejado[] {
  const d = alvo.diagnostico;
  if (!vaiConsertar(r, alvo)) return servicosDaParede(d, alvo.onde);
  const condicoes = d.condicoes.filter((c) => c.condicao !== 'umidade');
  return servicosDaParede({ ...d, condicoes }, alvo.onde);
}
