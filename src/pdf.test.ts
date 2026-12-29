// Dados FICTÍCIOS: nomes, preços e percentuais servem só para testar o documento.
import type { Node } from 'pdfmake/interfaces';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { paginasDoPdf, textoDoPdf } from '../e2e/pdf';
import { calcular } from './calculo';
import { aplicarDeslocamento } from './deslocamento';
import { avisosDaProposta } from './guia/consistencia';
import { montar } from './guia/montar';
import { novasRespostas, responder } from './guia/perguntas';
import { adicionarServico, aplicarRegiao, novoOrcamento } from './padroes';
import {
  baixarArquivo,
  compartilhar,
  gerarPdf,
  gerarPdfLista,
  montarDocumento,
  montarLista,
  podeCompartilhar,
  podeDetalhar,
} from './pdf';
import type { RespostasGuia } from './guia/tipos';
import { PERFIL_INICIAL } from './telas/perfil';
import type { Orcamento, Servico } from './tipos';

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

function textosBrutos(no: unknown): string[] {
  if (typeof no === 'string') return [no];
  if (Array.isArray(no)) return no.flatMap(textosBrutos);
  if (typeof no === 'object' && no !== null) {
    // O desenho do logo é código, não texto que a pessoa lê.
    return Object.entries(no).flatMap(([chave, x]) => (chave === 'svg' ? [] : textosBrutos(x)));
  }
  return [];
}

/** Todos os textos do documento, com os espaços não separáveis normalizados. */
const textos = (no: unknown): string[] => textosBrutos(no).map((t) => t.replaceAll('\u00a0', ' '));

async function textoSemRodape(pdf: File, id: string): Promise<string> {
  const paginas = paginasDoPdf(Buffer.from(await pdf.arrayBuffer()), { preservarEspacos: true });
  return paginas.map((pagina, i) => {
    const rodape = `Nº ${id.slice(0, 8)}Página ${i + 1} de ${paginas.length}`;
    expect(pagina.endsWith(rodape), `rodapé esperado: ${rodape}`).toBe(true);
    return pagina.slice(0, -rodape.length);
  }).join('');
}

function comChave(no: unknown, chave: string): Record<string, unknown>[] {
  if (typeof no !== 'object' || no === null) return [];
  const nos = Object.values(no).flatMap((filho) => comChave(filho, chave));
  return chave in no ? [no as Record<string, unknown>, ...nos] : nos;
}

const HOJE = '2000-01-02';
/** A proposta, que é o PDF padrão. */
const documento = (o: Orcamento) => textos(montarDocumento(o, calcular(o), HOJE).content);
const detalhado = (o: Orcamento) =>
  textos(montarDocumento(o, calcular(o), HOJE, { detalhado: true }).content);

function paresDeInformacoes(o: Orcamento): string[][] {
  const d = montarDocumento(o, calcular(o), HOJE);
  const bloco = comChave(d.content, 'table').find((no) => textos(no).includes('Informações'));
  const tabela = bloco?.table as { body: unknown[][] } | undefined;
  const campos = (celula: unknown): string[] => {
    const no = celula as { stack?: unknown[]; text?: unknown };
    if (no.stack) return no.stack.flatMap(campos);
    return no.text === undefined ? [] : [textos(no.text).join('')];
  };
  return tabela?.body.slice(1).map((linha) => linha.flatMap(campos)) ?? [];
}

