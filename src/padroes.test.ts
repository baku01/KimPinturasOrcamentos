import { describe, expect, it } from 'vitest';
import dados from '../docs/pesquisa/dados-referencia.json';
import { calcular } from './calculo';
import {
  CATALOGO,
  NOMES_FUNCAO,
  NOMES_INSUMO,
  NOMES_SERVICO,
  PRESETS,
  REFERENCIA,
  adicionarServico,
  aplicarRegiao,
  novoOrcamento,
  removerServico,
} from './padroes';
import type { Ambiente, Orcamento, Preco, Regiao } from './tipos';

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
  { centavos: 333, origem: { tipo: 'ia', provedor: 'openai', url: null, data: '2000-01-01' } },
];

const congelar = <T>(valor: T): T => {
  if (typeof valor === 'object' && valor !== null) {
    Object.values(valor).forEach(congelar);
    Object.freeze(valor);
  }
  return valor;
};

describe('catálogo e valores iniciais', () => {
  it('tem 10 acabamentos e 8 preparos com ids únicos', () => {
    expect(new Set(CATALOGO.map((s) => s.id)).size).toBe(18);
    expect(CATALOGO.filter((s) => s.categoria === 'acabamento')).toHaveLength(10);
    expect(CATALOGO.filter((s) => s.categoria === 'preparo')).toHaveLength(8);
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
    for (const s of dados.servicos) {
      const o = adicionarServico(orcamento('SP'), s.id, 'pano', 'area');

      expect(o.servicos[0]?.nome).toBe(NOMES_SERVICO[s.id]);
      expect(CATALOGO.find((c) => c.id === s.id)?.nome).toBe(NOMES_SERVICO[s.id]);
      expect(o.insumos.map((i) => [i.id, i.nome])).toEqual(
        s.materiais.map((m) => [`sinapi:${String(m.sinapi_insumo)}`, NOMES_INSUMO[m.sinapi_insumo]]),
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

  it.each(PRECOS_DO_USUARIO)('não troca preço que já está no orçamento (%o)', (preco) => {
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

// O SINAPI publica o custo da composição truncando cada item (coeficiente × preço) em
// centavos antes de somar. Com essa mesma regra a conferência é exata, sem tolerância.
// Onde a UF não tem preço coletado, o custo publicado usa o preço de São Paulo (pct_as).
describe('conferência com o custo publicado pelo SINAPI', () => {
  const ufs = Object.keys(dados.mao_de_obra[0]?.custo_por_uf ?? {});

  const truncado = (coeficiente: number, centavos: number): number =>
    Math.floor((Math.round(coeficiente * 1e7) * centavos) / 1e7);

  it('cobre as 27 UFs e as 18 composições', () => {
    expect(ufs).toHaveLength(27);
    expect(dados.custo_composicao_referencia).toHaveLength(18);
  });

  it.each(ufs)('%s: coeficientes × preços reproduzem as 18 composições', (uf) => {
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
