// Todos os preços, consumos e percentuais deste arquivo são FICTÍCIOS: gabaritos das
// fórmulas (exemplos da seção 4 de docs/pesquisa/composicao-custos.md), não referências.
import { describe, expect, it } from 'vitest';
import { calcular } from './calculo';
import type {
  Ambiente,
  Embalagem,
  EntradaCalculo,
  Funcao,
  Insumo,
  Origem,
  Preco,
  Servico,
  Superficie,
} from './tipos';

const DIGITADO: Origem = { tipo: 'digitado', data: '2000-01-01' };
const REFERENCIA: Origem = {
  tipo: 'referencia',
  fonte: 'Tabela fictícia',
  url: null,
  data: '2000-01-01',
};

const preco = (centavos: number | null, origem: Origem = DIGITADO): Preco => ({
  centavos,
  origem: centavos === null ? null : origem,
});

const lata = (tamanho: number, centavos: number | null, origem?: Origem): Embalagem => ({
  id: `lata-${String(tamanho)}-${String(centavos)}`,
  tamanho,
  preco: preco(centavos, origem),
});

const insumo = (id: string, perdaPct: number, embalagens: Embalagem[]): Insumo => ({
  id,
  nome: `Material fictício ${id}`,
  unidade: 'L',
  perdaPct,
  embalagens,
});

const funcao = (id: string, centavos: number | null): Funcao => ({
  id,
  nome: `Função fictícia ${id}`,
  precoHora: preco(centavos),
});

const comodo = (vaos: Ambiente['vaos'] = []): Ambiente => ({
  id: 'sala',
  nome: 'Sala fictícia',
  medidas: { tipo: 'comodo', comprimentoM: 4, larguraM: 3, peDireitoM: 2.5 },
  vaos,
});

const plano = (areaM2: number, vaos: Ambiente['vaos'] = []): Ambiente => ({
  id: 'pano',
  nome: 'Pano fictício',
  medidas: { tipo: 'area', areaM2 },
  vaos,
});

const vao = (id: string, larguraM: number, alturaM: number, quantidade = 1) => ({
  id,
  larguraM,
  alturaM,
  quantidade,
});

interface Ajustes {
  id?: string;
  ambienteId?: string;
  superficie?: Superficie;
  demaos?: number;
  porDemaoM2?: number;
  insumoId?: string;
  horas?: Servico['horas'];
  maoDeObra?: Servico['maoDeObra'];
}

const servico = (a: Ajustes = {}): Servico => ({
  id: a.id ?? 's1',
  catalogoId: null,
  nome: 'Pintura fictícia',
  ambienteId: a.ambienteId ?? 'pano',
  superficie: a.superficie ?? 'area',
  demaos: a.demaos ?? 2,
  demaosPadrao: a.demaos ?? 2,
  consumos: [{ insumoId: a.insumoId ?? 'tinta', porDemaoM2: a.porDemaoM2 ?? 0.1 }],
  horas: a.horas ?? [],
  maoDeObra: a.maoDeObra ?? { modo: 'hora' },
});

const entrada = (parte: Partial<EntradaCalculo>): EntradaCalculo => ({
  ambientes: [],
  servicos: [],
  insumos: [],
  funcoes: [],
  extras: [],
  percentuais: { despesasPct: 0, impostoPct: 0, lucroPct: 0 },
  ...parte,
});

const extra = (id: string, quantidade: number, centavos: number | null) => ({
  id,
  descricao: `Extra fictício ${id}`,
  quantidade,
  preco: preco(centavos),
});

const resumoEmbalagens = (e: EntradaCalculo, indice = 0) =>
  calcular(e).materiais[indice]?.embalagens.map((x) => [x.tamanho, x.quantidade]);

const congelar = <T>(valor: T): T => {
  if (typeof valor === 'object' && valor !== null) {
    Object.values(valor).forEach(congelar);
    Object.freeze(valor);
  }
  return valor;
};

