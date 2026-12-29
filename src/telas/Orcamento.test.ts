import { afterEach, describe, expect, it, vi } from 'vitest';
import { adotarEndereco } from './Orcamento';

afterEach(() => vi.unstubAllGlobals());

function noEndereco(hash: string) {
  const replaceState = vi.fn();
  vi.stubGlobal('window', { location: { hash }, history: { replaceState } });
  return replaceState;
}

describe('endereço do rascunho', () => {
  it('passa a ser o do orçamento enquanto a edição está na tela', () => {
    for (const hash of ['#/orcamento/novo', '#/orcamento/abc']) {
      const replaceState = noEndereco(hash);
      adotarEndereco('abc');
      expect(replaceState).toHaveBeenCalledWith(null, '', '#/orcamento/abc');
    }
  });

  it('não desfaz a saída quando o hashchange ainda não chegou', () => {
    for (const hash of ['#/orcamentos', '#/config', '#/config/abc', '#/', '#/nova', '']) {
      const replaceState = noEndereco(hash);
      adotarEndereco('abc');
      expect(replaceState).not.toHaveBeenCalled();
    }
  });
});
