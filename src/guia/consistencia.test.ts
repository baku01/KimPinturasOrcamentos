// Perfil, cidade, coordenadas e preços são FICTÍCIOS.
import { describe, expect, it } from 'vitest';
import { calcular } from '../calculo';
import { adicionarServico, novoExtra, novoOrcamento, removerServico } from '../padroes';
import type { Coordenadas, Orcamento, PerfilProfissional, Pessoa } from '../tipos';
import { verificar } from './consistencia';
import { vaosPadrao } from './medidas';
import { montar } from './montar';
import { novasRespostas } from './perguntas';
import type { AreaExterna, Condicao, Cor, Diagnostico, RespostasGuia } from './tipos';

const perfil: PerfilProfissional = {
  diaria: 20000,
  rendaMensal: null,
  diasMes: 20,
  transporteDia: 1000,
  alimentacaoDia: 2000,
  ajudantes: 0,
  diariaAjudante: null,
  jornadaH: 8,
  despesasMes: { ferramentas: 0, equipamentos: 0, outras: 0 },
  reservaPct: 10,
  lucroPct: 7.4,
  impostoPct: 0,
  rendimentoExtraPct: 80,
};

const diagnostico = (condicao: Condicao = 'conservada', cor: Cor = 'parecida'): Diagnostico => ({
  condicoes: [{ condicao, parte: 100 }],
  brilho: false,
  liso: false,
  cor,
});

const respostas = (extra: Partial<RespostasGuia> = {}): RespostasGuia => ({
  ...novasRespostas(),
  elementos: ['paredes-internas'],
  jeitoDeMedir: 'medidas',
  comodos: [
    {
      id: 'quarto-1',
      tipo: 'quarto',
      nome: 'Quarto',
      tamanho: { modo: 'medidas', comprimentoM: 3, larguraM: 4, alturaM: 2.5 },
      ...vaosPadrao('quarto'),
      azulejoAteM: null,
    },
  ],
  paredes: diagnostico(),
  moveis: 'vazio',
  protegerPiso: true,
  materiais: 'profissional',
  ...extra,
});

const muro = (alturaM: number): AreaExterna => ({
  id: 'muro',
  elemento: 'muro',
  nome: 'Muro',
  larguraM: 10,
  alturaM,
  areaM2: null,
  diagnostico: diagnostico(),
});

const montado = (r: RespostasGuia = respostas(), p: PerfilProfissional = perfil): Orcamento =>
  montar(novoOrcamento('2000-01-01'), r, p);

const refazer = (o: Orcamento, mudanca: Partial<RespostasGuia>): Orcamento =>
  montar(o, { ...(o.guia ?? novasRespostas()), ...mudanca }, perfil);

const comPrecos = (o: Orcamento): Orcamento => ({
  ...o,
  insumos: o.insumos.map((i) => ({
    ...i,
    embalagens: i.embalagens.map((e) => ({
      ...e,
      preco: { centavos: 1000, origem: { tipo: 'digitado' as const, data: '2000-01-01' } },
    })),
  })),
});

const daTabela = (o: Orcamento): Orcamento => ({
  ...o,
  insumos: o.insumos.map((i) => ({
    ...i,
    embalagens: i.embalagens.map((e) => ({
      ...e,
      preco: {
        centavos: 1000,
        origem: { tipo: 'referencia' as const, fonte: 'Fictícia', url: null, data: '2000-01-01' },
      },
    })),
  })),
});

const pintado = (corNova: string, extra: Partial<RespostasGuia> = {}): Orcamento =>
  daTabela(montado(respostas({ paredes: { ...diagnostico(), corNova }, ...extra })));

const BASE: Coordenadas = { lat: -23, lon: -46 };
const emObra = (o: Orcamento, lat: number): Orcamento => ({
  ...o,
  regiao: { cidade: 'Cidade fictícia', uf: 'SP', coords: { lat, lon: -46 } },
});

const alertas = (o: Orcamento) => verificar(o, calcular(o), BASE);
const tem = (o: Orcamento, id: string): boolean => alertas(o).some((a) => a.id.startsWith(id));

const servicoId = (o: Orcamento, catalogoId: string): string =>
  o.servicos.find((s) => s.catalogoId === catalogoId)?.id ?? '';

const demaos = (o: Orcamento, n: number): Orcamento => ({
  ...o,
  servicos: o.servicos.map((s) =>
    s.catalogoId === 'pintura-parede-interna' ? { ...s, demaos: n } : s,
  ),
});