// --- Exemplos da pesquisa ---------------------------------------------------------------

const exemplo1 = (): EntradaCalculo => {
  const horas = [
    { funcaoId: 'pintor', horasPorM2: 0.18 },
    { funcaoId: 'servente', horasPorM2: 0.05 },
  ];
  return entrada({
    ambientes: [comodo([vao('porta', 0.8, 2.1), vao('janela', 1.5, 1)])],
    servicos: [
      servico({ id: 'paredes', ambienteId: 'sala', superficie: 'paredes', horas }),
      servico({ id: 'teto', ambienteId: 'sala', superficie: 'teto', horas }),
    ],
    insumos: [insumo('tinta', 10, [lata(18, 30000), lata(3.6, 8000), lata(0.9, 3000)])],
    funcoes: [funcao('pintor', 4000), funcao('servente', 3000)],
    extras: [extra('deslocamento', 2, 2500)],
    percentuais: { despesasPct: 5, impostoPct: 0, lucroPct: 10 },
  });
};

const exemplo2 = (): EntradaCalculo =>
  entrada({
    ambientes: [plano(60, [vao('janelas', 1.2, 1, 4), vao('porta', 0.9, 2.1)])],
    servicos: [
      // A mão de obra por m² cobre as duas etapas e é lançada na pintura.
      servico({ id: 'selador', demaos: 1, porDemaoM2: 0.12, insumoId: 'selador' }),
      servico({ id: 'pintura', maoDeObra: { modo: 'm2', preco: preco(2000) } }),
    ],
    insumos: [
      insumo('selador', 10, [lata(18, 18000), lata(3.6, 4500)]),
      insumo('tinta', 10, [lata(18, 36000), lata(3.6, 9000), lata(0.9, 3000)]),
    ],
    extras: [
      extra('andaime', 60, 1500),
      extra('montagem', 60, 1200),
      extra('deslocamento', 1, 8000),
    ],
    percentuais: { despesasPct: 4, impostoPct: 0, lucroPct: 8 },
  });

const exemplo3 = (): EntradaCalculo =>
  entrada({
    ambientes: [plano(187)],
    servicos: [servico({ horas: [{ funcaoId: 'pintor', horasPorM2: 0.2 }] })],
    insumos: [insumo('tinta', 5, [lata(18, 35000), lata(3.6, 9000), lata(0.9, 2800)])],
    funcoes: [funcao('pintor', 3500)],
    extras: [extra('deslocamento', 4, 3000)],
    percentuais: { despesasPct: 5, impostoPct: 6, lucroPct: 12 },
  });

