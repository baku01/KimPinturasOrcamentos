import { afterEach, describe, expect, it } from 'vitest';
import { confirmar, limparDialogos, temDialogoAberto } from './Dialogo';

afterEach(() => {
  limparDialogos();
});

describe('fila de diálogos', () => {
  it('enfileira pedidos e cancela todos ao limpar', async () => {
    expect(temDialogoAberto()).toBe(false);
    const p1 = confirmar({ titulo: 'Excluir?', acao: 'Excluir', perigo: true });
    const p2 = confirmar({ titulo: 'Sair?', acao: 'Sair' });
    expect(temDialogoAberto()).toBe(true);
    limparDialogos();
    expect(temDialogoAberto()).toBe(false);
    expect(await p1).toBe(false);
    expect(await p2).toBe(false);
  });
});
