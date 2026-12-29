import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  guardarChave,
  guardarTextoDaConversa,
  lerConfig,
  obter,
  salvar,
  salvarConfig,
} from '../../armazenamento';
import { novoOrcamento } from '../../padroes';
import { guardarConversa } from './atual';
import { TelaConversa } from './Conversa';

const armazenamento = () => {
  const itens = new Map<string, string>();
  return {
    getItem: (chave: string) => itens.get(chave) ?? null,
    setItem: (chave: string, valor: string) => itens.set(chave, valor),
    removeItem: (chave: string) => itens.delete(chave),
  };
};

function campo(endereco: string, id: string | null = null): string | undefined {
  const html = renderToStaticMarkup(createElement(TelaConversa, {
    endereco,
    id,
    nova: endereco === '#/nova',
    mostrarOrcamento: vi.fn(),
  }));
  return /<textarea[^>]*id="campo-conversa"[^>]*>([^]*?)<\/textarea>/.exec(html)?.[1];
}

beforeEach(() => {
  vi.stubGlobal('localStorage', armazenamento());
  vi.stubGlobal('sessionStorage', armazenamento());
  salvarConfig({ ...lerConfig(), provedor: 'openai' });
  guardarChave('openai', 'chave-ficticia', false);
});

afterEach(() => vi.unstubAllGlobals());

describe('texto não enviado na conversa', () => {
  it('reabre cada orçamento com seu texto sem misturar os campos', () => {
    for (const id of ['a', 'b']) {
      salvar({ ...novoOrcamento('2027-01-01'), id });
      guardarTextoDaConversa(id, `Texto de ${id}`);
    }
    expect(campo('#/conversa/a', 'a')).toBe('Texto de a');
    expect(campo('#/conversa/b', 'b')).toBe('Texto de b');
    expect(campo('#/conversa/a', 'a')).toBe('Texto de a');
  });

  it('retoma a conversa sem orçamento pelo endereço ou pela conversa atual', () => {
    guardarConversa('sem-registro');
    guardarTextoDaConversa('sem-registro', 'Um portão\nUma grade');

    expect(obter('sem-registro')).toBeNull();
    expect(campo('#/conversa/sem-registro', 'sem-registro')).toBe('Um portão\nUma grade');
    expect(campo('#/')).toBe('Um portão\nUma grade');
    expect(campo('#/nova')).toBe('');
    expect(campo('#/conversa/sem-registro', 'sem-registro')).toBe('Um portão\nUma grade');
  });
});