describe('exemplos conferidos à mão', () => {
  it('exemplo 1: cômodo simples com mão de obra por hora', () => {
    const r = calcular(exemplo1());

    expect(r.areas).toEqual([
      { servicoId: 'paredes', areaM2: 31.82 },
      { servicoId: 'teto', areaM2: 12 },
    ]);
    expect(r.materiais).toHaveLength(1);
    expect(r.materiais[0]?.consumo).toBe(9.6404);
    expect(r.materiais[0]?.embalagens).toEqual([
      { tamanho: 3.6, quantidade: 3, precoUnitario: 8000, subtotal: 24000, origem: DIGITADO },
    ]);
    expect(r.maoDeObra.map((l) => [l.quantidade, l.subtotal])).toEqual([
      [7.89, 31560],
      [2.19, 6570],
    ]);
    expect(r).toMatchObject({
      subtotalMateriais: 24000,
      subtotalMaoDeObra: 38130,
      subtotalExtras: 5000,
      custoDireto: 67130,
      despesas: 3357,
      lucro: 7049,
      imposto: 0,
      parcial: 77536,
      total: 77536,
      pendencias: [],
    });
  });

  it('exemplo 2: fachada com andaime e mão de obra por m²', () => {
    const r = calcular(exemplo2());

    expect(r.areas.map((a) => a.areaM2)).toEqual([53.31, 53.31]);
    expect(r.materiais.map((m) => [m.consumo, m.subtotal])).toEqual([
      [7.0369, 9000],
      [11.7282, 33000],
    ]);
    expect(r).toMatchObject({
      subtotalMateriais: 42000,
      subtotalMaoDeObra: 106620,
      subtotalExtras: 170000,
      custoDireto: 318620,
      despesas: 12745,
      lucro: 26509,
      total: 357874,
    });
  });

  it('exemplo 3: embalagens mistas e imposto por dentro', () => {
    const r = calcular(exemplo3());

    expect(r.materiais[0]?.consumo).toBe(39.27);
    expect(resumoEmbalagens(exemplo3())).toEqual([
      [18, 2],
      [3.6, 1],
    ]);
    expect(r.maoDeObra[0]).toMatchObject({ quantidade: 37.4, subtotal: 130900 });
    expect(r).toMatchObject({
      subtotalMateriais: 79000,
      custoDireto: 221900,
      despesas: 11095,
      lucro: 27959,
      imposto: 16657,
      parcial: 277611,
      total: 277611,
    });
  });

  it('exemplo 3b: preço pendente não vira zero e anula o total', () => {
    const e = exemplo3();
    e.extras.push(extra('lixa', 10, null));
    const r = calcular(e);

    expect(r.total).toBeNull();
    expect(r.parcial).toBe(277611);
    expect(r.extras[1]).toMatchObject({ precoUnitario: null, subtotal: null });
    expect(r.pendencias).toEqual([expect.objectContaining({ itemId: 'lixa', motivo: 'preco' })]);
  });
});

