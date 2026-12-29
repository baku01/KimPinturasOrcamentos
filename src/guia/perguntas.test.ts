import { describe, expect, it } from 'vitest';
import type { PerfilProfissional } from '../tipos';
import {
  ICONES,
  PARTES,
  marcadasDoEstado,
  novasRespostas,
  perguntas,
  proxima,
  responder,
  respostaEmTexto,
} from './perguntas';
import { vaosPadrao } from './medidas';
import type { Elemento, RespostasGuia } from './tipos';

// Valores fictícios.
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
const contexto = { perfil, temRegiao: false };

type Passo = [string, unknown];

const conversar = (passos: Passo[], r: RespostasGuia = novasRespostas()): RespostasGuia =>
  passos.reduce((atual, [id, valor]) => responder(atual, id, valor), r);

const ids = (r: RespostasGuia): string[] => perguntas(r, contexto).map((p) => p.id);

const olho = (referencia: string) => ({ modo: 'olho', referencia });

const UM_QUARTO: Passo[] = [
  ['elementos', ['paredes-internas']],
  ['comodos', { quarto: 1 }],
  ['tamanho:quarto-1', olho('quarto-m')],
];

describe('caminho mínimo', () => {
  const respostas: Record<string, unknown> = {
    imovel: 'casa',
    elementos: ['paredes-internas'],
    comodos: { quarto: 1 },
    'tamanho:quarto-1': olho('quarto-m'),
    'vaos:quarto-1': vaosPadrao('quarto'),
    estado: ['conservada'],
    teto: 'bom',
    cor: 'parecida',
    'cor-nova': 'Areia',
    moveis: 'vazio',
    'horas-moveis': 1,
    proteger: 'sim',
    execucao: 'normal',
    'perfil-ajudante': null,
    modalidade: 'empreita',
    materiais: 'profissional',
    regiao: null,
  };

  const percorrer = (mudancas: Record<string, unknown> = {}): string[] => {
    const valores = { ...respostas, ...mudancas };
    const feitas: string[] = [];
    let r = novasRespostas();
    for (let p = proxima(r, contexto); p !== null; p = proxima(r, contexto)) {
      expect(Object.keys(valores)).toContain(p.id);
      expect(feitas).not.toContain(p.id);
      feitas.push(p.id);
      r = responder(r, p.id, valores[p.id]);
    }
    return feitas;
  };

  it('repintura simples de um quarto: 14 perguntas depois do perfil', () => {
    expect(percorrer()).toEqual([
      'elementos',
      'imovel',
      'comodos',
      'tamanho:quarto-1',
      'vaos:quarto-1',
      'estado',
      'cor',
      'moveis',
      'proteger',
      'execucao',
      'perfil-ajudante',
      'modalidade',
      'materiais',
      'regiao',
    ]);
  });

  it.each<[string, Record<string, unknown>, string]>([
    ['com o teto', { elementos: ['paredes-internas', 'tetos'] }, 'teto'],
    ['mudando a cor', { cor: 'viva' }, 'cor-nova'],
    ['com móveis', { moveis: 'poucos' }, 'horas-moveis'],
  ])('%s: uma a mais', (_, mudancas, aMais) => {
    const feitas = percorrer(mudancas);
    expect(feitas).toHaveLength(15);
    expect(feitas).toContain(aMais);
  });
});

