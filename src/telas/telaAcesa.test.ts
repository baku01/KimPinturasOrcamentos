import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { manterTelaAcesa } from './telaAcesa';

class TravaFalsa extends EventTarget {
  solta = false;
  async release() {
    this.solta = true;
    this.dispatchEvent(new Event('release'));
  }
}

let travas: TravaFalsa[];
let documento: EventTarget & { visibilityState: string };
const pedir = vi.fn();

const esperar = () => new Promise((resolver) => setTimeout(resolver, 0));
const mudarPara = async (estado: string) => {
  documento.visibilityState = estado;
  documento.dispatchEvent(new Event('visibilitychange'));
  await esperar();
};

beforeEach(() => {
  travas = [];
  documento = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  pedir.mockReset().mockImplementation(async () => {
    const trava = new TravaFalsa();
    travas.push(trava);
    return trava;
  });
  vi.stubGlobal('document', documento);
  vi.stubGlobal('navigator', { wakeLock: { request: pedir } });
});

afterEach(async () => {
  manterTelaAcesa(false);
  await esperar();
  vi.unstubAllGlobals();
});

describe('tela acesa durante o pedido à IA', () => {
  it('prende uma vez, solta no fim e não reage mais à troca de aba', async () => {
    manterTelaAcesa(true);
    manterTelaAcesa(true);
    await esperar();
    expect(pedir).toHaveBeenCalledTimes(1);
    manterTelaAcesa(false);
    await esperar();
    expect(travas[0]?.solta).toBe(true);
    await mudarPara('visible');
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it('prende de novo na volta à aba, porque o navegador solta ao sair', async () => {
    manterTelaAcesa(true);
    await esperar();
    await travas[0]?.release();
    await mudarPara('hidden');
    expect(pedir).toHaveBeenCalledTimes(1);
    await mudarPara('visible');
    expect(pedir).toHaveBeenCalledTimes(2);
  });

  it('se o pedido acabar antes de a trava chegar, ela é solta', async () => {
    manterTelaAcesa(true);
    manterTelaAcesa(false);
    await esperar();
    expect(travas[0]?.solta).toBe(true);
  });

  it('recusa ou falta do recurso não quebra nada', async () => {
    pedir.mockRejectedValueOnce(new DOMException('bateria fraca', 'NotAllowedError'));
    manterTelaAcesa(true);
    await esperar();
    manterTelaAcesa(false);
    vi.stubGlobal('navigator', {});
    manterTelaAcesa(true);
    await esperar();
    expect(travas).toEqual([]);
  });
});
