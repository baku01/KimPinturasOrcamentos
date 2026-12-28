// Dados FICTÍCIOS: nomes, preços e percentuais servem só para testar o documento.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { calcular } from './calculo';
import { aplicarDeslocamento } from './deslocamento';
import { adicionarServico, aplicarRegiao, novoOrcamento } from './padroes';
import { baixarArquivo, compartilhar, gerarPdf, montarDocumento, podeCompartilhar } from './pdf';
import type { Orcamento } from './tipos';

const digitado = (centavos: number | null) => ({
  centavos,
  origem: centavos === null ? null : ({ tipo: 'digitado', data: '2000-01-02' } as const),
});

/** Orçamento manual: 10 m², 1 L/m² a R$ 100,00, mão de obra a R$ 20,00/m². */
const orcamento = (): Orcamento => ({
  ...novoOrcamento('2000-01-02', {
    nome: 'Prestador Fictício',
    documento: '00.000.000/0000-00',
    contato: 'contato fictício',
  }),
  cliente: { nome: 'João Fictício', contato: '', enderecoObra: 'Rua Imaginária, 0' },
  regiao: { cidade: 'São Fictício', uf: 'SP', coords: null },
  condicoesPagamento: 'à vista',
  inicioPrevisto: '2000-02-01',
  observacoes: 'Observação fictícia',
  ambientes: [
    { id: 'a', nome: 'Área de serviço', medidas: { tipo: 'area', areaM2: 10 }, vaos: [] },
  ],
  servicos: [
    {
      id: 's',
      catalogoId: null,
      nome: 'Pintura fictícia',
      ambienteId: 'a',
      superficie: 'area',
      demaos: 1,
      demaosPadrao: 1,
      consumos: [{ insumoId: 'i', porDemaoM2: 1 }],
      horas: [],
      maoDeObra: { modo: 'm2', preco: digitado(2000) },
    },
  ],
  insumos: [
    {
      id: 'i',
      nome: 'Tinta fictícia',
      unidade: 'L',
      perdaPct: 0,
      embalagens: [{ id: 'e', tamanho: 10, preco: digitado(10000) }],
    },
  ],
  extras: [{ id: 'x', descricao: 'Andaime fictício', quantidade: 1, preco: digitado(5000) }],
  percentuais: { despesasPct: 10, impostoPct: 0, lucroPct: 10 },
});

/** Todos os textos do documento, com o espaço não separável do "R$" normalizado. */
function textos(no: unknown): string[] {
  if (typeof no === 'string') return [no.replaceAll('\u00a0', ' ')];
  if (Array.isArray(no)) return no.flatMap(textos);
  if (typeof no === 'object' && no !== null) return Object.values(no).flatMap(textos);
  return [];
}