const grande = respostas({
  jeitoDeMedir: 'direto',
  comodos: [
    {
      id: 'sala-1',
      tipo: 'sala',
      nome: 'Sala',
      tamanho: { modo: 'direto', paredesM2: 300, tetoM2: null },
      ...vaosPadrao('sala'),
      azulejoAteM: null,
    },
  ],
});

const dias = (o: Orcamento, diasInformados: number | null): Orcamento =>
  o.equipe ? { ...o, equipe: { ...o.equipe, diasInformados } } : o;

// [situação, id do alerta, orçamento com o problema, a correção]
const CASOS: [string, string, () => Orcamento, (o: Orcamento) => Orcamento][] = [
  [
    'imóvel com móveis sem proteção',
    'moveis',
    () => {
      const o = montado(respostas({ moveis: 'muitos' }));
      return removerServico(o, servicoId(o, 'protecao-piso'));
    },
    (o) => refazer(o, { horasMoveis: 2 }),
  ],
  [
    'móveis sem o tempo informado',
    'tempo-moveis',
    () => montado(respostas({ moveis: 'poucos' })),
    (o) => refazer(o, { horasMoveis: 1 }),
  ],
  [
    'buracos sem o tempo informado',
    'tempo-buracos',
    () => montado(respostas({ paredes: diagnostico('buracos') })),
    (o) => refazer(o, { horasBuracos: 2 }),
  ],
  [
    'descascando sem preparo',
    'falta:raspagem:quarto-1:paredes',
    () => {
      const o = montado(respostas({ paredes: diagnostico('descascando') }));
      return removerServico(o, servicoId(o, 'raspagem'));
    },
    (o) => adicionarServico(o, 'raspagem', 'quarto-1', 'paredes'),
  ],
  [
    'massa sem lixamento',
    'lixa:',
    () => {
      const o = montado(respostas({ paredes: diagnostico('muitas') }));
      return {
        ...o,
        servicos: o.servicos.map((s) => ({
          ...s,
          consumos: s.consumos.filter((c) => c.insumoId !== 'sinapi:3767'),
        })),
      };
    },
    (o) => adicionarServico(o, 'lixamento-parede', 'quarto-1', 'paredes'),
  ],
  [
    'mudança forte de cor sem demãos',
    'demaos:',
    () => demaos(montado(respostas({ paredes: diagnostico('conservada', 'viva') })), 2),
    (o) => demaos(o, 3),
  ],
  [
    'andaime sem custo',
    'andaime',
    () => {
      const r = respostas({ externas: [muro(4)], andaime: { alturaM: 4, meses: 1 } });
      return { ...montado(r), extras: [] };
    },
    (o) => ({ ...o, extras: [{ ...novoExtra('andaime-torre-aluguel', null), quantidade: 4 }] }),
  ],
  [
    'obra distante sem deslocamento',
    'deslocamento',
    () => emObra(montado(), -22),
    (o) => ({ ...o, extras: [{ ...novoExtra('deslocamento', null), quantidade: 1 }] }),
  ],
  [
    'ajudante sem remuneração',
    'ajudante',
    () => {
      const o = montado(respostas());
      const outros: Pessoa[] = [{ id: 'ajudante', funcao: 'ajudante', quantidade: 1, diaria: null }];
      return o.equipe ? { ...o, equipe: { ...o.equipe, outros } } : o;
    },
    (o) =>
      o.equipe
        ? {
            ...o,
            equipe: {
              ...o.equipe,
              outros: o.equipe.outros.map((p) => ({ ...p, diaria: 10000 })),
            },
          }
        : o,
  ],
  ['material sem preço', 'precos', () => montado(), comPrecos],
  ['cor nova com o preço da tinta branca', 'tinta-colorida', () => pintado('Areia'), comPrecos],
  [
    'umidade sem conserto',
    'umidade',
    () => montado(respostas({ paredes: diagnostico('umidade') })),
    (o) => refazer(o, { consertoAntes: true }),
  ],
  [
    'sem consumíveis',
    'consumiveis',
    () => {
      const o = montado();
      return removerServico(o, servicoId(o, 'protecao-piso'));
    },
    (o) => adicionarServico(o, 'protecao-piso', 'quarto-1', 'piso'),
  ],
  ['prazo curto demais', 'prazo', () => dias(montado(grande), 1), (o) => dias(o, null)],
  [
    'valor abaixo do custo',
    'valor',
    () => ({ ...comPrecos(montado()), valorFinal: 100 }),
    (o) => ({ ...o, valorFinal: calcular(o).recomendado }),
  ],
  [
    'altura de balancim',
    'balancim',
    () => montado(respostas({ externas: [muro(7)] })),
    (o) => refazer(o, { externas: [muro(3)] }),
  ],
];

