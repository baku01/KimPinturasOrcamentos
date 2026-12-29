import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Cotacao } from '../../ia/cotacao';
import { novoOrcamento } from '../../padroes';

const cotar = vi.fn();
vi.mock('../../ia/cotacao', async (original) => ({
  ...(await original<object>()),
  cotarMateriais: cotar,
}));

const CHAVE_DA_IA = 'chave-ficticia';
const NA_ABA = 'orc:v1:pesquisa:';
const acesso = { provedor: 'openai' as const, modelo: 'modelo-teste' };
const o = {
  ...novoOrcamento('2026-01-01T00:00:00.000Z', { nome: '', documento: '', contato: '' }),
  regiao: { cidade: 'Cidade Fictícia', uf: 'SP', coords: null },
};
const cotacao = { materiais: [], semPreco: [], avisos: [], lojasNoMapa: 0 } as unknown as Cotacao;

let guardado: Map<string, string>;

/** O módulo lê a aba ao carregar, como numa página recém-aberta. */
const abrirPagina = async () => {
  vi.resetModules();
  return import('./pesquisas');
};

beforeEach(() => {
  cotar.mockReset();
  guardado = new Map();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('location', { origin: 'https://app.exemplo', pathname: '/', search: '' });
  vi.stubGlobal('sessionStorage', {
    get length() { return guardado.size; },
    key: (i: number) => [...guardado.keys()][i] ?? null,
    getItem: (chave: string) => guardado.get(chave) ?? null,
    setItem: (chave: string, valor: string) => void guardado.set(chave, valor),
    removeItem: (chave: string) => void guardado.delete(chave),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it('a cotação pronta fica na aba até ser usada, sem a chave da IA', async () => {
  cotar.mockResolvedValueOnce(cotacao);
  const { pesquisar, dispensarPesquisa } = await abrirPagina();
  await pesquisar(o, acesso, CHAVE_DA_IA);
  const texto = guardado.get(NA_ABA + o.id) ?? '';
  expect(JSON.parse(texto)).toMatchObject({ cidade: 'Cidade Fictícia', resultado: cotacao });
  expect(texto).not.toContain(CHAVE_DA_IA);

  const { lerGuardada } = await abrirPagina();
  expect(lerGuardada(o.id, texto)).toMatchObject({ controle: null, resultado: cotacao });
  expect(guardado.size).toBe(1);
  dispensarPesquisa(o.id);
  expect(guardado.size).toBe(0);
});

it('recarregar no meio avisa uma vez e não repete o pedido', async () => {
  cotar.mockReturnValueOnce(new Promise(() => undefined));
  const { pesquisar, lerGuardada } = await abrirPagina();
  void pesquisar(o, acesso, CHAVE_DA_IA);
  const texto = guardado.get(NA_ABA + o.id) ?? '';
  const interrompida = lerGuardada(o.id, texto);
  expect(interrompida?.controle).toBeNull();
  expect(interrompida?.erro).toContain('Toque em Cotar materiais');
  await abrirPagina();
  expect(guardado.size).toBe(0);
  expect(cotar).toHaveBeenCalledTimes(1);
});

it('excluir o orçamento para o pedido e nada volta', async () => {
  let sinal: AbortSignal | undefined;
  cotar.mockImplementationOnce((pedido: { sinal: AbortSignal }) => {
    sinal = pedido.sinal;
    return new Promise((_resolver, recusar) => {
      pedido.sinal.addEventListener('abort', () => recusar(new Error('cancelado')));
    });
  });
  const { pesquisar, encerrarPesquisa } = await abrirPagina();
  const fim = pesquisar(o, acesso, CHAVE_DA_IA);
  encerrarPesquisa(o.id);
  await fim;
  expect(sinal?.aborted).toBe(true);
  expect(guardado.size).toBe(0);
});

it('o que não se entende é ignorado', async () => {
  const { lerGuardada } = await abrirPagina();
  const base = { formato: 1, cidade: 'A', inicio: 1, premissas: '' };
  for (const texto of [
    '{', 'null', '[]', JSON.stringify({ ...base, formato: 0 }), JSON.stringify({ ...base, cidade: 1 }),
    JSON.stringify({ ...base, resultado: {} }), JSON.stringify({ ...base, resultado: null }),
  ]) {
    expect(lerGuardada('x', texto), texto).toBeNull();
  }
});
