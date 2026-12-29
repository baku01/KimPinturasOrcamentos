import { describe, expect, it } from 'vitest';
import dados from '../docs/pesquisa/dados-referencia.json';
import { calcular } from './calculo';
import {
  CATALOGO,
  EXTRAS_SUGERIDOS,
  NOMES_FUNCAO,
  NOMES_INSUMO,
  NOMES_SERVICO,
  PRESETS,
  REFERENCIA,
  adicionarServico,
  aplicarRegiao,
  jaTemServico,
  novoExtra,
  novoOrcamento,
  removerServico,
  superficiesDoServico,
} from './padroes';
import type { Ambiente, Orcamento, Preco, Regiao, Superficie } from './tipos';

// O tipo inferido do JSON varia de serviço para serviço; esta é a forma comum.
interface ServicoDoJson {
  id: string;
  sinapi_codigo: number | null;
  classe?: string;
  fonte: string;
  url: string;
  materiais: {
    sinapi_insumo: number | null;
    insumo_id?: string;
    descricao: string;
  }[];
  mao_de_obra_h_por_m2: { sinapi_composicao: number }[];
}
const SERVICOS: ServicoDoJson[] = dados.servicos;

const NOVOS = [
  'selador-teto',
  'massa-corrida-teto',
  'textura-teto',
  'limpeza-parede',
  'lixamento-parede',
  'raspagem',
  'tratamento-mofo',
  'fundo-preparador',
  'fundo-preparador-teto',
  'remocao-madeira',
  'remocao-metal',
  'repintura-metal',
  'repintura-fundo-metal',
  'protecao-piso',
  'limpeza-final',
];

const regiao = (uf: string): Regiao => ({ cidade: 'Cidade fictícia', uf, coords: null });

const sala: Ambiente = {
  id: 'sala',
  nome: 'Sala fictícia',
  medidas: { tipo: 'comodo', comprimentoM: 4, larguraM: 3, peDireitoM: 2.5 },
  vaos: [],
};
const pano: Ambiente = {
  id: 'pano',
  nome: 'Pano fictício',
  medidas: { tipo: 'area', areaM2: 10 },
  vaos: [],
};

const orcamento = (uf?: string): Orcamento => {
  const o = { ...novoOrcamento('2000-01-01'), ambientes: [sala, pano] };
  return uf ? aplicarRegiao(o, regiao(uf)) : o;
};

const precoDoInsumo = (o: Orcamento, id: string): Preco | undefined =>
  o.insumos.find((i) => i.id === id)?.embalagens[0]?.preco;

const comPrecoDoInsumo = (o: Orcamento, id: string, preco: Preco): Orcamento => ({
  ...o,
  insumos: o.insumos.map((i) =>
    i.id === id ? { ...i, embalagens: i.embalagens.map((e) => ({ ...e, preco })) } : i,
  ),
});

const PRECOS_DO_USUARIO: Preco[] = [
  { centavos: 111, origem: { tipo: 'digitado', data: '2000-01-01' } },
  { centavos: 222, origem: { tipo: 'loja', nome: 'Loja fictícia', url: null, data: '2000-01-01' } },
];
const COTADO: Preco = {
  centavos: 333,
  origem: { tipo: 'ia', provedor: 'openai', url: null, data: '2000-01-01' },
};

const congelar = <T>(valor: T): T => {
  if (typeof valor === 'object' && valor !== null) {
    Object.values(valor).forEach(congelar);
    Object.freeze(valor);
  }
  return valor;
};