const reais = (centavos: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
    .format(centavos / 100)
    .replaceAll('\u00a0', ' ');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('proposta ao cliente', () => {
  it('separa o total em mão de obra e materiais, sem mostrar a composição', () => {
    const o = orcamento();
    // M 100,00 + MO 200,00 + extras 50,00 = 350,00; despesas 35,00; lucro 38,50.
    expect(calcular(o).total).toBe(42350);
    const t = documento(o);

    expect(t).toEqual(
      expect.arrayContaining(['Mão de obra', 'R$ 323,50', 'Materiais', 'R$ 100,00', 'R$ 423,50']),
    );
    for (const interno of ['R$ 50,00', 'R$ 200,00', 'R$ 35,00', 'R$ 38,50']) {
      expect(t.join('\n')).not.toContain(interno);
    }
  });

  it('um orçamento antigo sai como proposta, com o que o cliente precisa saber', () => {
    const o = orcamento();
    expect(o.versao).toBe(1);
    const tudo = documento(o).join('\n');

    for (const trecho of [
      'Orçamento de pintura',
      'Prestador Fictício',
      'João Fictício',
      'Rua Imaginária, 0 - São Fictício/SP',
      'Área de serviço',
      'Pintura fictícia, 1 demão',
      'Andaime fictício',
      'Materiais incluídos no valor.',
      '10 dias',
      'Informações',
      'Observação fictícia',
    ]) {
      expect(tudo).toContain(trecho);
    }
    expect(paresDeInformacoes(o)).toContainEqual(['Condições de pagamento:', 'à vista']);
    expect(paresDeInformacoes(o)).toContainEqual(['Início previsto:', '01/02/2000']);
    expect(tudo).not.toContain('válido por');
    expect(tudo).not.toContain('Término previsto');
    expect(tudo).not.toContain('10 m²');
    expect(tudo).not.toContain('preliminar');
    expect(tudo).not.toContain('Prazo estimado');
  });

  const servico = (id: string, mudancas: Partial<Servico>): Servico => ({
    id,
    catalogoId: 'pintura-parede-interna',
    nome: `Nome interno ${id}`,
    ambienteId: 'c1',
    superficie: 'paredes',
    demaos: 2,
    demaosPadrao: 2,
    consumos: [],
    horas: [],
    maoDeObra: { modo: 'hora' },
    ...mudancas,
  });

  const quarto = (): Orcamento => ({
    ...orcamento(),
    ambientes: [
      {
        id: 'c1',
        nome: 'Quarto',
        medidas: { tipo: 'comodo', comprimentoM: 3, larguraM: 3, peDireitoM: 2.6 },
        vaos: [],
      },
    ],
    servicos: [
      servico('pintura', {}),
      servico('teto', { catalogoId: 'pintura-teto', superficie: 'teto' }),
      servico('massa', {
        catalogoId: 'massa-corrida',
        parteArea: 0.25,
        fatorHoras: 1.5,
        motivo: 'Motivo escrito para o pintor',
      }),
      servico('lona', { catalogoId: 'protecao-piso', superficie: 'piso', demaos: 1 }),
    ],
    insumos: [],
    extras: [],
  });

  it('descreve os serviços em linguagem simples, preparos primeiro', () => {
    const t = documento(quarto());
    const linhas = [
      'Proteção do piso com lona',
      'Massa e lixamento nos pontos com defeito (cerca de 25% da parede)',
      'Pintura com tinta acrílica nas paredes e no teto, 2 demãos',
    ];
    const inicio = t.indexOf(linhas[0]!);
    expect(t.slice(inicio, inicio + 3)).toEqual(linhas);
    expect(t.join('\n')).not.toMatch(/Nome interno|Motivo|1,5|h\/m²/);
  });

  it('junta numa linha os preparos da mesma parte com defeito', () => {
    const preparo = (
      id: string,
      catalogoId: string,
      superficie: Servico['superficie'],
      parteArea = 0.25,
    ) => servico(id, { catalogoId, superficie, parteArea, demaos: 1, demaosPadrao: 1 });
    const o = quarto();
    o.servicos = [
      preparo('massa', 'massa-corrida', 'paredes'),
      preparo('massa-teto', 'massa-corrida-teto', 'teto'),
      preparo('fundo', 'fundo-preparador-teto', 'teto'),
      preparo('raspagem', 'raspagem', 'paredes'),
      preparo('limpeza', 'limpeza-parede', 'paredes'),
      preparo('selador', 'selador-interno', 'paredes', 0.5),
    ];
    const t = documento(o);

    expect(t).toEqual(
      expect.arrayContaining([
        'Preparo nos pontos com defeito (cerca de 25% da parede e do teto): ' +
          'limpeza, raspagem da tinta solta, fundo preparador, massa e lixamento',
        'Selador nos pontos com defeito (cerca de 50% da parede)',
      ]),
    );
    expect(t.filter((x) => x.includes('pontos com defeito'))).toHaveLength(2);
  });

  const semGuia = { quantidade: 0, larguraM: 0, alturaM: 0 };
  const comodoDoGuia = (id: string, corNova: string) =>
    ({
      id,
      tipo: 'quarto',
      nome: id,
      tamanho: null,
      portas: semGuia,
      janelas: semGuia,
      azulejoAteM: null,
      corNova,
    }) as const;

  it.each([
    {
      caso: 'identificadores e descrições',
      profissional: 'PinturasResidenciaisSP',
      material: 'ACR-INTERNO-36L-123',
      comodo: 'SalaDeEstarIntegradaComAVarandaCoberta',
      cor: 'VerdeAcetinadoEspecialDaSalaDeEstar',
      extra: 'https://loja.example/material/premium',
    },
    {
      caso: 'palavras de 200 letras',
      profissional: 'W'.repeat(200),
      material: 'M'.repeat(200),
      comodo: 'S'.repeat(200),
      cor: 'V'.repeat(200),
      extra: 'X'.repeat(200),
    },
  ])('mantém literais os dados digitados: $caso', async ({ profissional, material, comodo, cor, extra }) => {
    const o = orcamento();
    o.prestador.nome = profissional;
    o.ambientes[0]!.nome = comodo;
    o.servicos[0]!.catalogoId = 'pintura-parede-interna';
    o.insumos[0]!.nome = material;
    o.extras[0]!.descricao = extra;
    o.guia = { ...respostas, comodos: [comodoDoGuia('a', cor)] };

    const simples = await gerarPdf(o, HOJE);
    const completo = await gerarPdf(o, HOJE, { detalhado: true });
    const lista = await gerarPdfLista(o, HOJE);
    const conferir = async (pdf: File, esperados: string[]) => {
      const literal = await textoSemRodape(pdf, o.id);
      for (const valor of esperados) expect(literal).toContain(valor);
    };

    await conferir(simples, [profissional, comodo, cor, extra]);
    await conferir(completo, [profissional, material, comodo, cor, extra]);
    await conferir(lista, [profissional, material]);

    const r = calcular(o);
    const documentos = [
      montarDocumento(o, r, HOJE),
      montarDocumento(o, r, HOJE, { detalhado: true }),
      montarDocumento(o, { ...r, total: null, incertezaPct: 10 }, HOJE),
      montarLista(o, r, HOJE),
    ];
    for (const doc of documentos) {
      expect(doc.pageSize).toBe('A5');
      expect(doc.pageMargins).toEqual([24, 19, 24, 32]);
      for (const no of comChave(doc.content, 'table')) {
        const { widths } = no.table as { widths: number[] };
        const { paddingLeft, paddingRight, vLineWidth } = no.layout as Record<
          'paddingLeft' | 'paddingRight' | 'vLineWidth', (i: number) => number
        >;
        expect(widths.every((largura) => Number.isFinite(largura) && largura > 0)).toBe(true);
        const largura = widths.reduce(
          (soma, coluna, i) => soma + coluna + paddingLeft(i) + paddingRight(i) + vLineWidth(i),
          vLineWidth(widths.length),
        );
        expect(largura).toBeLessThanOrEqual(419 - 2 * 24);
      }
    }
  }, 30_000);

  it('preserva Outra coisa, material e acabamento de peças avulsas nos três PDFs', async () => {
    const nome = `Pérgola${'W'.repeat(88)}`;
    const produto = 'VERNIZ-DE-ACABAMENTO-EXTERNO-VM123';
    const escopo = responder(novasRespostas(), 'elementos', ['outros', 'portoes', 'grades']);
    const guia = responder(escopo, 'area:outros', {
      nome, material: 'madeira', estadoPeca: 'nova', acabamento: 'verniz', areaM2: 12,
    });
    const ferro = {
      quantidade: 1, larguraM: 3, alturaM: 2, material: 'ferro', forma: 'chapa',
      estado: 'boa', acabamento: 'esmalte',
    } as const;
    const o = montar(novoOrcamento(HOJE), {
      ...guia,
      imovel: 'casa', // Sobrou de uma versão que perguntava o imóvel mesmo para peças avulsas.
      materiais: 'cliente',
      pecas: [{ ...ferro, id: 'portao', elemento: 'portoes' }, { ...ferro, id: 'grade', elemento: 'grades' }],
    }, { ...PERFIL_INICIAL, diaria: 20_000 });
    const insumo = o.servicos.find((s) => s.catalogoId === 'verniz-madeira')?.consumos[0]?.insumoId;
    expect(insumo).toBeDefined();
    o.insumos = o.insumos.map((i) => i.id === insumo ? { ...i, nome: produto } : i);

    const r = calcular(o);
    expect(r.total).not.toBeNull();
    expect(podeDetalhar(o, r)).toBe(true);
    const lista = montarLista(o, r, HOJE);
    expect(comChave(lista.content, 'table').some((t) => textos(t).includes(produto))).toBe(true);
    for (const pdf of [
      await gerarPdf(o, HOJE),
      await gerarPdf(o, HOJE, { detalhado: true }),
      await gerarPdfLista(o, HOJE),
    ]) {
      const literal = await textoSemRodape(pdf, o.id);
      expect(literal).toContain(nome);
      expect(literal).toContain(produto);
      expect(literal).toContain('Material: madeira · Acabamento: verniz');
      expect(literal).toContain('Material: ferro · Acabamento: esmalte');
      expect(literal).toContain('Portões');
      expect(literal).toContain('Grades');
      expect(literal).not.toContain('Pintura de casa');
    }
  }, 30_000);

  /** Quarto e cozinha com os mesmos serviços. */
  const doisComodos = (): Orcamento => {
    const o = quarto();
    return {
      ...o,
      ambientes: [...o.ambientes, ...o.ambientes.map((a) => ({ ...a, id: 'c2', nome: 'Cozinha' }))],
      servicos: [
        ...o.servicos,
        ...o.servicos.map((s) => ({ ...s, id: `${s.id}-2`, ambienteId: 'c2' })),
      ],
    };
  };
  const pinturas = (t: string[]) => t.filter((x) => x.startsWith('Pintura com'));

  it('cômodos com os mesmos serviços e cor saem numa entrada só', () => {
    const t = documento(doisComodos());
    expect(t).toContain('Quarto e Cozinha');
    expect(t).not.toContain('Quarto');
    expect(pinturas(t)).toHaveLength(1);
  });

  it('com cor diferente, ou no detalhado, cada cômodo sai à parte', () => {
    const o = doisComodos();
    o.guia = { ...respostas, comodos: [comodoDoGuia('c1', 'Areia'), comodoDoGuia('c2', 'Gelo')] };
    const t = documento(o);
    expect(t).toEqual(expect.arrayContaining(['Quarto', 'Cor: Areia', 'Cozinha', 'Cor: Gelo']));
    expect(pinturas(t)).toHaveLength(2);

    const comValor = { ...doisComodos(), extras: orcamento().extras };
    expect(detalhado(comValor)).toEqual(expect.arrayContaining(['Quarto', 'Cozinha']));
    expect(detalhado(comValor)).not.toContain('Quarto e Cozinha');
  });

  it('desenha uma amostra contornada para a cor conhecida e mantém o nome da desconhecida', () => {
    const o = doisComodos();
    o.guia = { ...respostas, comodos: [comodoDoGuia('c1', 'Areia'), comodoDoGuia('c2', 'Gelo')] };
    const d = montarDocumento(o, calcular(o), HOJE);
    const cores = comChave(d.content, 'r1');
    expect(cores).toHaveLength(1);
    expect(cores[0]).toMatchObject({
      type: 'ellipse', color: '#d9c7a3', lineColor: '#0E1F42', lineWidth: 0.65, r1: 5, r2: 5,
    });
    const linhaDaCor = comChave(d.content, 'columns').find((no) => textos(no).includes('Cor: Areia'));
    expect(linhaDaCor).toMatchObject({ margin: [0, 0, 0, 2] });
    expect(textos(d.content)).toEqual(expect.arrayContaining(['Cor: Areia', 'Cor: Gelo']));
  });

  it('com cor definida, o detalhado e a lista dizem a cor em vez de "branca"', () => {
    const o = orcamento();
    o.servicos = o.servicos.map((s) => ({
      ...s,
      catalogoId: 'pintura-parede-interna',
      consumos: [{ insumoId: 'sinapi:7356', porDemaoM2: 1 }],
    }));
    o.insumos = o.insumos.map((i) => ({
      ...i,
      id: 'sinapi:7356',
      nome: 'Tinta acrílica premium branca fosca',
    }));
    o.guia = { ...respostas, comodos: [comodoDoGuia('a', 'Areia')] };

    expect(detalhado(o)).toEqual(
      expect.arrayContaining([
        'Tinta acrílica premium fosca',
        'parede: Areia – 1 lata de 10 L (precisa de 10 L)',
        'R$ 100,00',
      ]),
    );
    const lista = montarLista(o, calcular(o), HOJE);
    expect(textos(lista.content).join(' ')).toContain(
      'Tinta acrílica premium fosca, parede: Areia 1 lata de 10 L (precisa de 10 L)',
    );
    expect(comChave(lista.content, 'table').find((no) => textos(no).includes('Confira se já tem')))
      .toMatchObject({ margin: [0, 5, 0, 0] });
    expect(detalhado(o).join('\n')).not.toContain('branca');
  });

  it('omite o que não foi informado, sem linha "não informado"', () => {
    const o: Orcamento = {
      ...orcamento(),
      prestador: { nome: '', documento: '', contato: '' },
      cliente: { nome: '', contato: '', enderecoObra: '' },
    };
    const soCidade = documento(o);
    expect(soCidade).not.toContain('Prestador');
    expect(soCidade).not.toContain('Kim Pinturas');
    expect(soCidade).toEqual(expect.arrayContaining(['Cliente', 'São Fictício/SP']));

    const nada = documento({ ...o, regiao: null });
    expect(nada).not.toContain('Cliente');
    expect(nada.join('\n')).not.toMatch(/não informado/i);
  });

  it('preserva A combinar digitado e omite campos vazios', () => {
    const o = {
      ...orcamento(),
      condicoesPagamento: 'A combinar',
      inicioPrevisto: '  ',
      terminoPrevisto: '2000-02-05',
    };
    expect(paresDeInformacoes(o)).toEqual([
      ['Condições de pagamento:', 'A combinar'],
      ['Término previsto:', '05/02/2000'],
      ['Observações:', 'Observação fictícia'],
    ]);
    for (const textosDoPdf of [documento(o), detalhado(o)]) {
      const tudo = textosDoPdf.join('\n');
      expect(tudo).toContain('A combinar');
      expect(tudo).toContain('05/02/2000');
      expect(tudo).toContain('Observação fictícia');
      for (const removido of [
        'Aprovo este orçamento', 'Assinatura do cliente', 'Data: ____', 'Responsabilidades',
        'O que não está listado acima', 'Início previsto',
      ]) {
        expect(tudo).not.toContain(removido);
      }
    }
  });

  it('omite Informações quando todos os campos estão vazios', () => {
    const o = { ...orcamento(), condicoesPagamento: '', inicioPrevisto: ' ', terminoPrevisto: '', observacoes: '' };
    expect(documento(o)).not.toContain('Informações');
    expect(detalhado(o)).not.toContain('Informações');
  });

  it('imprime todas as linhas de uma observação que atravessa páginas', async () => {
    const linhas = Array.from({ length: 90 }, (_, i) => `Trecho ${String(i + 1)} da observação.`);
    const o = { ...orcamento(), observacoes: linhas.join('\n') };
    const pdf = await gerarPdf(o, HOJE);
    const paginas = paginasDoPdf(Buffer.from(await pdf.arrayBuffer()), { preservarEspacos: true });
    const primeira = paginas.findIndex((pagina) => pagina.includes('Trecho 1 da observação.'));
    const ultima = paginas.findIndex((pagina) => pagina.includes('Trecho 90 da observação.'));
    expect(primeira).toBeGreaterThanOrEqual(0);
    expect(ultima).toBeGreaterThan(primeira);
    const literal = paginas.join('');
    for (const linha of linhas) expect(literal).toContain(linha);
  }, 30_000);

  it('imprime Pix de 36 caracteres, e-mail de 45, telefone e link sem alterar o texto', async () => {
    const pix = '550e8400-e29b-41d4-a716-446655440000';
    const email = 'pagamentos.exemplo.profissional@teste.invalid';
    const telefone = '+55-11-90000-0000';
    const link = 'https://teste.invalid/confirmar-pagamento';
    const o = orcamento();
    o.condicoesPagamento = `50% no início. Pix: ${pix} | E-mail: ${email}`;
    o.observacoes = `Confirme em ${link}`;
    o.prestador = { ...o.prestador, documento: pix, contato: telefone };
    o.cliente = { ...o.cliente, contato: email };

    expect(pix).toHaveLength(36);
    expect(email).toHaveLength(45);
    expect(paresDeInformacoes(o)).toEqual(expect.arrayContaining([
      ['Condições de pagamento:', o.condicoesPagamento], ['Observações:', o.observacoes],
    ]));
    const d = montarDocumento(o, calcular(o), HOJE);
    for (const campo of [o.condicoesPagamento, o.observacoes]) {
      const celula = comChave(d.content, 'colSpan').find((no) => textos(no).join('').includes(campo));
      expect(celula).toMatchObject({ colSpan: 2, stack: [{ bold: true }, { fontSize: 11 }] });
    }

    const pdf = await gerarPdf(o, HOJE);
    const literal = textoDoPdf(Buffer.from(await pdf.arrayBuffer()), { preservarEspacos: true });
    expect(literal.split(pix)).toHaveLength(3);
    expect(literal.split(email)).toHaveLength(3);
    expect(literal).toContain(telefone);
    expect(literal).toContain(link);
  }, 30_000);

  it('põe total, mão de obra, materiais e validade no resumo, com Valor só no detalhado', () => {
    const o = { ...orcamento(), valorFinal: 123_456_789 };
    const r = calcular(o);
    const d = montarDocumento(o, r, HOJE);
    const blocos = d.content as unknown[];
    const indice = blocos.findIndex((bloco) => textos(bloco).includes('Total'));
    expect(textos(blocos[indice - 1]).join(' ')).toContain(`Nº ${o.id.slice(0, 8)} · 02/01/2000`);
    expect(textos(blocos[indice])).toEqual(expect.arrayContaining([
      'Total', 'R$ 1.234.567,89', 'Mão de obra', 'R$ 1.234.467,89', 'Materiais', 'R$ 100,00', 'Validade', '10 dias',
    ]));
    expect(textos(blocos[indice])).not.toContain('Prazo estimado');
    expect(textos(blocos[indice + 1])).toContain('Cliente');
    expect(textos(d.content).filter((t) => t === 'R$ 1.234.567,89')).toHaveLength(1);
    expect(textos(d.content).filter((t) => t === '10 dias')).toHaveLength(1);
    expect(textos(d.content)).not.toContain('Valor');

    const comDetalhes = detalhado(o);
    expect(comDetalhes).toContain('Valor');
    expect(comDetalhes.filter((t) => t === 'R$ 1.234.567,89')).toHaveLength(2);
    expect(comDetalhes.filter((t) => t === 'Mão de obra')).toHaveLength(1);
    const definicaoDetalhada = montarDocumento(o, r, HOJE, { detalhado: true });
    const quadroValor = comChave(definicaoDetalhada.content, 'table')
      .find((no) => textos(no).includes('total'));
    expect(quadroValor).toMatchObject({ table: { widths: [227, 120] } });
    expect(typeof d.footer).toBe('function');
    if (typeof d.footer === 'function') {
      expect(textos(d.footer(2, 3, { width: 419, height: 595, orientation: 'portrait' })))
        .toEqual(expect.arrayContaining([`Nº ${o.id.slice(0, 8)}`, 'Página 2 de 3']));
    }
  });

  it('deixa os avisos de orçamento incompleto e preliminar junto do resumo', () => {
    const o = orcamento();
    const r = { ...calcular(o), total: null, incertezaPct: 10 };
    const d = montarDocumento(o, r, HOJE);
    const blocos = d.content as unknown[];
    const indice = blocos.findIndex((bloco) => textos(bloco).includes('Total'));
    expect(textos(blocos[indice])).toContain('pendente');
    expect(blocos[indice + 1]).toHaveProperty('table');
    expect(textos(blocos[indice + 1])).toContain('ORÇAMENTO INCOMPLETO: há itens pendentes.');
    expect(blocos[indice + 2]).toHaveProperty('table');
    expect(textos(blocos[indice + 2])).toContain(
      'Orçamento preliminar, sujeito à confirmação das medidas no local.',
    );
  });

  it('evita títulos órfãos e mantém Informações com a primeira linha', () => {
    const o = orcamento();
    const d = montarDocumento(o, calcular(o), HOJE);
    const titulo = comChave(d.content, 'headlineLevel').find((no) => no.text === 'Ambientes e serviços');
    expect(titulo).toMatchObject({ headlineLevel: 1 });
    const no = (texto: string, nivel?: number): Node => ({
      text: texto, headlineLevel: nivel, pageNumbers: [1], pages: 2, stack: false,
      startPosition: {
        pageNumber: 1, pageOrientation: 'portrait', pageInnerHeight: 544, pageInnerWidth: 371,
        left: 24, top: 19, verticalRatio: 0, horizontalRatio: 0,
      },
    });
    const depois = (seguintes: Node[]) => ({
      getFollowingNodesOnPage: () => seguintes,
      getPreviousNodesOnPage: () => [],
      getNodesOnNextPage: () => [],
    });
    const nivel = typeof titulo?.headlineLevel === 'number' ? titulo.headlineLevel : undefined;
    const cabeca = no('Ambientes e serviços', nivel);
    expect(d.pageBreakBefore?.(cabeca, depois([]))).toBe(true);
    expect(d.pageBreakBefore?.(cabeca, depois([no('Área de serviço', 1)]))).toBe(true);
    expect(d.pageBreakBefore?.(cabeca, depois([no('Pintura fictícia')]))).toBe(false);
    expect(d.pageBreakBefore?.(no('Pintura fictícia'), depois([]))).toBe(false);
    const informacoes = comChave(d.content, 'table').find((bloco) => textos(bloco).includes('Informações'));
    expect(informacoes).toMatchObject({ table: { headerRows: 1, keepWithHeaderRows: 1 } });
  });

  it('mantém um ambiente curto inteiro e deixa um ambiente longo continuar', () => {
    const o = orcamento();
    const blocoDaArea = (dados: Orcamento) => {
      const d = montarDocumento(dados, calcular(dados), HOJE);
      return comChave(d.content, 'unbreakable').find((no) => textos(no).includes('Área de serviço'));
    };
    expect(blocoDaArea(o)).toMatchObject({ unbreakable: true });
    const [pintura] = o.servicos;
    o.servicos = Array.from({ length: 20 }, (_, i) => ({
      ...pintura, id: String(i), nome: `Pintura ${String(i)}`,
    }));
    expect(blocoDaArea(o)).toMatchObject({ unbreakable: false });
  });

  /** Uma casa comum: dois cômodos, as paredes de fora e as portas. */
  const casaComum = (): Orcamento => {
    const porM2 = { modo: 'm2', preco: digitado(1000) } as const;
    const item = (id: string, catalogoId: string, ambienteId: string, parteArea = 1) =>
      servico(`${ambienteId}-${id}`, {
        catalogoId,
        ambienteId,
        parteArea,
        superficie: ambienteId === 'fora' || ambienteId === 'portas' ? 'area' : 'paredes',
        maoDeObra: porM2,
      });
    const preparos = (ambienteId: string) => [
      item('limpeza', 'limpeza-parede', ambienteId, 0.25),
      item('raspagem', 'raspagem', ambienteId, 0.25),
      item('fundo', 'fundo-preparador', ambienteId, 0.25),
      item('massa', 'massa-corrida', ambienteId, 0.25),
    ];
    const doComodo = (ambienteId: string) => [
      { ...item('lona', 'protecao-piso', ambienteId), superficie: 'piso' as const },
      ...preparos(ambienteId),
      {
        ...item('pintura', 'pintura-parede-interna', ambienteId),
        consumos: [{ insumoId: 'i', porDemaoM2: 0.1 }],
      },
      { ...item('teto', 'pintura-teto', ambienteId), superficie: 'teto' as const },
      { ...item('fim', 'limpeza-final', ambienteId), superficie: 'piso' as const },
    ];
    const comodo = { tipo: 'comodo', comprimentoM: 3, larguraM: 3, peDireitoM: 2.6 } as const;
    return {
      ...orcamento(),
      guia: {
        ...novasRespostas(),
        imovel: 'casa',
        elementos: ['paredes-externas', 'paredes-internas', 'tetos', 'portas'],
        pecas: [{
          id: 'portas', elemento: 'portas', quantidade: 2, larguraM: 1.25, alturaM: 2,
          material: 'madeira', forma: 'sem-batente', estado: 'boa', acabamento: 'esmalte',
        }],
      },
      ambientes: [
        { id: 'c1', nome: 'Quarto', medidas: comodo, vaos: [] },
        { id: 'c2', nome: 'Cozinha', medidas: comodo, vaos: [] },
        { id: 'fora', nome: 'Paredes de fora', medidas: { tipo: 'area', areaM2: 17 }, vaos: [] },
        { id: 'portas', nome: 'Portas', medidas: { tipo: 'area', areaM2: 5 }, vaos: [] },
      ],
      servicos: [
        ...doComodo('c1'),
        ...doComodo('c2'),
        ...preparos('fora'),
        item('pintura', 'pintura-parede-externa', 'fora'),
        item('lixa', 'lixamento-madeira', 'portas'),
        item('esmalte', 'esmalte-madeira', 'portas'),
      ],
      horasFixas: [
        { id: 'h', descricao: 'Arrastar e cobrir os móveis', horasPintor: 2, horasAjudante: 0 },
      ],
      funcoes: [{ id: 'sinapi:88310', nome: 'Pintor', precoHora: digitado(3000) }],
      extras: [],
    };
  };

  it('a proposta simples de uma casa comum com portas de madeira cabe em uma página', async () => {
    const o = { ...casaComum(), condicoesPagamento: '', inicioPrevisto: '', observacoes: '' };
    const d = montarDocumento(o, calcular(o), HOJE);
    expect(comChave(d.content, 'headlineLevel')).toContainEqual({
      text: ['Portas', { text: ' · Material: madeira · Acabamento: esmalte', style: 'detalhe', bold: false }],
      style: 'ambiente', headlineLevel: 1,
    });
    const arquivo = await gerarPdf(o, HOJE);
    const paginas = (await arquivo.text()).match(/\/Type \/Page\b/g);
    expect(paginas).toHaveLength(1);
    expect(await textoSemRodape(arquivo, o.id)).toContain('Portas · Material: madeira · Acabamento: esmalte');
  }, 30_000);

  const diagnostico = {
    condicoes: [{ condicao: 'umidade', parte: 25 }],
    brilho: false,
    liso: false,
    cor: 'parecida',
    corNova: 'Branco',
  } as const;

  const respostas: RespostasGuia = {
    teto: null,
    imovel: 'casa',
    elementos: ['paredes-internas'],
    jeitoDeMedir: 'olho',
    comodos: [],
    paredes: { ...diagnostico, condicoes: [...diagnostico.condicoes] },
    externas: [],
    pecas: [],
    pisoM2: null,
    moveis: null,
    horasMoveis: null,
    consertoAntes: true,
    horasBuracos: null,
    protegerPiso: null,
    execucao: null,
    andaime: null,
    materiais: null,
    respondidas: [],
    descartados: [],
  };

  const duasCores = (): Orcamento => {
    const o = doisComodos();
    o.guia = { ...respostas, comodos: [comodoDoGuia('c1', 'Areia'), comodoDoGuia('c2', 'Azul')] };
    o.ambientes = o.ambientes.map((a) => ({
      ...a, medidas: { tipo: 'direto', paredesM2: 7, tetoM2: null },
    }));
    o.servicos = o.servicos.filter((s) => s.catalogoId === 'pintura-parede-interna').map((s) => ({
      ...s, consumos: [{ insumoId: 'sinapi:7356', porDemaoM2: 0.11425 }],
    }));
    o.insumos = [{
      id: 'sinapi:7356', nome: 'Tinta branca', unidade: 'L', perdaPct: 0,
      embalagens: [{ id: 'galao', tamanho: 3.6, preco: digitado(9000) }],
    }];
    return o;
  };

  it('o PDF detalhado atribui cada galão à sua cor e a proposta cobra os dois', () => {
    const o = duasCores();
    const t = detalhado(o);
    for (const cor of ['Areia', 'Azul']) {
      expect(t).toContain(`parede: ${cor} – 1 galão de 3,6 L (precisa de 1,6 L)`);
    }
    expect(t.filter((x) => x === '1 × embalagem de 3,6 L a R$ 90,00')).toHaveLength(2);
    expect(documento(o)).toContain('R$ 180,00');
  });

  it('a lista e o detalhado mantêm as latas cotadas de 1 L em cada cor', () => {
    const o = duasCores();
    o.insumos = o.insumos.map((i) => ({
      ...i,
      embalagens: [{
        id: 'lata', tamanho: 1,
        preco: { centavos: 3196, origem: { tipo: 'ia', provedor: 'openai', data: HOJE, url: null } },
      }],
    }));
    const r = calcular(o);
    expect(r.subtotalMateriais).toBe(12_784);
    const lista = textos(montarLista(o, r, HOJE).content);
    const t = detalhado(o);
    for (const cor of ['Areia', 'Azul']) {
      expect(lista.join(' ')).toContain(`Tinta, parede: ${cor} 2 latas de 1 L (precisa de 1,6 L)`);
      expect(t).toContain(`parede: ${cor} – 2 latas de 1 L (precisa de 1,6 L)`);
    }
    expect(t.filter((x) => x === '2 × embalagem de 1 L a R$ 31,96')).toHaveLength(2);
    expect(t.join(' ')).not.toContain('0,9 L');
  });

  it('só o teto pintado leva a cor do cômodo na proposta, na lista e no detalhado', () => {
    const o = quarto();
    o.guia = { ...respostas, elementos: ['tetos'], comodos: [comodoDoGuia('c1', 'Azul céu')] };
    o.servicos = [servico('teto', {
      catalogoId: 'pintura-teto', superficie: 'teto',
      consumos: [{ insumoId: 'sinapi:7356', porDemaoM2: 0.1 }],
    })];
    o.insumos = orcamento().insumos.map((i) => ({ ...i, id: 'sinapi:7356' }));
    o.extras = orcamento().extras;
    expect(documento(o)).toContain('Cor: Azul céu');
    expect(detalhado(o)).toContain('teto: Azul céu – 1 lata de 10 L (precisa de 1,8 L)');
    expect(textos(montarLista(o, calcular(o), HOJE).content).join(' ')).toContain(
      'Tinta fictícia, teto: Azul céu 1 lata de 10 L (precisa de 1,8 L)',
    );
  });

  it('identifica o teto excluído na proposta e reserva o alerta de custo ao profissional', () => {
    const o = quarto();
    o.guia = {
      ...respostas,
      elementos: ['paredes-internas', 'tetos'],
      paredes: null,
      teto: 'umidade',
      consertoAntes: false,
      comodos: [{ ...comodoDoGuia('c1', ''), tipo: 'banheiro', nome: 'Banheiro' }],
    };
    o.ambientes = o.ambientes.map((a) => ({ ...a, nome: 'Banheiro' }));
    o.servicos = o.servicos.filter((s) => s.superficie !== 'teto');
    o.extras = orcamento().extras;
    o.valorFinal = 1000;
    const fora = 'Não inclui a pintura do teto do banheiro: antes é preciso consertar a umidade.';
    const custo = 'Esse valor não cobre os custos e a sua diária.';
    expect(avisosDaProposta(o, calcular(o))).toEqual([fora, custo]);
    expect(documento(o)).toContain(fora);
    expect(documento(o)).not.toContain(custo);
    o.guia.consertoAntes = true;
    o.valorFinal = calcular(o).minimo;
    expect(avisosDaProposta(o, calcular(o))).toEqual([]);
  });

  it('avisa da umidade, da medida aproximada e diz a cor', () => {
    const o = quarto();
    o.ambientes = o.ambientes.map((a) => ({
      ...a,
      incerteza: { paredesPct: 15, tetoPct: 20 },
    }));
    const vaos = { quantidade: 0, larguraM: 0, alturaM: 0 };
    o.guia = {
      ...respostas,
      comodos: [
        {
          id: 'c1',
          tipo: 'quarto',
          nome: 'Quarto',
          tamanho: null,
          portas: vaos,
          janelas: vaos,
          azulejoAteM: null,
        },
      ],
    };
    const tudo = documento(o).join('\n');

    expect(tudo).toContain('Orçamento preliminar, sujeito à confirmação das medidas no local.');
    expect(tudo).toContain('O conserto da umidade não está incluído');
    expect(tudo).toContain('Cor: Branco');
  });

  it.each<[string, string | undefined, string[]]>([
    ['sem cor própria, a geral', undefined, ['Cor: Branco']],
    ['a cor só do cômodo', 'Areia', ['Cor: Areia']],
    ['definir depois só neste cômodo', '', []],
  ])('cor do cômodo: %s', (_, corNova, linhas) => {
    const vaos = { quantidade: 0, larguraM: 0, alturaM: 0 };
    const o = quarto();
    o.guia = {
      ...respostas,
      comodos: [
        {
          id: 'c1',
          tipo: 'quarto',
          nome: 'Quarto',
          tamanho: null,
          portas: vaos,
          janelas: vaos,
          azulejoAteM: null,
          ...(corNova === undefined ? {} : { corNova }),
        },
      ],
    };

    expect(documento(o).filter((t) => t.startsWith('Cor:'))).toEqual(linhas);
  });

  const comQuarto = (guia: Partial<RespostasGuia>): Orcamento => {
    const vaos = { quantidade: 0, larguraM: 0, alturaM: 0 };
    const comodo = { id: 'c1', tipo: 'quarto', nome: 'Quarto', tamanho: null } as const;
    return {
      ...quarto(),
      guia: {
        ...respostas,
        comodos: [{ ...comodo, portas: vaos, janelas: vaos, azulejoAteM: null }],
        ...guia,
      },
    };
  };

  it('traz o logo no alto da proposta, do detalhado e da lista', () => {
    const o = comQuarto({ imovel: 'casa' });
    const r = calcular(o);
    for (const d of [
      montarDocumento(o, r, HOJE),
      montarDocumento(o, r, HOJE, { detalhado: true }),
      montarLista(o, r, HOJE),
    ]) {
      const logos = comChave(d.content, 'svg');
      expect(logos).toHaveLength(1);
      expect(logos[0]?.svg).toContain('<svg');
    }
  });

  it('o lixamento do brilho no resto da parede não aparece como conserto', () => {
    const o = quarto();
    const [base] = o.servicos;
    if (!base) throw new Error('sem serviço');
    o.servicos = [
      { ...base, id: 'm', catalogoId: 'massa-corrida', superficie: 'paredes', parteArea: 0.25 },
      { ...base, id: 'l', catalogoId: 'lixamento-parede', superficie: 'paredes', parteArea: 0.75 },
    ];
    const t = documento(o);
    expect(t).toContain('Lixamento em cerca de 75% da parede');
    expect(t).toContain('Massa e lixamento nos pontos com defeito (cerca de 25% da parede)');
  });

  it('destaca o profissional e reúne o título menor com o tipo de imóvel', () => {
    const o = comQuarto({ imovel: 'casa' });
    const d = montarDocumento(o, calcular(o), HOJE);
    expect(d.styles?.subtitulo).toMatchObject({ fontSize: 13, margin: [0, 4, 0, 0] });
    expect(comChave(d.content, 'text')).toEqual(expect.arrayContaining([
      { text: 'Prestador Fictício', style: 'prestador' },
      {
        text: ['Orçamento de pintura', ' · ', { text: 'Pintura de casa', fontSize: 11, bold: false }],
        style: 'subtitulo',
      },
    ]));

    o.prestador.nome = '';
    expect(comChave(montarDocumento(o, calcular(o), HOJE).content, 'text')).toContainEqual({
      text: 'Orçamento de pintura', style: 'titulo',
    });
  });

  it.each<[RespostasGuia['imovel'], string[]]>([
    ['casa', ['Pintura de casa']],
    ['apartamento', ['Pintura de apartamento']],
    ['comercio', ['Pintura de comércio']],
    ['outro', []],
    [null, []],
  ])('subtítulo pelo tipo de imóvel: %s', (imovel, linhas) => {
    const t = documento(comQuarto({ imovel }));
    expect(t.filter((x) => x.startsWith('Pintura de '))).toEqual(linhas);
  });

  it.each<[RespostasGuia['teto'], boolean]>([
    ['umidade', true],
    ['bom', false],
  ])('parede boa e teto %s: aviso do conserto = %s', (teto, avisa) => {
    const o = comQuarto({
      elementos: ['paredes-internas', 'tetos'],
      paredes: { condicoes: [], brilho: false, liso: false, cor: 'parecida' },
      teto,
    });
    expect(documento(o).join('\n').includes('O conserto da umidade')).toBe(avisa);
  });

  it('com equipe, o prazo são os dias de obra', () => {
    const o = quarto();
    o.equipe = {
      voce: 20_000,
      outros: [],
      transporteDia: 0,
      alimentacaoDia: 0,
      despesasDia: 0,
      jornadaH: 8,
      rendimentoExtraPct: 80,
      diasInformados: 3,
    };
    const tudo = documento(o).join('\n');

    expect(documento(o).filter((t) => t === '3 dias de obra')).toHaveLength(1);
    expect(tudo).not.toContain('Prazo estimado:');
    expect(tudo).not.toContain('Término previsto');
  });

  it('material do cliente: diz o que comprar e não separa valores', () => {
    const o = orcamento();
    o.insumos = o.insumos.map((i) => ({ ...i, fornecedor: 'cliente' }));
    const t = documento(o);

    expect(t).toEqual(
      expect.arrayContaining([
        'Materiais não incluídos no valor: são comprados pelo cliente.',
        'São eles: Tinta fictícia.',
      ]),
    );
    expect(t).not.toContain('Mão de obra');
    expect(detalhado(o)).toEqual(expect.arrayContaining(['Comprado pelo cliente', '—']));
  });

  it('valor final abaixo do material: só o total, e o detalhado vira proposta', () => {
    const o: Orcamento = { ...orcamento(), valorFinal: 8000 };
    const t = documento(o);

    expect(t).toContain('R$ 80,00');
    expect(t).not.toContain('Mão de obra');
    expect(t).not.toContain('R$ 100,00');
    expect(podeDetalhar(o, calcular(o))).toBe(false);
    expect(detalhado(o)).toEqual(t);
  });

  it('deixa o pdfmake quebrar uma palavra de 200 letras sem inserir espaços', async () => {
    const palavra = 'W'.repeat(200);
    const o = { ...orcamento(), observacoes: palavra };
    const d = montarDocumento(o, calcular(o), HOJE);
    expect(comChave(d.content, 'text')).toContainEqual({ text: palavra, fontSize: 11 });
    const pdf = await gerarPdf(o, HOJE);
    expect(textoDoPdf(Buffer.from(await pdf.arrayBuffer()), { preservarEspacos: true })).toContain(palavra);
  }, 30_000);

  it('com pendência, não apresenta zero no lugar do preço', () => {
    const o = orcamento();
    o.extras = [{ id: 'x', descricao: 'Sem preço', quantidade: 1, preco: digitado(null) }];

    for (const t of [documento(o), detalhado(o)]) {
      expect(t).toContain('pendente');
      expect(t).toContain('ORÇAMENTO INCOMPLETO: há itens pendentes.');
      expect(t).not.toContain('R$ 0,00');
    }
  });

  it('usa página estreita para leitura no celular', () => {
    const d = montarDocumento(orcamento(), calcular(orcamento()), HOJE);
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

describe('PDF detalhado', () => {
  it('mostra quantidades e preços, com a mão de obra numa linha só', () => {
    const t = detalhado(orcamento());

    expect(t.join('\n')).toContain('Pintura fictícia · 10 m² · 1 demão');
    expect(t.join('\n')).toContain('1 × embalagem de 10 L a R$ 100,00');
    // 423,50 − 100,00 de material − 50,00 de extras
    expect(t).toEqual(
      expect.arrayContaining(['Mão de obra', 'R$ 273,50', 'R$ 100,00', 'R$ 50,00', 'R$ 423,50']),
    );
    expect(t.join('\n')).not.toContain('R$ 20,00');
  });

  it('põe os preparos antes da pintura, sem "1 demão" onde não diz nada', () => {
    const pecas = (id: string, catalogoId: string, demaos: number): Servico => ({
      id,
      catalogoId,
      nome: `Item ${id}`,
      ambienteId: 'a',
      superficie: 'area',
      demaos,
      demaosPadrao: demaos,
      consumos: [],
      horas: [],
      maoDeObra: { modo: 'm2', preco: digitado(1000) },
    });
    const o = orcamento();
    o.servicos = [
      pecas('pintura', 'pintura-parede-externa', 2),
      pecas('fundo', 'fundo-preparador', 1),
      pecas('lixa', 'lixamento-parede', 1),
      pecas('raspagem', 'raspagem', 1),
      pecas('limpeza', 'limpeza-parede', 1),
      pecas('lona', 'protecao-piso', 1),
    ];
    const linhas = [
      'Item lona · 10 m²',
      'Item limpeza · 10 m²',
      'Item raspagem · 10 m²',
      'Item lixa · 10 m²',
      'Item fundo · 10 m² · 1 demão',
      'Item pintura · 10 m² · 2 demãos',
    ];
    const t = detalhado(o);
    const inicio = t.indexOf(linhas[0]!);
    expect(t.slice(inicio, inicio + linhas.length)).toEqual(linhas);
  });

  it('a quantidade necessária tem uma casa, para cima', () => {
    const o = orcamento();
    o.servicos = o.servicos.map((s) => ({
      ...s,
      consumos: [{ insumoId: 'i', porDemaoM2: 2.22331 }],
    }));
    expect(detalhado(o)).toContain('Necessário: 22,3 L');
  });

  it.each<[number, number, string]>([
    [1.5, 1.1, 'paredes acima do azulejo (1,5 m)'],
    // Até o teto não sobra parede: o cômodo mostra a sua altura.
    [99, 2.6, 'pé-direito 2,6 m'],
  ])('azulejo até %d m', (azulejoAteM, peDireitoM, texto) => {
    const vaos = { quantidade: 0, larguraM: 0, alturaM: 0 };
    const o = orcamento();
    o.servicos = o.servicos.map((s) => ({ ...s, superficie: 'paredes' }));
    o.ambientes = [
      {
        id: 'a',
        nome: 'Cozinha',
        medidas: { tipo: 'comodo', comprimentoM: 3, larguraM: 3, peDireitoM },
        vaos: [],
      },
    ];
    o.guia = {
      teto: null,
      imovel: 'casa',
      elementos: ['paredes-internas'],
      jeitoDeMedir: 'medidas',
      comodos: [
        {
          id: 'a',
          tipo: 'cozinha',
          nome: 'Cozinha',
          tamanho: { modo: 'medidas', comprimentoM: 3, larguraM: 3, alturaM: 2.6 },
          portas: vaos,
          janelas: vaos,
          azulejoAteM,
        },
      ],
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
    };
    expect(detalhado(o)).toContain(`3 × 3 m, ${texto}`);
  });

  it('faz a tabela de materiais com cabeçalho repetido, três colunas e fios finos', () => {
    interface Quadro {
      table: { body: unknown[] };
      layout: { hLineWidth: (i: number, no: unknown) => number; hLineColor: () => string };
    }
    const o = orcamento();
    const d = montarDocumento(o, calcular(o), HOJE, { detalhado: true });
    const tabelas = comChave(d.content, 'table');
    expect(tabelas).toHaveLength(5); // resumo, materiais, extras, valor e informações

    const material = tabelas.find((q) => textos(q).includes('Quantidade e preço'));
    expect(textos(d.content)).toContain('Custo dos materiais');
    expect(material).toMatchObject({
      table: { headerRows: 1, keepWithHeaderRows: 1, dontBreakRows: true, widths: [141, 112, 82] },
    });
    const corpo = (material?.table as Quadro['table']).body;
    expect(corpo[0]).toMatchObject([
      { text: 'Material' }, { text: 'Quantidade e preço' }, { text: 'Valor', alignment: 'right' },
    ]);
    expect(corpo[1]).toMatchObject([
      { stack: [{ text: 'Tinta fictícia' }, { text: 'Necessário: 10\u00a0L' }] },
      { stack: [expect.stringMatching(/^1 × embalagem de 10\u00a0L a R\$\u00a0100,00$/)] },
      { alignment: 'right' },
    ]);
    expect(textos(corpo[1])).toContain('R$ 100,00');
    for (const q of tabelas.slice(1) as unknown as Quadro[]) {
      const dentro = q.table.body.slice(1).map((_, i) => q.layout.hLineWidth(i + 1, q));
      expect(dentro.every((largura) => largura === 0.5)).toBe(true);
      expect(q.layout.hLineColor()).toBe('#D8D3D0');
    }
  });

  it('mostra medida direta e piso', () => {
    const o = orcamento();
    o.ambientes = [
      { id: 'a', nome: 'Sala', medidas: { tipo: 'direto', paredesM2: 30, tetoM2: 12 }, vaos: [] },
    ];
    o.servicos = o.servicos.map((s) => ({ ...s, superficie: 'piso' }));
    const tudo = detalhado(o).join('\n');

    expect(tudo).toContain('Área informada: paredes 30 m², teto e piso 12 m²');
    expect(tudo).toContain('Pintura fictícia · piso · 12 m²');
  });

  it('mantém demãos, unidades e moeda juntas no texto gerado', () => {
    const o = orcamento();
    o.servicos[0]!.demaos = 2;
    o.ambientes[0]!.medidas = { tipo: 'area', areaM2: 4.2 };
    const d = montarDocumento(o, calcular(o), HOJE, { detalhado: true });
    const bruto = textosBrutos(d.content);
    expect(bruto).toContain('Pintura fictícia · 4,2\u00a0m² · 2\u00a0demãos');
    expect(bruto).toContain('Área informada: 4,2\u00a0m²');
    expect(bruto).toContain('R$\u00a0100,00');
  });

  it('mostra o deslocamento como dias × custo, sem o veículo; a proposta não o mostra', () => {
    const dados = {
      kmIdaVolta: 37,
      kmEstimado: true,
      consumoKmPorL: 13,
      precoLitro: 689,
      outrosPorDia: 0,
    };
    // 37 ÷ 13 × R$ 6,89 = R$ 19,61 por dia; 3 dias = R$ 58,83.
    const o = aplicarDeslocamento(orcamento(), dados, 3, HOJE);
    const tres = detalhado(o);
    expect(tres).toEqual(expect.arrayContaining(['Deslocamento', '3 dias × R$ 19,61', 'R$ 58,83']));
    expect(tres.join('\n')).not.toMatch(/km|combust|6,89/i);
    expect(documento(o).join('\n')).not.toMatch(/Deslocamento|19,61/);

    const um = detalhado(aplicarDeslocamento(orcamento(), dados, 1, HOJE));
    expect(um).toContain('1 dia × R$ 19,61');
  });
});

describe('o que nunca vai para o cliente', () => {
  /** Preços de tabela, de loja e de IA, equipe, despesas, reserva e lucro. */
  const completo = (): Orcamento => {
    let o: Orcamento = { ...orcamento(), servicos: [], insumos: [] };
    o = aplicarRegiao(o, { cidade: 'São Fictício', uf: 'SP', coords: null });
    o = adicionarServico(o, 'pintura-parede-interna', 'a', 'area');
    const origem = { url: 'https://loja.example/item', data: HOJE };
    return {
      ...o,
      extras: [
        {
          id: 'x',
          descricao: 'Item de loja',
          quantidade: 1,
          preco: { centavos: 100, origem: { tipo: 'loja', nome: 'Fictícia', ...origem } },
        },
        {
          id: 'y',
          descricao: 'Outro item',
          quantidade: 1,
          preco: { centavos: 100, origem: { tipo: 'ia', provedor: 'anthropic', ...origem } },
        },
      ],
      percentuais: { despesasPct: 4, impostoPct: 5, lucroPct: 7.4, reservaPct: 10 },
      equipe: {
        voce: 20_000,
        outros: [{ id: 'a', funcao: 'ajudante', quantidade: 1, diaria: 10_000 }],
        transporteDia: 1000,
        alimentacaoDia: 1500,
        despesasDia: 700,
        jornadaH: 8,
        rendimentoExtraPct: 80,
        diasInformados: null,
      },
    };
  };

  it.each([false, true])('detalhado = %s: sem origem, custos da equipe ou margem', (opcao) => {
    const o = completo();
    const r = calcular(o);
    expect(r.total).not.toBeNull();
    const tudo = JSON.stringify(montarDocumento(o, r, HOJE, { detalhado: opcao }));

    expect(tudo).not.toMatch(
      /Informado pelo|Estimativa|SINAPI|Pesquisado|caixa\.gov|loja\.example|Loja Fictícia/,
    );
    expect(tudo).not.toMatch(/diária|reserva|lucro|despesa|valor\/hora|por hora|imposto/i);
    expect(tudo).not.toMatch(/Transporte|Alimentação|Pintor|Servente|Ajudante/);
  });

  it('mão de obra e materiais somam o total', () => {
    const o = completo();
    const r = calcular(o);
    expect(documento(o)).toEqual(
      expect.arrayContaining([
        reais(r.total! - r.subtotalMateriais),
        reais(r.subtotalMateriais),
        reais(r.total!),
      ]),
    );
  });
});

describe('lista de compras em PDF', () => {
  it('não tem preço, endereço nem telefone', () => {
    const o = orcamento();
    o.cliente = { ...o.cliente, contato: '(11) 90000-0000' };
    const d = montarLista(o, calcular(o), HOJE);
    const tudo = textos(d.content).join(' ');
    const lista = comChave(d.content, 'table').find((q) => textos(q).includes('Eu compro'));

    expect(tudo).toContain('Eu compro');
    expect(lista).toMatchObject({
      margin: [0, 5, 0, 0],
      table: {
        widths: [12, 191, 132],
        body: [
          [{ text: 'Eu compro', colSpan: 3 }, {}, {}],
          [{ canvas: [{ type: 'rect', w: 8, h: 8 }] }, { text: 'Tinta fictícia' }, { text: '1\u00a0lata de 10\u00a0L (precisa de 10\u00a0L)' }],
        ],
      },
    });
    expect(tudo).toContain('Tinta fictícia 1 lata de 10 L');
    expect(tudo).not.toMatch(/R\$|Rua Imaginária|90000/);
  });

  it('gera o arquivo, e recusa quando as quantidades não estão certas', async () => {
    const agora = new Date(2000, 0, 2, 9, 5, 7);
    const arquivo = await gerarPdfLista(orcamento(), HOJE, agora);
    expect(arquivo.name).toBe('lista-de-compras-joao-ficticio-2000-01-02-090507.pdf');
    expect(await arquivo.slice(0, 5).text()).toBe('%PDF-');

    const o = orcamento();
    o.ambientes = o.ambientes.map((a) => ({ ...a, medidas: { tipo: 'area', areaM2: 0 } }));
    await expect(gerarPdfLista(o, HOJE)).rejects.toThrow('quantidades');
  }, 30_000);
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
    const arquivo = await gerarPdf(orcamento(), '2000-01-02', { agora });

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