const documento = (o: Orcamento) => textos(montarDocumento(o, calcular(o), '2000-01-02').content);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('montarDocumento', () => {
  it('mostra os mesmos totais do cálculo, com uma só linha de acréscimos', () => {
    const o = orcamento();
    // M 100,00 + MO 200,00 + extras 50,00 = 350,00; despesas 35,00; lucro 38,50.
    expect(calcular(o).total).toBe(42350);
    const t = documento(o);

    expect(t).toContain('R$ 423,50');
    expect(t).toContain('Despesas, impostos e lucro');
    expect(t).toContain('R$ 73,50');
    expect(t).not.toContain('Lucro');
    expect(t).not.toContain('Despesas');
    expect(t).toEqual(
      expect.arrayContaining(['Materiais', 'R$ 100,00', 'R$ 200,00', 'R$ 50,00']),
    );
  });

  it('traz prestador, cliente, ambiente, quantidades, validade e condições com acentos', () => {
    const tudo = documento(orcamento()).join('\n');

    for (const trecho of [
      'Orçamento de pintura',
      'Prestador Fictício',
      'João Fictício',
      'Rua Imaginária, 0 - São Fictício/SP',
      'Área de serviço',
      'Pintura fictícia · 10 m² · 1 demão',
      '1 × embalagem de 10 L a R$ 100,00',
      '10 m² × R$ 20,00',
      'válido por 10 dias',
      'Condições de pagamento: à vista',
      'Início previsto: 01/02/2000',
      'Término previsto: a combinar',
      'Informado pelo prestador em 02/01/2000',
      'Observação fictícia',
      'Assinatura do cliente',
    ]) {
      expect(tudo).toContain(trecho);
    }
    expect(tudo).not.toContain('Estimativa');
  });

  it('identifica preço de tabela como estimativa', () => {
    let o: Orcamento = { ...orcamento(), servicos: [], insumos: [], extras: [] };
    o = aplicarRegiao(o, { cidade: 'São Fictício', uf: 'SP', coords: null });
    o = adicionarServico(o, 'pintura-parede-interna', 'a', 'area');
    const tudo = documento(o).join('\n');

    expect(tudo).toContain('Estimativa: SINAPI 11/2026 SP');
    expect(tudo).toContain('por L');
    expect(tudo).toContain('Não são preço cotado em loja.');
    expect(tudo).toContain('www.caixa.gov.br');
  });

  it('mostra origem de loja e de IA, com o endereço quando houver', () => {
    const o = orcamento();
    const comOrigens: Orcamento = {
      ...o,
      extras: [
        {
          id: 'x',
          descricao: 'Item de loja',
          quantidade: 1,
          preco: {
            centavos: 100,
            origem: {
              tipo: 'loja',
              nome: 'Loja Fictícia',
              url: 'https://loja.example/produto?id=1',
              data: '2000-01-02',
            },
          },
        },
        {
          id: 'y',
          descricao: 'Item da IA',
          quantidade: 1,
          preco: {
            centavos: 100,
            origem: { tipo: 'ia', provedor: 'anthropic', url: null, data: '2000-01-02' },
          },
        },
      ],
    };
    const t = documento(comOrigens);

    expect(t).toEqual(expect.arrayContaining(['Loja Loja Fictícia, 02/01/2000', 'loja.example']));
    expect(t).toContain('https://loja.example/produto?id=1');
    expect(t).toEqual(
      expect.arrayContaining(['Pesquisado por IA (Anthropic), 02/01/2000', ' · sem fonte verificada']),
    );
  });

  it('com pendência, não apresenta zero no lugar do preço', () => {
    const o = orcamento();
    o.extras = [{ id: 'x', descricao: 'Sem preço', quantidade: 1, preco: digitado(null) }];
    const t = documento(o);

    expect(t).toContain('pendente');
    expect(t).toContain('ORÇAMENTO INCOMPLETO: há itens pendentes.');
    expect(t).not.toContain('R$ 0,00');
  });

  it('mostra o deslocamento como dias × custo, sem os dados do veículo', () => {
    const dados = {
      kmIdaVolta: 37,
      kmEstimado: true,
      consumoKmPorL: 13,
      precoLitro: 689,
      outrosPorDia: 0,
    };
    // 37 ÷ 13 × R$ 6,89 = R$ 19,61 por dia; 3 dias = R$ 58,83.
    const tres = documento(aplicarDeslocamento(orcamento(), dados, 3, '2000-01-02'));
    expect(tres).toEqual(expect.arrayContaining(['Deslocamento', '3 dias × R$ 19,61', 'R$ 58,83']));
    expect(tres.join('\n')).not.toMatch(/km|combust|6,89/i);

    const um = documento(aplicarDeslocamento(orcamento(), dados, 1, '2000-01-02'));
    expect(um).toContain('1 dia × R$ 19,61');
  });

  it('usa página estreita para leitura no celular', () => {
    const d = montarDocumento(orcamento(), calcular(orcamento()), '2000-01-02');
    expect(d.pageSize).toBe('A5');
    expect(d.defaultStyle?.fontSize).toBeGreaterThanOrEqual(11);
  });

  it('não lê o armazenamento do navegador, onde fica a chave de API', () => {
    const armazenamento = { getItem: vi.fn() };
    vi.stubGlobal('localStorage', armazenamento);
    vi.stubGlobal('sessionStorage', armazenamento);
    documento(orcamento());
    expect(armazenamento.getItem).not.toHaveBeenCalled();
  });
});

