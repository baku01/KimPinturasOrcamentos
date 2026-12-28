import { describe, expect, it } from 'vitest';
import type { PerfilProfissional } from '../tipos';
import {
  ICONES,
  novasRespostas,
  perguntas,
  proxima,
  responder,
  respostaEmTexto,
} from './perguntas';
import { vaosPadrao } from './medidas';
import type { RespostasGuia } from './tipos';

// Valores fictícios.
const perfil: PerfilProfissional = {
  diaria: 20000,
  rendaMensal: null,
  diasMes: 20,
  transporteDia: 1000,
  alimentacaoDia: 2000,
  ajudantes: 0,
  diariaAjudante: null,
  jornadaH: 8,
  despesasMes: { ferramentas: 0, equipamentos: 0, outras: 0 },
  reservaPct: 10,
  lucroPct: 7.4,
  impostoPct: 0,
  rendimentoExtraPct: 80,
};
const contexto = { perfil, temRegiao: false };

type Passo = [string, unknown];

const conversar = (passos: Passo[], r: RespostasGuia = novasRespostas()): RespostasGuia =>
  passos.reduce((atual, [id, valor]) => responder(atual, id, valor), r);

const ids = (r: RespostasGuia): string[] => perguntas(r, contexto).map((p) => p.id);

const olho = (referencia: string) => ({ modo: 'olho', referencia });

const UM_QUARTO: Passo[] = [
  ['imovel', 'casa'],
  ['elementos', ['paredes-internas']],
  ['comodos', { quarto: 1 }],
  ['medir', 'olho'],
  ['tamanho:quarto-1', olho('quarto-m')],
];

describe('caminho mínimo', () => {
  const respostas: Record<string, unknown> = {
    imovel: 'casa',
    elementos: ['paredes-internas'],
    comodos: { quarto: 1 },
    medir: 'olho',
    'tamanho:quarto-1': olho('quarto-m'),
    'vaos:quarto-1': vaosPadrao('quarto'),
    estado: ['conservada'],
    teto: 'bom',
    acabamento: ['nenhum'],
    cor: 'parecida',
    moveis: 'vazio',
    proteger: 'sim',
    execucao: 'normal',
    materiais: 'profissional',
    regiao: null,
  };

  const percorrer = (mudancas: Record<string, unknown> = {}): string[] => {
    const valores = { ...respostas, ...mudancas };
    const feitas: string[] = [];
    let r = novasRespostas();
    for (let p = proxima(r, contexto); p !== null; p = proxima(r, contexto)) {
      expect(Object.keys(valores)).toContain(p.id);
      expect(feitas).not.toContain(p.id);
      feitas.push(p.id);
      r = responder(r, p.id, valores[p.id]);
    }
    return feitas;
  };

  it('repintura simples de um quarto: 14 perguntas depois do perfil', () => {
    const feitas = percorrer();
    expect(feitas).toHaveLength(14);
    expect(feitas.length).toBeLessThanOrEqual(16);
  });

  it('com o teto: 15', () => {
    expect(percorrer({ elementos: ['paredes-internas', 'tetos'] })).toHaveLength(15);
  });
});

