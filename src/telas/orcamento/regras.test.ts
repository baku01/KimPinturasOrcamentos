import { describe, expect, it } from 'vitest';
import { calcular } from '../../calculo';
import { PRESETS, aplicarRegiao, novoOrcamento } from '../../padroes';
import type { Ambiente, Orcamento, Preco } from '../../tipos';
import {
  TODOS,
  acharDeslocamento,
  alertaDeKm,
  aplicarPlano,
  calcularViagem,
  custoDigitado,
  definirEmbalagem,
  detalheDoRascunho,
  editarDeslocamento,
  kmDesatualizado,
  kmEstimadoPara,
  gruposPendentes,
  mensagemDoPlano,
  mudancasDaViagem,
  nomeNovoAmbiente,
  pareceLataNoCampoPorUnidade,
  perguntaDeRecalculo,
  planejarServicos,
  precisaEscolherSuperficie,
  precosPerdidos,
  rascunhoTemConteudo,
  referenciaPorUnidade,
  removerAmbiente,
  restaurarDeslocamento,
  rotuloDoRascunho,
  trocarMedida,
} from './regras';

// Ambientes, medidas e preços digitados são fictícios.
const comodo: Ambiente = {
  id: 'sala',
  nome: 'Sala',
  medidas: { tipo: 'comodo', comprimentoM: 4, larguraM: 3, peDireitoM: 2.5 },
  vaos: [],
};
const fachada: Ambiente = {
  id: 'fachada',
  nome: 'Fachada',
  medidas: { tipo: 'area', areaM2: 40 },
  vaos: [],
};

const com = (...ambientes: Ambiente[]): Orcamento => ({
  ...novoOrcamento('2000-01-01'),
  ambientes,
});

const incluir = (o: Orcamento, alvo: string, ids: string[], onde: 'paredes' | 'teto' = 'paredes') =>
  aplicarPlano(o, planejarServicos(o, alvo, ids, onde).itens);

const lugares = (o: Orcamento) =>
  o.servicos.map((s) => `${s.catalogoId}@${s.ambienteId}:${s.superficie}`);

const preset = (id: string) => PRESETS.find((p) => p.id === id)?.servicos ?? [];

const digitado: Preco = { centavos: 12345, origem: { tipo: 'digitado', data: '2000-01-01' } };

describe('trocar o jeito de medir', () => {
  it('cômodo, área, cômodo não move nem funde superfícies', () => {
    let o = incluir(com(comodo), 'sala', ['pintura-parede-interna']);
    o = incluir(o, 'sala', ['pintura-teto']);
    expect(o.servicos).toHaveLength(2);

    const emArea = trocarMedida(o, 'sala', 'area');
    expect(emArea.servicos).toEqual([]);
    expect(emArea.insumos).toEqual([]);
    expect(emArea.ambientes[0]?.medidas).toEqual({ tipo: 'area', areaM2: 0 });

    const deVolta = trocarMedida(emArea, 'sala', 'comodo');
    expect(deVolta.servicos).toEqual([]);
    expect(deVolta.ambientes[0]?.medidas.tipo).toBe('comodo');
  });

  it('não toca nos serviços de outro ambiente', () => {
    let o = incluir(com(comodo, fachada), 'sala', ['pintura-parede-interna']);
    o = incluir(o, 'fachada', ['pintura-parede-externa']);
    expect(lugares(trocarMedida(o, 'sala', 'area'))).toEqual(['pintura-parede-externa@fachada:area']);
  });
});