describe('perguntas que aparecem conforme as respostas', () => {
  const COM_TETO: Passo[] = [...UM_QUARTO, ['elementos', ['paredes-internas', 'tetos']]];

  it.each<[string, Passo[], string[], string[]]>([
    [
      'azulejo só em cozinha e banheiro',
      [
        ['elementos', ['paredes-internas']],
        ['comodos', { quarto: 1, cozinha: 1 }],
      ],
      ['azulejo:cozinha-1', 'vaos:quarto-1', 'diferente'],
      ['azulejo:quarto-1', 'teto', 'andaime', 'piso'],
    ],
    [
      'área direta não pergunta vãos',
      [...UM_QUARTO, ['tamanho:quarto-1', { modo: 'direto', paredesM2: 30, tetoM2: 9 }]],
      ['tamanho:quarto-1'],
      ['vaos:quarto-1', 'diferente'],
    ],
    ['só tetos', [['elementos', ['tetos']]], ['comodos', 'estado'], ['teto']],
    ['paredes e tetos', COM_TETO, ['teto'], ['parte-teto']],
    ['teto mofado', [...COM_TETO, ['teto', 'mofo']], ['parte-teto'], ['conserto-umidade']],
    ['umidade no teto', [...COM_TETO, ['teto', 'umidade']], ['conserto-umidade'], ['parte-teto']],
    ['cor que muda', [...UM_QUARTO, ['cor', 'escura-clara']], ['cor-nova'], []],
    ['cor parecida', [...UM_QUARTO, ['cor', 'parecida']], ['cor'], ['cor-nova']],
    [
      'condição com parte',
      [...UM_QUARTO, ['estado', ['descascando']]],
      ['parte'],
      ['horas-buracos', 'conserto-umidade'],
    ],
    [
      'buracos e umidade',
      [...UM_QUARTO, ['estado', ['buracos', 'umidade']]],
      ['horas-buracos', 'conserto-umidade'],
      [],
    ],
    [
      'fachada não pergunta cômodos nem móveis',
      [['elementos', ['fachada']]],
      ['area:fachada', 'estado:fachada', 'andaime'],
      ['comodos', 'estado', 'moveis', 'proteger'],
    ],
    ['piso sem cômodos', [['elementos', ['pisos']]], ['piso'], ['comodos']],
    [
      'peças',
      [['elementos', ['portas', 'grades']]],
      ['peca:portas', 'peca:grades'],
      ['peca:janelas'],
    ],
    ['móveis', [...UM_QUARTO, ['moveis', 'muitos']], ['horas-moveis'], []],
    ['cliente compra o material', [['materiais', 'cliente']], [], ['regiao']],
    ['eu compro', [['materiais', 'profissional']], ['regiao'], []],
    [
      'cliente compra, mas há andaime',
      [
        ['elementos', ['muro']],
        ['andaime', { alturaM: 4, meses: 1 }],
        ['materiais', 'cliente'],
      ],
      ['regiao'],
      [],
    ],
    [
      'cliente compra e o andaime foi dispensado',
      [
        ['elementos', ['muro']],
        ['andaime', 'nao'],
        ['materiais', 'cliente'],
      ],
      [],
      ['regiao'],
    ],
    [
      'cômodo diferente ganha as suas perguntas, com o teto dele',
      [
        ['elementos', ['paredes-internas', 'tetos']],
        ['comodos', { quarto: 2 }],
        ['diferente', ['quarto-2']],
      ],
      ['estado:quarto-2', 'teto:quarto-2', 'cor:quarto-2'],
      ['estado:quarto-1', 'teto:quarto-1'],
    ],
  ])('%s', (_, passos, presentes, ausentes) => {
    const lista = ids(conversar(passos));
    expect(lista).toEqual(expect.arrayContaining(presentes));
    for (const id of ausentes) expect(lista).not.toContain(id);
  });

  it('o perfil vem primeiro; os ajudantes, só depois de descrever a obra', () => {
    const lista = perguntas(novasRespostas(), { perfil: null, temRegiao: false });
    expect(lista.slice(0, 2).map((p) => p.id)).toEqual(['perfil-diaria', 'perfil-gastos']);
    const ordem = lista.map((p) => p.id);
    expect(ordem.slice(ordem.indexOf('execucao'))).toEqual([
      'execucao', 'perfil-ajudante', 'modalidade', 'materiais',
    ]);
    expect(lista[1]).toMatchObject({
      texto: 'Quanto gasta por dia com transporte e alimentação?',
      ajuda: 'Somando todos que vão à obra.',
    });
    expect(proxima(novasRespostas(), contexto)?.id).toBe('elementos');
  });

  it('com a cidade já escolhida, não pergunta a região', () => {
    const r = conversar([['materiais', 'profissional']]);
    const lista = perguntas(r, { perfil, temRegiao: true }).map((p) => p.id);
    expect(lista).not.toContain('regiao');
  });

  it('a parte é dita em fração', () => {
    expect(PARTES.map((o) => o.rotulo)).toEqual([
      'Só alguns pontos',
      'Pouco (1/4)',
      'Metade',
      'Quase tudo (3/4)',
      'Tudo',
    ]);
  });

  it('todo ícone usado está na lista', () => {
    const r = conversar([
      ['imovel', 'casa'],
      ['elementos', ['paredes-internas', 'tetos', 'fachada', 'portas']],
      ['comodos', { cozinha: 1, banheiro: 1 }],
      ['estado', ['descascando', 'umidade']],
      ['teto', 'mofo'],
      ['cor', 'viva'],
    ]);
    const usados = perguntas(r, { perfil: null, temRegiao: false }).flatMap((p) =>
      p.opcoes.map((o) => o.icone),
    );
    expect(usados.filter((icone) => !(ICONES as readonly string[]).includes(icone))).toEqual([]);
  });
});

