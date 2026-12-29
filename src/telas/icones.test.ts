import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ICONES } from '../guia/perguntas';
import { Icone } from './icones';

const desenho = (nome: string) => renderToStaticMarkup(createElement(Icone, { nome }));

describe('desenhos das opções', () => {
  it('todo nome de ICONES tem desenho', () => {
    expect(ICONES.filter((nome) => !desenho(nome).startsWith('<svg'))).toEqual([]);
  });

  it('um desenho por ideia: nenhum se repete', () => {
    expect(new Set(ICONES.map(desenho)).size).toBe(ICONES.length);
  });
});
