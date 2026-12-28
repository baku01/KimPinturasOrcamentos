// Lista de compras por responsável (docs/orcamento-guiado.md, seção 8). Sem preços.
import { fracao, teto, vezes } from './calculo';
import { quantas } from './equipe';
import type { LinhaMaterial, Orcamento, Resultado } from './tipos';

export interface ItemCompra {
  nome: string;
  quantidade: string; // texto pronto
}

export interface ListaDeCompras {
  clienteCompra: ItemCompra[];
  euCompro: ItemCompra[];
  conferir: ItemCompra[];
}

export const GRUPOS_DA_LISTA: [keyof ListaDeCompras, string][] = [
  ['clienteCompra', 'O cliente compra'],
  ['euCompro', 'Eu compro'],
  ['conferir', 'Confira se já tem'],
];

const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const contar = (n: number, um: string, varios: string): string =>
  `${numero.format(n)} ${n === 1 ? um : varios}`;

// --- Materiais --------------------------------------------------------------

const AVULSOS: Record<string, [string, string]> = {
  'sinapi:3767': ['folha', 'folhas'],
  'sinapi:3768': ['folha', 'folhas'],
  'sinapi:12815': ['rolo', 'rolos'],
};
const LONA = 'sinapi:3777'; // o insumo é por m²

function quantidadeDe(m: LinhaMaterial): string {
  // Embalagem de tamanho 1 é preço por unidade, não uma lata que se compra.
  if (m.embalagens.some((e) => e.tamanho !== 1)) {
    const unidade = m.unidade === 'un' ? 'unidades' : m.unidade;
    const [um, varios] =
      m.unidade === 'L' ? (['lata', 'latas'] as const) : (['embalagem', 'embalagens'] as const);
    return m.embalagens
      .map((e) => `${contar(e.quantidade, um, varios)} de ${numero.format(e.tamanho)} ${unidade}`)
      .join(' + ');
  }
  if (m.unidade === 'un') {
    const inteiro = teto(fracao(m.consumo));
    if (m.insumoId === LONA) return `cerca de ${numero.format(inteiro)} m²`;
    const nomes: [string, string] = AVULSOS[m.insumoId] ?? ['unidade', 'unidades'];
    return contar(inteiro, ...nomes);
  }
  const decimos = teto(vezes(fracao(m.consumo), fracao(10)));
  return `cerca de ${numero.format(decimos / 10)} ${m.unidade}`;
}

// --- Ferramentas (docs/pesquisa/estimativas-e-preco.md, 5.2) ------------------

const TINTAS = new Set(['sinapi:7356', 'sinapi:35692', 'sinapi:7348']);
const COM_ROLO_DE_LA = new Set([
  'pintura-parede-interna',
  'pintura-teto',
  'pintura-parede-externa',
  'pintura-piso',
]);
const COM_ESMALTE_OU_VERNIZ = new Set([
  'esmalte-madeira',
  'esmalte-metal',
  'verniz-madeira',
  'repintura-metal',
]);
const SO_FUNDO = new Set([
  'selador-interno',
  'selador-externo',
  'selador-teto',
  'fundo-preparador',
  'fundo-preparador-teto',
  'fundo-madeira',
  'fundo-metal',
  'repintura-fundo-metal',
]);
const HORAS_POR_ROLO = 166;

function ferramentas(o: Orcamento, r: Resultado): ItemCompra[] {
  const pintores = 1 + (o.equipe ? quantas(o.equipe, 'pintor') : 0);
  const com = (ids: Set<string>) => o.servicos.filter((s) => ids.has(s.catalogoId ?? ''));
  const latex = com(COM_ROLO_DE_LA);
  const esmalte = com(COM_ESMALTE_OU_VERNIZ).length > 0;
  const tintas = new Set(
    latex.flatMap((s) => s.consumos.map((c) => c.insumoId)).filter((id) => TINTAS.has(id)),
  );
  const horas = r.prazo?.horasPintor ?? r.horasPorServico.reduce((t, h) => t + h.pintor, 0);
  const item = (nome: string, n: number): ItemCompra => ({
    nome,
    quantidade: contar(n, 'unidade', 'unidades'),
  });

  const lista: ItemCompra[] = [];
  if (latex.length > 0) {
    const reposicao = Math.floor(horas / HORAS_POR_ROLO);
    lista.push(item('Rolo de lã', pintores * Math.max(1, tintas.size) + reposicao));
  }
  if (latex.length > 0 || esmalte || com(SO_FUNDO).length > 0) {
    lista.push(item('Trincha de 1"', pintores), item('Trincha de 2"', pintores));
  }
  if (esmalte) lista.push(item('Rolo de espuma', pintores));
  if (latex.length > 0 || esmalte) lista.push(item('Bandeja', pintores));
  return lista;
}

// --- Lista ------------------------------------------------------------------

/** O que o profissional já tem (`jatem`) não se compra. */
export function listaDeCompras(o: Orcamento, r: Resultado): ListaDeCompras {
  const de = (fornecedor: LinhaMaterial['fornecedor']): ItemCompra[] =>
    r.materiais
      .filter((m) => m.fornecedor === fornecedor)
      .map((m) => ({ nome: m.descricao, quantidade: quantidadeDe(m) }));
  return {
    clienteCompra: de('cliente'),
    euCompro: de('profissional'),
    conferir: ferramentas(o, r),
  };
}

/** Para o WhatsApp: sem preço, endereço nem telefone. */
export function textoDaLista(o: Orcamento, r: Resultado): string {
  const lista = listaDeCompras(o, r);
  const blocos = GRUPOS_DA_LISTA.flatMap(([chave, titulo]) =>
    lista[chave].length === 0
      ? []
      : [[`${titulo}:`, ...lista[chave].map((i) => `- ${i.nome}: ${i.quantidade}`)].join('\n')],
  );
  return ['Lista de compras da pintura', ...blocos].join('\n\n');
}
