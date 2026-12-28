// Perfil, cidade e medidas são FICTÍCIOS.
import { describe, expect, it } from 'vitest';
import { calcular } from '../calculo';
import { adicionarServico, novoExtra, novoOrcamento, removerServico } from '../padroes';
import type { Orcamento, PerfilProfissional, Servico } from '../tipos';
import { vaosPadrao } from './medidas';
import { montar } from './montar';
import { novasRespostas } from './perguntas';
import type { Comodo, Condicao, Cor, Diagnostico, Parte, Peca, RespostasGuia } from './tipos';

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

const diagnostico = (
  condicoes: [Condicao, Parte][] = [],
  cor: Cor = 'parecida',
): Diagnostico => ({
  condicoes: condicoes.map(([condicao, parte]) => ({ condicao, parte })),
  brilho: false,
  liso: false,
  cor,
});

const quarto = (extra: Partial<Comodo> = {}): Comodo => ({
  id: 'quarto-1',
  tipo: 'quarto',
  nome: 'Quarto',
  tamanho: { modo: 'medidas', comprimentoM: 3, larguraM: 4, alturaM: 2.5 },
  ...vaosPadrao('quarto'),
  azulejoAteM: null,
  ...extra,
});

const respostas = (extra: Partial<RespostasGuia> = {}): RespostasGuia => ({
  ...novasRespostas(),
  elementos: ['paredes-internas'],
  jeitoDeMedir: 'medidas',
  comodos: [quarto()],
  paredes: diagnostico(),
  protegerPiso: true,
  materiais: 'profissional',
  ...extra,
});

const montado = (r: RespostasGuia = respostas(), o = novoOrcamento('2000-01-01')): Orcamento =>
  montar(o, r, perfil);

/** Muda respostas de um orçamento já montado. */
const refazer = (o: Orcamento, mudanca: Partial<RespostasGuia>): Orcamento =>
  montar(o, { ...(o.guia ?? novasRespostas()), ...mudanca }, perfil);

const lista = (o: Orcamento): string[] =>
  o.servicos.map((s) => `${s.ambienteId}/${s.superficie}/${s.catalogoId ?? ''}`);

const servico = (o: Orcamento, catalogoId: string): Servico | undefined =>
  o.servicos.find((s) => s.catalogoId === catalogoId);

const mudarServico = (o: Orcamento, catalogoId: string, mudanca: Partial<Servico>): Orcamento => ({
  ...o,
  servicos: o.servicos.map((s) => (s.catalogoId === catalogoId ? { ...s, ...mudanca } : s)),
});

const areaDe = (o: Orcamento, catalogoId: string): number | undefined =>
  calcular(o).areas.find((a) => a.servicoId === servico(o, catalogoId)?.id)?.areaM2;

describe('repintura de um quarto', () => {
  const o = montado();

  it('cria ambiente, serviços com chave estável, equipe e percentuais do perfil', () => {
    expect(lista(o)).toEqual([
      'quarto-1/piso/protecao-piso',
      'quarto-1/paredes/pintura-parede-interna',
      'quarto-1/piso/limpeza-final',
    ]);
    expect(servico(o, 'pintura-parede-interna')?.guia).toBe(
      'serv:quarto-1:paredes:pintura-parede-interna',
    );
    expect(o).toMatchObject({
      versao: 2,
      materiaisPor: 'profissional',
      equipe: { voce: 20000, outros: [] },
      percentuais: { reservaPct: 10, lucroPct: 7.4, impostoPct: 0 },
    });
  });

  it('a fita vai nos consumos da pintura de parede', () => {
    const fita = servico(o, 'pintura-parede-interna')?.consumos.find(
      (c) => c.insumoId === 'sinapi:12815',
    );
    // (14 m de rodapé + 5,8 da porta + 5 da janela) + 10% = 0,5456 rolo, em 31,82 m² × 2 demãos
    expect(fita?.porDemaoM2).toBeCloseTo(0.5456 / 63.64, 7);
    expect(o.insumos.filter((i) => i.id === 'sinapi:12815')).toHaveLength(1);
  });
});

