// Lista de compras por responsável (docs/orcamento-guiado.md, seção 8). Sem preços.
import dados from '../docs/pesquisa/dados-referencia.json';
import { fracao, materiaisPorCor, teto, tintaDeParedeOuTeto, vezes } from './calculo';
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

const emDecimos = (n: number): number => teto(vezes(fracao(n), fracao(10)));
/** Quantidade a comprar, com uma casa e para cima: comprar a menos não serve. */
export const quantoPrecisa = (n: number): string => numero.format(emDecimos(n) / 10);
/** "a, b e c". */
export const enumerar = (itens: string[]): string =>
  itens.length < 2
    ? itens.join('')
    : `${itens.slice(0, -1).join(', ')} e ${itens.slice(-1).join('')}`;

// --- Materiais --------------------------------------------------------------

const AVULSOS: Record<string, [string, string]> = {
  'sinapi:3767': ['folha', 'folhas'],
  'sinapi:3768': ['folha', 'folhas'],
  'sinapi:12815': ['rolo', 'rolos'],
};
const LONA = 'sinapi:3777'; // o insumo é por m²
const TINTAS = new Set(['sinapi:7356', 'sinapi:35692', 'sinapi:7348']);
// Só a tinta tem tamanho de lata com fonte (`embalagens` de dados-referencia.json).
const LATAS_DE_TINTA = dados.embalagens.tinta_litros.valores;
const GALAO = 3.6;

interface Latas {
  tamanho: number;
  quantidade: number;
}

/**
 * As latas que sobram menos, usando no máximo duas além do mínimo possível; no empate, as
 * que são menos latas. É sugestão de compra: não entra no preço.
 */
function escolherLatas(precisa: number, tamanhos: number[]): Latas[] {
  // Em centésimos: a soma das latas fica exata.
  const passos = [...new Set(tamanhos.map((t) => Math.round(t * 100)))]
    .filter((t) => t > 0)
    .sort((a, b) => b - a);
  const alvo = emDecimos(precisa) * 10;
  const maximo = Math.ceil(alvo / (passos[0] ?? 1)) + 2;
  let melhor = { total: Infinity, latas: Infinity, quantidades: [] as number[] };

  const tentar = (i: number, falta: number, usadas: number, quantidades: number[]) => {
    const passo = passos[i];
    // Nem só com a maior das que restam daria: corta a busca.
    if (passo === undefined || falta > (maximo - usadas) * passo) return;
    const cobre = Math.max(0, Math.ceil(falta / passo));
    if (i === passos.length - 1) {
      const total = alvo - falta + cobre * passo;
      const latas = usadas + cobre;
      if (total < melhor.total || (total === melhor.total && latas < melhor.latas)) {
        melhor = { total, latas, quantidades: [...quantidades, cobre] };
      }
      return;
    }
    for (let n = Math.min(cobre, maximo - usadas); n >= 0; n--) {
      tentar(i + 1, falta - n * passo, usadas + n, [...quantidades, n]);
    }
  };
  tentar(0, alvo, 0, []);

  return passos
    .map((passo, i) => ({ tamanho: passo / 100, quantidade: melhor.quantidades[i] ?? 0 }))
    .filter((l) => l.quantidade > 0);
}

/** "1 lata de 18 L e 2 galões de 3,6 L (precisa de 22,3 L)". */
function embalado(m: LinhaMaterial, latas: Latas[]): string {
  const unidade = m.unidade === 'un' ? 'unidades' : m.unidade;
  const partes = [...latas]
    .sort((a, b) => b.tamanho - a.tamanho)
    .map(({ tamanho, quantidade }) => {
      const [um, varios] =
        m.unidade !== 'L'
          ? (['embalagem', 'embalagens'] as const)
          : tamanho === GALAO
            ? (['galão', 'galões'] as const)
            : (['lata', 'latas'] as const);
      return `${contar(quantidade, um, varios)} de ${numero.format(tamanho)} ${unidade}`;
    });
  return `${enumerar(partes)} (precisa de ${quantoPrecisa(m.consumo)} ${unidade})`;
}