describe('perguntas que aparecem conforme as respostas', () => {
  it.each<[string, Passo[], string[], string[]]>([
    [
      'azulejo só em cozinha e banheiro',
      [
        ['elementos', ['paredes-internas']],
        ['comodos', { quarto: 1, cozinha: 1 }],
        ['medir', 'medidas'],
      ],
      ['azulejo:cozinha-1', 'vaos:quarto-1', 'diferente'],
      ['azulejo:quarto-1', 'teto', 'andaime', 'piso'],
    ],
    [
      'área direta não pergunta vãos',
      [...UM_QUARTO, ['medir', 'direto']],
      ['tamanho:quarto-1'],
      ['vaos:quarto-1', 'diferente'],
    ],
    ['só tetos', [['elementos', ['tetos']]], ['comodos', 'estado'], ['teto']],
    [
      'paredes e tetos',
      [...UM_QUARTO, ['elementos', ['paredes-internas', 'tetos']]],
      ['teto'],
      [],
    ],
    [
      'condição com parte',
      [...UM_QUARTO, ['estado', ['descascando']]],
      ['parte'],
      ['horas-buracos', 'conserto-umidade'],
    ],
    [
      'buracos e umidade',
      [...UM_QUARTO, ['estado', ['buracos', 'umidade']]],
      ['horas-buracos', 'conserto-umidade'],
      [],
    ],
    [
      'fachada não pergunta cômodos nem móveis',
      [['elementos', ['fachada']]],
      ['area:fachada', 'estado:fachada', 'andaime'],
      ['comodos', 'estado', 'moveis', 'proteger'],
    ],
    ['piso sem cômodos', [['elementos', ['pisos']]], ['piso'], ['comodos']],
    ['peças', [['elementos', ['portas', 'grades']]], ['peca:portas', 'peca:grades'], ['peca:janelas']],
    [
      'móveis',
      [...UM_QUARTO, ['moveis', 'muitos']],
      ['horas-moveis'],
      [],
    ],
    ['cliente compra o material', [['materiais', 'cliente']], [], ['regiao']],
    ['eu compro', [['materiais', 'profissional']], ['regiao'], []],
    [
      'cômodo diferente ganha as suas perguntas',
      [
        ['elementos', ['paredes-internas']],
        ['comodos', { quarto: 2 }],
        ['diferente', ['quarto-2']],
      ],
      ['estado:quarto-2', 'cor:quarto-2'],
      ['estado:quarto-1'],
    ],
  ])('%s', (_, passos, presentes, ausentes) => {
    const lista = ids(conversar(passos));
    expect(lista).toEqual(expect.arrayContaining(presentes));
    for (const id of ausentes) expect(lista).not.toContain(id);
  });

  it('o perfil só é perguntado quando ainda não existe', () => {
    const r = novasRespostas();
    expect(proxima(r, { perfil: null, temRegiao: false })?.id).toBe('perfil-diaria');
    expect(proxima(r, contexto)?.id).toBe('imovel');
  });

  it('com a cidade já escolhida, não pergunta a região', () => {
    const r = conversar([['materiais', 'profissional']]);
    const lista = perguntas(r, { perfil, temRegiao: true }).map((p) => p.id);
    expect(lista).not.toContain('regiao');
  });

  it('todo ícone usado está na lista', () => {
    const r = conversar([
      ['elementos', ['paredes-internas', 'tetos', 'fachada', 'portas']],
      ['comodos', { cozinha: 1, banheiro: 1 }],
      ['medir', 'olho'],
      ['estado', ['descascando', 'umidade']],
    ]);
    const usados = perguntas(r, { perfil: null, temRegiao: false }).flatMap((p) =>
      p.opcoes.map((o) => o.icone),
    );
    expect(usados.filter((icone) => !(ICONES as readonly string[]).includes(icone))).toEqual([]);
  });
});

describe('responder apaga o que perdeu o sentido', () => {
  it('troca de elementos apaga cômodos e o que dependia deles', () => {
    const r = conversar([...UM_QUARTO, ['moveis', 'vazio'], ['elementos', ['fachada']]]);
    expect([r.comodos, r.jeitoDeMedir, r.paredes, r.moveis]).toEqual([[], null, null, null]);
    expect(r.respondidas).toEqual(['imovel', 'elementos']);
  });

  it('troca do jeito de medir pede o tamanho de novo', () => {
    const r = conversar([...UM_QUARTO, ['medir', 'medidas']]);
    expect(r.comodos[0]?.tamanho).toBeNull();
    expect(r.respondidas).not.toContain('tamanho:quarto-1');
  });

  it('condição nova pede a parte de novo e guarda a que já havia', () => {
    const r = conversar([
      ...UM_QUARTO,
      ['estado', ['descascando']],
      ['parte', { descascando: 25 }],
      ['estado', ['descascando', 'buracos']],
    ]);
    expect(r.respondidas).not.toContain('parte');
    expect(r.paredes?.condicoes).toEqual([
      { condicao: 'descascando', parte: 25 },
      { condicao: 'buracos', parte: 100 },
    ]);
  });

  it('sem a umidade, o conserto deixa de valer', () => {
    const antes: Passo[] = [...UM_QUARTO, ['estado', ['umidade']], ['conserto-umidade', 'sim']];
    expect(conversar(antes).consertoAntes).toBe(true);
    const r = conversar([...antes, ['estado', ['conservada']]]);
    expect(r.consertoAntes).toBe(false);
    expect(r.respondidas).not.toContain('conserto-umidade');
  });

  it('pergunta que não vale é ignorada', () => {
    const r = novasRespostas();
    expect(responder(r, 'azulejo:quarto-1', 2)).toBe(r);
  });
});

describe('resposta em texto', () => {
  const r = conversar([
    ...UM_QUARTO,
    ['estado', ['descascando']],
    ['parte', { descascando: 25 }],
    ['moveis', 'muitos'],
    ['horas-moveis', 1.5],
  ]);

  it.each([
    ['elementos', 'Paredes de dentro'],
    ['tamanho:quarto-1', 'Quarto médio'],
    ['estado', 'Descascando'],
    ['parte', 'Descascando: Um quarto'],
    ['horas-moveis', '1,5 h'],
  ])('%s', (id, texto) => {
    const p = perguntas(r, contexto).find((x) => x.id === id);
    expect(p && respostaEmTexto(r, p)).toBe(texto);
  });
});