describe('planejarServicos', () => {
  it('conjunto interno em todos os ambientes entra só no cômodo', () => {
    const o = com(comodo, fachada);
    const plano = planejarServicos(o, TODOS, preset('parede-nova-interna'), 'paredes');
    expect(plano.itens.map((i) => i.ambienteId)).toEqual(['sala', 'sala', 'sala']);
    expect(plano.confirmar).toEqual([]);
    expect(plano.ignorados).toHaveLength(3);
    expect(mensagemDoPlano(plano)).toMatch(/Adicionado: .*Sala \(paredes\).*Ignorado: .*Fachada/);
  });

  it('conjunto externo em todos os ambientes entra só na fachada', () => {
    const plano = planejarServicos(com(comodo, fachada), TODOS, preset('parede-nova-externa'), 'paredes');
    expect(plano.itens.map((i) => `${i.ambienteId}:${i.superficie}`)).toEqual([
      'fachada:area',
      'fachada:area',
      'fachada:area',
    ]);
    expect(plano.ignorados.join()).toContain('área externa');
  });

  it('parede não vai no teto', () => {
    const ids = preset('parede-nova-interna');
    expect(precisaEscolherSuperficie(ids)).toBe(true);
    const plano = planejarServicos(com(comodo), 'sala', ids, 'teto');
    expect(plano.itens.map((i) => `${i.catalogoId}:${i.superficie}`)).toEqual([
      'selador-teto:teto',
      'massa-corrida-teto:teto',
    ]);
    expect(plano.ignorados.join()).toContain('é de parede, não vai no teto');
  });

  it('serviço de um lugar só ignora a escolha que sobrou na tela', () => {
    expect(precisaEscolherSuperficie(['pintura-teto'])).toBe(false);
    expect(lugares(incluir(com(comodo), 'sala', ['pintura-teto'], 'paredes'))).toEqual([
      'pintura-teto@sala:teto',
    ]);
    expect(lugares(incluir(com(comodo), 'sala', ['pintura-parede-interna'], 'teto'))).toEqual([
      'pintura-parede-interna@sala:paredes',
    ]);
  });

  it('pede confirmação para externo em cômodo, interno em área e segundo acabamento', () => {
    const externo = planejarServicos(com(comodo), 'sala', ['pintura-parede-externa'], 'paredes');
    expect(externo.confirmar).toHaveLength(1);
    expect(externo.itens[0]?.superficie).toBe('paredes');

    const interno = planejarServicos(com(fachada), 'fachada', ['pintura-parede-interna'], 'paredes');
    expect(interno.confirmar).toHaveLength(1);

    const pintada = incluir(com(comodo), 'sala', ['pintura-parede-interna']);
    const segundo = planejarServicos(pintada, 'sala', ['textura-interna'], 'paredes');
    expect(segundo.confirmar.join()).toContain('outro acabamento');
  });

  it('confirma serviço de qualquer ambiente que entraria em mais de um', () => {
    const porta: Ambiente = { ...fachada, id: 'porta', nome: 'Porta' };
    const plano = planejarServicos(com(comodo, porta, fachada), TODOS, preset('madeira'), 'paredes');
    expect(plano.confirmar).toHaveLength(1);
    expect(plano.confirmar[0]).toContain('Porta, Fachada');
    expect(planejarServicos(com(comodo, porta), TODOS, preset('madeira'), 'paredes').confirmar).toEqual([]);
  });

  it('no teto, oferece a pintura de teto no lugar da de parede', () => {
    const ids = preset('parede-nova-interna');
    expect(planejarServicos(com(comodo), 'sala', ids, 'teto').oferta).toContain('não vai no teto');
    const aceito = planejarServicos(com(comodo), 'sala', ids, 'teto', true);
    expect(aceito.itens.map((i) => i.catalogoId)).toEqual([
      'selador-teto',
      'massa-corrida-teto',
      'pintura-teto',
    ]);
    expect(planejarServicos(com(comodo), 'sala', ids, 'paredes').oferta).toBeNull();
    const comTeto = incluir(com(comodo), 'sala', ['pintura-teto']);
    expect(planejarServicos(comTeto, 'sala', ids, 'teto').oferta).toBeNull();
  });

  it('não põe teto nem peça de área onde não cabem, e não repete', () => {
    expect(planejarServicos(com(fachada), 'fachada', ['pintura-teto'], 'teto').itens).toEqual([]);
    expect(planejarServicos(com(comodo), 'sala', ['esmalte-metal'], 'paredes').itens).toEqual([]);

    const pintada = incluir(com(comodo), 'sala', ['pintura-teto']);
    const repetido = planejarServicos(pintada, 'sala', ['pintura-teto'], 'teto');
    expect(mensagemDoPlano(repetido)).toContain('já está no orçamento');
  });
});

