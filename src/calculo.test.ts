// Todos os preços, consumos e percentuais deste arquivo são FICTÍCIOS: gabaritos das
// fórmulas (exemplos da seção 4 de docs/pesquisa/composicao-custos.md), não referências.
import { describe, expect, it } from 'vitest';
import { areaLiquida, calcular } from './calculo';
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

// --- Orçamento guiado (docs/orcamento-guiado.md) ----------------------------------------

describe('área líquida', () => {
  const direto = (paredesM2: number | null, tetoM2: number | null): Ambiente => ({
    id: 'd',
    nome: 'Direto fictício',
    medidas: { tipo: 'direto', paredesM2, tetoM2 },
    vaos: [vao('porta', 0.8, 2.1)],
  });

  it('medida direta já é líquida, e o piso é o teto', () => {
    const a = direto(30, 12.5);
    expect(areaLiquida(a, 'paredes')).toBe(30);
    expect(areaLiquida(a, 'teto')).toBe(12.5);
    expect(areaLiquida(a, 'piso')).toBe(12.5);
    expect(areaLiquida(a, 'area')).toBeNull();
  });

  it('medida direta não informada não serve para a superfície', () => {
    expect(areaLiquida(direto(null, 12), 'paredes')).toBeNull();
    expect(areaLiquida(direto(30, null), 'piso')).toBeNull();
  });

  it('o piso do cômodo não desconta vãos; pano não tem piso', () => {
    expect(areaLiquida(comodo([vao('porta', 0.8, 2.1)]), 'piso')).toBe(12);
    expect(areaLiquida(plano(10), 'piso')).toBeNull();
  });
});

describe('parte da área, dificuldade e horas fixas', () => {
  const horas = [{ funcaoId: 'sinapi:88310', horasPorM2: 0.2 }];
  const base = (servicos: Servico[], parte: Partial<EntradaCalculo> = {}) =>
    entrada({
      ambientes: [plano(100)],
      servicos,
      insumos: [insumo('tinta', 0, [lata(1, 100)]), insumo('massa', 0, [lata(1, 100)])],
      funcoes: [funcao('sinapi:88310', 4000)],
      ...parte,
    });

  it('100 m² com 20% de correção: 20 m² de massa e 100 m² de pintura', () => {
    const r = calcular(
      base([
        { ...servico({ id: 'massa', insumoId: 'massa', horas }), parteArea: 0.2 },
        servico({ id: 'pintura', horas }),
      ]),
    );
    expect(r.areas).toEqual([
      { servicoId: 'massa', areaM2: 20 },
      { servicoId: 'pintura', areaM2: 100 },
    ]);
    // 100 m² × 2 demãos × 0,1 = 20 L de tinta; 20 m² × 2 × 0,1 = 4 kg de massa
    expect(r.materiais.map((m) => [m.insumoId, m.consumo])).toEqual([
      ['tinta', 20],
      ['massa', 4],
    ]);
    // 20 m² × 0,2 = 4 h; 100 m² × 0,2 = 20 h
    expect(r.horasPorServico).toEqual([
      { servicoId: 'massa', pintor: 4, ajudante: 0 },
      { servicoId: 'pintura', pintor: 20, ajudante: 0 },
    ]);
    expect(r.maoDeObra[0]?.quantidade).toBe(24);
  });

  it('a dificuldade multiplica só as horas', () => {
    const r = calcular(base([{ ...servico({ horas }), fatorHoras: 1.3 }]));
    expect(r.materiais[0]?.consumo).toBe(20);
    expect(r.maoDeObra[0]?.quantidade).toBe(26); // 100 × 0,2 × 1,3
  });

  it.each<[string, Partial<Servico>]>([
    ['parte zero', { parteArea: 0 }],
    ['parte acima de 1', { parteArea: 1.5 }],
    ['parte em branco', { parteArea: Number.NaN }],
    ['dificuldade abaixo de 1', { fatorHoras: 0.5 }],
    ['dificuldade acima de 2', { fatorHoras: 2.5 }],
  ])('%s é pendência', (_, mudancas) => {
    const r = calcular(base([{ ...servico({ horas }), ...mudancas }]));
    expect(r.total).toBeNull();
    expect(r.pendencias).toContainEqual(expect.objectContaining({ itemId: 's1', motivo: 'dado' }));
  });

  const moveis = { id: 'moveis', descricao: 'Móveis', horasPintor: 2, horasAjudante: 0 };

  it('sem equipe, as horas fixas saem pelo preço/hora do pintor', () => {
    const r = calcular(base([servico({ horas })], { horasFixas: [moveis] }));
    expect(r.maoDeObra[0]?.quantidade).toBe(22);
    expect(r.total).not.toBeNull();
  });

  it('sem a função no orçamento, as horas fixas ficam pendentes', () => {
    const r = calcular(base([servico({ horas })], { horasFixas: [{ ...moveis, horasAjudante: 1 }] }));
    expect(r.total).toBeNull();
    expect(r.pendencias).toContainEqual(expect.objectContaining({ itemId: 'moveis' }));
  });
});

