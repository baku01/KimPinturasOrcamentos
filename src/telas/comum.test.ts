import { describe, expect, it } from 'vitest';
import {
  dataBr,
  dataDe,
  descreverOrigem,
  hojeIso,
  lerNumero,
  linkSeguro,
  paraCampo,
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

describe('texto colado', () => {
  it('ignora R$ e a unidade', () => {
    expect(lerNumero('R$ 1.500,00')).toBe(1500);
    expect(lerNumero('R$\u00a031,90')).toBe(31.9);
    expect(lerNumero('7,4%')).toBe(7.4);
    expect(lerNumero('12 m')).toBe(12);
    expect(lerNumero('20 m²')).toBe(20);
    expect(lerNumero('20 m2')).toBe(20);
  });

  it('não confunde outra unidade nem aceita só o símbolo', () => {
    for (const texto of ['12 cm', '12 mm', 'R$', 'm', '%']) {
      expect(lerNumero(texto), texto).toBeNull();
    }
  });
});

describe('ponto de milhar', () => {
  it('lê grupos de três dígitos como milhar', () => {
    expect(lerNumero('1.500')).toBe(1500);
    expect(lerNumero('12.000')).toBe(12000);
    expect(lerNumero('1.234.567')).toBe(1234567);
    expect(lerNumero('1.500,5')).toBe(1500.5);
  });

  it('mantém o ponto decimal nos outros casos', () => {
    expect(lerNumero('2.5')).toBe(2.5);
    expect(lerNumero('2.50')).toBe(2.5);
    expect(lerNumero('0.500')).toBe(0.5);
  });

  it('recusa o que é ambíguo ou inválido', () => {
    for (const texto of ['1.5000', '1234.567', '01.500', '1.23.456', '1,234.56', '1.5,0']) {
      expect(lerNumero(texto), texto).toBeNull();
    }
  });

  it('reescreve no formato brasileiro sem mudar o valor', () => {
    expect(paraCampo(1500, 2, true)).toBe('1.500');
    expect(paraCampo(31.9, 2, true)).toBe('31,90');
    expect(paraCampo(2.5, 4)).toBe('2,5');
    for (const valor of [1500, 12000.25, 0.5]) {
      expect(lerNumero(paraCampo(valor, 4))).toBe(valor);
    }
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
    expect(dataDe('2000-01-05')).toBe('05/01/2000');
    expect(dataDe(new Date(2000, 0, 5, 23, 30).toISOString())).toBe('05/01/2000');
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