describe('repetível', () => {
  const completas = respostas({
    elementos: ['paredes-internas', 'tetos', 'fachada', 'portas'],
    comodos: [quarto(), quarto({ id: 'cozinha-1', tipo: 'cozinha', nome: 'Cozinha' })],
    paredes: diagnostico([['buracos', 25]], 'viva'),
    teto: 'igual',
    externas: [
      {
        id: 'fachada',
        elemento: 'fachada',
        nome: 'Fachada',
        larguraM: 10,
        alturaM: 6,
        areaM2: null,
        diagnostico: diagnostico(),
      },
    ],
    pecas: [porta('madeira', 'boa', 'esmalte')],
    moveis: 'muitos',
    horasMoveis: 2,
    horasBuracos: 1,
    execucao: 'dificil',
    andaime: { alturaM: 6, meses: 2 },
  });
  const regiao = { cidade: 'Cidade fictícia', uf: 'SP', coords: null };

  it('montar duas vezes dá o mesmo orçamento', () => {
    const um = montado(completas, { ...novoOrcamento('2000-01-01'), regiao });
    expect(montar(um, completas, perfil)).toEqual(um);
    expect(refazer(um, {})).toEqual(um);
  });

  it('horas fixas e andaime de fachada', () => {
    const o = montado(completas);
    expect(o.horasFixas?.map((h) => [h.guia, h.horasPintor])).toEqual([
      ['horas:moveis', 2],
      ['horas:buracos', 1],
    ]);
    expect(o.extras.map((e) => [e.catalogoId, e.quantidade])).toEqual([
      ['andaime-fachada-aluguel', 120],
      ['andaime-fachada-montagem', 60],
    ]);
  });

  it('a dificuldade não pesa na limpeza nem na proteção', () => {
    const o = montado(completas);
    expect(servico(o, 'pintura-parede-interna')?.fatorHoras).toBe(1.3);
    expect(servico(o, 'massa-corrida')?.fatorHoras).toBe(1.5); // o maior dos dois
    expect(servico(o, 'protecao-piso')?.fatorHoras).toBeUndefined();
    expect(servico(o, 'limpeza-final')?.fatorHoras).toBeUndefined();
  });
});

describe('preserva o que a pessoa fez', () => {
  it('edições, serviço e extra incluídos à mão', () => {
    let o = montado(respostas({ moveis: 'poucos', horasMoveis: 1 }));
    o = mudarServico(o, 'pintura-parede-interna', { demaos: 3, parteArea: 0.5 });
    o = adicionarServico(o, 'impermeabilizante', 'quarto-1', 'area'); // recusado: não há 'area'
    o = adicionarServico(o, 'textura-interna', 'quarto-1', 'paredes');
    o = {
      ...o,
      extras: [{ ...novoExtra('deslocamento', null), quantidade: 3 }],
      horasFixas: (o.horasFixas ?? []).map((h) => ({ ...h, horasPintor: 4 })),
      insumos: o.insumos.map((i) => ({
        ...i,
        fornecedor: 'cliente' as const,
        embalagens: i.embalagens.map((e) => ({
          ...e,
          preco: { centavos: 1234, origem: { tipo: 'digitado' as const, data: '2000-01-01' } },
        })),
      })),
    };
    const novo = refazer(o, { execucao: 'muito-dificil' });
    expect(servico(novo, 'pintura-parede-interna')).toMatchObject({
      demaos: 3,
      parteArea: 0.5,
      fatorHoras: 1.6, // não foi editado: segue a resposta nova
    });
    expect(servico(novo, 'textura-interna')).toBeDefined();
    expect(novo.extras).toEqual(o.extras);
    expect(novo.horasFixas?.[0]?.horasPintor).toBe(4);
    for (const i of o.insumos) {
      expect(novo.insumos.find((x) => x.id === i.id)).toEqual(i);
    }
  });

  it('item do guia removido não volta', () => {
    const o = montado();
    const sem = removerServico(o, servico(o, 'limpeza-final')?.id ?? '');
    const novo = refazer(sem, {});
    expect(servico(novo, 'limpeza-final')).toBeUndefined();
    expect(novo.guia?.descartados).toContain('serv:quarto-1:piso:limpeza-final');
    expect(servico(refazer(novo, {}), 'limpeza-final')).toBeUndefined();
  });

  it('o mesmo serviço incluído à mão não é duplicado', () => {
    let o = montado();
    o = adicionarServico(o, 'massa-corrida', 'quarto-1', 'paredes');
    const novo = refazer(o, { paredes: diagnostico([['buracos', 25]]) });
    expect(novo.servicos.filter((s) => s.catalogoId === 'massa-corrida')).toHaveLength(1);
  });

  it('medida ajustada à mão vale até a resposta de tamanho mudar', () => {
    const o = montado();
    const medidas = {
      tipo: 'comodo' as const,
      comprimentoM: 3.1,
      larguraM: 4,
      peDireitoM: 2.5,
    };
    const ajustado = { ...o, ambientes: o.ambientes.map((a) => ({ ...a, medidas })) };
    expect(refazer(ajustado, { execucao: 'dificil' }).ambientes[0]?.medidas).toEqual(medidas);
    const tamanho = { modo: 'medidas' as const, comprimentoM: 5, larguraM: 4, alturaM: 2.5 };
    const novo = refazer(ajustado, { comodos: [quarto({ tamanho })] });
    expect(novo.ambientes[0]?.medidas).toMatchObject({ comprimentoM: 5 });
  });

  it('resposta que muda tira o que deixou de valer e devolve depois', () => {
    const com = montado(respostas({ paredes: diagnostico([['buracos', 25]]) }));
    expect(servico(com, 'massa-corrida')).toBeDefined();
    const sem = refazer(com, { paredes: diagnostico() });
    expect(servico(sem, 'massa-corrida')).toBeUndefined();
    expect(sem.guia?.descartados).toEqual([]);
    expect(servico(refazer(sem, { paredes: com.guia?.paredes ?? null }), 'massa-corrida'))
      .toBeDefined();
  });

  it('quem compra o material muda os insumos', () => {
    const cliente = refazer(montado(), { materiais: 'cliente' });
    expect(cliente.insumos.every((i) => i.fornecedor === 'cliente')).toBe(true);
    const eu = refazer(cliente, { materiais: 'profissional' });
    expect(eu.insumos.every((i) => i.fornecedor === undefined)).toBe(true);
  });
});

