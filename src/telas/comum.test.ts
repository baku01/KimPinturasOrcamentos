import { describe, expect, it } from 'vitest';
import {
  dataBr,
  descreverOrigem,
  hojeIso,
  lerNumero,
  linkSeguro,
  textoDoTotal,
} from './comum';

describe('lerNumero', () => {
  it('aceita vírgula, ponto e separador de milhar', () => {
    expect(lerNumero('3,5')).toBe(3.5);
    expect(lerNumero('3.5')).toBe(3.5);
    expect(lerNumero('1.234,56')).toBe(1234.56);
    expect(lerNumero('3,')).toBe(3);
    expect(lerNumero('0')).toBe(0);
  });

  it('recusa vazio, texto e negativo', () => {
    expect(lerNumero('')).toBeNull();
    expect(lerNumero('abc')).toBeNull();
    expect(lerNumero('-1')).toBeNull();
    expect(lerNumero('1,2,3')).toBeNull();
  });
});

describe('textoDoTotal', () => {
  it('nunca mostra zero quando ainda não há valor conhecido', () => {
    expect(textoDoTotal({ total: null, parcial: 0 })).toBe('Pendente');
    expect(textoDoTotal({ total: null, parcial: 150 })).toContain('1,50');
    expect(textoDoTotal({ total: 0, parcial: 0 })).toContain('0,00');
  });
});

describe('datas e origens', () => {
  it('formata a data', () => {
    expect(hojeIso(new Date(2000, 0, 5))).toBe('2000-01-05');
    expect(dataBr('2000-01-05')).toBe('05/01/2000');
  });

  it('avisa quando o preço da IA não tem fonte', () => {
    const origem = { tipo: 'ia', provedor: 'openai', url: null, data: '2000-01-05' } as const;
    expect(descreverOrigem(origem)).toContain('sem fonte verificada');
    expect(descreverOrigem(null)).toBe('Sem preço');
  });

  it('só aceita links http e https', () => {
    expect(linkSeguro('https://exemplo.example/x')).toBe('https://exemplo.example/x');
    expect(linkSeguro('javascript:alert(1)')).toBeNull();
    expect(linkSeguro('loja')).toBeNull();
  });
});
