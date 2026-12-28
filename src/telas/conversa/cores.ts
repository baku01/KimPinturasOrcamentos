// Tintas das amostras. O que se grava é o nome (`corNova`), que também sai no PDF.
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
export const tintaDe = (nome: string | undefined): string | undefined =>
  nome !== undefined && Object.hasOwn(TINTAS, nome) ? TINTAS[nome] : undefined;