describe('quem compra o material', () => {
  const com = (fornecedor: 'cliente' | 'jatem', centavos: number | null): EntradaCalculo =>
    entrada({
      ambientes: [plano(100)],
      servicos: [servico()],
      insumos: [{ ...insumo('tinta', 0, [lata(1, centavos)]), fornecedor }],
      percentuais: { despesasPct: 0, impostoPct: 0, lucroPct: 0, reservaPct: 10 },
      extras: [extra('fixo', 1, 1000)],
    });

  it('do cliente: só a quantidade, sem preço, sem soma e sem reserva', () => {
    for (const centavos of [500, null]) {
      const r = calcular(com('cliente', centavos));
      expect(r.materiais[0]).toMatchObject({
        consumo: 20,
        embalagens: [],
        subtotal: null,
        fornecedor: 'cliente',
      });
      expect(r).toMatchObject({ subtotalMateriais: 0, reserva: 100, total: 1100, pendencias: [] });
    }
  });

  it('o que já tem continua no preço', () => {
    // 20 L × R$ 5,00 = R$ 100,00; + extra R$ 10,00; reserva 10%
    const r = calcular(com('jatem', 500));
    expect(r).toMatchObject({ subtotalMateriais: 10_000, reserva: 1100, total: 12_100 });
  });

  it('o que já tem, sem preço, conta zero e não trava', () => {
    const r = calcular(com('jatem', null));
    expect(r.materiais[0]).toMatchObject({ consumo: 20, subtotal: 0 });
    expect(r).toMatchObject({ total: 1100, pendencias: [] });
  });
});

