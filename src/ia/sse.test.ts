import { describe, expect, it, vi } from 'vitest';
import { lerSSE } from './sse';

const bytes = (texto: string) => new TextEncoder().encode(texto);

/** Stream que entrega os pedaços, um por leitura, e fecha. */
const fluxo = (pedacos: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const pedaco of pedacos) c.enqueue(pedaco);
      c.close();
    },
  });

async function eventos(pedacos: Uint8Array[]): Promise<string[]> {
  const vistos: string[] = [];
  await lerSSE(fluxo(pedacos), (dados) => {
    vistos.push(dados);
    return undefined;
  });
  return vistos;
}

describe('lerSSE', () => {
  it.each(['\n', '\r\n', '\r'])('fim de linha %j, com o corte em qualquer byte', async (fim) => {
    const corpo = bytes(
      ['data: {"nome":"ação"}', '', 'data: várias', 'data:linhas', '', ''].join(fim),
    );
    const esperado = ['{"nome":"ação"}', 'várias\nlinhas'];
    for (let corte = 0; corte <= corpo.length; corte++) {
      expect(await eventos([corpo.slice(0, corte), corpo.slice(corte)])).toEqual(esperado);
    }
    expect(await eventos([...corpo].map((b) => Uint8Array.of(b)))).toEqual(esperado);
  });

  it('ignora comentários, campos desconhecidos e evento sem dados', async () => {
    const corpo = ': ping\n\nevent: x\nid: 1\nretry: 5\noutro: y\ndata: ok\n\nevent: vazio\n\n';
    expect(await eventos([bytes(corpo)])).toEqual(['ok']);
  });

  it('descarta o evento que a conexão deixou sem a linha em branco', async () => {
    expect(await eventos([bytes('data: um\n\ndata: dois\n')])).toEqual(['um']);
  });

  it('para no primeiro achado, fecha o stream e solta o leitor', async () => {
    const fechar = vi.fn();
    const corpo = new ReadableStream<Uint8Array>({
      start: (c) => c.enqueue(bytes('data: 1\n\ndata: 2\n\n')), // não fecha sozinho
      cancel: fechar,
    });
    await expect(lerSSE(corpo, (dados) => dados)).resolves.toBe('1');
    expect(fechar).toHaveBeenCalled();
    expect(corpo.locked).toBe(false);
  });

  it('solta o leitor quando o stream ou quem trata falha', async () => {
    const quebrado = new ReadableStream<Uint8Array>({
      start: (c) => c.error(new TypeError('caiu')),
    });
    await expect(lerSSE(quebrado, (dados) => dados)).rejects.toThrow('caiu');
    expect(quebrado.locked).toBe(false);

    const corpo = fluxo([bytes('data: 1\n\n')]);
    const tratar = (): never => {
      throw new Error('recusado');
    };
    await expect(lerSSE(corpo, tratar)).rejects.toThrow('recusado');
    expect(corpo.locked).toBe(false);
  });
});
