import { describe, expect, it } from 'vitest';
import { novasRespostas } from './perguntas';
import {
  corDoComodo,
  diagnosticoDoTeto,
  fatorDoRemendo,
  fracaoDaParte,
  servicosDaParede,
  type Onde,
} from './diagnostico';
import type { Comodo, Condicao, Cor, Diagnostico, Parte, Teto } from './tipos';

const diagnostico = (
  condicoes: (Condicao | [Condicao, Parte])[],
  extra: Partial<Diagnostico> = {},
): Diagnostico => ({
  condicoes: condicoes.map((c) =>
    typeof c === 'string' ? { condicao: c, parte: 100 } : { condicao: c[0], parte: c[1] },
  ),
  brilho: false,
  liso: false,
  cor: 'parecida',
  ...extra,
});

/** "serviço parte" de cada um, na ordem. */
const plano = (d: Diagnostico, onde: Onde = 'parede'): string[] =>
  servicosDaParede(d, onde).map((s) => `${s.catalogoId} ${String(s.parteArea)}`);

const PINTURA = 'pintura-parede-interna 1';

describe('cada condição', () => {
  it.each<[string, (Condicao | [Condicao, Parte])[], string[]]>([
    ['sem nada', [], [PINTURA]],
    ['conservada', ['conservada'], [PINTURA]],
    ['não sei', ['nao-sei'], [PINTURA]],
    ['nova', ['nova'], ['selador-interno 1', PINTURA]],
    ['poucos defeitos', [['pequenas', 25]], ['massa-corrida 0.25', PINTURA]],
    ['muitos defeitos', ['muitas'], ['massa-corrida 1', PINTURA]],
    [
      'descascando',
      [['descascando', 25]],
      ['raspagem 0.25', 'fundo-preparador 0.25', 'massa-corrida 0.25', PINTURA],
    ],
    ['buracos', [['buracos', 50]], ['massa-corrida 0.5', PINTURA]],
    ['manchas', [['manchas', 50]], ['limpeza-parede 0.5', PINTURA]],
    ['mofo', [['mofo', 'pontos']], ['tratamento-mofo 0.05', 'fundo-preparador 0.05', PINTURA]],
    ['umidade', ['umidade'], []],
    ['pó', [['po', 75]], ['raspagem 0.75', 'fundo-preparador 0.75', PINTURA]],
    ['textura', ['textura'], [PINTURA]],
  ])('%s', (_, condicoes, esperado) => {
    expect(plano(diagnostico(condicoes))).toEqual(esperado);
  });
});

describe('combinações', () => {
  it.each<[string, Diagnostico, string[]]>([
    [
      'descascando 25% e buracos: cada serviço uma vez, com a maior parte',
      diagnostico([
        ['descascando', 25],
        ['buracos', 50],
      ]),
      ['raspagem 0.25', 'fundo-preparador 0.25', 'massa-corrida 0.5', PINTURA],
    ],
    ['mofo com umidade: nada antes do conserto', diagnostico(['mofo', 'umidade']), []],
    [
      'nova e lisa',
      diagnostico(['nova'], { liso: true }),
      ['selador-interno 1', 'massa-corrida 1', PINTURA],
    ],
    [
      'nova com pó numa parte: selador só no resto',
      diagnostico(['nova', ['po', 25]]),
      ['raspagem 0.25', 'fundo-preparador 0.25', 'selador-interno 0.75', PINTURA],
    ],
    ['com brilho', diagnostico([], { brilho: true }), ['lixamento-parede 1', PINTURA]],
    [
      'com brilho e massa na parede toda, que já é lixada',
      diagnostico([], { brilho: true, liso: true }),
      ['massa-corrida 1', PINTURA],
    ],
    [
      'com brilho e massa numa parte: lixa só o resto',
      diagnostico([['pequenas', 25]], { brilho: true }),
      ['massa-corrida 0.25', 'lixamento-parede 0.75', PINTURA],
    ],
  ])('%s', (_, d, esperado) => {
    expect(plano(d)).toEqual(esperado);
  });

  it.each<[Onde, string[]]>([
    ['teto', ['selador-teto 1', 'massa-corrida-teto 1', 'pintura-teto 1']],
    ['externa', ['selador-externo 1', 'massa-acrilica 1', 'pintura-parede-externa 1']],
  ])('%s usa os serviços do lugar', (onde, esperado) => {
    expect(plano(diagnostico(['nova', 'muitas']), onde)).toEqual(esperado);
  });
});

describe('teto', () => {
  const paredes = diagnostico([['buracos', 50]], { cor: 'viva' });

  it.each<[Teto | null, Parte | undefined, string[]]>([
    [null, undefined, ['pintura-teto 1']],
    ['bom', undefined, ['pintura-teto 1']],
    ['igual', undefined, ['massa-corrida-teto 0.5', 'pintura-teto 1']],
    ['mofo', 25, ['tratamento-mofo 0.25', 'fundo-preparador-teto 0.25', 'pintura-teto 1']],
    [
      'descascando',
      undefined,
      ['raspagem 1', 'fundo-preparador-teto 1', 'massa-corrida-teto 1', 'pintura-teto 1'],
    ],
    ['umidade', undefined, []],
  ])('%s, parte %s', (teto, parte, esperado) => {
    const d = diagnosticoDoTeto(teto, parte, paredes);
    expect(plano(d, 'teto')).toEqual(esperado);
    // A cor das paredes não muda as demãos do teto.
    expect(d.cor).toBe('parecida');
  });
});

describe('remendo e demãos', () => {
  it.each<[Parte, number]>([
    ['pontos', 1.5],
    [25, 1.5],
    [50, 1.5],
    [75, 4 / 3],
    [100, 1],
  ])('parte %s', (parte, fator) => {
    expect(fatorDoRemendo(fracaoDaParte(parte))).toBeCloseTo(fator, 10);
  });

  it('o fator vale para a correção, não para a pintura nem o lixamento', () => {
    const d = diagnostico([['descascando', 25]], { brilho: true });
    expect(servicosDaParede(d, 'parede').map((s) => s.fatorHoras)).toEqual([1.5, 1.5, 1.5, 1, 1]);
  });

  it.each<[Cor, number | undefined]>([
    ['parecida', undefined],
    ['clara-escura', undefined],
    ['escura-clara', 3],
    ['viva', 3],
  ])('cor %s', (cor, demaos) => {
    expect(servicosDaParede(diagnostico([], { cor }), 'parede')[0]?.demaos).toBe(demaos);
  });
});

describe('cor do cômodo', () => {
  const vaos = { quantidade: 1, larguraM: 1, alturaM: 1 };
  const comodo = (extra: Partial<Comodo>): Comodo => ({
    id: 'quarto-1',
    tipo: 'quarto',
    nome: 'Quarto',
    tamanho: null,
    portas: vaos,
    janelas: vaos,
    azulejoAteM: null,
    ...extra,
  });
  const r = { ...novasRespostas(), paredes: diagnostico([], { corNova: 'Areia' }) };

  it.each<[string, Partial<Comodo>, string | undefined]>([
    ['segue a geral', {}, 'Areia'],
    ['diferente, com a sua', { diagnostico: diagnostico([], { corNova: 'Pêssego' }) }, 'Pêssego'],
    ['diferente, sem cor', { diagnostico: diagnostico([]) }, undefined],
    ['a própria passa na frente', { corNova: 'Terracota' }, 'Terracota'],
    ['definir depois só nele', { corNova: '' }, ''],
  ])('%s', (_, extra, cor) => {
    expect(corDoComodo(r, comodo(extra))).toBe(cor);
  });
});