describe('áreas', () => {
  const cem = respostas({
    jeitoDeMedir: 'direto',
    comodos: [quarto({ tamanho: { modo: 'direto', paredesM2: 100, tetoM2: null } })],
    paredes: diagnostico([['pequenas', 25]]),
  });

  it('correção na parte, pintura no todo', () => {
    const o = montado(cem);
    expect(areaDe(o, 'massa-corrida')).toBe(25);
    expect(areaDe(o, 'pintura-parede-interna')).toBe(100);
  });

  it('100 m² com 20% ajustado: 20 de correção e 100 de pintura', () => {
    // O guia só oferece quartos; 20% é ajuste do serviço, que o guia respeita.
    const o = refazer(mudarServico(montado(cem), 'massa-corrida', { parteArea: 0.2 }), {});
    expect(areaDe(o, 'massa-corrida')).toBe(20);
    expect(areaDe(o, 'pintura-parede-interna')).toBe(100);
  });

  it('azulejo até o teto: cômodo sem serviço, nem limpeza', () => {
    const c = quarto({ id: 'banheiro-1', tipo: 'banheiro', azulejoAteM: 99 });
    expect(lista(montado(respostas({ comodos: [c] })))).toEqual([]);
  });
});

describe('teto', () => {
  const teto = (r: Partial<RespostasGuia>): string[] =>
    montado(respostas({ elementos: ['paredes-internas', 'tetos'], ...r }))
      .servicos.filter((s) => s.superficie === 'teto')
      .map((s) => `${s.catalogoId ?? ''} ${String(s.demaos)}`);
  const ruim = diagnostico([['descascando', 25]], 'escura-clara');

  it('bom: só a pintura, mesmo com a parede ruim e a cor mudando', () => {
    expect(teto({ paredes: ruim, teto: 'bom' })).toEqual(['pintura-teto 2']);
  });

  it('igual: os preparos da parede, sem as demãos da cor', () => {
    expect(teto({ paredes: ruim, teto: 'igual' })).toEqual([
      'raspagem 1',
      'fundo-preparador-teto 1',
      'massa-corrida-teto 2',
      'pintura-teto 2',
    ]);
  });

  const doTeto = (r: Partial<RespostasGuia>, ambienteId = 'quarto-1'): string[] =>
    montado(respostas({ elementos: ['paredes-internas', 'tetos'], ...r }))
      .servicos.filter((s) => s.superficie === 'teto' && s.ambienteId === ambienteId)
      .map((s) => `${s.catalogoId ?? ''} ${String(s.parteArea ?? 1)}`);

  it('mofado com a parede boa: só o teto é tratado', () => {
    const r = { teto: 'mofo' as const, tetoParte: 25 as const };
    expect(doTeto(r)).toEqual([
      'tratamento-mofo 0.25',
      'fundo-preparador-teto 0.25',
      'pintura-teto 1',
    ]);
    const o = montado(respostas({ elementos: ['paredes-internas', 'tetos'], ...r }));
    expect(lista(o).filter((x) => x.includes('/paredes/'))).toEqual([
      'quarto-1/paredes/pintura-parede-interna',
    ]);
  });

  it('com umidade: o teto espera o conserto, a parede não', () => {
    const o = montado(respostas({ elementos: ['paredes-internas', 'tetos'], teto: 'umidade' }));
    expect(o.servicos.filter((s) => s.superficie === 'teto')).toEqual([]);
    expect(servico(o, 'pintura-parede-interna')).toBeDefined();
  });

  it('o cômodo diferente tem o seu', () => {
    const banheiro = quarto({
      id: 'banheiro-1',
      tipo: 'banheiro',
      nome: 'Banheiro',
      diagnostico: diagnostico(),
      teto: 'mofo',
      tetoParte: 50,
    });
    const r = { comodos: [quarto(), banheiro], teto: 'bom' as const };
    expect(doTeto(r)).toEqual(['pintura-teto 1']);
    expect(doTeto(r, 'banheiro-1')).toEqual([
      'tratamento-mofo 0.5',
      'fundo-preparador-teto 0.5',
      'pintura-teto 1',
    ]);
  });

  it('só o teto, de escuro para claro: três demãos', () => {
    const r = { elementos: ['tetos' as const], paredes: diagnostico([], 'escura-clara') };
    expect(teto(r)).toEqual(['pintura-teto 3']);
  });
});