describe('escopo antes do tipo de imóvel', () => {
  const fora = ['paredes-externas', 'fachada', 'muro', 'portoes'];

  it('G1: abre com todas as opções, inclusive ao editar um apartamento', () => {
    const primeira = proxima(novasRespostas(), contexto);
    const apto = conversar([['elementos', ['paredes-internas']], ['imovel', 'apartamento']]);
    expect(primeira).toMatchObject({ id: 'elementos', texto: 'O que vai pintar?' });
    expect(primeira?.opcoes.map((o) => o.valor)).toEqual([
      'paredes-internas', 'tetos', 'paredes-externas', 'fachada', 'muro', 'portas',
      'janelas', 'grades', 'portoes', 'pisos', 'outros',
    ]);
    expect(perguntas(apto, contexto).find((p) => p.id === 'elementos')?.opcoes).toEqual(primeira?.opcoes);
  });

  it.each(['paredes-internas', 'tetos', 'paredes-externas', 'fachada'])(
    'G2: %s pede imóvel em seguida', (elemento) => {
      const r = conversar([['elementos', [elemento]]]);
      expect(proxima(r, contexto)).toMatchObject({ id: 'imovel', texto: 'Qual o tipo de imóvel?' });
    },
  );

  it.each(['portoes', 'grades', 'portas', 'janelas', 'muro', 'pisos', 'outros'])(
    'G2: %s sozinho dispensa imóvel e cômodos', (elemento) => {
      const r = conversar([['elementos', [elemento]]]);
      expect(ids(r)).not.toContain('imovel');
      expect(ids(r)).not.toContain('comodos');
    },
  );

  it.each(fora)('G3: acrescentar %s reabre o imóvel e preserva a escolha', (elemento) => {
    const apto = conversar([['elementos', ['paredes-internas']], ['imovel', 'apartamento']]);
    const escopo = ['paredes-internas', elemento];
    const r = responder(apto, 'elementos', escopo);
    expect(r.elementos).toEqual(escopo);
    expect(r.imovel).toBeNull();
    expect(r.respondidas).not.toContain('imovel');
    const p = proxima(r, contexto);
    expect(p?.id).toBe('imovel');
    expect(p?.opcoes.map((opcao) => opcao.valor)).toEqual(['casa', 'comercio', 'outro']);
    expect(responder(r, 'imovel', 'apartamento')).toBe(r);
    expect(responder(r, 'imovel', 'casa').elementos).toEqual(escopo);
  });

  it('G4: um portão tem só o cartão da peça, execução, equipe, cobrança, comprador e cidade quando necessária', () => {
    const portao = conversar([['elementos', ['portoes']]]);
    expect(ids(portao)).toEqual([
      'elementos', 'peca:portoes', 'execucao', 'perfil-ajudante', 'modalidade', 'materiais',
    ]);
    const r = conversar([
      ['peca:portoes', {
        quantidade: 1, larguraM: 3, alturaM: 2, material: 'ferro',
        forma: 'chapa', estado: 'ferrugem', acabamento: 'esmalte',
      }],
      ['execucao', 'normal'],
      ['perfil-ajudante', null],
      ['modalidade', 'empreita'],
      ['materiais', 'profissional'],
    ], portao);
    expect(ids(r)).toEqual([
      'elementos', 'peca:portoes', 'execucao', 'perfil-ajudante', 'modalidade', 'materiais', 'regiao',
    ]);
    expect(proxima(r, contexto)?.id).toBe('regiao');
    expect(proxima(responder(r, 'materiais', 'cliente'), contexto)).toBeNull();
  });
});