describe('o que se perde ao remover', () => {
  it('lista os preços informados pelo usuário', () => {
    const o = incluir(com(comodo), 'sala', ['pintura-parede-interna']);
    const comPreco: Orcamento = {
      ...o,
      insumos: o.insumos.map((i) => definirEmbalagem(i, 18, digitado)),
      funcoes: o.funcoes.map((f) => ({ ...f, precoHora: digitado })),
    };
    const perdas = precosPerdidos(comPreco, removerAmbiente(comPreco, 'sala'));
    expect(perdas.join()).toContain('18 L');
    expect(perdas.join()).toContain('valor por hora');
    expect(precosPerdidos(o, removerAmbiente(o, 'sala'))).toEqual([]);
  });

  it('conta o preço vindo da IA', () => {
    const o = incluir(com(comodo), 'sala', ['pintura-parede-interna']);
    const daIa: Preco = {
      centavos: 100,
      origem: { tipo: 'ia', provedor: 'anthropic', url: null, data: '2000-01-01' },
    };
    const comIa = { ...o, funcoes: o.funcoes.map((f) => ({ ...f, precoHora: daIa })) };
    expect(precosPerdidos(comIa, removerAmbiente(comIa, 'sala')).join()).toContain('valor por hora');
  });
});

describe('preço por unidade', () => {
  it('desconfia de preço de lata no campo por litro', () => {
    const o = aplicarRegiao(incluir(com(comodo), 'sala', ['pintura-parede-interna']), {
      cidade: 'Cidade Fictícia',
      uf: 'SP',
      coords: null,
    });
    const insumo = o.insumos[0];
    const referencia = referenciaPorUnidade(o, insumo?.id ?? '');
    expect(referencia).toBeGreaterThan(0);
    const preco = (centavos: number): Preco => ({ ...digitado, centavos });
    expect(pareceLataNoCampoPorUnidade(preco((referencia ?? 0) * 2), referencia)).toBe(true);
    expect(pareceLataNoCampoPorUnidade(preco((referencia ?? 0) * 2 - 1), referencia)).toBe(false);
    expect(referenciaPorUnidade(com(comodo), 'qualquer')).toBeNull();
  });

  it('troca o preço do mesmo tamanho sem duplicar', () => {
    const insumo = { id: 'i', nome: 'Tinta fictícia', unidade: 'L' as const, perdaPct: 0, embalagens: [] };
    const duas = definirEmbalagem(definirEmbalagem(insumo, 18, digitado), 18, { ...digitado, centavos: 1 });
    expect(duas.embalagens).toHaveLength(1);
    expect(duas.embalagens[0]?.preco.centavos).toBe(1);
  });
});

describe('resumo, nomes e rascunho', () => {
  it('serviço sem medidas deixa materiais e mão de obra pendentes', () => {
    const semMedidas: Ambiente = {
      ...comodo,
      id: 'quarto',
      medidas: { tipo: 'comodo', comprimentoM: 0, larguraM: 0, peDireitoM: 0 },
    };
    let o = incluir(com(comodo, semMedidas), 'sala', ['pintura-parede-interna']);
    o = incluir(o, 'quarto', ['pintura-parede-interna']);
    expect(gruposPendentes(o, calcular(o))).toMatchObject({ materiais: true, maoDeObra: true });
  });

  it('material que o cliente compra não deixa o grupo pendente', () => {
    const o = incluir(com(comodo), 'sala', ['pintura-parede-interna']);
    expect(gruposPendentes(o, calcular(o)).materiais).toBe(true); // sem preço, pende
    const doCliente: Orcamento = {
      ...o,
      insumos: o.insumos.map((i) => ({ ...i, fornecedor: 'cliente' as const })),
    };
    const r = calcular(doCliente);
    expect(r.materiais.every((m) => m.subtotal === null)).toBe(true);
    expect(gruposPendentes(doCliente, r).materiais).toBe(false);
  });

  it('não repete o nome padrão', () => {
    expect(nomeNovoAmbiente([])).toBe('Ambiente 1');
    expect(nomeNovoAmbiente([{ ...comodo, nome: 'Ambiente 2' }])).toBe('Ambiente 3');
  });

  it('distingue rascunhos sem nome ou de nome repetido', () => {
    const um = com(comodo);
    const nomeado = { ...um, cliente: { ...um.cliente, nome: 'Cliente Fictício' } };
    expect(detalheDoRascunho(um)).toBe('criado em 01/01/2000, sem cidade, 1 ambiente');
    expect(rotuloDoRascunho(um, [um])).toBe('Cliente sem nome, criado em 01/01/2000, sem cidade, 1 ambiente');
    expect(rotuloDoRascunho(nomeado, [nomeado])).toBe('Cliente Fictício');
    expect(rotuloDoRascunho(nomeado, [nomeado, { ...nomeado, id: 'outro' }])).toContain('sem cidade');
  });

  it('qualquer campo preenchido protege o rascunho', () => {
    const branco = novoOrcamento('2000-01-01');
    const outro = novoOrcamento('2000-02-02');
    expect(rascunhoTemConteudo(outro, branco)).toBe(false);
    expect(rascunhoTemConteudo({ ...outro, observacoes: 'x' }, branco)).toBe(true);
    expect(
      rascunhoTemConteudo({ ...outro, cliente: { ...outro.cliente, contato: '1' } }, branco),
    ).toBe(true);
  });
});

