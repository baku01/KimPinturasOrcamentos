// Tintas das amostras. O que se grava é o nome (`corNova`), que também sai no PDF.
import { corDoComodo } from '../../guia/diagnostico';
import type { RespostasGuia } from '../../guia/tipos';

const TINTAS: Record<string, string> = {
  'Branco neve': '#f5f4ee',
  Areia: '#d9c7a3',
  'Amarelo palha': '#ecd98c',
  Pêssego: '#efbea2',
  Terracota: '#b56c52',
  'Verde sálvia': '#9db39a',
  'Azul céu': '#a9c6de',
  'Cinza grafite': '#62676d',
};

export const NOMES_DAS_TINTAS = Object.keys(TINTAS);

/** Sem amostra (nome escrito à mão ou a definir), o desenho fica neutro. */
export function tintaDe(nome: string | undefined): string | undefined {
  if (nome === 'branca') return TINTAS['Branco neve'];
  return nome !== undefined && Object.hasOwn(TINTAS, nome) ? TINTAS[nome] : undefined;
}

/**
 * A tinta da última cor respondida na conversa (`respondidas` fica na ordem das respostas);
 * sem ela, a de algum cômodo.
 */
export function ultimaCor(g: RespostasGuia): string | undefined {
  const unico = g.comodos.length === 1 ? g.comodos[0] : undefined;
  for (const id of [...g.respondidas].reverse()) {
    const [nome, alvo] = id.split(':');
    if (nome !== 'cor-nova') continue;
    const comodo = alvo === undefined ? unico : g.comodos.find((c) => c.id === alvo);
    const escolhida = comodo
      ? corDoComodo(g, comodo)
      : alvo === undefined
        ? g.paredes?.corNova
        : g.externas.find((a) => a.id === alvo)?.diagnostico?.corNova;
    const hex = tintaDe(escolhida);
    if (hex) return hex;
  }
  return g.comodos.map((c) => tintaDe(corDoComodo(g, c))).find((hex) => hex !== undefined);
}
