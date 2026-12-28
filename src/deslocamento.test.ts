import { describe, expect, it } from 'vitest';
import { calcular } from './calculo';
import { aplicarDeslocamento, custoDiario, estimarKmIdaVolta, sugerirDias } from './deslocamento';
import { novoExtra, novoOrcamento } from './padroes';
import type { Deslocamento, Extra, Linha, Orcamento, Resultado } from './tipos';

// Todos os valores são fictícios e conferidos à mão.
const HOJE = '2027-01-01';

// 30 km ÷ 10 km/L = 3 L × R$ 6,00 = R$ 18,00 + R$ 12,50 = R$ 30,50
const dados = (mudancas: Partial<Deslocamento> = {}): Deslocamento => ({
  kmIdaVolta: 30,
  kmEstimado: false,
  consumoKmPorL: 10,
  precoLitro: 600,
  outrosPorDia: 1250,
  ...mudancas,
});

const outroExtra: Extra = {
  id: 'outro',
  descricao: 'Caçamba',
  quantidade: 1,
  preco: { centavos: 10_000, origem: { tipo: 'digitado', data: HOJE } },
};

describe('custoDiario', () => {
  it('soma o combustível e os outros gastos do dia', () => {
    expect(custoDiario(dados())).toBe(3050);
  });

  it('arredonda meio centavo para cima, sem erro de ponto flutuante', () => {
    // 7 ÷ 10 × 645 = 451,5 centavos (em ponto flutuante daria 451,4999…)
    expect(custoDiario(dados({ kmIdaVolta: 7, precoLitro: 645, outrosPorDia: 0 }))).toBe(452);
  });

  it('aceita outros gastos zero', () => {
    expect(custoDiario(dados({ outrosPorDia: 0 }))).toBe(1800);
  });

  it.each<[string, Partial<Deslocamento>]>([
    ['km zero', { kmIdaVolta: 0 }],
    ['km em branco', { kmIdaVolta: Number.NaN }],
    ['consumo zero', { consumoKmPorL: 0 }],
    ['consumo em branco', { consumoKmPorL: Number.NaN }],
    ['preço do litro zero', { precoLitro: 0 }],
    ['preço do litro em branco', { precoLitro: Number.NaN }],
    ['outros em branco', { outrosPorDia: Number.NaN }],
    ['km negativo', { kmIdaVolta: -5 }],
  ])('dá null com %s', (_, mudancas) => {
    expect(custoDiario(dados(mudancas))).toBeNull();
  });
});

describe('estimarKmIdaVolta', () => {
  it('é a linha reta × 1,3 × 2, arredondada ao km', () => {
    // 0,1° de longitude no equador = 11,119 km; × 2,6 = 28,91
    expect(estimarKmIdaVolta({ lat: 0, lon: 0 }, { lat: 0, lon: 0.1 })).toBe(29);
  });

  it('dá null com distância zero ou coordenada inválida', () => {
    const ponto = { lat: 1.5, lon: -2.5 };
    expect(estimarKmIdaVolta(ponto, ponto)).toBeNull();
    expect(estimarKmIdaVolta(ponto, { lat: Number.NaN, lon: 0 })).toBeNull();
    expect(estimarKmIdaVolta({ lat: 91, lon: 0 }, ponto)).toBeNull();
  });
});

describe('sugerirDias', () => {
  const resultado = (...linhas: [number, string][]): Resultado => ({
    ...calcular(novoOrcamento(HOJE)),
    maoDeObra: linhas.map(([quantidade, unidade], i): Linha => ({
      id: String(i),
      descricao: 'Função fictícia',
      quantidade,
      unidade,
      precoUnitario: null,
      subtotal: null,
    })),
  });

  it('usa a função com mais horas, em dias de 8 h, para cima', () => {
    expect(sugerirDias(resultado([17, 'h'], [4, 'h']))).toBe(3);
    expect(sugerirDias(resultado([16, 'h']))).toBe(2);
  });

  it('dá null sem horas', () => {
    expect(sugerirDias(resultado())).toBeNull();
  });

  it('dá null com mão de obra por m², mesmo havendo horas', () => {
    expect(sugerirDias(resultado([120, 'm²']))).toBeNull();
    expect(sugerirDias(resultado([17, 'h'], [120, 'm²']))).toBeNull();
  });
});