describe('reserva, faixa e valor final', () => {
  const comPercentuais = (reservaPct?: number, valorFinal?: number | null): EntradaCalculo =>
    entrada({
      extras: [extra('servico', 1, 67130)],
      percentuais: { despesasPct: 5, impostoPct: 0, lucroPct: 10, reservaPct },
      valorFinal,
    });

  it('sem reserva, o recomendado é o total de sempre', () => {
    const r = calcular(comPercentuais());
    // despesas 3357; lucro 10% de 70487 = 7049
    expect(r).toMatchObject({
      reserva: 0,
      minimo: 70487,
      recomendado: 77536,
      faixa: { de: 77536, ate: 77536 },
      total: 77536,
      incertezaPct: 0,
      prazo: null,
    });
  });

  it('a reserva entra antes do lucro', () => {
    // reserva 10% de 67130 = 6713; lucro 10% de (67130 + 6713 + 3357) = 7720
    const r = calcular(comPercentuais(10));
    expect(r).toMatchObject({
      reserva: 6713,
      lucro: 7720,
      recomendado: 84920,
      minimo: 70487,
      faixa: { de: 77536, ate: 84920 },
    });
  });

  it.each([0, 50_000, 200_000])('o valor final %i vira o total sem mexer no resto', (valor) => {
    const r = calcular(comPercentuais(10, valor));
    expect(r).toMatchObject({ parcial: valor, total: valor, recomendado: 84920, lucro: 7720 });
  });

  it('valor final vazio usa o recomendado', () => {
    expect(calcular(comPercentuais(10, null)).total).toBe(84920);
  });

  it('o alto da faixa aumenta as áreas pela incerteza', () => {
    const porM2: Servico['maoDeObra'] = { modo: 'm2', preco: preco(1000) };
    const r = calcular(
      entrada({
        ambientes: [{ ...plano(100), incerteza: { paredesPct: 15, tetoPct: 30 } }],
        servicos: [{ ...servico({ maoDeObra: porM2 }), consumos: [] }],
      }),
    );
    expect(r.incertezaPct).toBe(15);
    expect(r.faixa).toEqual({ de: 100_000, ate: 115_000 });
    expect(r.areas[0]?.areaM2).toBe(100);
    expect(r.total).toBe(100_000);
  });

  const sozinho = {
    voce: 20_000,
    outros: [],
    transporteDia: 1000,
    alimentacaoDia: 1000,
    despesasDia: 1000,
    jornadaH: 8,
    rendimentoExtraPct: 80,
    diasInformados: null,
  };

  it('o alto da faixa aumenta consumo, horas e dias da equipe', () => {
    const obra = (areaM2: number): EntradaCalculo =>
      entrada({
        ambientes: [{ ...plano(areaM2), incerteza: { paredesPct: 15, tetoPct: 15 } }],
        servicos: [servico({ horas: [{ funcaoId: 'sinapi:88310', horasPorM2: 0.3 }] })],
        insumos: [insumo('tinta', 0, [lata(1, 1000)])],
        funcoes: [funcao('sinapi:88310', null)],
        percentuais: { despesasPct: 0, impostoPct: 0, lucroPct: 10, reservaPct: 10 },
        equipe: sozinho,
      });

    // 100 m²: 20 L = 200,00; 30 h = 4 dias = 800,00; 4 visitas × 20,00 = 80,00; F = 40,00
    // (1080,00 + 108,00 + 40,00) × 1,1 = 1350,80; sem a reserva, 1232,00
    const r = calcular(obra(100));
    expect(r.materiais[0]?.consumo).toBe(20);
    expect(r.prazo).toMatchObject({ horasPintor: 30, dias: 4, visitas: 4 });
    expect(r).toMatchObject({ total: 135_080, faixa: { de: 123_200, ate: 153_780 } });

    // O alto é a obra de 115 m²: 23 L = 230,00; 34,5 h = 4,5 dias = 900,00;
    // 5 visitas = 100,00; F = 45,00. (1230,00 + 123,00 + 45,00) × 1,1 = 1537,80
    const maior = calcular(obra(115));
    expect(maior.materiais[0]?.consumo).toBe(23);
    expect(maior.prazo).toMatchObject({ horasPintor: 34.5, dias: 4.5, visitas: 5 });
    expect(maior.recomendado).toBe(r.faixa.ate);
  });

  it.each<[string, Partial<EntradaCalculo>]>([
    [
      'só por m²',
      {
        ambientes: [plano(10)],
        servicos: [
          { ...servico({ maoDeObra: { modo: 'm2', preco: preco(1000) } }), consumos: [] },
        ],
      },
    ],
    ['só com extras', { extras: [extra('fixo', 1, 10_000)] }],
  ])('obra %s não tem dias: as despesas saem pelo percentual', (_, parte) => {
    const r = calcular(
      entrada({
        ...parte,
        percentuais: { despesasPct: 5, impostoPct: 0, lucroPct: 0 },
        equipe: sozinho,
      }),
    );
    expect(r.prazo?.dias).toBe(0);
    expect(r).toMatchObject({ custoDireto: 10_000, despesas: 500, total: 10_500 });
  });

  it('a incerteza é a média pela área: paredes e teto', () => {
    const r = calcular(
      entrada({
        ambientes: [
          {
            id: 'd',
            nome: 'Direto fictício',
            medidas: { tipo: 'direto', paredesM2: 30, tetoM2: 10 },
            vaos: [],
            incerteza: { paredesPct: 10, tetoPct: 20 },
          },
        ],
        servicos: [
          { ...servico({ id: 'p', ambienteId: 'd', superficie: 'paredes' }), consumos: [] },
          { ...servico({ id: 't', ambienteId: 'd', superficie: 'teto' }), consumos: [] },
        ],
      }),
    );
    expect(r.incertezaPct).toBe(12.5); // (30×10 + 10×20) ÷ 40
  });
});