describe('deslocamento', () => {
  // Pontos e veículo fictícios.
  const base = { cidade: 'Origem', uf: 'SP', coords: { lat: 0, lon: 0 } };
  const config = {
    base,
    veiculo: { consumoKmPorL: 10, precoLitro: 500, outrosPorDia: Number.NaN },
  };
  const obra: Orcamento = {
    ...com(comodo),
    regiao: { cidade: 'Destino', uf: 'SP', coords: { lat: 0, lon: 0.1 } },
  };
  const calcularCom = (o: Orcamento, c = config) => calcularViagem(o, calcular(o), c, '2000-01-01');

  it('preenche com a estimativa e trata outros gastos em branco como zero', () => {
    const feito = calcularCom(obra);
    const d = feito?.extra.deslocamento;
    expect(d?.kmEstimado).toBe(true);
    expect(d?.outrosPorDia).toBe(0);
    // km ÷ 10 km por litro × R$ 5,00
    expect(feito?.extra.preco.centavos).toBe((d?.kmIdaVolta ?? 0) * 50);
    // Calculado de novo, nada muda: "Recalcular" não aparece.
    const denovo = feito && calcularCom(feito.orcamento);
    expect(denovo && mudancasDaViagem(feito.extra, denovo.extra)).toEqual([]);
  });

  it('mantém o km e o custo digitados', () => {
    const comKm = editarDeslocamento(obra, { km: 30 }, '2000-01-01');
    expect(calcularCom(comKm)?.extra.deslocamento?.kmIdaVolta).toBe(30);
    const comCusto = editarDeslocamento(comKm, { centavos: 9999 }, '2000-01-01');
    const outroKm = editarDeslocamento(comCusto, { km: 50 }, '2000-01-01');
    expect(custoDigitado(acharDeslocamento(outroKm))).toBe(true);
    expect(acharDeslocamento(outroKm)?.preco.centavos).toBe(9999);
    expect(outroKm.extras).toHaveLength(1);
    // Recalcular refaz o resto e não toca no custo digitado.
    expect(calcularCom(outroKm)?.extra.preco.centavos).toBe(9999);
  });

  it('com equipe os dias seguem o prazo até a pessoa digitar', () => {
    const equipe = {
      voce: 20_000,
      outros: [],
      transporteDia: 0,
      alimentacaoDia: 0,
      despesasDia: 0,
      jornadaH: 8,
      rendimentoExtraPct: 80,
      diasInformados: null,
    };
    const comServico = incluir({ ...obra, equipe }, 'sala', ['pintura-parede-interna']);
    const feito = calcularCom(comServico);
    expect(feito?.extra.porVisita).toBe(true);
    const comKm = editarDeslocamento(feito?.orcamento ?? obra, { km: 30 }, '2000-01-01');
    expect(acharDeslocamento(comKm)?.porVisita).toBe(true);
    const digitado = editarDeslocamento(comKm, { dias: 4 }, '2000-01-01');
    expect(acharDeslocamento(digitado)?.porVisita).toBeUndefined();
    expect(acharDeslocamento(digitado)?.quantidade).toBe(4);
  });

  it('avisa na confirmação o que troca os dias e o que continua', () => {
    const digitado = editarDeslocamento(obra, { km: 30, dias: 5, centavos: 9999 }, '2000-01-01');
    const antes = acharDeslocamento(digitado);
    const depois = calcularCom(digitado)?.extra;
    const pergunta = antes && depois ? perguntaDeRecalculo(antes, { ...depois, quantidade: 3 }) : '';
    expect(pergunta).toContain('- dias: de 5 para 3');
    expect(pergunta).toContain('Se você digitou os dias');
    expect(pergunta).toContain('O custo por dia que você digitou continua.');
  });

  it('não cria nem mantém linha sem km, dias e custo', () => {
    expect(editarDeslocamento(obra, { km: Number.NaN }, '2000-01-01').extras).toEqual([]);
    expect(editarDeslocamento(obra, { dias: 0 }, '2000-01-01').extras).toEqual([]);
    const comDias = editarDeslocamento(obra, { dias: 2 }, '2000-01-01');
    expect(comDias.extras).toHaveLength(1);
    expect(editarDeslocamento(comDias, { dias: 0 }, '2000-01-01').extras).toEqual([]);
    const comKm = editarDeslocamento(comDias, { km: 10 }, '2000-01-01');
    expect(editarDeslocamento(comKm, { dias: 0 }, '2000-01-01').extras).toHaveLength(1);
  });

  it('desfaz o que foi digitado, sem marcar o km estimado como digitado', () => {
    const feito = calcularCom(obra)?.orcamento ?? obra;
    const antes = acharDeslocamento(feito);
    const mexido = editarDeslocamento(feito, { km: 4 }, '2000-01-01');
    expect(restaurarDeslocamento(mexido, antes).extras).toEqual(feito.extras);
    expect(restaurarDeslocamento(obra, antes).extras).toEqual(feito.extras);
    const recriado = editarDeslocamento(obra, { dias: 4 }, '2000-01-01');
    expect(restaurarDeslocamento(recriado, antes).extras).toEqual(feito.extras);
    expect(restaurarDeslocamento(mexido, undefined).extras).toEqual([]);
  });

  it('alerta quando o km estimado é de outra posição, e nunca para o digitado', () => {
    const feito = calcularCom(obra)?.orcamento ?? obra;
    const x = acharDeslocamento(feito);
    expect(kmDesatualizado(x, kmEstimadoPara(feito, base))).toBe(false);
    const longe: Orcamento = {
      ...feito,
      regiao: { cidade: 'Outra', uf: 'SP', coords: { lat: 0, lon: 0.5 } },
    };
    expect(kmDesatualizado(x, kmEstimadoPara(longe, base))).toBe(true);
    expect(kmDesatualizado(x, null)).toBe(true);
    const digitado = editarDeslocamento(feito, { km: 30 }, '2000-01-01');
    expect(kmDesatualizado(acharDeslocamento(digitado), null)).toBe(false);
    expect(alertaDeKm(145, true)).toContain('A estimativa agora é de 145 km. Toque em Recalcular.');
    expect(alertaDeKm(null, true)).toContain('Toque em Recalcular e digite os km.');
    expect(alertaDeKm(null, false)).toContain('complete o veículo');
  });

  it('refaz o custo calculado quando o km muda e avisa o que recalcular muda', () => {
    const feito = calcularCom(obra)?.orcamento ?? obra;
    const comKm = editarDeslocamento(feito, { km: 40 }, '2000-01-01');
    expect(acharDeslocamento(comKm)?.preco.centavos).toBe(2000);
    const caro = { ...config, veiculo: { ...config.veiculo, precoLitro: 600 } };
    const novo = calcularCom(comKm, caro);
    expect(novo && mudancasDaViagem(acharDeslocamento(comKm), novo.extra)).toContain(
      'dados do veículo atualizados',
    );
  });

  it('não calcula sem os dados do veículo', () => {
    expect(calcularViagem(obra, calcular(obra), { base, veiculo: null }, '2000-01-01')).toBeNull();
  });
});

describe('piso e cômodo medido em m²', () => {
  const emM2: Ambiente = {
    id: 'quarto',
    nome: 'Quarto',
    medidas: { tipo: 'direto', paredesM2: 30, tetoM2: null },
    vaos: [],
  };

  it('serviço de piso entra no piso, sem depender de parede ou teto', () => {
    const o = incluir(com(comodo), 'sala', ['protecao-piso']);
    expect(lugares(o)).toEqual(['protecao-piso@sala:piso']);
  });

  it('só entra o que tem a área informada', () => {
    const ids = ['pintura-parede-interna', 'pintura-teto'];
    const plano = planejarServicos(com(emM2), 'quarto', ids, 'paredes');
    expect(plano.itens).toEqual([
      { catalogoId: 'pintura-parede-interna', ambienteId: 'quarto', superficie: 'paredes' },
    ]);
    expect(plano.ignorados.join()).toContain('área de teto');
  });

  it('trocar para m² deixa as duas áreas em branco', () => {
    const o = trocarMedida(com(comodo), 'sala', 'direto');
    expect(o.ambientes[0]?.medidas).toEqual({ tipo: 'direto', paredesM2: null, tetoM2: null });
  });
});