describe('arredondamento e embalagens', () => {
  it('meio centavo sobe: 5% de R$ 671,30 é R$ 33,57', () => {
    const r = calcular(
      entrada({
        extras: [extra('servico', 1, 67130)],
        percentuais: { despesasPct: 5, impostoPct: 0, lucroPct: 0 },
      }),
    );
    expect(r.despesas).toBe(3357);
    expect(r.total).toBe(70487);
  });

  it('meio centavo sobe na linha: 0,5 × R$ 67,13', () => {
    const r = calcular(entrada({ extras: [extra('meio', 0.5, 6713)] }));
    expect(r.subtotalExtras).toBe(3357);
  });

  it('11,7282 L não é coberto por 11,7 L', () => {
    const r = calcular(exemplo2());
    const tinta = r.materiais[1];
    expect(resumoEmbalagens(exemplo2(), 1)).toEqual([
      [3.6, 3],
      [0.9, 2],
    ]);
    const litros = tinta?.embalagens.reduce((s, x) => s + x.tamanho * x.quantidade, 0) ?? 0;
    expect(litros).toBeGreaterThanOrEqual(11.7282);
  });

  const umMaterial = (areaM2: number, embalagens: Embalagem[]): EntradaCalculo =>
    entrada({
      ambientes: [plano(areaM2)],
      servicos: [servico({ demaos: 1, porDemaoM2: 1 })],
      insumos: [insumo('tinta', 0, embalagens)],
    });

  it('a embalagem de referência é ignorada quando há preço de outra origem', () => {
    const r = calcular(umMaterial(10, [lata(1, 100, REFERENCIA), lata(18, 30000)]));
    expect(r.materiais[0]?.embalagens.map((x) => x.tamanho)).toEqual([18]);
    expect(r.materiais[0]?.estimativa).toBe(false);
    expect(r.subtotalMateriais).toBe(30000);
  });

  it('só com referência, usa o preço unitário e marca estimativa', () => {
    const r = calcular(umMaterial(9.5, [lata(1, 100, REFERENCIA)]));
    expect(r.materiais[0]).toMatchObject({ estimativa: true, subtotal: 1000 });
    expect(r.total).toBe(1000);
  });

  it('embalagem sem preço é ignorada se outra tiver preço', () => {
    const r = calcular(umMaterial(10, [lata(18, null), lata(1, 100, REFERENCIA)]));
    expect(r.total).toBe(1000);
    expect(r.pendencias).toEqual([]);
  });

  it('sem nenhum preço, há pendência e a linha não vale zero', () => {
    const r = calcular(umMaterial(10, [lata(1, null)]));
    expect(r.materiais[0]).toMatchObject({ subtotal: null, embalagens: [] });
    expect(r.total).toBeNull();
    expect(r.pendencias).toEqual([expect.objectContaining({ itemId: 'tinta', motivo: 'preco' })]);
  });

  it('no empate de custo, fica o menor volume', () => {
    const e = umMaterial(3, [lata(18, 1000), lata(3.6, 1000)]);
    expect(resumoEmbalagens(e)).toEqual([[3.6, 1]]);
  });

  it('quantidade grande é resolvida de forma exata sem travar', () => {
    const e = umMaterial(200_000, [lata(18, 30000), lata(3.6, 8000), lata(0.9, 3000)]);
    expect(resumoEmbalagens(e)).toEqual([
      [18, 11111],
      [3.6, 1],
    ]);
    expect(calcular(e).subtotalMateriais).toBe(333_338_000);
  });

  it('coincide com a busca exaustiva em várias quantidades', () => {
    const latas = [
      { decilitros: 180, centavos: 35000 },
      { decilitros: 36, centavos: 9000 },
      { decilitros: 9, centavos: 2800 },
    ];
    for (let area = 1; area <= 120; area += 1) {
      let minimo = Infinity;
      for (let a = 0; a <= 7; a += 1) {
        for (let b = 0; b <= 34; b += 1) {
          const resto = area * 10 - a * 180 - b * 36;
          const c = Math.max(0, Math.ceil(resto / 9));
          minimo = Math.min(minimo, a * 35000 + b * 9000 + c * 2800);
        }
      }
      const e = umMaterial(
        area,
        latas.map((l) => lata(l.decilitros / 10, l.centavos)),
      );
      expect(calcular(e).subtotalMateriais).toBe(minimo);
    }
  });
});

describe('determinismo', () => {
  it('a mesma entrada gera o mesmo resultado e não é modificada', () => {
    const e = congelar(exemplo1());
    const antes = JSON.stringify(e);

    expect(calcular(e)).toEqual(calcular(e));
    expect(JSON.stringify(e)).toBe(antes);
  });
});

describe('descrições e unidades', () => {
  it('a linha por m² e a pendência dizem a superfície', () => {
    const porM2: Servico['maoDeObra'] = { modo: 'm2', preco: preco(100) };
    const e = entrada({
      ambientes: [comodo()],
      servicos: [
        servico({ id: 'p', ambienteId: 'sala', superficie: 'paredes', maoDeObra: porM2 }),
        servico({ id: 't', ambienteId: 'sala', superficie: 'teto', maoDeObra: porM2 }),
      ],
      insumos: [insumo('tinta', 0, [lata(1, 100)])],
    });

    expect(calcular(e).maoDeObra.map((l) => l.descricao)).toEqual([
      'Pintura fictícia - paredes de Sala fictícia (mão de obra por m²)',
      'Pintura fictícia - teto de Sala fictícia (mão de obra por m²)',
    ]);
    e.servicos.forEach((s) => (s.demaos = 0));
    expect(calcular(e).pendencias.map((p) => p.descricao)).toEqual([
      'Pintura fictícia - paredes de Sala fictícia: confira o número de demãos',
      'Pintura fictícia - teto de Sala fictícia: confira o número de demãos',
    ]);
  });

  it('o extra usa a sua unidade; sem ela, "un"', () => {
    const r = calcular(
      entrada({ extras: [{ ...extra('a', 2, 100), unidade: 'm² x mês' }, extra('b', 1, 100)] }),
    );
    expect(r.extras.map((l) => l.unidade)).toEqual(['m² x mês', 'un']);
  });

  it.each(['', '   '])('extra com descrição vazia ("%s") fica pendente', (descricao) => {
    const r = calcular(entrada({ extras: [{ ...extra('x', 1, 100), descricao }] }));

    expect(r.total).toBeNull();
    expect(r.parcial).toBe(100);
    expect(r.pendencias).toEqual([
      { itemId: 'x', descricao: 'Item extra: informe a descrição', motivo: 'dado' },
    ]);
  });
});