export function quantidadeDe(o: Orcamento, m: LinhaMaterial): string {
  // Em litros, só a referência de tamanho 1 é tarifa em vez de lata.
  const litros = m.unidade === 'L';
  if (m.embalagens.some((e) => e.tamanho !== 1 || (litros && e.origem.tipo !== 'referencia'))) {
    return embalado(m, m.embalagens);
  }
  // Do cliente, o cálculo não traz embalagens.
  const tamanhos = (o.insumos.find((i) => i.id === m.insumoId)?.embalagens ?? [])
    .filter((e) => e.preco.centavos !== null && e.preco.origem !== null)
    .filter((e) => e.tamanho !== 1 || (litros && e.preco.origem?.tipo !== 'referencia'))
    .map((e) => e.tamanho);
  const sugeridas = litros && TINTAS.has(m.insumoId) ? LATAS_DE_TINTA : [];
  const latas = escolherLatas(m.consumo, tamanhos.length > 0 ? tamanhos : sugeridas);
  if (latas.length > 0) return embalado(m, latas);

  if (m.unidade === 'un') {
    const inteiro = teto(fracao(m.consumo));
    if (m.insumoId === LONA) return `cerca de ${numero.format(inteiro)} m²`;
    const nomes: [string, string] = AVULSOS[m.insumoId] ?? ['unidade', 'unidades'];
    return contar(inteiro, ...nomes);
  }
  return `cerca de ${quantoPrecisa(m.consumo)} ${m.unidade}`;
}

/** Com o guia, a cor vem das respostas: o "branca" do nome do catálogo sairia errado. */
export const nomeSemCor = (o: Orcamento, m: LinhaMaterial): string =>
  o.guia && tintaDeParedeOuTeto(m.insumoId)
    ? m.descricao.replace(/\s+branc[ao](?=[\s,]|$)/iu, '')
    : m.descricao;

// --- Ferramentas (docs/pesquisa/estimativas-e-preco.md, 5.2) ------------------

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
  const materiais = materiaisPorCor(r);
  const de = (fornecedor: LinhaMaterial['fornecedor']): ItemCompra[] =>
    materiais
      .filter((m) => m.fornecedor === fornecedor)
      .map((m) => {
        const nome = nomeSemCor(o, m);
        return {
          nome: m.rotulo
            ? `${nome}, ${m.rotulo}`
            : m.insumoId === LONA ? nome.replace(/\s*\(por m²\)$/u, '') : nome,
          quantidade: quantidadeDe(o, m),
        };
      });
  return {
    clienteCompra: de('cliente'),
    euCompro: de('profissional'),
    conferir: ferramentas(o, r),
  };
}

export function detalhesDasPecas(o: Orcamento): { id: string; nome: string; detalhes: string }[] {
  const materiais = new Map<string, string>();
  const registrar = (id: string, material: string, acabamento?: string): void => {
    materiais.set(id, acabamento
      ? `Material: ${material} · Acabamento: ${acabamento}`
      : `Material: ${material}`);
  };
  for (const p of o.guia?.pecas ?? []) registrar(p.id, p.material, p.acabamento);
  for (const a of o.guia?.externas ?? []) {
    if (a.elemento !== 'outros' || !a.material) continue;
    registrar(a.id, a.material, a.material === 'alvenaria' ? undefined : a.acabamento);
  }
  const comServico = new Set(o.servicos.map((s) => s.ambienteId));
  return o.ambientes.flatMap(({ id, nome }) => {
    const detalhes = materiais.get(id);
    return detalhes && comServico.has(id) ? [{ id, nome, detalhes }] : [];
  });
}

/** Para o WhatsApp: sem preço, endereço nem telefone. */
export function textoDaLista(o: Orcamento, r: Resultado): string {
  const lista = listaDeCompras(o, r);
  const blocos = GRUPOS_DA_LISTA.flatMap(([chave, titulo]) =>
    lista[chave].length === 0
      ? []
      : [[`${titulo}:`, ...lista[chave].map((i) => `- ${i.nome}: ${i.quantidade}`)].join('\n')],
  );
  const pecas = detalhesDasPecas(o).map(({ nome, detalhes }) => `- ${nome} — ${detalhes}`);
  return ['Lista de compras da pintura', ...(pecas.length ? [pecas.join('\n')] : []), ...blocos].join('\n\n');
}