describe('umidade', () => {
  const molhado = respostas({ paredes: diagnostico([['umidade', 100]]) });

  it('nada até o conserto ser confirmado', () => {
    expect(lista(montado(molhado))).toEqual([]);
    expect(lista(montado({ ...molhado, consertoAntes: true }))).toContain(
      'quarto-1/paredes/pintura-parede-interna',
    );
  });
});

function porta(
  material: Peca['material'],
  estado: Peca['estado'],
  acabamento: Peca['acabamento'],
): Peca {
  return {
    id: 'portas-1',
    elemento: 'portas',
    quantidade: 1,
    larguraM: 0.8,
    alturaM: 2.1,
    material,
    forma: 'com-batente',
    estado,
    acabamento,
  };
}

describe('peças', () => {
  it.each<[Peca['material'], Peca['estado'], Peca['acabamento'], string[]]>([
    ['madeira', 'nova', 'esmalte', ['fundo-madeira', 'esmalte-madeira']],
    ['madeira', 'boa', 'esmalte', ['lixamento-madeira', 'esmalte-madeira']],
    ['madeira', 'ruim', 'esmalte', ['remocao-madeira', 'fundo-madeira', 'esmalte-madeira']],
    ['madeira', 'nova', 'verniz', ['lixamento-madeira', 'verniz-madeira']],
    ['madeira', 'ruim', 'verniz', ['remocao-madeira', 'lixamento-madeira', 'verniz-madeira']],
    ['ferro', 'nova', 'esmalte', ['lixamento-metal', 'fundo-metal', 'esmalte-metal']],
    ['ferro', 'boa', 'esmalte', ['lixamento-metal', 'repintura-metal']],
    ['ferro', 'ferrugem', 'esmalte', ['remocao-metal', 'repintura-fundo-metal', 'repintura-metal']],
  ])('%s %s, %s', (material, estado, acabamento, esperado) => {
    const o = montado({
      ...novasRespostas(),
      elementos: ['portas'],
      pecas: [porta(material, estado, acabamento)],
    });
    expect(o.ambientes).toMatchObject([{ medidas: { tipo: 'area', areaM2: 5.04 } }]);
    expect(o.servicos.map((s) => s.catalogoId)).toEqual(esperado);
  });

  it('verniz em madeira nova leva três demãos', () => {
    const r = { ...novasRespostas(), elementos: ['portas' as const] };
    const o = montado({ ...r, pecas: [porta('madeira', 'nova', 'verniz')] });
    expect(servico(o, 'verniz-madeira')?.demaos).toBe(3);
  });
});
