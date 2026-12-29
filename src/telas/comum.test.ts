import { describe, expect, it, vi } from 'vitest';
import {
  dataBr,
  dataDe,
  descreverOrigem,
  formatarDigitacao,
  haOQuePerder,
  haPendenciaDeAtualizacao,
  hojeIso,
  lerNumero,
  linkSeguro,
  marcarPedidoIa,
  marcarPendenciaDeAtualizacao,
  marcarSemRascunho,
  paraCampo,
  podeSair,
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

// O cursor é o "|". Cada ajudante faz no texto o que o navegador faria antes do `onChange`.
function partes(comCursor: string): [string, number] {
  return [comCursor.replace('|', ''), comCursor.indexOf('|')];
}

function mudar(anterior: string, novo: string, cursor: number, paraFrente = false): string {
  const r = formatarDigitacao(anterior, novo, cursor, paraFrente);
  return `${r.texto.slice(0, r.cursor)}|${r.texto.slice(r.cursor)}`;
}

/** Põe `entrada` no cursor: uma tecla, ou um trecho colado. */
function inserir(campo: string, entrada: string): string {
  const [texto, c] = partes(campo);
  return mudar(texto, texto.slice(0, c) + entrada + texto.slice(c), c + entrada.length);
}

const teclar = (teclas: string, campo = '|') => [...teclas].reduce(inserir, campo);

/** Cola ou preenche por cima de tudo. */
const colar = (entrada: string, anterior = '') => mudar(anterior, entrada, entrada.length);

function apagar(campo: string): string {
  const [texto, c] = partes(campo);
  return mudar(texto, texto.slice(0, c - 1) + texto.slice(c), c - 1);
}

function apagarAdiante(campo: string): string {
  const [texto, c] = partes(campo);
  return mudar(texto, texto.slice(0, c) + texto.slice(c + 1), c, true);
}

/** O que aparece a cada tecla e, depois, a cada Backspace até esvaziar. */
function idaEVolta(teclas: string): [string[], string[]] {
  let campo = '|';
  const ida = [...teclas].map((tecla) => (campo = inserir(campo, tecla)).replace('|', ''));
  const volta: string[] = [];
  while (campo !== '|') volta.push((campo = apagar(campo)).replace('|', ''));
  return [ida, volta];
}

describe('formatarDigitacao', () => {
  it('põe o ponto do milhar enquanto se digita, na ordem natural', () => {
    expect(teclar('300')).toBe('300|');
    expect(teclar('1500')).toBe('1.500|');
    expect(teclar('15000')).toBe('15.000|');
    expect(teclar('1234567')).toBe('1.234.567|');
  });

  it('abre os centavos com vírgula e ignora a terceira casa', () => {
    expect(teclar('1500,5')).toBe('1.500,5|');
    expect(teclar('31,999')).toBe('31,99|');
    expect(inserir('1,|50', '7')).toBe('1,7|5');
  });

  it('deixa o ponto digitado enquanto ele puder ser de milhar, ida e volta', () => {
    expect(idaEVolta('1.500')).toEqual([
      ['1', '1.', '1.5', '1.50', '1.500'],
      ['150', '15', '1', ''],
    ]);
    expect(idaEVolta('31.96')).toEqual([
      ['3', '31', '31.', '31.9', '31.96'],
      ['31.9', '31.', '31', '3', ''],
    ]);
    expect(idaEVolta('2.5')).toEqual([
      ['2', '2.', '2.5'],
      ['2.', '2', ''],
    ]);
    expect(idaEVolta('12.345')).toEqual([
      ['1', '12', '12.', '12.3', '12.34', '12.345'],
      ['1.234', '123', '12', '1', ''],
    ]);
    // O segundo ponto já cai num texto com ponto do app: abre os centavos.
    expect(idaEVolta('1.234.567')).toEqual([
      ['1', '1.', '1.2', '1.23', '1.234', '1.234,', '1.234,5', '1.234,56', '1.234,56'],
      ['1.234,5', '1.234,', '1.234', '123', '12', '1', ''],
    ]);
    expect(idaEVolta('1500.50')).toEqual([
      ['1', '15', '150', '1.500', '1.500,', '1.500,5', '1.500,50'],
      ['1.500,5', '1.500,', '1.500', '150', '15', '1', ''],
    ]);
    expect(teclar('1.5000')).toBe('15.000|');
  });

  it('troca o ponto por vírgula quando ele não pode ser de milhar', () => {
    expect(inserir('1.500|', '.')).toBe('1.500,|');
    expect(teclar('0.')).toBe('0,|');
    expect(teclar('.5')).toBe(',5|');
    // Passou de três dígitos antes do ponto, ou ganhou zero na frente.
    expect(inserir('123|.5', '4')).toBe('1.234|,5');
    expect(inserir('|1.5', '0')).toBe('|1,5');
  });

  it('sabe pelo texto anterior que o ponto é do app', () => {
    expect(apagar('1.500|')).toBe('150|');
    // "50" colado sobre o "500" selecionado, e depois "25".
    expect(mudar('1.500', '1.50', 4)).toBe('150|');
    expect(mudar('1.500', '1.25', 4)).toBe('125|');
  });

  it('tira zeros à esquerda, mas não o de "0,5"', () => {
    expect(teclar('0300')).toBe('300|');
    expect(teclar('00')).toBe('0|');
    expect(teclar('0,5')).toBe('0,5|');
    expect(inserir('|300', '0')).toBe('|300');
    expect(colar('0300')).toBe('300|');
  });

  it('mantém o cursor no lugar ao editar e apagar no meio', () => {
    expect(inserir('1|.500', '2')).toBe('12|.500');
    expect(inserir('12|.500', '3')).toBe('123|.500');
    expect(apagar('12.3|45')).toBe('1.2|45');
    expect(inserir('1.5|00,25', '9')).toBe('15.9|00,25');
  });

  it('não prende quem apaga junto de um ponto do milhar', () => {
    expect(apagar('1.|500')).toBe('1|.500');
    expect(apagar('1|.500')).toBe('|500');
    expect(apagarAdiante('1|.500')).toBe('1.|500');
    expect(apagarAdiante('1.|500')).toBe('1|00');
  });

  it('guarda os zeros que sobram ao apagar, para trocar o primeiro dígito', () => {
    expect(apagar('1|.000')).toBe('|000');
    expect(inserir('|000', '2')).toBe('2|.000');
    expect(apagar('1|.000.000')).toBe('|000000');
  });

  it('formata o que é colado ou preenchido de uma vez', () => {
    // Uma regra só, com ou sem "R$": o que `lerNumero` lê, em centavos.
    expect(colar('31,999')).toBe('32|');
    expect(colar('R$ 31,999')).toBe('32|');
    expect(colar('31,999', '31,00')).toBe('32|');
    expect(colar('1.50')).toBe('1,50|');
    expect(colar('R$ 1.500,50')).toBe('1.500,50|');
    expect(colar('1500.50')).toBe('1.500,50|');
    expect(colar('1.500')).toBe('1.500|');
    expect(colar('1500', '38,83')).toBe('1.500|');
    expect(colar('1.000.000', '1.500')).toBe('1.000.000|');
    expect(inserir('12.500|', '34')).toBe('1.250.034|');
    expect(colar('', '1.500')).toBe('|');
  });

  it('não conserta o que não é número', () => {
    expect(teclar('4O,00')).toBe('4O,00|');
    expect(teclar('-5')).toBe('-5|');
    expect(colar('-5')).toBe('-5|');
    expect(teclar('1,5,')).toBe('1,5,|');
    expect(inserir('1.500|', 'x')).toBe('1.500x|');
    expect(apagar('1.500x|')).toBe('1.500|');
    // O ponto de um texto recusado pode ser decimal: não é do app.
    expect(mudar('$15.00', '15.00', 0)).toBe('|15.00');
  });

  it('não muda o valor: o formatado se lê como o que foi digitado', () => {
    const casos = ['0', '7', '300', '1500', '15000', '31,9', '0,05', '1234567,89', ',5'];
    for (const digitado of [...casos, '2.5', '31.96', '1.500', '12.345']) {
      const [texto] = partes(teclar(digitado));
      expect(lerNumero(texto), digitado).toBe(lerNumero(digitado));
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

describe('haOQuePerder', () => {
  it('é o mesmo critério da confirmação ao fechar ou recarregar', () => {
    const janela = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal('window', janela);
    for (const marcar of [marcarPedidoIa, marcarSemRascunho]) {
      marcar(true);
      expect(haOQuePerder()).toBe(true);
      expect(janela.addEventListener).toHaveBeenLastCalledWith('beforeunload', expect.anything());
      marcar(false);
      expect(haOQuePerder()).toBe(false);
      expect(janela.removeEventListener).toHaveBeenLastCalledWith('beforeunload', expect.anything());
    }
    vi.unstubAllGlobals();
  });

  it.each(['texto', 'chave', 'cotacao'] as const)('%s segura só a atualização automática', (tipo) => {
    const janela = { addEventListener: vi.fn(), removeEventListener: vi.fn(), confirm: vi.fn() };
    vi.stubGlobal('window', janela);
    try {
      marcarPendenciaDeAtualizacao(tipo, true);
      expect(haPendenciaDeAtualizacao()).toBe(true);
      expect(haOQuePerder()).toBe(false);
      expect(podeSair()).toBe(true);
      expect(janela.confirm).not.toHaveBeenCalled();
      expect(janela.addEventListener).not.toHaveBeenCalled();
    } finally {
      marcarPendenciaDeAtualizacao(tipo, false);
      vi.unstubAllGlobals();
    }
    expect(haPendenciaDeAtualizacao()).toBe(false);
  });
});