describe('catálogo e valores iniciais', () => {
  it('tem 12 acabamentos e 21 preparos com ids únicos', () => {
    expect(new Set(CATALOGO.map((s) => s.id)).size).toBe(33);
    expect(CATALOGO.filter((s) => s.categoria === 'acabamento')).toHaveLength(12);
    expect(CATALOGO.filter((s) => s.categoria === 'preparo')).toHaveLength(21);
  });

  it('cada serviço novo diz a classe, a fonte e o endereço', () => {
    for (const id of NOVOS) {
      const s = SERVICOS.find((x) => x.id === id);
      expect(['oficial', 'fabricante', 'estimativa', 'hipotese'], id).toContain(s?.classe);
      expect(s?.fonte, id).toBeTruthy();
      expect(s?.url, id).toMatch(/^https:\/\//);
    }
  });

  it('o conjunto de madeira não cobra o lixamento duas vezes: o fundo já o inclui', () => {
    expect(PRESETS.find((p) => p.id === 'madeira')?.servicos).toEqual([
      'fundo-madeira',
      'esmalte-madeira',
    ]);
  });

  it('os conjuntos prontos só usam serviços do catálogo e têm nome', () => {
    const ids = new Set(CATALOGO.map((s) => s.id));
    for (const preset of PRESETS) {
      expect(preset.nome).not.toBe(preset.id);
      expect(preset.servicos.every((s) => ids.has(s))).toBe(true);
    }
  });

  it('identifica a referência', () => {
    expect(REFERENCIA.mes).toBe('2026-11');
    expect(REFERENCIA.url).toMatch(/^https:\/\/www\.caixa\.gov\.br\//);
  });

  it('orçamento novo nasce vazio, com os percentuais padrão e validade de 10 dias', () => {
    const prestador = { nome: 'Prestador fictício', documento: '', contato: '' };
    const o = novoOrcamento('2000-01-01', prestador);

    expect(o.percentuais).toEqual({ despesasPct: 4, impostoPct: 0, lucroPct: 7.4 });
    expect(o.validadeDias).toBe(10);
    expect(o.prestador).toEqual(prestador);
    expect(o.prestador).not.toBe(prestador);
    expect([o.servicos, o.insumos, o.funcoes, o.extras]).toEqual([[], [], [], []]);
    expect(novoOrcamento('2000-01-01').id).not.toBe(o.id);
    expect(calcular(o).total).toBeNull();
  });
});

describe('nomes simples', () => {
  const simples = (nomes: (string | undefined)[]) => {
    for (const nome of nomes) {
      expect(nome).toBeDefined();
      // Sem caixa alta, sem os asteriscos do SINAPI e curto o bastante para o celular.
      expect(nome).not.toBe(nome?.toUpperCase());
      expect(nome).not.toContain('*');
      expect(nome?.length).toBeLessThanOrEqual(60);
    }
    expect(new Set(nomes).size).toBe(nomes.length);
  };

  it('todo insumo, serviço e função do JSON tem nome simples e distinto', () => {
    simples(dados.insumos.map((i) => NOMES_INSUMO[i.sinapi_codigo]));
    simples(dados.servicos.map((s) => NOMES_SERVICO[s.id]));
    simples(dados.mao_de_obra.map((m) => NOMES_FUNCAO[m.sinapi_codigo]));
    expect(Object.keys(NOMES_SERVICO).sort()).toEqual(CATALOGO.map((s) => s.id).sort());
  });

  it('mantém a linha premium ou standard do insumo', () => {
    for (const insumo of dados.insumos) {
      for (const linha of ['premium', 'standard']) {
        if (insumo.descricao.toLowerCase().includes(linha)) {
          expect(NOMES_INSUMO[insumo.sinapi_codigo]).toContain(linha);
        }
      }
    }
  });

  it('o orçamento usa os nomes simples e mantém o código SINAPI no id', () => {
    for (const s of SERVICOS) {
      const o = adicionarServico(orcamento('SP'), s.id, 'pano', 'area');

      expect(o.servicos[0]?.nome).toBe(NOMES_SERVICO[s.id]);
      expect(CATALOGO.find((c) => c.id === s.id)?.nome).toBe(NOMES_SERVICO[s.id]);
      // Insumo sem código SINAPI (água sanitária) tem id e nome próprios.
      expect(o.insumos.map((i) => [i.id, i.nome])).toEqual(
        s.materiais.map((m) =>
          m.sinapi_insumo === null
            ? [m.insumo_id, m.descricao]
            : [`sinapi:${String(m.sinapi_insumo)}`, NOMES_INSUMO[m.sinapi_insumo]],
        ),
      );
      expect(o.funcoes.map((f) => [f.id, f.nome])).toEqual(
        s.mao_de_obra_h_por_m2.map((h) => [
          `sinapi:${String(h.sinapi_composicao)}`,
          NOMES_FUNCAO[h.sinapi_composicao],
        ]),
      );
    }
  });
});

describe('adicionarServico', () => {
  it('sem região, os preços ficam pendentes', () => {
    const o = adicionarServico(orcamento(), 'pintura-parede-interna', 'sala', 'paredes');

    expect(precoDoInsumo(o, 'sinapi:7356')).toEqual({ centavos: null, origem: null });
    expect(o.funcoes.map((f) => f.precoHora.centavos)).toEqual([null, null]);
    expect(calcular(o).total).toBeNull();
  });

  it('com região, usa a referência da UF em embalagem de tamanho 1', () => {
    const o = adicionarServico(orcamento('SP'), 'pintura-parede-interna', 'sala', 'paredes');

    expect(o.insumos[0]?.embalagens.map((e) => e.tamanho)).toEqual([1]);
    expect(precoDoInsumo(o, 'sinapi:7356')).toMatchObject({
      centavos: 3196,
      origem: { tipo: 'referencia', data: '2026-12-11' },
    });
    expect(Object.fromEntries(o.funcoes.map((f) => [f.id, f.precoHora.centavos]))).toEqual({
      'sinapi:88310': 3883,
      'sinapi:88316': 3218,
    });
    const r = calcular(o);
    expect(r.total).not.toBeNull();
    expect(r.materiais[0]?.estimativa).toBe(true);
  });

  it('reaproveita insumo e função que já existem', () => {
    let o = adicionarServico(orcamento('SP'), 'pintura-parede-interna', 'sala', 'paredes');
    o = adicionarServico(o, 'pintura-teto', 'sala', 'teto');

    expect(o.servicos).toHaveLength(2);
    expect(o.insumos).toHaveLength(1);
    expect(o.funcoes).toHaveLength(2);
  });

  it.each([...PRECOS_DO_USUARIO, COTADO])('não troca preço que já está no orçamento (%o)', (preco) => {
    const primeiro = adicionarServico(orcamento('SP'), 'pintura-parede-interna', 'sala', 'paredes');
    const editado = comPrecoDoInsumo(primeiro, 'sinapi:7356', preco);
    const depois = adicionarServico(editado, 'pintura-teto', 'sala', 'teto');

    expect(precoDoInsumo(depois, 'sinapi:7356')).toEqual(preco);
  });

  it('ignora serviço, ambiente ou superfície que não servem', () => {
    const o = orcamento('SP');
    expect(adicionarServico(o, 'nao-existe', 'sala', 'teto')).toBe(o);
    expect(adicionarServico(o, 'pintura-teto', 'nao-existe', 'teto')).toBe(o);
    expect(adicionarServico(o, 'pintura-teto', 'pano', 'teto')).toBe(o);
    expect(adicionarServico(o, 'pintura-teto', 'sala', 'area')).toBe(o);
  });

  it('não modifica a entrada', () => {
    const o = congelar(orcamento('SP'));
    expect(() => adicionarServico(o, 'pintura-teto', 'sala', 'teto')).not.toThrow();
    expect(o.servicos).toEqual([]);
  });

  it('o piso entra em cômodo, não em ambiente medido por área', () => {
    const o = orcamento('SP');
    const noComodo = adicionarServico(o, 'protecao-piso', 'sala', 'piso');

    expect(noComodo.servicos.map((s) => s.superficie)).toEqual(['piso']);
    expect(precoDoInsumo(noComodo, 'sinapi:3777')?.centavos).toBe(221);
    expect(adicionarServico(o, 'protecao-piso', 'pano', 'piso')).toBe(o);
  });

  it.each<[number | null, number | null, Superficie[]]>([
    [30, 12, ['paredes', 'teto', 'piso']],
    [30, null, ['paredes']],
    [null, 12, ['teto', 'piso']],
    [null, null, []],
  ])('com áreas diretas (%s, %s), aceita só o informado', (paredesM2, tetoM2, aceitas) => {
    const direto: Ambiente = {
      id: 'direto',
      nome: 'Sala fictícia',
      medidas: { tipo: 'direto', paredesM2, tetoM2 },
      vaos: [],
    };
    const o: Orcamento = { ...orcamento('SP'), ambientes: [direto] };
    const entram = (['paredes', 'teto', 'area', 'piso'] as const).filter(
      (s) => adicionarServico(o, 'limpeza-parede', 'direto', s) !== o,
    );

    expect(entram).toEqual(aceitas);
  });

  it('insumo novo nasce com quem compra o material; o que já existe não muda', () => {
    const semEscolha = adicionarServico(orcamento('SP'), 'pintura-parede-interna', 'sala', 'paredes');
    expect(semEscolha.insumos[0]).not.toHaveProperty('fornecedor');

    const o = adicionarServico(
      { ...semEscolha, materiaisPor: 'cliente' },
      'massa-corrida',
      'sala',
      'paredes',
    );

    expect(o.insumos.map((i) => [i.id, i.fornecedor])).toEqual([
      ['sinapi:7356', undefined],
      ['sinapi:43626', 'cliente'],
      ['sinapi:3767', 'cliente'],
    ]);
  });

  it('água sanitária não tem preço publicado: fica pendente com qualquer região', () => {
    const o = adicionarServico(orcamento('SP'), 'tratamento-mofo', 'sala', 'paredes');
    const depois = aplicarRegiao(o, regiao('AC'));

    expect(precoDoInsumo(o, 'agua-sanitaria')).toEqual({ centavos: null, origem: null });
    expect(precoDoInsumo(depois, 'agua-sanitaria')).toEqual({ centavos: null, origem: null });
    expect(calcular(depois).total).toBeNull();
  });
});

describe('jaTemServico', () => {
  it('é o mesmo serviço, no mesmo ambiente e na mesma superfície', () => {
    const o = adicionarServico(orcamento(), 'limpeza-parede', 'sala', 'paredes');

    expect(jaTemServico(o, 'limpeza-parede', 'sala', 'paredes')).toBe(true);
    expect(jaTemServico(o, 'limpeza-parede', 'sala', 'teto')).toBe(false);
    expect(jaTemServico(o, 'limpeza-parede', 'pano', 'paredes')).toBe(false);
    expect(jaTemServico(o, 'raspagem', 'sala', 'paredes')).toBe(false);
  });
});

// Coeficientes por m², já somadas as demãos, como estão na fonte de cada serviço.
describe('coeficientes dos serviços novos', () => {
  it.each<[string, Record<string, number>, Record<string, number>]>([
    // SINAPI
    ['selador-teto', { 'sinapi:6085': 0.1666 }, { 'sinapi:88310': 0.0927, 'sinapi:88316': 0.0309 }],
    [
      'massa-corrida-teto',
      { 'sinapi:43626': 1.3389, 'sinapi:3767': 0.0802 },
      { 'sinapi:88310': 0.7419, 'sinapi:88316': 0.2473 },
    ],
    ['textura-teto', { 'sinapi:38877': 1.1074 }, { 'sinapi:88310': 0.2144, 'sinapi:88316': 0.0715 }],
    [
      'limpeza-parede',
      { 'sinapi:13261': 0.0314328, 'sinapi:5318': 0.0222222 },
      { 'sinapi:88316': 0.1013847 },
    ],
    [
      'repintura-metal',
      { 'sinapi:7311': 0.3268342, 'sinapi:5318': 0.0326834 },
      { 'sinapi:88310': 1.640119 },
    ],
    [
      'repintura-fundo-metal',
      { 'sinapi:7307': 0.1510665, 'sinapi:5318': 0.0151066 },
      { 'sinapi:88310': 0.8200595 },
    ],
    ['limpeza-final', {}, { 'sinapi:88316': 0.0232184 }],
    // CDHU
    ['raspagem', { 'sinapi:3767': 0.3 }, { 'sinapi:88316': 0.4 }],
    ['remocao-madeira', { 'sinapi:3767': 0.5 }, { 'sinapi:88310': 0.3 }],
    ['remocao-metal', { 'sinapi:3768': 0.5 }, { 'sinapi:88310': 0.25 }],
    ['protecao-piso', { 'sinapi:3777': 1.15 }, { 'sinapi:88316': 0.08 }],
    // Analogias e consumo de fabricante
    ['lixamento-parede', { 'sinapi:3767': 0.04 }, { 'sinapi:88310': 0.054 }],
    ['tratamento-mofo', { 'agua-sanitaria': 0.33 }, { 'sinapi:88316': 0.1 }],
    [
      'fundo-preparador',
      { 'sinapi:38122': 0.0655 },
      { 'sinapi:88310': 0.0666, 'sinapi:88316': 0.0222 },
    ],
    [
      'fundo-preparador-teto',
      { 'sinapi:38122': 0.0655 },
      { 'sinapi:88310': 0.0927, 'sinapi:88316': 0.0309 },
    ],
  ])('%s', (id, materiais, horas) => {
    const s = adicionarServico(orcamento(), id, 'pano', 'area').servicos[0];

    expect(
      Object.fromEntries(s?.consumos.map((c) => [c.insumoId, c.porDemaoM2 * s.demaosPadrao]) ?? []),
    ).toEqual(materiais);
    expect(Object.fromEntries(s?.horas.map((h) => [h.funcaoId, h.horasPorM2]) ?? [])).toEqual(horas);
  });
});

describe('removerServico', () => {
  it('tira só os insumos e funções que ficaram sem uso', () => {
    let o = adicionarServico(orcamento('SP'), 'pintura-parede-interna', 'sala', 'paredes');
    o = adicionarServico(o, 'esmalte-madeira', 'pano', 'area');
    const semEsmalte = removerServico(o, o.servicos[1]?.id ?? '');

    expect(semEsmalte.insumos.map((i) => i.id)).toEqual(['sinapi:7356']);
    expect(semEsmalte.funcoes.map((f) => f.id).sort()).toEqual(['sinapi:88310', 'sinapi:88316']);
    expect(removerServico(o, 'nao-existe')).toBe(o);
  });
});

describe('aplicarRegiao', () => {
  const comServico = (uf?: string): Orcamento =>
    adicionarServico(orcamento(uf), 'pintura-parede-interna', 'sala', 'paredes');

  it('preenche pendentes e troca preços de referência', () => {
    const sp = aplicarRegiao(comServico(), regiao('SP'));
    expect(precoDoInsumo(sp, 'sinapi:7356')?.centavos).toBe(3196);
    expect(sp.regiao?.uf).toBe('SP');

    const ac = aplicarRegiao(sp, regiao('AC'));
    expect(precoDoInsumo(ac, 'sinapi:7356')?.origem).toMatchObject({ tipo: 'referencia' });
    expect(precoDoInsumo(ac, 'sinapi:7356')?.centavos).not.toBe(3196);
  });

  it.each(PRECOS_DO_USUARIO)('preserva preço de insumo e de hora (%o)', (preco) => {
    let o = comPrecoDoInsumo(comServico('SP'), 'sinapi:7356', preco);
    o = { ...o, funcoes: o.funcoes.map((f) => ({ ...f, precoHora: preco })) };
    const depois = aplicarRegiao(o, regiao('AC'));

    expect(precoDoInsumo(depois, 'sinapi:7356')).toEqual(preco);
    expect(depois.funcoes.map((f) => f.precoHora)).toEqual([preco, preco]);
  });

  it('só perde a cotação quando muda a cidade ou a UF', () => {
    const o = comPrecoDoInsumo(comServico('SP'), 'sinapi:7356', COTADO);
    o.insumos = o.insumos.map((i) => ({
      ...i,
      embalagens: [...i.embalagens, { id: 'galao', tamanho: 3.6, preco: COTADO }],
    }));
    o.funcoes = o.funcoes.map((f) => ({ ...f, precoHora: COTADO }));
    const mesma = aplicarRegiao(o, {
      cidade: ' CIDADE  FICTICIA ', uf: 'SP', coords: { lat: -23, lon: -46 },
    });
    expect(mesma.insumos).toEqual(o.insumos);
    expect(mesma.funcoes).toEqual(o.funcoes);
    for (const r of [{ ...regiao('SP'), cidade: 'Outra cidade' }, regiao('AC')]) {
      const depois = aplicarRegiao(mesma, r);
      const tabela = comServico(r.uf);
      expect(depois.insumos[0]?.embalagens.map((e) => e.preco)).toEqual([
        precoDoInsumo(tabela, 'sinapi:7356'), { centavos: null, origem: null },
      ]);
      expect(depois.funcoes).toEqual(tabela.funcoes);
      expect(calcular(depois).total).toBe(calcular(tabela).total);
    }
  });

  it('UF sem preço publicado deixa pendente, sem manter o da UF anterior', () => {
    let o = adicionarServico(orcamento('SP'), 'impermeabilizante', 'pano', 'area');
    expect(precoDoInsumo(o, 'sinapi:135')?.centavos).toBe(326);
    o = aplicarRegiao(o, regiao('AM'));

    expect(precoDoInsumo(o, 'sinapi:135')).toEqual({ centavos: null, origem: null });
    expect(calcular(o).total).toBeNull();
  });

  it('não põe preço por unidade em embalagem de outro tamanho', () => {
    const o = comServico();
    const comLata: Orcamento = {
      ...o,
      insumos: o.insumos.map((i) => ({
        ...i,
        embalagens: [
          ...i.embalagens,
          { id: 'lata', tamanho: 18, preco: { centavos: null, origem: null } },
        ],
      })),
    };
    const depois = aplicarRegiao(comLata, regiao('SP'));

    expect(depois.insumos[0]?.embalagens.map((e) => e.preco.centavos)).toEqual([3196, null]);
  });

  it('não modifica a entrada', () => {
    const o = congelar(comServico('SP'));
    const antes = JSON.stringify(o);
    aplicarRegiao(o, regiao('AC'));
    expect(JSON.stringify(o)).toBe(antes);
  });
});

describe('superficiesDoServico', () => {
  it('todo serviço do JSON está na tabela', () => {
    for (const s of dados.servicos) {
      expect(superficiesDoServico(s.id).superficies, s.id).not.toEqual([]);
    }
  });

  it('separa teto, parede, externo e o que não é parede', () => {
    expect(superficiesDoServico('pintura-teto')).toEqual({
      superficies: ['teto'],
      ambiente: 'interno',
    });
    expect(superficiesDoServico('pintura-parede-interna').superficies).toEqual(['paredes', 'area']);
    // As horas são de parede: no teto há serviço próprio.
    for (const id of ['selador-interno', 'massa-corrida', 'textura-interna']) {
      expect(superficiesDoServico(id).superficies).toEqual(['paredes', 'area']);
    }
    for (const id of ['selador-teto', 'massa-corrida-teto', 'textura-teto']) {
      expect(superficiesDoServico(id)).toEqual({ superficies: ['teto'], ambiente: 'interno' });
    }
    expect(superficiesDoServico('pintura-piso').superficies).toEqual(['area', 'piso']);
    for (const id of ['pintura-parede-externa', 'selador-externo', 'massa-acrilica', 'textura-externa']) {
      expect(superficiesDoServico(id)).toEqual({ superficies: ['area'], ambiente: 'externo' });
    }
    for (const id of ['esmalte-madeira', 'fundo-metal', 'impermeabilizante']) {
      expect(superficiesDoServico(id)).toEqual({ superficies: ['area'], ambiente: 'qualquer' });
    }
    expect(superficiesDoServico('nao-existe').superficies).toEqual([]);
  });

  it('cada conjunto pronto tem uma superfície comum e não mistura interno com externo', () => {
    for (const preset of PRESETS) {
      const aplicacoes = preset.servicos.map(superficiesDoServico);
      const comuns = (['paredes', 'teto', 'area'] as const).filter((s) =>
        aplicacoes.every((a) => a.superficies.includes(s)),
      );
      expect(comuns, preset.id).not.toEqual([]);
      expect(new Set(aplicacoes.map((a) => a.ambiente)).size, preset.id).toBe(1);
    }
  });
});

describe('extras sugeridos', () => {
  it('são os quatro de andaime e o deslocamento, com unidade', () => {
    expect(EXTRAS_SUGERIDOS.map((e) => e.unidade)).toEqual([
      'm² x mês',
      'm²',
      'm de altura x mês',
      'm de altura',
      'dia',
    ]);
  });

  it('nasce com o preço da UF e quantidade a informar', () => {
    const precos = EXTRAS_SUGERIDOS.map((e) => novoExtra(e.id, 'SP').preco.centavos);
    expect(precos).toEqual([2100, 2669, 2800, 3765, null]);
    expect(novoExtra('andaime-fachada-aluguel', 'SP')).toMatchObject({
      catalogoId: 'andaime-fachada-aluguel',
      descricao: 'Aluguel de andaime de fachada',
      unidade: 'm² x mês',
      quantidade: 0,
      preco: { origem: { tipo: 'referencia' } },
    });
    const o: Orcamento = { ...orcamento('SP'), extras: [novoExtra('deslocamento', 'SP')] };
    expect(calcular(o).total).toBeNull();
  });

  it('sem UF fica sem preço; id desconhecido é erro', () => {
    expect(novoExtra('andaime-torre-aluguel', null).preco).toEqual({ centavos: null, origem: null });
    expect(() => novoExtra('nao-existe', 'SP')).toThrow();
  });

  it('aplicarRegiao atualiza pendente e referência, e preserva o resto', () => {
    const doUsuario = [...PRECOS_DO_USUARIO, COTADO].map((preco) => ({
      ...novoExtra('andaime-fachada-aluguel', null),
      preco,
    }));
    const livre = {
      id: 'livre',
      descricao: 'Item livre fictício',
      quantidade: 1,
      preco: { centavos: null, origem: null },
    };
    const o: Orcamento = {
      ...orcamento(),
      extras: [
        novoExtra('andaime-fachada-aluguel', null),
        novoExtra('andaime-fachada-montagem', 'SP'),
        ...doUsuario,
        livre,
      ],
    };
    const depois = aplicarRegiao(o, regiao('AC'));

    expect(depois.extras.map((e) => e.preco.centavos)).toEqual([3075, 2156, 111, 222, 3075, null]);
    expect(depois.extras.slice(2, 4)).toEqual(o.extras.slice(2, 4));
    expect(depois.extras[5]).toEqual(livre);
  });
});

// Confere o total do aplicativo, não só os dados: para uma área grande, o custo direto de
// calcular() tem de ser o custo publicado × área, a menos de duas folgas conhecidas:
//  1. o SINAPI trunca cada item em centavos por m² (menos de 1 centavo por item por m²);
//  2. o aplicativo compra unidades inteiras (menos de 1 unidade a mais por material) e
//     arredonda as horas a 0,01 (até meia centésima de hora por função).
describe('custo direto de calcular() contra o custo publicado', () => {
  const AREA = 100_000.37;

  it.each(['SP', 'AC', 'RS'])('%s: 25 composições', (uf) => {
    for (const referencia of dados.custo_composicao_referencia) {
      const composicao = dados.servicos.find((s) => s.sinapi_codigo === referencia.sinapi_codigo);
      const publicado = Object.entries(referencia.custo_por_uf).find(([sigla]) => sigla === uf)?.[1];
      const grande: Ambiente = { ...pano, medidas: { tipo: 'area', areaM2: AREA } };
      const o = adicionarServico(
        { ...orcamento(uf), ambientes: [grande] },
        composicao?.id ?? '',
        'pano',
        'area',
      );
      const servico = o.servicos[0];
      const r = calcular(o);
      expect(r.total, servico?.nome).not.toBeNull();
      if (!servico || !publicado) throw new Error(`Composição sem referência em ${uf}`);

      // Custo exato por m², em centavos, sem truncar item a item.
      let porM2 = 0;
      let folgaCompra = 0;
      for (const consumo of servico.consumos) {
        const centavos = precoDoInsumo(o, consumo.insumoId)?.centavos ?? Number.NaN;
        porM2 += consumo.porDemaoM2 * servico.demaosPadrao * centavos;
        folgaCompra += centavos;
      }
      let folgaHoras = 0;
      for (const hora of servico.horas) {
        const centavos =
          o.funcoes.find((f) => f.id === hora.funcaoId)?.precoHora.centavos ?? Number.NaN;
        porM2 += hora.horasPorM2 * centavos;
        folgaHoras += 0.005 * centavos + 0.5;
      }
      const itens = servico.consumos.length + servico.horas.length;
      const exato = porM2 * AREA;
      // 1 centavo cobre o arredondamento da quantidade a 4 casas e o ponto flutuante do teste.
      expect(r.custoDireto, servico.nome).toBeGreaterThanOrEqual(exato - folgaHoras - 1);
      expect(r.custoDireto, servico.nome).toBeLessThanOrEqual(exato + folgaCompra + folgaHoras + 1);

      const fonte = Math.round(publicado.custo * 100) * AREA;
      expect(exato, servico.nome).toBeGreaterThanOrEqual(fonte - 1);
      expect(exato, servico.nome).toBeLessThan(fonte + itens * AREA);
    }
  });
});

// O SINAPI publica o custo da composição truncando cada item (coeficiente × preço) em
// centavos antes de somar. Com essa mesma regra a conferência é exata, sem tolerância.
// Onde a UF não tem preço coletado, o custo publicado usa o preço de São Paulo (pct_as).
describe('conferência com o custo publicado pelo SINAPI', () => {
  const ufs = Object.keys(dados.mao_de_obra[0]?.custo_por_uf ?? {});

  const truncado = (coeficiente: number, centavos: number): number =>
    Math.floor((Math.round(coeficiente * 1e7) * centavos) / 1e7);

  it('cobre as 27 UFs e as 25 composições', () => {
    expect(ufs).toHaveLength(27);
    expect(dados.custo_composicao_referencia).toHaveLength(25);
  });

  it.each(ufs)('%s: coeficientes × preços reproduzem as 25 composições', (uf) => {
    const divergentes: string[] = [];

    for (const referencia of dados.custo_composicao_referencia) {
      const composicao = dados.servicos.find((s) => s.sinapi_codigo === referencia.sinapi_codigo);
      const publicado = Object.entries(referencia.custo_por_uf).find(([sigla]) => sigla === uf)?.[1];
      const o = adicionarServico(orcamento(uf), composicao?.id ?? '', 'pano', 'area');
      const servico = o.servicos[0];
      expect(servico).toBeDefined();
      if (!servico || !publicado) continue;

      let soma = 0;
      for (const consumo of servico.consumos) {
        let centavos = precoDoInsumo(o, consumo.insumoId)?.centavos ?? null;
        if (centavos === null) {
          expect(publicado.pct_as).toBeGreaterThan(0);
          const insumo = dados.insumos.find(
            (i) => `sinapi:${String(i.sinapi_codigo)}` === consumo.insumoId,
          );
          centavos = Math.round((insumo?.preco_unitario_brl.SP ?? Number.NaN) * 100);
        }
        soma += truncado(consumo.porDemaoM2 * servico.demaosPadrao, centavos);
      }
      for (const hora of servico.horas) {
        const funcao = o.funcoes.find((f) => f.id === hora.funcaoId);
        soma += truncado(hora.horasPorM2, funcao?.precoHora.centavos ?? Number.NaN);
      }

      const esperado = Math.round(publicado.custo * 100);
      if (soma !== esperado) divergentes.push(`${servico.nome}: ${String(soma)} ≠ ${String(esperado)}`);
    }

    expect(divergentes).toEqual([]);
  });
});
