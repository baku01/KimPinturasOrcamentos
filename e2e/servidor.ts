// Serve `dist/` como o GitHub Pages: sob um subcaminho e sem devolver index.html para
// caminho desconhecido. Próprio porque os testes de PWA precisam desligá-lo e publicar
// uma "versão nova". O Node 24 executa este arquivo direto, sem compilar.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, extname, join, resolve, sep } from 'node:path';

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
  /** Publica a versão com outro nome para o módulo preguiçoso do PDF. Retorna os caminhos. */
  publicarComOutroPdf(versao: string): Promise<{ anterior: string; atual: string }>;
  fechar(): Promise<void>;
}

export async function iniciarServidor(porta = 0): Promise<Servidor> {
  let versaoNova: string | null = null;
  let pdfNovo: { anterior: string; atual: string } | null = null;

  const servidor = createServer((pedido, resposta) => {
    void (async () => {
      const caminho = new URL(pedido.url ?? '/', 'http://local').pathname;
      const relativo = caminho.startsWith(SUBCAMINHO)
        ? decodeURIComponent(caminho.slice(SUBCAMINHO.length)) || 'index.html'
        : null;
      const pdf = pdfNovo;
      if (pdf && relativo === pdf.anterior) {
        resposta.writeHead(404).end();
        return;
      }
      const fonte = pdf && relativo === pdf.atual ? pdf.anterior : relativo;
      const arquivo = fonte === null ? null : join(DIST, fonte);
      if (arquivo === null || !arquivo.startsWith(DIST + sep)) {
        resposta.writeHead(404).end();
        return;
      }
      try {
        let corpo: Buffer | string = await readFile(arquivo);
        if (versaoNova !== null && relativo === 'sw.js') {
          corpo = corpo.toString('utf8').replace(/"versao":"[^"]*"/, `"versao":"${versaoNova}"`);
        }
        if (pdf && extname(arquivo) === '.js') {
          // Reescreve a lista do precache e as referências aos módulos no build publicado.
          corpo = corpo.toString('utf8').replaceAll(basename(pdf.anterior), basename(pdf.atual));
        }
        resposta.writeHead(200, {
          'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream',
          // O PDF offline deve vir do CacheStorage, sem ajuda do cache HTTP.
          'cache-control': basename(arquivo).startsWith('pdfmake-') ? 'no-store' : 'max-age=600',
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
    async publicarComOutroPdf(versao) {
      const sw = await readFile(join(DIST, 'sw.js'), 'utf8');
      const anterior = sw.match(/"(assets\/pdfmake-[^"/]+\.js)"/)?.[1];
      if (!anterior) throw new Error('Módulo pdfmake ausente no precache do build');
      pdfNovo = { anterior, atual: anterior.replace(/\.js$/, '-publicado.js') };
      versaoNova = versao;
      return pdfNovo;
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