describe('gerarPdf', () => {
  it('recusa orçamento com pendência', async () => {
    const o = orcamento();
    o.extras = [{ id: 'x', descricao: 'Sem preço', quantidade: 1, preco: digitado(null) }];
    await expect(gerarPdf(o, '2000-01-02')).rejects.toThrow('pendentes');
  });

  it('gera um arquivo PDF com as fontes embutidas, sem rede', async () => {
    const rede = vi.fn(() => Promise.reject(new Error('sem internet')));
    vi.stubGlobal('fetch', rede);
    const agora = new Date(2000, 0, 2, 9, 5, 7); // hora local
    const arquivo = await gerarPdf(orcamento(), '2000-01-02', agora);

    expect(arquivo.type).toBe('application/pdf');
    expect(arquivo.name).toBe('orcamento-joao-ficticio-2000-01-02-090507.pdf');
    expect(await arquivo.slice(0, 5).text()).toBe('%PDF-');
    expect(await arquivo.text()).toContain('Roboto');
    expect(rede).not.toHaveBeenCalled();
  }, 30_000);

  it.each(['pdfmake/build/pdfmake', 'pdfmake/build/vfs_fonts'])(
    'pede para recarregar quando %s não carrega',
    async (modulo) => {
      vi.doMock(modulo, () => {
        throw new Error('pedaço não encontrado');
      });
      try {
        await expect(gerarPdf(orcamento(), '2000-01-02')).rejects.toThrow(
          'Recarregue o aplicativo',
        );
      } finally {
        vi.doUnmock(modulo);
      }
    },
  );
});

describe('entrega do arquivo', () => {
  const arquivo = new File(['ficticio'], 'orcamento.pdf', { type: 'application/pdf' });

  it('baixa por um link temporário e depois libera o endereço', () => {
    vi.useFakeTimers();
    const ancora = { href: '', download: '', click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal('document', { createElement: () => ancora, body: { append: vi.fn() } });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ficticio');
    const liberar = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();

    baixarArquivo(arquivo);
    expect(ancora).toMatchObject({ href: 'blob:ficticio', download: 'orcamento.pdf' });
    expect(ancora.click).toHaveBeenCalledOnce();
    expect(liberar).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(liberar).toHaveBeenCalledWith('blob:ficticio');
  });

  it('só oferece compartilhar quando o navegador aceita arquivos', () => {
    vi.stubGlobal('navigator', {});
    expect(podeCompartilhar(arquivo)).toBe(false);
    vi.stubGlobal('navigator', { share: vi.fn(), canShare: () => false });
    expect(podeCompartilhar(arquivo)).toBe(false);
    vi.stubGlobal('navigator', { share: vi.fn(), canShare: () => true });
    expect(podeCompartilhar(arquivo)).toBe(true);
  });

  it('cancelar o compartilhamento não é erro; outra falha é', async () => {
    const compartilharNativo = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share: compartilharNativo });

    await expect(compartilhar(arquivo)).resolves.toBe(true);
    expect(compartilharNativo).toHaveBeenCalledWith({ files: [arquivo], title: 'orcamento.pdf' });

    compartilharNativo.mockRejectedValueOnce(new DOMException('cancelado', 'AbortError'));
    await expect(compartilhar(arquivo)).resolves.toBe(false);

    compartilharNativo.mockRejectedValueOnce(new DOMException('negado', 'NotAllowedError'));
    await expect(compartilhar(arquivo)).rejects.toThrow('negado');
  });
});
