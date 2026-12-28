// Serve `dist/` como o GitHub Pages: sob um subcaminho e sem devolver index.html para
// caminho desconhecido. Próprio porque os testes de PWA precisam desligá-lo e publicar
// uma "versão nova". O Node 24 executa este arquivo direto, sem compilar.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';

export const SUBCAMINHO = '/subcaminho/';

const DIST = resolve(import.meta.dirname, '..', 'dist');

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export interface Servidor {
  url: string;
  /** Muda a versão escrita no sw.js, como faria uma publicação nova. */
  publicarVersao(versao: string): void;
  fechar(): Promise<void>;
}

export async function iniciarServidor(porta = 0): Promise<Servidor> {
  let versaoNova: string | null = null;

  const servidor = createServer((pedido, resposta) => {
    void (async () => {
      const caminho = new URL(pedido.url ?? '/', 'http://local').pathname;
      const relativo = caminho.startsWith(SUBCAMINHO)
        ? decodeURIComponent(caminho.slice(SUBCAMINHO.length)) || 'index.html'
        : null;
      const arquivo = relativo === null ? null : join(DIST, relativo);
      if (arquivo === null || !arquivo.startsWith(DIST + sep)) {
        resposta.writeHead(404).end();
        return;
      }
      try {
        let corpo: Buffer | string = await readFile(arquivo);
        if (versaoNova !== null && relativo === 'sw.js') {
          corpo = corpo.toString('utf8').replace(/"versao":"[^"]*"/, `"versao":"${versaoNova}"`);
        }
        resposta.writeHead(200, {
          'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream',
          'cache-control': 'max-age=600',
        });
        resposta.end(corpo);
      } catch {
        resposta.writeHead(404).end();
      }
    })();
  });

  await new Promise<void>((pronto) => servidor.listen(porta, '127.0.0.1', pronto));
  const { port } = servidor.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${String(port)}${SUBCAMINHO}`,
    publicarVersao(versao) {
      versaoNova = versao;
    },
    fechar() {
      return new Promise<void>((pronto) => {
        servidor.close(() => pronto());
        servidor.closeAllConnections();
      });
    },
  };
}

if (process.argv[1] === import.meta.filename) void iniciarServidor(4173);
