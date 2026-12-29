// Valores fictícios, conferidos à mão.
import { describe, expect, it } from 'vitest';
import { calcular, materiaisPorCor } from './calculo';
import { listaDeCompras, textoDaLista } from './compras';
import { montar } from './guia/montar';
import { novasRespostas, responder } from './guia/perguntas';
import { novoOrcamento } from './padroes';
import { PERFIL_INICIAL } from './telas/perfil';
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
const porLitro = (centavos: number): Embalagem => ({
  id: 'litro',
  tamanho: 1,
  preco: {
    centavos,
    origem: { tipo: 'referencia', fonte: 'Fictícia', url: null, data: '2000-01-02' },
  },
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
    // 7,41 L, para cima 7,5: dois galões e uma lata pequena sobram menos que uma de 18 L.
    expect(l.clienteCompra).toEqual([
      {
        nome: 'Tinta do cliente',
        quantidade: '2 galões de 3,6 L e 1 lata de 0,9 L (precisa de 7,5 L)',
      },
    ]);
    expect(l.euCompro).toEqual([
      {
        nome: 'Tinta em lata',
        quantidade: '1 lata de 18 L e 1 galão de 3,6 L (precisa de 19 L)',
      },
      { nome: 'Massa', quantidade: '2 embalagens de 25 kg (precisa de 30 kg)' },
      { nome: 'Lixa', quantidade: '12 folhas' },
      { nome: 'Fita crepe', quantidade: '1 rolo' },
      { nome: 'Lona', quantidade: 'cerca de 12 m²' },
    ]); // a aguarrás que já tem não se compra
  });

  /** Um só insumo, com o consumo pedido nos 100 m². */
  const so = (consumo: number, item: Insumo) =>
    lista(orcamento([pintura([[item.id, consumo / 100]])], [item]));
  const tinta = (embalagens: Embalagem[], fornecedor?: Insumo['fornecedor']) =>
    insumo('sinapi:7356', 'Tinta', 'L', embalagens, fornecedor);

  it.each<[number, string]>([
    [22.2331, '1 lata de 18 L, 1 galão de 3,6 L e 1 lata de 0,9 L (precisa de 22,3 L)'],
    [10, '3 galões de 3,6 L (precisa de 10 L)'],
    [17, '1 lata de 18 L (precisa de 17 L)'],
    [0.4, '1 lata de 0,9 L (precisa de 0,4 L)'],
  ])('tinta com preço por litro: %f L viram latas à venda', (consumo, texto) => {
    expect(so(consumo, tinta([porLitro(3196)])).euCompro[0]?.quantidade).toBe(texto);
  });

  it('8 m² consomem 1,828 L e a lista mantém as duas latas de 1 L da conta', () => {
    const embalagem = lata(1, 3196);
    const o = orcamento(
      [pintura([['sinapi:7356', 0.11425]], { demaos: 2 })],
      [tinta([embalagem, lata(3.6, 10_000)])],
    );
    o.ambientes = o.ambientes.map((a) => ({ ...a, medidas: { tipo: 'area', areaM2: 8 } }));
    const r = calcular(o);
    expect(r.materiais[0]).toMatchObject({
      consumo: 1.828, subtotal: 6392, embalagens: [{ tamanho: 1, quantidade: 2 }],
    });
    const duas = '2 latas de 1 L (precisa de 1,9 L)';
    expect(listaDeCompras(o, r).euCompro[0]?.quantidade).toBe(duas);
    embalagem.preco.origem = { tipo: 'loja', nome: 'Loja fictícia', url: null, data: '2000-01-02' };
    expect(lista(o).euCompro[0]?.quantidade).toBe(duas);
    expect(so(1.828, tinta([embalagem], 'cliente')).clienteCompra[0]?.quantidade).toBe(duas);
    const sugestao = '3 latas de 0,9 L (precisa de 1,9 L)';
    expect(so(1.828, tinta([])).euCompro[0]?.quantidade).toBe(sugestao);
    expect(so(1.828, tinta([], 'cliente')).clienteCompra[0]?.quantidade).toBe(sugestao);
  });

  it('a lata que a pessoa cadastrou com preço vale mais que a sugerida', () => {
    const cadastrada = tinta([lata(18, 40_000), lata(3.6, 10_000)], 'cliente');
    expect(so(22.2331, cadastrada).clienteCompra[0]?.quantidade).toBe(
      '1 lata de 18 L e 2 galões de 3,6 L (precisa de 22,3 L)',
    );
  });

  it('produto sem tamanho com fonte fica só com a quantidade', () => {
    const fundo = insumo('sinapi:38122', 'Fundo', 'L', [porLitro(2066)]);
    expect(so(1.1775, fundo).euCompro[0]?.quantidade).toBe('cerca de 1,2 L');
  });

  it('a lona não repete a unidade no nome', () => {
    const lona = insumo('sinapi:3777', 'Lona preta (por m²)', 'un', [lata(1, 221)]);
    expect(so(18.63, lona).euCompro).toEqual([{ nome: 'Lona preta', quantidade: 'cerca de 19 m²' }]);
  });

  /** Quartos A (100 m² de parede, 20 m² de teto) e B (50 m²), 0,1 L/m²: 10, 2 e 5 L. */
  const coresDe = (corA: string | undefined, corB: string | undefined): Orcamento => {
    const vaos = { quantidade: 0, larguraM: 0, alturaM: 0 };
    const comodo = (id: string, corNova: string | undefined) => ({
      id,
      tipo: 'quarto' as const,
      nome: id,
      tamanho: null,
      portas: vaos,
      janelas: vaos,
      azulejoAteM: null,
      ...(corNova === undefined ? {} : { corNova }),
    });
    const quarto = (id: string, paredesM2: number, tetoM2: number) => ({
      id,
      nome: id,
      medidas: { tipo: 'direto' as const, paredesM2, tetoM2 },
      vaos: [],
    });
    const pintar = (id: string, ambienteId: string, superficie: Servico['superficie']) =>
      pintura([['sinapi:7356', 0.1]], {
        id, ambienteId, superficie,
        catalogoId: superficie === 'teto' ? 'pintura-teto' : 'pintura-parede-interna',
      });
    return {
      ...orcamento(
        [pintar('a', 'a', 'paredes'), pintar('t', 'a', 'teto'), pintar('b', 'b', 'paredes')],
        [insumo('sinapi:7356', 'Tinta premium branca fosca', 'L', [porLitro(3196)])],
      ),
      ambientes: [quarto('a', 100, 20), quarto('b', 50, 0)],
      guia: {
        teto: null,
        imovel: 'casa',
        elementos: ['paredes-internas', 'tetos'],
        jeitoDeMedir: 'direto',
        comodos: [comodo('a', corA), comodo('b', corB)],
        paredes: null,
        externas: [],
        pecas: [],
        pisoM2: null,
        moveis: null,
        horasMoveis: null,
        consertoAntes: false,
        horasBuracos: null,
        protegerPiso: null,
        execucao: null,
        andaime: null,
        materiais: null,
        respondidas: [],
        descartados: [],
      },
    };
  };
  const linhas = (o: Orcamento) => lista(o).euCompro.map((i) => `${i.nome}: ${i.quantidade}`);

  it('cobra os dois galões da lista, mas no salvo v1 sem cor continua um só', () => {
    const o = coresDe('Areia', 'Azul');
    o.versao = 2;
    o.ambientes = o.ambientes.map((a) => ({
      ...a, medidas: { tipo: 'direto', paredesM2: 7, tetoM2: null },
    }));
    o.servicos = o.servicos.filter((s) => s.superficie === 'paredes').map((s) => ({
      ...s, demaos: 2, consumos: [{ insumoId: 'sinapi:7356', porDemaoM2: 0.11425 }],
    }));
    o.insumos = o.insumos.map((i) => ({ ...i, embalagens: [lata(3.6, 9000)] }));
    const r = calcular(o);
    expect(r.total).toBe(18_000);
    expect(r.materiais).toHaveLength(1);
    expect(r.materiais[0]?.embalagens).toMatchObject([
      { tamanho: 3.6, quantidade: 2, subtotal: 18_000 },
    ]);
    expect(materiaisPorCor(r)).toMatchObject(['Areia', 'Azul'].map((cor) => ({
      cor, consumo: 1.5995, subtotal: 9000, embalagens: [{ tamanho: 3.6, quantidade: 1 }],
    })));
    expect(linhas(o)).toEqual(['Areia', 'Azul'].map(
      (cor) => `Tinta premium fosca, parede: ${cor}: 1 galão de 3,6 L (precisa de 1,6 L)`,
    ));

    const v1 = { ...o, versao: 1 as const };
    delete v1.guia;
    expect(calcular(v1).total).toBe(9000);
    expect(linhas(v1)).toEqual(['Tinta premium branca fosca: 1 galão de 3,6 L (precisa de 3,2 L)']);
  });

  it('separa a tinta por cor e soma os litros inteiros ao preço unitário', () => {
    const o = coresDe('Areia', 'Gelo');
    expect(linhas(o)).toEqual([
      'Tinta premium fosca, parede: Areia: 3 galões de 3,6 L (precisa de 10 L)',
      'Tinta premium fosca, parede: Gelo: 1 galão de 3,6 L e 2 latas de 0,9 L (precisa de 5 L)',
      'Tinta premium fosca, teto: branca: 3 latas de 0,9 L (precisa de 2 L)',
    ]);
    // 17 L × R$ 31,96
    expect(calcular(o).subtotalMateriais).toBe(54_332);
  });

  it('parede branca vai na mesma lata do teto; sem cor, fica a definir', () => {
    expect(linhas(coresDe('Branco', undefined))).toEqual([
      'Tinta premium fosca, parede e teto: branca: 1 lata de 18 L (precisa de 12 L)',
      'Tinta premium fosca, parede: cor a definir: 1 galão de 3,6 L e 2 latas de 0,9 L (precisa de 5 L)',
    ]);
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

  it('associa material e acabamento a cada peça no WhatsApp', () => {
    const base = responder(novasRespostas(), 'elementos', ['portas', 'portoes', 'outros']);
    const portas = responder(base, 'peca:portas', {
      quantidade: 1, larguraM: 0.8, alturaM: 2.1, material: 'madeira',
      forma: 'com-batente', estado: 'boa', acabamento: 'verniz',
    });
    const portoes = responder(portas, 'peca:portoes', {
      quantidade: 1, larguraM: 3, alturaM: 2, material: 'ferro',
      forma: 'chapa', estado: 'boa', acabamento: 'esmalte',
    });
    const guia = responder(portoes, 'area:outros', { nome: 'Quadra', material: 'alvenaria', areaM2: 20 });
    const o = montar(novoOrcamento('2000-01-02'), guia, { ...PERFIL_INICIAL, diaria: 20_000 });
    const linhas = textoDaLista(o, calcular(o)).split('\n');
    expect(linhas).toEqual(expect.arrayContaining([
      '- Portas — Material: madeira · Acabamento: verniz',
      '- Portões — Material: ferro · Acabamento: esmalte',
      '- Quadra — Material: alvenaria',
    ]));
  });

  it('o texto para o WhatsApp não leva preço, endereço nem telefone', () => {
    const o = exemplo();
    const texto = textoDaLista(o, calcular(o));
    expect(texto).toContain('O cliente compra:\n- Tinta do cliente: 2 galões de 3,6 L');
    expect(texto).toContain('Eu compro:');
    expect(texto).toContain('Confira se já tem:');
    expect(texto).not.toMatch(/R\$|Rua Zero|9\d{4}-\d{4}/);
  });
});
