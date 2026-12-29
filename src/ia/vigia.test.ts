import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITE_PARADO_MS, vigiar } from './vigia';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('vigia do pedido à IA', () => {
  it('cancelar interrompe na hora e o motivo não muda depois', () => {
    const controle = new AbortController();
    const vigia = vigiar(controle.signal);
    expect(vigia.motivo()).toBeNull();
    controle.abort();
    expect(vigia.sinal.aborted).toBe(true);
    vi.advanceTimersByTime(LIMITE_PARADO_MS);
    expect(vigia.motivo()).toMatchObject({ codigo: 'cancelado' });
    vigia.encerrar();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('celular suspenso: o prazo vencido na volta ganha 30 s para ler o que já chegou', () => {
    const vigia = vigiar(new AbortController().signal);
    // O relógio do aparelho anda 10 min com os temporizadores parados.
    vi.setSystemTime(Date.now() + 10 * 60 * 1000);
    vi.advanceTimersByTime(LIMITE_PARADO_MS);
    expect(vigia.sinal.aborted).toBe(false);
    vi.advanceTimersByTime(29_000);
    expect(vigia.sinal.aborted).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(vigia.motivo()).toMatchObject({ codigo: 'indisponivel' });
    vigia.encerrar();
  });

  it('encerrado, não interrompe mais nada', () => {
    const controle = new AbortController();
    const vigia = vigiar(controle.signal);
    vigia.encerrar();
    controle.abort();
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(vigia.sinal.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
