import { afterEach, describe, expect, it, vi } from 'vitest';
import { enderecoDaConversa, enderecoDeEdicao, observarRota, paginaDe } from './rotas';

afterEach(() => vi.unstubAllGlobals());

function navegador() {
  type Entrada = { hash: string; state: unknown };
  const entradas: Entrada[] = [{ hash: '#/conversa/a', state: null }];
  let posicao = 0;
  let ouvinte: ((evento: { oldURL: string }) => void) | undefined;
  const irPara = (i: number, antes: string) => {
    posicao = i;
    ouvinte?.({ oldURL: antes });
  };
  const history = {
    get state() { return entradas[posicao].state; },
    get length() { return entradas.length; },
    replaceState: (state: unknown, _: string, hash = entradas[posicao].hash) => {
      entradas[posicao] = { state, hash };
    },
    go: vi.fn((delta: number) => irPara(posicao + delta, entradas[posicao].hash)),
  };
  vi.stubGlobal('window', {
    history,
    location: { get hash() { return entradas[posicao].hash; } },
    addEventListener: (_: string, evento: typeof ouvinte) => { ouvinte = evento; },
    removeEventListener: () => { ouvinte = undefined; },
  });
  const abrirLink = (hash: string) => {
    const antes = entradas[posicao].hash;
    entradas.splice(posicao + 1, entradas.length, { hash, state: null });
    irPara(posicao + 1, antes);
  };
  return { history, abrirLink };
}

describe('rotas dos orçamentos', () => {
  it('decodifica os ids de conversa e edição, inclusive um salvo com id reservado', () => {
    const id = 'cliente / café?#';
    expect(paginaDe(`#${enderecoDaConversa(id)}`)).toEqual({ pagina: 'conversa', parametro: id });
    expect(enderecoDeEdicao(id)).toBe('/orcamento/cliente%20%2F%20caf%C3%A9%3F%23');
    expect(paginaDe(`#${enderecoDeEdicao(id)}`)).toEqual({ pagina: 'edicao', parametro: id });
    expect(paginaDe('#/orcamento/novo').parametro).toBeNull();
    expect(paginaDe(`#${enderecoDeEdicao('novo')}`).parametro).toBe('novo');
  });

  it('restaura a conversa certa ao voltar e avançar mesmo após recusar a saída', () => {
    const { abrirLink, history } = navegador();
    const abrir = vi.fn();
    const podeSair = vi.fn(() => true);
    const parar = observarRota(podeSair, abrir);

    abrirLink('#/conversa/b');
    expect(abrir).toHaveBeenLastCalledWith('#/conversa/b');

    podeSair.mockReturnValueOnce(false);
    history.go(-1);
    expect(podeSair).toHaveBeenCalledTimes(2);
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#/conversa/b');

    history.go(-1);
    expect(abrir).toHaveBeenLastCalledWith('#/conversa/a');
    podeSair.mockReturnValueOnce(false);
    history.go(1);
    expect(window.location.hash).toBe('#/conversa/a');
    expect(abrir).toHaveBeenCalledTimes(2);
    history.go(1);
    expect(abrir).toHaveBeenLastCalledWith('#/conversa/b');
    parar();
  });
});