describe('empreita ou diária', () => {
  const cobrar = (r: RespostasGuia) => perguntas(r, contexto).find((p) => p.id === 'modalidade');

  it('é pergunta de cada orçamento e guarda a resposta', () => {
    const p = cobrar(novasRespostas());
    expect(p?.opcoes.map((o) => o.valor)).toEqual(['empreita', 'diaria']);
    const r = responder(novasRespostas(), 'modalidade', 'diaria');
    expect(r.modalidade).toBe('diaria');
    expect(p && respostaEmTexto(r, p)).toBe('Diária');
  });

  it('o orçamento terminado antes da pergunta reabre terminado; o que estava no meio pergunta', () => {
    const antigo = { ...novasRespostas(), modalidade: undefined };
    expect(cobrar(antigo)).toBeDefined();
    const terminado = responder(antigo, 'materiais', 'cliente');
    expect(ids(terminado)).not.toContain('modalidade');
    expect(ids(terminado)).not.toContain('perfil-ajudante');
  });
});

describe('jeito de medir', () => {
  const DOIS: Passo[] = [
    ['elementos', ['paredes-internas']],
    ['comodos', { quarto: 2 }],
  ];
  const tamanhoDe = (r: RespostasGuia, id: string) =>
    perguntas(r, contexto).find((p) => p.id === `tamanho:${id}`);
  const MEDIDAS = { modo: 'medidas', comprimentoM: 3, larguraM: 3, alturaM: 2.6 };
  const DIRETO = { modo: 'direto', paredesM2: 30, tetoM2: 9 };

  it('não é uma pergunta: o tamanho vem sempre, com as referências', () => {
    const r = conversar(DOIS);
    expect(ids(r)).not.toContain('medir');
    expect(r.jeitoDeMedir).toBeNull();
    expect(tamanhoDe(r, 'quarto-1')?.opcoes.map((o) => o.valor)).toContain('quarto-m');
  });

  it('cada cômodo pode ser medido de um jeito, e o último fica de lembrança', () => {
    const r = conversar([
      ...DOIS,
      ['tamanho:quarto-1', olho('quarto-m')],
      ['vaos:quarto-1', vaosPadrao('quarto')],
      ['tamanho:quarto-2', MEDIDAS],
    ]);
    expect(r.jeitoDeMedir).toBe('medidas');
    expect(r.comodos.map((c) => c.tamanho?.modo)).toEqual(['olho', 'medidas']);
    expect(r.respondidas).toEqual(expect.arrayContaining(['tamanho:quarto-1', 'vaos:quarto-1']));
    expect(tamanhoDe(r, 'quarto-2')?.opcoes).not.toEqual([]);
  });

  it('só o cômodo com a área direta dispensa portas e janelas', () => {
    const lista = ids(conversar([...DOIS, ['tamanho:quarto-1', DIRETO]]));
    expect(lista).not.toContain('vaos:quarto-1');
    expect(lista).toContain('vaos:quarto-2');
  });
});

describe('brilho e parede lisa são respostas do estado', () => {
  it.each<[string, string[], string[]]>([
    ['junto com a condição', ['conservada', 'brilho', 'liso'], ['conservada']],
    ['sozinho', ['brilho'], []],
  ])('%s', (_, marcadas, condicoes) => {
    const r = conversar([...UM_QUARTO, ['estado', marcadas]]);
    expect(r.paredes?.condicoes.map((c) => c.condicao)).toEqual(condicoes);
    expect(r.paredes?.brilho).toBe(true);
    expect(marcadasDoEstado(r.paredes)).toEqual(marcadas);
    expect(ids(r)).not.toContain('acabamento');
  });
});

