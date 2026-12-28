// Valores fictícios, conferidos à mão.
import { describe, expect, it } from 'vitest';
import { calcular } from './calculo';
import { avisosDoValor, efeitoDoValor } from './preco';
import type { Equipe, Orcamento, Percentuais } from './tipos';

const equipe: Equipe = {
  voce: 20_000,
  outros: [{ id: 'a', funcao: 'ajudante', quantidade: 1, diaria: 10_000 }],
  transporteDia: 1000,
  alimentacaoDia: 1500,
  despesasDia: 0,
  jornadaH: 8,
  rendimentoExtraPct: 80,
  diasInformados: 2.5,
};

/**
 * 2,5 dias: você R$ 500 + ajudante R$ 250 + 3 visitas × R$ 25 = CD R$ 825; F 4% = R$ 33;
 * reserva R$ 82,50; recomendado R$ 1.010,10; mínimo R$ 858,00.
 */
const orcamento = (percentuais: Partial<Percentuais> = {}): Orcamento => ({
  versao: 2,
  id: 'o',
  criadoEm: '2027-01-01',
  atualizadoEm: '2027-01-01',
  prestador: { nome: '', documento: '', contato: '' },
  cliente: { nome: '', contato: '', enderecoObra: '' },
  regiao: null,
  ambientes: [],
  servicos: [],
  insumos: [],
  funcoes: [],
  extras: [],
  percentuais: { despesasPct: 4, impostoPct: 0, lucroPct: 7.4, reservaPct: 10, ...percentuais },
  validadeDias: 10,
  condicoesPagamento: '',
  inicioPrevisto: '',
  terminoPrevisto: '',
  observacoes: '',
  horasFixas: [{ id: 'h', descricao: 'Trabalho', horasPintor: 20, horasAjudante: 0 }],
  equipe,
});

const em = (valor: number, o = orcamento()) => {
  const efeito = efeitoDoValor(o, calcular(o), valor);
  const avisos = avisosDoValor(efeito);
  return { efeito, niveis: avisos.map((a) => a.nivel), textos: avisos.map((a) => a.texto).join(' ') };
};

describe('o que um valor significa', () => {
  it('no recomendado: custos, reserva, lucro e a sua diária', () => {
    const { efeito, niveis, textos } = em(101_010);
    expect(efeito).toEqual({
      liquido: 101_010,
      sobra: 15_210,
      cobreCustos: true,
      remuneracaoDia: 20_000,
      prejuizo: 0,
      reserva: 8250,
      lucro: 6960,
      reducaoLucro: 0,
      margemPct: 6.89,
      diferencaDiaria: 0,
      desconto: 0,
    });
    expect(niveis).toEqual(['bom']);
    expect(textos).toContain('mantém sua remuneração desejada');
  });

  it('acima do recomendado, o que passa é lucro', () => {
    const { efeito, niveis } = em(120_000);
    expect(efeito).toMatchObject({ reserva: 8250, lucro: 25_950, desconto: -18_990 });
    expect(niveis).toEqual(['bom']);
  });

  it('desconto pequeno consome o lucro antes da reserva', () => {
    const { efeito, textos } = em(90_000);
    expect(efeito).toMatchObject({
      reserva: 4200,
      lucro: 0,
      reducaoLucro: 6960,
      desconto: 11_010,
    });
    expect(textos).toContain('Esse desconto reduzirá seu lucro em');
    expect(textos).toContain('69,60');
  });

  it('entre o custo e o mínimo, a sua diária diminui', () => {
    // faltam R$ 150 → (500 − 150) ÷ 2,5 = R$ 140 por dia
    const { efeito, niveis, textos } = em(70_800);
    expect(efeito).toMatchObject({
      sobra: -15_000,
      cobreCustos: true,
      remuneracaoDia: 14_000,
      diferencaDiaria: -6000,
      prejuizo: 0,
      lucro: 0,
    });
    expect(niveis).toEqual(['atencao', 'atencao', 'atencao']);
    expect(textos).toContain('140,00');
    expect(textos).toContain('menos do que deseja ganhar por dia');
  });

  it('abaixo do custo, há prejuízo', () => {
    const { efeito, niveis, textos } = em(30_000);
    expect(efeito).toMatchObject({ cobreCustos: false, remuneracaoDia: 0, prejuizo: 5800 });
    expect(niveis).toEqual(['ruim', 'ruim', 'ruim', 'ruim']);
    expect(textos).toContain('não cobre todos os custos');
    expect(textos).toContain('58,00');
  });

  it('valor zero não divide por zero', () => {
    expect(em(0).efeito).toMatchObject({ margemPct: 0, prejuizo: 35_800 });
  });

  it('no mínimo, com imposto, não sobra nem falta', () => {
    // 858 ÷ 0,95 = 903,16; 5% de 903,16 = 45,16
    const o = orcamento({ impostoPct: 5 });
    expect(calcular(o).minimo).toBe(90_316);
    expect(em(90_316, o).efeito).toMatchObject({ liquido: 85_800, sobra: 0, remuneracaoDia: 20_000 });
  });

  it('sem equipe não há diária nem aviso sobre ela', () => {
    const o: Orcamento = {
      ...orcamento(),
      equipe: undefined,
      horasFixas: undefined,
      extras: [
        {
          id: 'x',
          descricao: 'Fictício',
          quantidade: 1,
          preco: { centavos: 10_000, origem: { tipo: 'digitado', data: '2027-01-01' } },
        },
      ],
    };
    const { efeito, textos } = em(9000, o);
    expect(efeito).toMatchObject({
      remuneracaoDia: null,
      diferencaDiaria: null,
      cobreCustos: false,
      prejuizo: 1400, // R$ 100 + 4% de despesas − R$ 90
    });
    expect(textos).not.toContain('diária');
  });
});