describe('aplicarDeslocamento', () => {
  const orcamento = (extras: Extra[] = []): Orcamento => ({ ...novoOrcamento(HOJE), extras });

  it('cria o extra em dias, com preço informado, e o cálculo soma dias × custo', () => {
    const o = aplicarDeslocamento(orcamento([outroExtra]), dados(), 3, HOJE);
    expect(o.extras[0]).toEqual(outroExtra);
    expect(o.extras[1]).toMatchObject({
      catalogoId: 'deslocamento',
      descricao: 'Deslocamento',
      unidade: 'dia',
      quantidade: 3,
      preco: { centavos: 3050, origem: { tipo: 'digitado', data: HOJE } },
      deslocamento: dados(),
    });
    expect(calcular(o).extras[1]?.subtotal).toBe(9150);
  });

  it('recalcular substitui no mesmo lugar, sem duplicar nem tocar nos outros', () => {
    const depois = { ...outroExtra, id: 'depois' };
    const primeiro = aplicarDeslocamento(orcamento([outroExtra]), dados(), 3, HOJE);
    const comOutro = { ...primeiro, extras: [...primeiro.extras, depois] };
    const segundo = aplicarDeslocamento(comOutro, dados({ outrosPorDia: 0 }), 4, HOJE);

    expect(segundo.extras.map((x) => x.id)).toEqual(['outro', primeiro.extras[1]?.id, 'depois']);
    expect(segundo.extras[1]).toMatchObject({ quantidade: 4, preco: { centavos: 1800 } });
    expect(segundo.extras[0]).toEqual(outroExtra);
    expect(segundo.extras[2]).toEqual(depois);
  });

  it('substitui o deslocamento sugerido que ainda estava sem preço', () => {
    const sugerido = novoExtra('deslocamento', 'SP');
    const o = aplicarDeslocamento(orcamento([sugerido]), dados(), 2, HOJE);
    expect(o.extras).toHaveLength(1);
    expect(o.extras[0]).toMatchObject({ id: sugerido.id, quantidade: 2 });
  });

  it('com dois do catálogo, substitui só o que tem os dados do cálculo', () => {
    const pedagio: Extra = { ...outroExtra, catalogoId: 'deslocamento', descricao: 'Pedágio' };
    const calculado = aplicarDeslocamento(orcamento(), dados(), 3, HOJE).extras[0]!;
    const o = aplicarDeslocamento(orcamento([pedagio, calculado]), dados(), 4, HOJE);

    expect(o.extras).toHaveLength(2);
    expect(o.extras[0]).toEqual(pedagio);
    expect(o.extras[1]).toMatchObject({ id: calculado.id, quantidade: 4 });
  });

  it('sem dados do cálculo em nenhum, substitui só o primeiro do catálogo', () => {
    const primeiro = novoExtra('deslocamento', 'SP');
    const pedagio: Extra = { ...outroExtra, catalogoId: 'deslocamento', descricao: 'Pedágio' };
    const o = aplicarDeslocamento(orcamento([primeiro, pedagio]), dados(), 2, HOJE);

    expect(o.extras).toHaveLength(2);
    expect(o.extras[0]).toMatchObject({ id: primeiro.id, quantidade: 2 });
    expect(o.extras[1]).toEqual(pedagio);
  });

  it('faltando dado, deixa o preço pendente', () => {
    const o = aplicarDeslocamento(orcamento(), dados({ consumoKmPorL: 0 }), 3, HOJE);
    expect(o.extras[0]?.preco).toEqual({ centavos: null, origem: null });
    expect(calcular(o).total).toBeNull();
  });
});