describe('cor nova', () => {
  const COM_COR: Passo[] = [...UM_QUARTO, ['cor', 'viva']];

  it('é opcional, com nomes e texto livre', () => {
    const p = perguntas(conversar(COM_COR), contexto).find((x) => x.id === 'cor-nova');
    expect(p).toMatchObject({ tipo: 'cor', opcional: true, texto: 'Paredes: qual a cor nova?' });
    expect(p?.opcoes.map((o) => o.valor)).toEqual([
      'Branco neve',
      'Areia',
      'Amarelo palha',
      'Pêssego',
      'Terracota',
      'Verde sálvia',
      'Azul céu',
      'Cinza grafite',
      'Definir depois',
    ]);
  });

  it.each<[string, string, string | undefined]>([
    ['um nome da lista', 'Areia', 'Areia'],
    ['um nome digitado', '  Verde da casa  ', 'Verde da casa'],
    ['definir depois', 'Definir depois', undefined],
  ])('%s', (_, valor, corNova) => {
    const r = conversar([...COM_COR, ['cor-nova', valor]]);
    expect(r.paredes?.corNova).toBe(corNova);
    expect(r.respondidas).toContain('cor-nova');
  });

  it.each<[string, Passo[], string]>([
    ['cômodo único', COM_COR, 'cor-nova'],
    [
      'cômodo diferente',
      [
        ['elementos', ['paredes-internas']],
        ['comodos', { quarto: 2 }],
        ['diferente', ['quarto-1']],
        ['cor:quarto-1', 'viva'],
      ],
      'cor-nova:quarto-1',
    ],
  ])('a resposta vale mais que a cor só do cômodo: %s', (_, passos, id) => {
    const r = conversar(passos);
    const comCor = {
      ...r,
      comodos: r.comodos.map((c) => (c.id === 'quarto-1' ? { ...c, corNova: 'Areia' } : c)),
    };
    const p = perguntas(comCor, contexto).find((x) => x.id === id);
    expect(p && respostaEmTexto(comCor, p)).toBe('Areia');

    const depois = responder(comCor, id, 'Terracota');
    expect(depois.comodos[0]?.corNova).toBeUndefined();
    expect(p && respostaEmTexto(depois, p)).toBe('Terracota');
  });

  it('voltar para cor parecida esquece o nome', () => {
    const r = conversar([...COM_COR, ['cor-nova', 'Areia'], ['cor', 'parecida']]);
    expect(r.paredes?.corNova).toBeUndefined();
    expect(r.respondidas).not.toContain('cor-nova');
  });
});

describe('sobrar um cômodo só', () => {
  const DOIS: Passo[] = [
    ['elementos', ['paredes-internas', 'tetos']],
    ['comodos', { quarto: 1, banheiro: 1 }],
    ['estado', ['conservada']],
    ['teto', 'bom'],
    ['cor', 'parecida'],
    ['diferente', ['banheiro-1']],
  ];

  it('o diagnóstico próprio do que ficou vira o geral', () => {
    const r = conversar([
      ...DOIS,
      ['estado:banheiro-1', ['mofo']],
      ['parte:banheiro-1', { mofo: 25 }],
      ['teto:banheiro-1', 'mofo'],
      ['parte-teto:banheiro-1', { mofo: 50 }],
      ['cor:banheiro-1', 'viva'],
      ['comodos', { banheiro: 1 }],
    ]);
    expect(r.comodos).toHaveLength(1);
    expect(r.comodos[0]?.diagnostico).toBeUndefined();
    expect(r.comodos[0]?.teto).toBeUndefined();
    expect(r.paredes).toMatchObject({ condicoes: [{ condicao: 'mofo', parte: 25 }], cor: 'viva' });
    expect([r.teto, r.tetoParte]).toEqual(['mofo', 50]);
    expect(r.respondidas).toEqual(
      expect.arrayContaining(['estado', 'parte', 'teto', 'parte-teto', 'cor']),
    );
    expect(r.respondidas.filter((id) => id.endsWith(':banheiro-1'))).toEqual([]);
  });

  it('marcado como diferente mas ainda não descrito: vale o geral', () => {
    const r = conversar([...DOIS, ['comodos', { banheiro: 1 }]]);
    expect(r.paredes?.condicoes.map((c) => c.condicao)).toEqual(['conservada']);
    expect(r.teto).toBe('bom');
  });
});

