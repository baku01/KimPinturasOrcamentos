// Das respostas de tamanho para ambientes do orçamento. Tamanhos de referência:
// docs/pesquisa/estimativas-e-preco.md, seção 1.
import type { Ambiente, Orcamento, Vao } from '../tipos';
import type { AreaExterna, Comodo, Peca, TipoComodo, Vaos } from './tipos';

export const PE_DIREITO_M = 2.6; // hipótese
/** Valor de `azulejoAteM` para "até o teto", qualquer que seja o pé-direito. */
export const AZULEJO_ATE_O_TETO = 99;
const ALTURA_DA_PORTA_M = 2.1;
const ROLO_DE_FITA_M = 50;

export interface Referencia {
  id: string;
  nome: string;
  tipo: TipoComodo;
  comprimentoM: number;
  larguraM: number;
  paredesPct: number; // quanto a área pode variar, para mais ou para menos
  tetoPct: number;
  classe: 'estimativa' | 'hipotese';
  fonte: string;
}

const CB3E = 'CB3E/UFSC 2015, apartamentos (área); proporção escolhida';
const SEM_FONTE = 'sem fonte: tamanho escolhido';

const referencia = (
  id: string,
  nome: string,
  tipo: TipoComodo,
  [comprimentoM, larguraM]: [number, number],
  [paredesPct, tetoPct]: [number, number],
  classe: Referencia['classe'],
): Referencia => ({
  id,
  nome,
  tipo,
  comprimentoM,
  larguraM,
  paredesPct,
  tetoPct,
  classe,
  fonte: classe === 'estimativa' ? CB3E : SEM_FONTE,
});

export const REFERENCIAS: Referencia[] = [
  referencia('quarto-p', 'Quarto pequeno', 'quarto', [2.9, 2.4], [15, 20], 'estimativa'),
  referencia('quarto-m', 'Quarto médio', 'quarto', [3.35, 2.8], [15, 20], 'estimativa'),
  referencia('quarto-g', 'Quarto grande', 'quarto', [3.95, 3.2], [15, 20], 'estimativa'),
  referencia('sala-p', 'Sala pequena', 'sala', [4.8, 2.85], [20, 30], 'estimativa'),
  referencia('sala-m', 'Sala média', 'sala', [5.45, 3.4], [20, 30], 'estimativa'),
  referencia('sala-g', 'Sala grande', 'sala', [6.65, 4.1], [20, 30], 'estimativa'),
  referencia('cozinha-p', 'Cozinha pequena', 'cozinha', [3.2, 2], [15, 25], 'estimativa'),
  referencia('cozinha-m', 'Cozinha média', 'cozinha', [3.6, 2.25], [15, 25], 'estimativa'),
  referencia('cozinha-g', 'Cozinha grande', 'cozinha', [4.25, 2.7], [15, 25], 'estimativa'),
  referencia('banheiro-p', 'Banheiro pequeno', 'banheiro', [2.2, 1.1], [25, 35], 'hipotese'),
  referencia('banheiro-m', 'Banheiro médio', 'banheiro', [2.4, 1.4], [25, 35], 'hipotese'),
  referencia('banheiro-g', 'Banheiro grande', 'banheiro', [3, 1.8], [25, 35], 'hipotese'),
  referencia('corredor', 'Corredor', 'corredor', [3, 0.9], [30, 35], 'hipotese'),
  referencia('garagem-1', 'Garagem de 1 carro', 'garagem', [5, 3], [30, 35], 'hipotese'),
  referencia('garagem-2', 'Garagem de 2 carros', 'garagem', [5, 5.5], [30, 35], 'hipotese'),
];

export const POR_PORTE: Record<TipoComodo, [string, string, string]> = {
  quarto: ['quarto-p', 'quarto-m', 'quarto-g'],
  sala: ['sala-p', 'sala-m', 'sala-g'],
  cozinha: ['cozinha-p', 'cozinha-m', 'cozinha-g'],
  banheiro: ['banheiro-p', 'banheiro-m', 'banheiro-g'],
  corredor: ['corredor', 'corredor', 'corredor'],
  garagem: ['garagem-1', 'garagem-1', 'garagem-2'],
  outro: ['quarto-p', 'quarto-m', 'quarto-g'],
};

interface Medida {
  larguraM: number;
  alturaM: number;
}

