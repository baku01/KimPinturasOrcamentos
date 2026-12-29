import { afterEach, describe, expect, it, vi } from 'vitest';
import { novoOrcamento } from '../../padroes';
import { adotarEnderecoDaConversa, guardarConversa, lerConversa, obterConversa } from './atual';

function armazenamento() {
  const dados = new Map<string, string>();
  return {
    getItem: (chave: string) => dados.get(chave) ?? null,
    setItem: (chave: string, valor: string) => dados.set(chave, valor),
    removeItem: (chave: string) => dados.delete(chave),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('conversa atual por aba', () => {
  it.each(['orcamento-a', null])('recarrega a escolha %s da aba A após mudança na aba B', (id) => {
    const abaA = armazenamento();
    const abaB = armazenamento();
    vi.stubGlobal('localStorage', armazenamento());
    vi.stubGlobal('sessionStorage', abaA);
    guardarConversa(id);

    vi.stubGlobal('sessionStorage', abaB);
    guardarConversa('orcamento-b');

    vi.stubGlobal('sessionStorage', abaA);
    expect(lerConversa()).toBe(id);

    vi.stubGlobal('sessionStorage', armazenamento());
    expect(lerConversa()).toBe('orcamento-b');
  });

  it.each(['orcamento-anterior', null])('fixa a reserva inicial %s na primeira leitura da aba', (id) => {
    vi.stubGlobal('localStorage', armazenamento());
    vi.stubGlobal('sessionStorage', armazenamento());
    guardarConversa(id);

    const abaA = armazenamento();
    vi.stubGlobal('sessionStorage', abaA);
    expect(lerConversa()).toBe(id);

    vi.stubGlobal('sessionStorage', armazenamento());
    guardarConversa('orcamento-b');
    vi.stubGlobal('sessionStorage', abaA);
    expect(lerConversa()).toBe(id);
  });

  it('usa a reserva quando o navegador bloqueia o armazenamento de sessão', () => {
    vi.stubGlobal('localStorage', armazenamento());
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('Sessão bloqueada');
      },
      setItem: () => {
        throw new Error('Sessão bloqueada');
      },
    });
    guardarConversa('orcamento-a');
    expect(lerConversa()).toBe('orcamento-a');
    guardarConversa(null);
    expect(lerConversa()).toBeNull();
  });
});

describe('endereço da conversa', () => {
  it('prioriza o id explícito e seu rascunho, e deixa a seleção anterior se o id não existe', () => {
    const local = armazenamento();
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', armazenamento());
    const o = novoOrcamento('2026-12-29');
    const atual = { ...o, id: 'atual' };
    const outra = { ...o, id: 'outra' };
    const rascunho = { ...outra, cliente: { ...outra.cliente, nome: 'Cliente no rascunho' } };
    local.setItem('orc:v1:orcamento:atual', JSON.stringify(atual));
    local.setItem('orc:v1:orcamento:outra', JSON.stringify(outra));
    local.setItem('orc:v1:rascunho:outra', JSON.stringify(rascunho));
    guardarConversa('atual');

    expect(obterConversa(false, null)?.id).toBe('atual');
    expect(obterConversa(true, null)).toBeNull();
    expect(obterConversa(false, 'outra')?.cliente.nome).toBe('Cliente no rascunho');
    expect(obterConversa(false, 'excluida')).toBeNull();
    expect(lerConversa()).toBe('atual');
    local.removeItem('orc:v1:rascunho:outra');
    expect(obterConversa(false, 'outra')?.id).toBe('outra');
  });

  it.each(['', '#/', '#/nova'])('adota a conversa em %j com replaceState e preserva a posição', (hash) => {
    const replaceState = vi.fn();
    const state = { posicaoOrcamento: 3 };
    vi.stubGlobal('window', { location: { hash }, history: { state, replaceState } });
    adotarEnderecoDaConversa(hash, 'sala / café');
    expect(replaceState).toHaveBeenCalledExactlyOnceWith(state, '', '#/conversa/sala%20%2F%20caf%C3%A9');
  });

  it('não troca um endereço canônico nem desfaz uma navegação por chegar', () => {
    const replaceState = vi.fn();
    vi.stubGlobal('window', { location: { hash: '#/conversa/b' }, history: { replaceState } });
    adotarEnderecoDaConversa('#/nova', 'a');
    adotarEnderecoDaConversa('#/conversa/b', 'b');
    expect(replaceState).not.toHaveBeenCalled();
  });
});
