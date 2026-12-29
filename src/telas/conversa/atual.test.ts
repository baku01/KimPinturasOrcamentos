import { afterEach, describe, expect, it, vi } from 'vitest';
import { guardarConversa, lerConversa } from './atual';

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