describe('cada alerta dispara e some quando corrigido', () => {
  it.each(CASOS)('%s', (_, id, quebrar, corrigir) => {
    const o = quebrar();
    expect(tem(o, id)).toBe(true);
    expect(tem(corrigir(o), id)).toBe(false);
  });
});

describe('níveis e descarte', () => {
  it('sugestão descartada some; o indispensável não se descarta', () => {
    const r = respostas({ paredes: diagnostico('nova'), descartados: ['cura', 'precos'] });
    const o = montado(r);
    expect(tem(o, 'cura')).toBe(false);
    expect(alertas(o).find((a) => a.id === 'precos')?.nivel).toBe('indispensavel');
  });

  it('a falta de preparo oferece a inclusão do serviço', () => {
    const o = montado(respostas({ paredes: diagnostico('descascando') }));
    const sem = removerServico(o, servicoId(o, 'raspagem'));
    expect(alertas(sem).find((a) => a.id.startsWith('falta:'))?.acao).toEqual({
      rotulo: 'Incluir',
      tipo: 'incluir-servico',
      alvo: 'raspagem:quarto-1:paredes',
    });
  });

  it('quem não protege o piso não é avisado de proteção', () => {
    expect(tem(montado(respostas({ protegerPiso: false })), 'consumiveis')).toBe(false);
    const comMoveis = montado(respostas({ protegerPiso: false, moveis: 'muitos' }));
    expect(tem(comMoveis, 'moveis')).toBe(false);
    expect(tem(comMoveis, 'tempo-moveis')).toBe(true);
  });

  it.each<[string, number | null]>([
    ['com a área do piso', 12],
    ['sem a área do piso', null],
  ])('cômodo medido só pela área, %s: sem aviso de consumíveis', (_, tetoM2) => {
    const comodos = grande.comodos.map((c) => ({
      ...c,
      tamanho: { modo: 'direto' as const, paredesM2: 30, tetoM2 },
    }));
    expect(tem(montado({ ...grande, comodos }), 'consumiveis')).toBe(false);
  });

  it('umidade só no teto é dita como do teto', () => {
    const o = montado(respostas({ elementos: ['paredes-internas', 'tetos'], teto: 'umidade' }));
    expect(alertas(o).find((a) => a.id === 'umidade')?.texto).toMatch(/^teto de Quarto:/);
  });

  it('obra perto ou sem a base não pede deslocamento', () => {
    expect(tem(emObra(montado(), -23.1), 'deslocamento')).toBe(false);
    const longe = emObra(montado(), -22);
    expect(verificar(longe, calcular(longe)).map((a) => a.id)).not.toContain('deslocamento');
  });
});

describe('tinta colorida com o preço de tabela', () => {
  const soNoComodo = respostas().comodos.map((c) => ({ ...c, corNova: 'Areia' }));

  it.each<[string, () => Orcamento, boolean]>([
    ['cor escrita à mão', () => pintado('verde da casa'), true],
    ['cor só do cômodo', () => daTabela(montado(respostas({ comodos: soNoComodo }))), true],
    ['branco', () => pintado('Branco neve'), false],
    ['sem cor definida', () => daTabela(montado()), false],
    ['o cliente compra', () => pintado('Areia', { materiais: 'cliente' }), false],
  ])('%s: avisa = %s', (_, orcamento, avisa) => {
    expect(tem(orcamento(), 'tinta-colorida')).toBe(avisa);
  });

  it('a cotação por tamanho ainda avisa sobre o preço da branca', () => {
    const o = pintado('Azul');
    for (const i of o.insumos) {
      for (const e of i.embalagens) {
        e.preco.origem = { tipo: 'ia', provedor: 'openai', url: null, data: '2000-01-01' };
      }
    }
    expect(tem(o, 'tinta-colorida')).toBe(true);
    expect(tem(comPrecos(o), 'tinta-colorida')).toBe(false);
    for (const i of o.insumos) {
      for (const e of i.embalagens) {
        e.preco.origem = { tipo: 'loja', nome: 'Loja fictícia', url: null, data: '2000-01-01' };
      }
    }
    expect(tem(o, 'tinta-colorida')).toBe(false);
  });

  it('abre o item da tinta', () => {
    const alerta = alertas(pintado('Areia')).find((a) => a.id === 'tinta-colorida');
    expect(alerta).toMatchObject({
      nivel: 'sugestao',
      acao: { tipo: 'abrir-item', alvo: 'sinapi:7356' },
    });
  });
});
