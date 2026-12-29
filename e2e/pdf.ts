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

interface OpcoesDeTexto {
  preservarEspacos?: boolean;
}

/** Por padrão, remove espaços. O modo literal mantém os glifos de espaço do PDF. */
export function paginasDoPdf(pdf: Buffer, { preservarEspacos = false }: OpcoesDeTexto = {}): string[] {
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
    const dicionario = corpo.slice(0, inicio.index);
    // O corte é pelo /Length: os dados são binários e podem terminar em 0x0d ou 0x0a.
    const tamanho = /\/Length (\d+)\b(?! \d+ R)/.exec(dicionario)?.[1];
    if (tamanho === undefined) throw new Error(`Objeto ${numero} do PDF: fluxo sem /Length direto.`);
    const comeco = inicio.index + inicio[0].length;
    const dados = corpo.slice(comeco, comeco + Number(tamanho));
    if (dados.length !== Number(tamanho)) {
      throw new Error(`Objeto ${numero} do PDF: fluxo menor que o /Length de ${tamanho} bytes.`);
    }
    return dicionario.includes('/FlateDecode')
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

  const paginas: string[] = [];
  for (const corpo of objetos.values()) {
    const conteudo = /\/Type \/Page\b/.test(corpo) && /\/Contents (\d+) 0 R/.exec(corpo)?.[1];
    if (!conteudo) continue;
    let texto = '';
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
    paginas.push(preservarEspacos ? texto : texto.replace(/\s/g, ''));
  }
  return paginas;
}

export const textoDoPdf = (pdf: Buffer, opcoes?: OpcoesDeTexto): string =>
  paginasDoPdf(pdf, opcoes).join('');