describe('entradas inválidas', () => {
  const base = (): EntradaCalculo => ({
    ...exemplo3(),
    percentuais: { despesasPct: 0, impostoPct: 0, lucroPct: 0 },
  });

  const casos: [string, (e: EntradaCalculo) => void][] = [
    ['orçamento vazio', (e) => Object.assign(e, { servicos: [], extras: [] })],
    ['área NaN', (e) => (e.ambientes = [plano(Number.NaN)])],
    ['área negativa', (e) => (e.ambientes = [plano(-1)])],
    ['área zero', (e) => (e.ambientes = [plano(0)])],
    ['área infinita', (e) => (e.ambientes = [plano(Number.POSITIVE_INFINITY)])],
    ['vãos maiores que a área', (e) => (e.ambientes = [plano(2, [vao('v', 3, 1)])])],
    ['vão negativo', (e) => (e.ambientes = [plano(10, [vao('v', -1, 1)])])],
    ['superfície que o ambiente não tem', (e) => (e.servicos = [servico({ superficie: 'teto' })])],
    ['ambiente inexistente', (e) => (e.servicos = [servico({ ambienteId: 'nada' })])],
    ['demãos zero', (e) => (e.servicos = [servico({ demaos: 0 })])],
    ['consumo zero', (e) => (e.servicos = [servico({ porDemaoM2: 0 })])],
    ['insumo inexistente', (e) => (e.servicos = [servico({ insumoId: 'nada' })])],
    [
      'função inexistente',
      (e) => (e.servicos = [servico({ horas: [{ funcaoId: 'nada', horasPorM2: 1 }] })]),
    ],
    ['perda negativa', (e) => (e.insumos = [insumo('tinta', -1, [lata(1, 100)])])],
    ['tamanho de embalagem zero', (e) => (e.insumos = [insumo('tinta', 0, [lata(0, 100)])])],
    ['preço negativo', (e) => (e.insumos = [insumo('tinta', 0, [lata(1, -5)])])],
    ['preço fracionado', (e) => (e.funcoes = [funcao('pintor', 10.5)])],
    ['quantidade de extra zero', (e) => (e.extras = [extra('x', 0, 100)])],
    ['imposto de 100%', (e) => (e.percentuais.impostoPct = 100)],
    ['lucro NaN', (e) => (e.percentuais.lucroPct = Number.NaN)],
  ];

  it.each(casos)('%s vira pendência de dado, sem exceção', (_nome, estragar) => {
    const e = base();
    estragar(e);
    const r = calcular(e);

    expect(r.total).toBeNull();
    expect(r.pendencias.some((p) => p.motivo === 'dado')).toBe(true);
    expect(Number.isInteger(r.parcial)).toBe(true);
  });

  it('preço sem origem é tratado como ausente', () => {
    const r = calcular(
      entrada({
        extras: [
          { id: 'x', descricao: 'Extra fictício', quantidade: 1, preco: { centavos: 5, origem: null } },
        ],
      }),
    );
    expect(r.total).toBeNull();
    expect(r.subtotalExtras).toBe(0);
  });

  it('preço zero digitado é aceito', () => {
    const r = calcular(entrada({ extras: [extra('cortesia', 1, 0)] }));
    expect(r.total).toBe(0);
  });
});
