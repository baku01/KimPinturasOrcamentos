// Texto de um PDF gerado pelo pdfmake, sem dependência nova. Entende só o que o PDFKit
// escreve: fluxos com FlateDecode, fontes com ToUnicode e texto em `[<hex>] TJ`.
import { inflateSync } from 'node:zlib';

/** Tabela ToUnicode: número do glifo -> caracteres. */
function lerMapa(cmap: string): Map<number, string> {
  const mapa = new Map<number, string>();
  const utf16 = (hex: string) =>
    String.fromCharCode(...(hex.match(/[0-9a-f]{4}/gi) ?? []).map((h) => Number.parseInt(h, 16)));
  const faixas = /<([0-9a-f]+)>\s*<[0-9a-f]+>\s*\[([^\]]*)\]/gi;
  for (const [, inicio = '', lista = ''] of cmap.matchAll(faixas)) {
    [...lista.matchAll(/<([^>]*)>/g)].forEach(([, hex = ''], i) => {
      mapa.set(Number.parseInt(inicio, 16) + i, utf16(hex));
    });
  }
  return mapa;
}

/** Texto das páginas sem nenhum espaço, para comparar sem depender de como foi quebrado. */
export function textoDoPdf(pdf: Buffer): string {
  const objetos = new Map<string, string>();
  for (const [, numero = '', corpo = ''] of pdf
    .toString('latin1')
    .matchAll(/(\d+) 0 obj\b([\s\S]*?)\bendobj\b/g)) {
    objetos.set(numero, corpo);
  }

  const fluxo = (numero: string): string => {
    const corpo = objetos.get(numero) ?? '';
    const inicio = /stream\r?\n/.exec(corpo);
    if (!inicio) return '';
    const dados = corpo
      .slice(inicio.index + inicio[0].length, corpo.lastIndexOf('endstream'))
      .replace(/\r?\n$/, '');
    return corpo.slice(0, inicio.index).includes('/FlateDecode')
      ? inflateSync(Buffer.from(dados, 'latin1')).toString('latin1')
      : dados;
  };

  const fontes = new Map<string, Map<number, string>>();
  for (const corpo of objetos.values()) {
    for (const [, nome = '', numero = ''] of corpo.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
      const tabela = /\/ToUnicode (\d+) 0 R/.exec(objetos.get(numero) ?? '')?.[1];
      if (tabela) fontes.set(nome, lerMapa(fluxo(tabela)));
    }
  }

  let texto = '';
  for (const corpo of objetos.values()) {
    const conteudo = /\/Type \/Page\b/.test(corpo) && /\/Contents (\d+) 0 R/.exec(corpo)?.[1];
    if (!conteudo) continue;
    let fonte: Map<number, string> | undefined;
    for (const [, nome, trecho = ''] of fluxo(conteudo).matchAll(
      /\/(F\d+) [\d.]+ Tf|\[([^\]]*)\] TJ/g,
    )) {
      if (nome) {
        fonte = fontes.get(nome);
        continue;
      }
      for (const [, hex = ''] of trecho.matchAll(/<([0-9a-f]*)>/gi)) {
        for (const glifo of hex.match(/[0-9a-f]{4}/gi) ?? []) {
          texto += fonte?.get(Number.parseInt(glifo, 16)) ?? '';
        }
      }
    }
  }
  return texto.replace(/\s/g, '');
}