describe('responder apaga o que perdeu o sentido', () => {
  it('troca de elementos apaga cômodos e o que dependia deles', () => {
    const r = conversar([...UM_QUARTO, ['moveis', 'vazio'], ['elementos', ['fachada']]]);
    expect([r.comodos, r.jeitoDeMedir, r.paredes, r.moveis]).toEqual([[], null, null, null]);
    expect(r.respondidas).toEqual(['elementos']);
  });

  it.each<[string, Elemento[], Elemento[], boolean]>([
    ['a fachada entra', ['muro'], ['muro', 'fachada'], true],
    ['a fachada sai', ['muro', 'fachada'], ['muro'], true],
    ['a fachada não muda', ['muro'], ['muro', 'portas'], false],
  ])('%s', (_, antes, depois, refeito) => {
    const r = conversar([
      ['elementos', antes],
      ['andaime', { alturaM: 4, meses: 1 }],
      ['elementos', depois],
    ]);
    expect(r.andaime === null).toBe(refeito);
    expect(r.respondidas.includes('andaime')).toBe(!refeito);
  });

  it('condição nova pede a parte de novo e guarda a que já havia', () => {
    const r = conversar([
      ...UM_QUARTO,
      ['estado', ['descascando']],
      ['parte', { descascando: 25 }],
      ['estado', ['descascando', 'buracos']],
    ]);
    expect(r.respondidas).not.toContain('parte');
    expect(r.paredes?.condicoes).toEqual([
      { condicao: 'descascando', parte: 25 },
      { condicao: 'buracos', parte: 100 },
    ]);
  });

  it('outro problema no teto pede a parte de novo', () => {
    const r = conversar([
      ...UM_QUARTO,
      ['elementos', ['paredes-internas', 'tetos']],
      ['teto', 'mofo'],
      ['parte-teto', { mofo: 25 }],
      ['teto', 'descascando'],
    ]);
    expect(r.tetoParte).toBeUndefined();
    expect(r.respondidas).not.toContain('parte-teto');
  });

  it('sem a umidade, o conserto deixa de valer', () => {
    const antes: Passo[] = [...UM_QUARTO, ['estado', ['umidade']], ['conserto-umidade', 'sim']];
    expect(conversar(antes).consertoAntes).toBe(true);
    const r = conversar([...antes, ['estado', ['conservada']]]);
    expect(r.consertoAntes).toBe(false);
    expect(r.respondidas).not.toContain('conserto-umidade');
  });

  it('pergunta que não vale é ignorada', () => {
    const r = novasRespostas();
    expect(responder(r, 'azulejo:quarto-1', 2)).toBe(r);
  });
});

describe('resposta em texto', () => {
  const r = conversar([
    ['imovel', 'apartamento'],
    ...UM_QUARTO,
    ['elementos', ['paredes-internas', 'tetos']],
    ['estado', ['descascando', 'brilho']],
    ['parte', { descascando: 25 }],
    ['teto', 'mofo'],
    ['parte-teto', { mofo: 'pontos' }],
    ['cor', 'viva'],
    ['cor-nova', 'Terracota'],
    ['moveis', 'muitos'],
    ['horas-moveis', 1.5],
  ]);

  it.each([
    ['imovel', 'Apartamento'],
    ['elementos', 'Paredes de dentro, Tetos'],
    ['tamanho:quarto-1', 'Quarto médio'],
    ['estado', 'Descascando, Com brilho'],
    ['parte', 'Descascando: Pouco (1/4)'],
    ['teto', 'Mofo'],
    ['parte-teto', 'Só alguns pontos'],
    ['cor-nova', 'Terracota'],
    ['horas-moveis', '1,5 h'],
  ])('%s', (id, texto) => {
    const p = perguntas(r, contexto).find((x) => x.id === id);
    expect(p && respostaEmTexto(r, p)).toBe(texto);
  });
});