describe('caso de teste da pesquisa, pelas fórmulas do contrato', () => {
  // Quarto médio 2,80 × 3,35 × 2,60, porta e janela, paredes e teto, sozinho, material do
  // cliente. Diária R$ 200; transporte e alimentação R$ 40/dia; despesas R$ 10/dia.
  // Paredes 28,80 m², teto 9,38 m². Horas (88489 e 88488): 9,10 → 1,5 dia e 2 visitas.
  const pintura = (superficie: Superficie, pintor: number, servente: number): Servico => ({
    ...servico({ id: superficie, ambienteId: 'quarto', superficie }),
    catalogoId: superficie === 'teto' ? 'pintura-teto' : 'pintura-parede-interna',
    consumos: [{ insumoId: 'tinta', porDemaoM2: 0.11425 }],
    horas: [
      { funcaoId: 'sinapi:88310', horasPorM2: pintor },
      { funcaoId: 'sinapi:88316', horasPorM2: servente },
    ],
  });
  const caso: EntradaCalculo = entrada({
    ambientes: [
      {
        id: 'quarto',
        nome: 'Quarto fictício',
        medidas: { tipo: 'comodo', comprimentoM: 2.8, larguraM: 3.35, peDireitoM: 2.6 },
        vaos: [vao('porta', 0.8, 2.1), vao('janela', 1.5, 1)],
        incerteza: { paredesPct: 15, tetoPct: 15 },
      },
    ],
    servicos: [pintura('paredes', 0.1631, 0.0544), pintura('teto', 0.227, 0.0757)],
    insumos: [{ ...insumo('tinta', 0, []), fornecedor: 'cliente' }],
    funcoes: [funcao('sinapi:88310', null), funcao('sinapi:88316', null)],
    percentuais: { despesasPct: 4, impostoPct: 0, lucroPct: 7.4, reservaPct: 10 },
    equipe: {
      voce: 20_000,
      outros: [],
      transporteDia: 2000,
      alimentacaoDia: 2000,
      despesasDia: 1000,
      jornadaH: 8,
      rendimentoExtraPct: 80,
      diasInformados: null,
    },
  });

  it('confere prazo, custo, mínimo, recomendado e faixa', () => {
    const r = calcular(caso);
    expect(r.areas.map((a) => a.areaM2)).toEqual([28.8, 9.38]);
    expect(r.materiais[0]?.consumo).toBe(8.7241);
    expect(r.prazo).toMatchObject({ horasPintor: 9.1, horasAjudante: 0, dias: 1.5, visitas: 2 });
    // CD = 1,5 × 200 + 2 × 40 = 380; F = 1,5 × 10 = 15; R = 38
    // mínimo 395; sem reserva 395 × 1,074 = 424,23; recomendado 433 × 1,074 = 465,04
    // Com 15% a mais de área ainda cabe em 1,5 dia.
    expect(r).toMatchObject({
      custoDireto: 38_000,
      despesas: 1500,
      reserva: 3800,
      minimo: 39_500,
      recomendado: 46_504,
      faixa: { de: 42_423, ate: 46_504 },
      total: 46_504,
      pendencias: [],
    });
  });
});
