// Valores fictícios, conferidos à mão.
import { describe, expect, it } from 'vitest';
import { calcular } from './calculo';
import { listaDeCompras, textoDaLista } from './compras';
import type { Embalagem, Insumo, Orcamento, Servico, Unidade } from './tipos';

const digitado = (centavos: number) => ({
  centavos,
  origem: { tipo: 'digitado', data: '2000-01-02' } as const,
});
const lata = (tamanho: number, centavos: number): Embalagem => ({
  id: `e${String(tamanho)}`,
  tamanho,
  preco: digitado(centavos),
});
const insumo = (
  id: string,
  nome: string,
  unidade: Unidade,
  embalagens: Embalagem[],
  fornecedor?: Insumo['fornecedor'],
): Insumo => ({ id, nome, unidade, perdaPct: 0, embalagens, fornecedor });

/** 100 m² e uma demão: o consumo de cada insumo é 100 × o coeficiente. */
const pintura = (consumos: [string, number][], mudancas: Partial<Servico> = {}): Servico => ({
  id: 's',
  catalogoId: 'pintura-parede-interna',
  nome: 'Pintura fictícia',
  ambienteId: 'a',
  superficie: 'area',
  demaos: 1,
  demaosPadrao: 1,
  consumos: consumos.map(([insumoId, porDemaoM2]) => ({ insumoId, porDemaoM2 })),
  horas: [],
  maoDeObra: { modo: 'hora' },
  ...mudancas,
});

const orcamento = (servicos: Servico[], insumos: Insumo[]): Orcamento => ({
  versao: 1,
  id: 'o',
  criadoEm: '2000-01-02',
  atualizadoEm: '2000-01-02',
  prestador: { nome: 'Prestador Fictício', documento: '', contato: '(11) 91111-1111' },
  cliente: { nome: 'Cliente Fictício', contato: '(11) 92222-2222', enderecoObra: 'Rua Zero, 1' },
  regiao: null,
  ambientes: [{ id: 'a', nome: 'Pano', medidas: { tipo: 'area', areaM2: 100 }, vaos: [] }],
  servicos,
  insumos,
  funcoes: [{ id: 'sinapi:88310', nome: 'Pintor', precoHora: digitado(1000) }],
  extras: [],
  percentuais: { despesasPct: 0, impostoPct: 0, lucroPct: 0 },
  validadeDias: 10,
  condicoesPagamento: '',
  inicioPrevisto: '',
  terminoPrevisto: '',
  observacoes: '',
});

const exemplo = () =>
  orcamento(
    [
      pintura([
        ['sinapi:7356', 0.0741],
        ['grande', 0.19],
        ['massa', 0.3],
        ['sinapi:3767', 0.12],
        ['sinapi:12815', 0.0039],
        ['sinapi:3777', 0.115],
        ['sinapi:5318', 0.01],
      ]),
    ],
    [
      insumo('sinapi:7356', 'Tinta do cliente', 'L', [], 'cliente'),
      insumo('grande', 'Tinta em lata', 'L', [lata(18, 10_000), lata(3.6, 3000)]),
      insumo('massa', 'Massa', 'kg', [lata(25, 5000)]),
      insumo('sinapi:3767', 'Lixa', 'un', [lata(1, 100)]),
      insumo('sinapi:12815', 'Fita crepe', 'un', [lata(1, 500)]),
      insumo('sinapi:3777', 'Lona', 'un', [lata(1, 200)]),
      insumo('sinapi:5318', 'Aguarrás', 'L', [lata(1, 900)], 'jatem'),
    ],
  );

const lista = (o: Orcamento) => listaDeCompras(o, calcular(o));

describe('lista de compras', () => {
  it('separa por quem compra, com a quantidade pronta para ler', () => {
    const l = lista(exemplo());
    expect(l.clienteCompra).toEqual([{ nome: 'Tinta do cliente', quantidade: 'cerca de 7,5 L' }]);
    expect(l.euCompro).toEqual([
      { nome: 'Tinta em lata', quantidade: '1 lata de 18 L + 1 lata de 3,6 L' },
      { nome: 'Massa', quantidade: '2 embalagens de 25 kg' },
      { nome: 'Lixa', quantidade: '12 folhas' },
      { nome: 'Fita crepe', quantidade: '1 rolo' },
      { nome: 'Lona', quantidade: 'cerca de 12 m²' },
    ]); // a aguarrás que já tem não se compra
  });

  const um = (nome: string) => ({ nome, quantidade: '1 unidade' });

  it('pede para conferir as ferramentas do que vai ser feito', () => {
    expect(lista(exemplo()).conferir).toEqual(
      ['Rolo de lã', 'Trincha de 1"', 'Trincha de 2"', 'Bandeja'].map(um),
    );
  });

  it('com rolo de espuma no esmalte e reposição de rolo a cada 166 h', () => {
    const o = orcamento(
      [
        // 100 m² × 2 h = 200 h
        pintura([], { horas: [{ funcaoId: 'sinapi:88310', horasPorM2: 2 }] }),
        pintura([], { id: 'e', catalogoId: 'esmalte-metal' }),
      ],
      [],
    );
    expect(lista(o).conferir.map((i) => [i.nome, i.quantidade])).toEqual([
      ['Rolo de lã', '2 unidades'],
      ['Trincha de 1"', '1 unidade'],
      ['Trincha de 2"', '1 unidade'],
      ['Rolo de espuma', '1 unidade'],
      ['Bandeja', '1 unidade'],
    ]);
  });

  it('só preparo sem tinta não pede rolo', () => {
    const o = orcamento([pintura([], { catalogoId: 'raspagem' })], []);
    expect(lista(o).conferir).toEqual([]);
  });

  it('o texto para o WhatsApp não leva preço, endereço nem telefone', () => {
    const o = exemplo();
    const texto = textoDaLista(o, calcular(o));
    expect(texto).toContain('O cliente compra:\n- Tinta do cliente: cerca de 7,5 L');
    expect(texto).toContain('Eu compro:');
    expect(texto).toContain('Confira se já tem:');
    expect(texto).not.toMatch(/R\$|Rua Zero|9\d{4}-\d{4}/);
  });
});
