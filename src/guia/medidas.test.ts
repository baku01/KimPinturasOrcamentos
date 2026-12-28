import { describe, expect, it } from 'vitest';
import {
  AZULEJO_ATE_O_TETO,
  ambienteDoComodo,
  areaDaPeca,
  areaExterna,
  rolosDeFita,
  tudoAzulejado,
  vaosPadrao,
} from './medidas';
import type { Comodo, Peca } from './tipos';

// Banheiro com uma porta e uma janela.
const banheiro = (extra: Partial<Comodo> = {}): Comodo => ({
  id: 'banheiro-1',
  tipo: 'banheiro',
  nome: 'Banheiro',
  tamanho: { modo: 'medidas', comprimentoM: 2.4, larguraM: 1.4, alturaM: 2.6 },
  portas: { quantidade: 1, larguraM: 0.6, alturaM: 2.1 },
  janelas: { quantidade: 1, larguraM: 0.6, alturaM: 0.6 },
  azulejoAteM: null,
  ...extra,
});

describe('azulejo', () => {
  it.each<[number | null, number, number[]]>([
    [null, 2.6, [2.1, 0.6]],
    [1.5, 1.1, [0.6, 0.6]], // da porta só sobra o que está entre o azulejo e 2,10 m
    [2.1, 0.5, []],
  ])('até %s m', (azulejoAteM, peDireitoM, alturasDosVaos) => {
    const a = ambienteDoComodo(banheiro({ azulejoAteM }));
    expect(a?.medidas).toMatchObject({ tipo: 'comodo', peDireitoM });
    expect(a?.vaos.map((v) => v.alturaM)).toEqual(alturasDosVaos);
  });

  it('até o teto: o ambiente fica inteiro e não há parede para pintar', () => {
    const c = banheiro({ azulejoAteM: AZULEJO_ATE_O_TETO });
    expect(tudoAzulejado(c)).toBe(true);
    expect(ambienteDoComodo(c)?.medidas).toMatchObject({ peDireitoM: 2.6 });
  });
});

describe('jeitos de medir', () => {
  it('sem tamanho ainda não há ambiente', () => {
    expect(ambienteDoComodo(banheiro({ tamanho: null }))).toBeNull();
  });

  it('área direta não tem vãos nem incerteza', () => {
    const tamanho = { modo: 'direto', paredesM2: 20, tetoM2: null } as const;
    expect(ambienteDoComodo(banheiro({ tamanho }))).toEqual({
      id: 'banheiro-1',
      nome: 'Banheiro',
      medidas: { tipo: 'direto', paredesM2: 20, tetoM2: null },
      vaos: [],
    });
  });

  it.each<[string, Comodo['tamanho'], number]>([
    ['na referência', { modo: 'olho', referencia: 'banheiro-m' }, 2.4],
    [
      'ajustado',
      {
        modo: 'olho',
        referencia: 'banheiro-m',
        ajuste: { comprimentoM: 2, larguraM: 1.5, alturaM: 2.6 },
      },
      2,
    ],
  ])('no olho, %s, leva a incerteza', (_, tamanho, comprimentoM) => {
    const a = ambienteDoComodo(banheiro({ tamanho }));
    expect(a?.medidas).toMatchObject({ comprimentoM });
    expect(a?.incerteza).toEqual({ paredesPct: 25, tetoPct: 35 });
  });

  it('vãos já vêm com uma porta e uma janela', () => {
    const { portas, janelas } = vaosPadrao('banheiro');
    expect([portas.quantidade, portas.larguraM, janelas.quantidade]).toEqual([1, 0.6, 1]);
  });
});

describe('áreas', () => {
  it.each<[Peca['forma'], number]>([
    ['com-batente', 6],
    ['sem-batente', 4],
    ['veneziana', 10],
    ['vazada', 2],
    ['chapa', 5],
  ])('duas peças de 1 × 1 m, %s', (forma, area) => {
    const peca: Peca = {
      id: 'p',
      elemento: 'portas',
      quantidade: 2,
      larguraM: 1,
      alturaM: 1,
      material: 'madeira',
      forma,
      estado: 'boa',
      acabamento: 'esmalte',
    };
    expect(areaDaPeca(peca)).toBe(area);
  });

  it('área externa: a informada vence largura × altura', () => {
    const muro = {
      id: 'muro',
      elemento: 'muro' as const,
      nome: 'Muro',
      larguraM: 10,
      alturaM: 2,
      areaM2: null,
      diagnostico: null,
    };
    expect(areaExterna(muro)).toBe(20);
    expect(areaExterna({ ...muro, areaM2: 18 })).toBe(18);
  });

  it('fita: rodapé e contorno dos vãos, com 10% de sobra', () => {
    const a = ambienteDoComodo(banheiro());
    // 7,6 m de rodapé + 5,4 m da porta + 2,4 m da janela, em rolos de 50 m
    expect(a && rolosDeFita(a)).toBeCloseTo((15.4 * 1.1) / 50, 8);
  });
});