const JANELAS: Record<TipoComodo, Medida> = {
  quarto: { larguraM: 1.5, alturaM: 1 },
  sala: { larguraM: 2, alturaM: 1.2 },
  cozinha: { larguraM: 1.2, alturaM: 1 },
  banheiro: { larguraM: 0.6, alturaM: 0.6 },
  corredor: { larguraM: 1.2, alturaM: 1 },
  garagem: { larguraM: 1.2, alturaM: 1 },
  outro: { larguraM: 1.2, alturaM: 1 },
};

/** Uma porta e uma janela de medida comum: a pessoa só confirma ou ajusta. */
export function vaosPadrao(tipo: TipoComodo): { portas: Vaos; janelas: Vaos } {
  return {
    portas: { quantidade: 1, larguraM: tipo === 'banheiro' ? 0.6 : 0.8, alturaM: 2.1 },
    janelas: { quantidade: 1, ...JANELAS[tipo] },
  };
}

export const PECAS_PADRAO: Record<
  Peca['elemento'],
  Medida & { material: Peca['material']; forma: Peca['forma'] }
> = {
  portas: { larguraM: 0.8, alturaM: 2.1, material: 'madeira', forma: 'com-batente' },
  janelas: { larguraM: 1.5, alturaM: 1, material: 'madeira', forma: 'veneziana' },
  grades: { larguraM: 1.5, alturaM: 1, material: 'ferro', forma: 'vazada' },
  portoes: { larguraM: 2.5, alturaM: 2.1, material: 'ferro', forma: 'chapa' },
};

/** Área pintada = vão × multiplicador (critério CDHU). */
export const MULTIPLICADOR: Record<Peca['forma'], number> = {
  'com-batente': 3,
  'sem-batente': 2,
  veneziana: 5,
  vazada: 1,
  chapa: 2.5,
};

const duasCasas = (x: number): number => Math.round(x * 100) / 100;

/** Comprimento, largura e altura conhecidos ou estimados; NaN no que falta. */
export function dimensoes(
  c: Comodo,
): { comprimentoM: number; larguraM: number; alturaM: number } | null {
  const t = c.tamanho;
  if (t?.modo === 'medidas') {
    return {
      comprimentoM: t.comprimentoM ?? NaN,
      larguraM: t.larguraM ?? NaN,
      alturaM: t.alturaM ?? NaN,
    };
  }
  if (t?.modo !== 'olho') return null;
  if (t.ajuste) return { ...t.ajuste };
  const r = REFERENCIAS.find((x) => x.id === t.referencia);
  if (!r) return null;
  return { comprimentoM: r.comprimentoM, larguraM: r.larguraM, alturaM: PE_DIREITO_M };
}

/** Azulejo até o alto (ou acima): não sobra parede para pintar. */
export function tudoAzulejado(c: Comodo): boolean {
  const altura = dimensoes(c)?.alturaM;
  return c.azulejoAteM !== null && altura !== undefined && c.azulejoAteM >= altura;
}

/** Só se sabe a área das paredes: a do chão, para proteger, é preciso perguntar. */
export const faltaAreaDoPiso = (c: Comodo): boolean =>
  c.tamanho?.modo === 'direto' && c.tamanho.tetoM2 === null;

/** Null enquanto o tamanho não foi informado. */
export function ambienteDoComodo(c: Comodo): Ambiente | null {
  const t = c.tamanho;
  if (!t) return null;
  const base = { id: c.id, nome: c.nome };
  // A área digitada já é a líquida: nem vãos nem azulejo descontam.
  if (t.modo === 'direto') {
    const medidas = {
      tipo: 'direto' as const,
      paredesM2: t.paredesM2,
      tetoM2: t.tetoM2,
      ...(faltaAreaDoPiso(c) && c.pisoM2 !== undefined ? { pisoM2: c.pisoM2 } : {}),
    };
    return { ...base, medidas, vaos: [] };
  }
  const d = dimensoes(c);
  if (!d) return null;
  const azulejo = tudoAzulejado(c) ? 0 : (c.azulejoAteM ?? 0);
  const vao = (nome: string, v: Vaos): Vao[] => {
    // Acima do azulejo sobra só o pedaço do vão até a altura da porta.
    const alturaM =
      azulejo > 0
        ? duasCasas(Math.min(v.alturaM, Math.max(0, ALTURA_DA_PORTA_M - azulejo)))
        : v.alturaM;
    return v.quantidade > 0 && alturaM > 0
      ? [{ id: `${c.id}:${nome}`, larguraM: v.larguraM, alturaM, quantidade: v.quantidade }]
      : [];
  };
  const ambiente: Ambiente = {
    ...base,
    medidas: {
      tipo: 'comodo',
      comprimentoM: d.comprimentoM,
      larguraM: d.larguraM,
      peDireitoM: duasCasas(d.alturaM - azulejo),
    },
    vaos: [...vao('porta', c.portas), ...vao('janela', c.janelas)],
  };
  const r = t.modo === 'olho' ? REFERENCIAS.find((x) => x.id === t.referencia) : undefined;
  return r ? { ...ambiente, incerteza: { paredesPct: r.paredesPct, tetoPct: r.tetoPct } } : ambiente;
}

