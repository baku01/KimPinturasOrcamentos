import { afterEach, describe, expect, it, vi } from 'vitest';
import { adotarEnderecoDaConversa } from './conversa/atual';
import { enderecoDaConversa, enderecoDeEdicao, observarRota, paginaDe } from './rotas';

afterEach(() => vi.unstubAllGlobals());

const BASE = 'https://example.test/app/';

function navegador(inicial: number, ...enderecos: string[]) {
  const entradas = enderecos.map((hash) => new URL(hash, BASE));
  let posicao = inicial;
  let ouvinte: ((evento: { oldURL: string }) => void) | undefined;
  const replaceState = vi.fn((_estado: unknown, _titulo: string, url: string) => {
    entradas[posicao] = new URL(url, entradas[posicao]);
  });
  vi.stubGlobal('window', {
    location: { get hash() { return entradas[posicao].hash; } },
    history: { replaceState },
    addEventListener: (_: string, evento: typeof ouvinte) => { ouvinte = evento; },
    removeEventListener: () => { ouvinte = undefined; },
  });
  const navegar = (deslocamento: number) => {
    const antes = entradas[posicao];
    posicao += deslocamento;
    if (antes.hash !== entradas[posicao].hash) ouvinte?.({ oldURL: antes.href });
  };
  return { navegar, replaceState };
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

  it('abre a conversa da entrada visitada ao voltar e avançar', () => {
    const { navegar, replaceState } = navegador(1, '#/conversa/a', '#/conversa/b');
    const abrir = vi.fn();
    const recusar = vi.fn();
    const parar = observarRota(() => true, abrir, recusar);

    navegar(-1);
    navegar(1);

    expect(abrir.mock.calls).toEqual([['#/conversa/a'], ['#/conversa/b']]);
    expect(replaceState).not.toHaveBeenCalled();
    expect(recusar).not.toHaveBeenCalled();
    parar();
  });

  it.each([
    ['Voltar', 2, -1, '#/conversa/c'],
    ['Avançar', 0, 1, '#/conversa/a'],
    ['salto de duas entradas', 2, -2, '#/conversa/c'],
  ] as const)('mantém a tela e o endereço ao recusar %s', (_, inicial, deslocamento, atual) => {
    const { navegar, replaceState } = navegador(inicial, '#/conversa/a', '#/conversa/b', '#/conversa/c');
    const abrir = vi.fn();
    const podeSair = vi.fn(() => false);
    const aoRecusar = vi.fn(() => window.location.hash);
    const parar = observarRota(podeSair, abrir, aoRecusar);

    navegar(deslocamento);

    expect(podeSair).toHaveBeenCalledTimes(1);
    expect(abrir).not.toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledExactlyOnceWith(null, '', `${BASE}${atual}`);
    expect(window.location.hash).toBe(atual);
    expect(aoRecusar).toHaveBeenCalledTimes(1);
    expect(aoRecusar).toHaveReturnedWith(atual);
    parar();
  });

  it('restaura o endereço adotado depois da primeira resposta se a saída for recusada', () => {
    const { navegar, replaceState } = navegador(1, '#/conversa/a', '#/nova');
    const abrir = vi.fn();
    const parar = observarRota(() => false, abrir, vi.fn());

    adotarEnderecoDaConversa('#/nova', 'b');
    expect(window.location.hash).toBe('#/conversa/b');
    expect(abrir).not.toHaveBeenCalled();

    navegar(-1);

    expect(abrir).not.toHaveBeenCalled();
    expect(replaceState).toHaveBeenLastCalledWith(null, '', `${BASE}#/conversa/b`);
    expect(window.location.hash).toBe('#/conversa/b');
    parar();
  });

  it('aguarda confirmação assíncrona antes de abrir ou recusar a rota', async () => {
    const { navegar, replaceState } = navegador(0, '#/conversa/a', '#/config', '#/orcamentos');
    const abrir = vi.fn();
    const recusar = vi.fn();
    let resolver!: (aceitou: boolean) => void;
    const parar = observarRota(
      () => new Promise<boolean>((r) => { resolver = r; }),
      abrir,
      recusar,
    );

    navegar(1);
    expect(abrir).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/conversa/a');

    // Segunda navegação durante o diálogo atualiza o destino pendente sem abrir outro pedido.
    navegar(1);
    expect(window.location.hash).toBe('#/conversa/a');

    resolver(true);
    await Promise.resolve();
    expect(abrir).toHaveBeenCalledExactlyOnceWith('#/orcamentos');
    expect(recusar).not.toHaveBeenCalled();
    expect(replaceState).toHaveBeenLastCalledWith(null, '', '#/orcamentos');

    const { navegar: nav2 } = navegador(0, '#/conversa/a', '#/config');
    let resolver2!: (aceitou: boolean) => void;
    const abrir2 = vi.fn();
    const recusar2 = vi.fn();
    const parar2 = observarRota(
      () => new Promise<boolean>((r) => { resolver2 = r; }),
      abrir2,
      recusar2,
    );
    nav2(1);
    resolver2(false);
    await Promise.resolve();
    expect(abrir2).not.toHaveBeenCalled();
    expect(recusar2).toHaveBeenCalledTimes(1);
    parar();
    parar2();
  });
});