/** Área do piso de um cômodo, ou null se ainda não dá para saber. */
export function areaDoPiso(a: Ambiente): number | null {
  const m = a.medidas;
  const area =
    m.tipo === 'comodo'
      ? duasCasas(m.comprimentoM * m.larguraM)
      : m.tipo === 'direto'
        ? (m.pisoM2 ?? m.tetoM2 ?? NaN)
        : m.areaM2;
  return area > 0 ? area : null;
}

/** Rolos de fita para o rodapé e o contorno dos vãos, com 10% de sobra (hipótese). */
export function rolosDeFita(a: Ambiente): number {
  const m = a.medidas;
  if (m.tipo !== 'comodo') return 0; // só com a área não se sabe o contorno
  const contorno = a.vaos.reduce(
    (soma, v) => soma + 2 * (v.larguraM + v.alturaM) * v.quantidade,
    0,
  );
  const metros = 2 * (m.comprimentoM + m.larguraM) + contorno;
  return metros > 0 ? (metros * 1.1) / ROLO_DE_FITA_M : 0;
}

export function faltaIdentificarArea(a: AreaExterna): boolean {
  return a.elemento === 'outros' && a.material !== undefined &&
    (a.material === null || !a.nome.trim());
}

export function areaDeAlvenaria(a: AreaExterna): boolean {
  return !faltaIdentificarArea(a) && a.material !== 'ferro' && a.material !== 'madeira';
}

export function areaExterna(a: AreaExterna): number {
  return a.areaM2 ?? duasCasas((a.larguraM ?? NaN) * (a.alturaM ?? NaN));
}

export const somarMedidasDeArea = (a: number, b: number): number => duasCasas(a + b);

export function areasSomaveis(externas: readonly AreaExterna[], elemento: AreaExterna['elemento']): AreaExterna[] {
  return externas.filter((a) => a.elemento === elemento && !a.separada &&
    (elemento !== 'outros' || a.material === undefined));
}

export function areaComMedidaAvancada(o: Orcamento, a: AreaExterna): AreaExterna {
  const anterior = o.guia?.externas.find((x) => x.id === a.id);
  const area = areaExterna(a);
  // Uma resposta no turno tem precedência sobre a medida anterior da edição avançada.
  if (!anterior || !Object.is(areaExterna(anterior), area)) return a;
  const medida = o.ambientes.find((x) => x.id === a.id)?.medidas;
  if (medida?.tipo !== 'area' || !(medida.areaM2 > 0) ||
      !Number.isFinite(medida.areaM2) || medida.areaM2 === area) return a;
  return { ...a, larguraM: null, alturaM: null, areaM2: medida.areaM2 };
}

export const areaDaPeca = (p: Peca): number =>
  duasCasas(p.quantidade * p.larguraM * p.alturaM * MULTIPLICADOR[p.forma]);

/** Cômodos com parede na conta e a altura comum que ninguém mediu nem corrigiu. */
export function comAlturaSuposta(o: Orcamento): Comodo[] {
  const g = o.guia;
  if (!g?.elementos.includes('paredes-internas')) return [];
  return g.comodos.filter((c) => {
    if (c.tamanho?.modo !== 'medidas' || !c.tamanho.alturaSuposta || tudoAzulejado(c)) return false;
    const gerada = ambienteDoComodo(c)?.medidas;
    const atual = o.ambientes.find((a) => a.id === c.id)?.medidas;
    // Mudada na edição avançada, a altura já é da pessoa.
    return gerada?.tipo === 'comodo' && atual?.tipo === 'comodo' &&
      gerada.peDireitoM === atual.peDireitoM;
  });
}
