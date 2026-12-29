import { afterEach, describe, expect, it, vi } from 'vitest';
import { calcular } from '../calculo';
import { adicionarServico, novoExtra, novoOrcamento } from '../padroes';
import type { Loja, Orcamento, Preco } from '../tipos';
import {
  aplicarSugestao,
  MODELO,
  montarPedido,
  pedirSugestao,
  type Sugestao,
} from './index';
import { sseOpenAI } from './sseDeTeste';

// Todos os dados são fictícios.
const HOJE = '2026-01-02';
const SERVICO = 'pintura-parede-interna';

function orcamento(): Orcamento {
  return {
    ...novoOrcamento('2026-01-01'),
    cliente: {
      nome: 'Fulano Fictício',
      contato: 'contato-ficticio@exemplo.invalid',
      enderecoObra: 'Rua Inventada do Teste, 0',
    },
    regiao: { cidade: 'Cidade Fictícia', uf: 'SP', coords: null },
    ambientes: [
      {
        id: 'amb1',
        nome: 'Cômodo Secreto',
        medidas: { tipo: 'comodo', comprimentoM: 4, larguraM: 3, peDireitoM: 2.5 },
        vaos: [{ id: 'v1', larguraM: 1, alturaM: 2.1, quantidade: 1 }],
      },
      { id: 'amb2', nome: 'Muro', medidas: { tipo: 'area', areaM2: 10 }, vaos: [] },
    ],
  };
}

const vazia: Sugestao = { servicos: [], embalagens: [], funcoes: [], extras: [], avisos: [] };

const loja = (i: number, nome: string | null): Loja => ({
  id: `node/${i}`,
  nome,
  categoria: 'tinta',
  distanciaM: i,
  site: null,
  telefone: '0000-0000',
  endereco: 'Endereço fictício',
  osmUrl: `https://osm.example/node/${i}`,
});

const digitado: Preco = { centavos: 999, origem: { tipo: 'digitado', data: HOJE } };
const deLoja: Preco = {
  centavos: 888,
  origem: { tipo: 'loja', nome: 'Loja Fictícia', url: null, data: HOJE },
};

const embalagem = (insumoId: string, tamanho: number, precoReais: number | null) => ({
  insumoId,
  tamanho,
  precoReais,
  loja: 'Loja Fictícia',
  fonteUrl: 'https://loja-ficticia.example/lata',
});

const comServico = () => adicionarServico(orcamento(), SERVICO, 'amb1', 'paredes');

describe('MODELO', () => {
  it('é um só por provedor', () => {
    expect(MODELO).toEqual({
      anthropic: { id: 'claude-sonnet-5-6', nome: 'Sonnet 5.6' },
      openai: { id: 'gpt-6.3-astra', nome: 'GPT-6.3-Astra' },
    });
  });
});

describe('montarPedido', () => {
  it('não leva dados do cliente nem nomes de ambientes', () => {
    const pedido = montarPedido(
      comServico(),
      [],
      'Casa de fulano fictício na Rua Inventada do Teste, 0 (contato-ficticio@exemplo.invalid)',
    );
    const enviado = JSON.stringify(pedido).toLowerCase();
    for (const proibido of ['fulano', 'contato-ficticio', 'rua inventada', 'cômodo secreto']) {
      expect(enviado).not.toContain(proibido);
    }
    expect(pedido.descricaoServico).toBe('Casa de [removido] na [removido] ([removido])');
  });

  it('manda áreas, serviços atuais e os itens do catálogo mesmo sem serviços', () => {
    const pedido = montarPedido(orcamento(), [], 'pintar o quarto');
    expect(pedido.cidade).toBe('Cidade Fictícia');
    expect(pedido.uf).toBe('SP');
    expect(pedido.ambientes).toEqual([
      { id: 'amb1', tipo: 'comodo', areasM2: { paredes: 32.9, teto: 12 } },
      { id: 'amb2', tipo: 'area', areasM2: { area: 10 } },
    ]);
    expect(pedido.servicosAtuais).toEqual([]);
    expect(pedido.insumos.map((i) => i.id)).toContain('sinapi:7356');
    expect(new Set(pedido.insumos.map((i) => i.id)).size).toBe(pedido.insumos.length);
    expect(pedido.funcoes.length).toBeGreaterThan(0);
  });

  it('remove cada parte do nome, sem distinguir maiúsculas nem acentos', () => {
    const o: Orcamento = {
      ...orcamento(),
      cliente: { nome: 'Ána Souza dos Testes', contato: '', enderecoObra: '' },
    };
    const descrever = (texto: string) => montarPedido(o, [], texto).descricaoServico;
    expect(descrever('casa da dona Ana, portão do SOUZA e varanda dos fundos')).toBe(
      'casa da dona [removido], portão do [removido] e varanda dos fundos',
    );
    expect(descrever('DONA ÂNA'.normalize('NFD'))).toBe('DONA [removido]');
    // "ana" dentro de outra palavra fica.
    const comum = 'lixar a persiana e a veneziana da varanda na semana que vem, com a Anabela';
    expect(descrever(comum)).toBe(comum);
  });

  it('remove o contato inteiro mesmo quando ele contém o nome', () => {
    const o: Orcamento = {
      ...orcamento(),
      cliente: { nome: 'Ana Souza', contato: 'ana@exemplo.invalid', enderecoObra: '' },
    };
    const pedido = montarPedido(o, [], 'falar em ana@exemplo.invalid');
    expect(pedido.descricaoServico).toBe('falar em [removido]');
  });

  it('remove o logradouro e o telefone escrito com outra formatação', () => {
    const o: Orcamento = {
      ...orcamento(),
      cliente: {
        nome: '',
        contato: '(00) 90000-1234',
        enderecoObra: 'Rua das Flores Inventadas, 10, Bairro Fictício',
      },
    };
    const descrever = (texto: string) => montarPedido(o, [], texto).descricaoServico;
    expect(descrever('obra na rua das flores inventadas, portão azul')).toBe(
      'obra na [removido], portão azul',
    );
    for (const telefone of ['00900001234', '00 9 0000 1234', '(00) 90000.1234']) {
      expect(descrever(`ligar ${telefone} cedo`)).toBe('ligar [removido] cedo');
    }
    // Outro número, com um dígito a mais, fica.
    expect(descrever('nota 009000012345')).toBe('nota 009000012345');
  });

  it('não corta os nomes do catálogo que coincidem com o nome do cliente', () => {
    const o: Orcamento = {
      ...orcamento(),
      cliente: { nome: 'Branca Pintor', contato: '', enderecoObra: '' },
      insumos: [
        { id: 'meu', nome: 'Tinta da Branca', unidade: 'L', perdaPct: 0, embalagens: [] },
      ],
    };
    const pedido = montarPedido(o, [], 'parede da Branca');
    expect(pedido.descricaoServico).toBe('parede da [removido]');
    const nomes = pedido.insumos.map((i) => i.nome);
    expect(nomes).toContain('Tinta acrílica premium branca fosca');
    expect(nomes).toContain('Tinta da [removido]');
    expect(pedido.funcoes.map((f) => f.nome)).toContain('Pintor');
  });

  it('diz onde cada serviço do catálogo se aplica', () => {
    const { catalogo } = montarPedido(orcamento(), [], '');
    expect(catalogo.find((c) => c.id === 'pintura-teto')).toMatchObject({
      superficies: ['teto'],
      ambiente: 'interno',
    });
    expect(catalogo.find((c) => c.id === 'pintura-parede-externa')).toMatchObject({
      superficies: ['area'],
      ambiente: 'externo',
    });
  });

  it('manda o cômodo medido em m² só com a área informada, e não oferece piso', () => {
    const o: Orcamento = {
      ...orcamento(),
      ambientes: [
        {
          id: 'quarto',
          nome: 'Quarto',
          medidas: { tipo: 'direto', paredesM2: 30, tetoM2: null },
          vaos: [],
        },
      ],
      servicos: [],
    };
    const { ambientes, catalogo } = montarPedido(o, [], '');
    expect(ambientes).toEqual([{ id: 'quarto', tipo: 'comodo', areasM2: { paredes: 30 } }]);
    expect(catalogo.flatMap((c) => c.superficies)).not.toContain('piso');
  });

  it('manda só as descrições dos extras com unidade própria, sem dados do cliente', () => {
    const semPreco: Preco = { centavos: null, origem: null };
    const o: Orcamento = {
      ...orcamento(),
      cliente: { nome: 'Fachada Fictícia', contato: '', enderecoObra: '' },
      extras: [
        novoExtra('andaime-fachada-aluguel', 'SP'),
        { id: 'x1', descricao: 'Caçamba da Fictícia', quantidade: 1, preco: semPreco, unidade: 'un' },
        { id: 'x2', descricao: 'Lona', quantidade: 1, preco: semPreco },
      ],
    };
    expect(montarPedido(o, [], '').extrasComUnidade).toEqual([
      'Aluguel de andaime de fachada', // nome do app, não é cortado
      'Caçamba da [removido]',
    ]);
    expect(montarPedido(o, [], '').andaimes).toEqual(['Aluguel de andaime de fachada']);
  });

  it('manda no máximo 15 lojas com nome, só com nome e site', () => {
    const lojas = [loja(0, null), ...Array.from({ length: 20 }, (_, i) => loja(i + 1, `L${i}`))];
    const pedido = montarPedido(orcamento(), lojas, '');
    expect(pedido.lojas).toHaveLength(15);
    expect(pedido.lojas[0]).toEqual({ nome: 'L0', site: null });
  });
});

describe('aplicarSugestao', () => {
  const servico = {
    catalogoId: SERVICO,
    ambienteId: 'amb1',
    superficie: 'paredes' as const,
    demaos: 3,
  };

  it('acrescenta o serviço com as demãos sugeridas, sem duplicar e sem mudar a entrada', () => {
    const original = orcamento();
    const novo = aplicarSugestao(
      original,
      { ...vazia, servicos: [servico, servico] },
      'openai',
      HOJE,
    );
    expect(novo.servicos).toHaveLength(1);
    expect(novo.servicos[0]?.demaos).toBe(3);
    expect(novo.percentuais).toEqual(original.percentuais);
    expect(original.servicos).toHaveLength(0);

    const base = comServico();
    const igual = aplicarSugestao(base, { ...vazia, servicos: [servico] }, 'openai', HOJE);
    expect(igual.servicos).toEqual(base.servicos);
  });

  it('ignora ids desconhecidos e superfície incompatível', () => {
    const base = comServico();
    const novo = aplicarSugestao(
      base,
      {
        ...vazia,
        servicos: [
          { ...servico, catalogoId: 'nao-existe' },
          { ...servico, ambienteId: 'nao-existe' },
          { ...servico, superficie: 'area' },
          { ...servico, ambienteId: 'amb2' },
        ],
        embalagens: [embalagem('nao-existe', 18, 10)],
        funcoes: [{ funcaoId: 'nao-existe', precoHoraReais: 10, fonteUrl: null }],
      },
      'anthropic',
      HOJE,
    );
    expect(novo).toEqual(base);
  });

  it('ignora serviço em superfície que ele não aceita', () => {
    const base = orcamento();
    const novo = aplicarSugestao(
      base,
      {
        ...vazia,
        servicos: [
          { ...servico, superficie: 'teto' }, // pintura de parede no teto
          { ...servico, catalogoId: 'pintura-teto' }, // pintura de teto na parede
        ],
      },
      'openai',
      HOJE,
    );
    expect(novo).toEqual(base);
  });

  it('ignora serviço externo em cômodo e o aceita em ambiente por área', () => {
    const externo = { catalogoId: 'pintura-parede-externa', demaos: 2 };
    const base = orcamento();
    const noComodo = aplicarSugestao(
      base,
      {
        ...vazia,
        servicos: [
          { ...externo, ambienteId: 'amb1', superficie: 'paredes' },
          { ...externo, ambienteId: 'amb1', superficie: 'teto' },
        ],
      },
      'openai',
      HOJE,
    );
    expect(noComodo).toEqual(base);

    const naArea = aplicarSugestao(
      base,
      { ...vazia, servicos: [{ ...externo, ambienteId: 'amb2', superficie: 'area' }] },
      'openai',
      HOJE,
    );
    expect(naArea.servicos).toHaveLength(1);
  });

  const extraDaIA = (descricao: string) => ({
    descricao,
    quantidade: 5,
    precoReais: 12.34,
    fonteUrl: null,
  });
  const semPreco: Preco = { centavos: null, origem: null };

  it('não altera preço nem quantidade de extra com unidade própria ou de deslocamento', () => {
    const base: Orcamento = {
      ...orcamento(),
      extras: [
        novoExtra('andaime-fachada-aluguel', 'SP'),
        {
          id: 'x1',
          descricao: 'Ida à obra',
          quantidade: 3,
          preco: semPreco,
          deslocamento: {
            kmIdaVolta: 10,
            kmEstimado: false,
            consumoKmPorL: 10,
            precoLitro: 500,
            outrosPorDia: 0,
          },
        },
        { id: 'x2', descricao: 'Lona', quantidade: 2, preco: semPreco },
      ],
    };
    const novo = aplicarSugestao(
      base,
      {
        ...vazia,
        extras: ['aluguel de andaime de fachada', 'Ida à obra', 'lona'].map(extraDaIA),
      },
      'openai',
      HOJE,
    );
    expect(novo.extras.slice(0, 2)).toEqual(base.extras.slice(0, 2));
    expect(novo.extras).toHaveLength(3);
    // Controle: sem unidade, o preço pendente é preenchido e a quantidade fica.
    expect(novo.extras[2]).toMatchObject({ quantidade: 2, preco: { centavos: 1234 } });
  });

  const comExtras = (o: Orcamento, ...descricoes: string[]) =>
    aplicarSugestao(o, { ...vazia, extras: descricoes.map(extraDaIA) }, 'openai', HOJE);

  it.each([
    'Deslocamento',
    'DESLOCAMENTOS da equipe',
    'Transporte até a obra',
    'Viagem',
    'Duas viagens',
    'Pedágio',
    'Estacionamento',
    'Combustível',
    'Gasolina',
    'Deslocamento até a obra com material',
    'Ida e volta à obra',
    'Transporte da equipe e material',
    'Transporte dos pintores e material',
    'Deslocamento de pessoas e material',
    'Transporte de material e do pessoal',
    'Transporte de material pela equipe',
    'Transporte da equipe e equipamentos',
    'Estacionamento na obra',
    'Taxa de estacionamento',
    'Estacionamento para a equipe de pintura',
    'Gasolina da equipe',
  ])('não cria extra de ida do prestador: %s', (descricao) => {
    const base = orcamento();
    expect(comExtras(base, descricao)).toEqual(base);
  });

  it.each([
    'Deslocamento de móveis',
    'Deslocamento e proteção da mobília',
    'Transportar os móveis',
    'Transporte de material',
    'Transporte de tintas e materiais',
    'Retirada e transporte do entulho',
    'Frete',
    'Frete de material',
    'Entrega de material',
    'Demarcação de vagas de estacionamento',
    'Pintura do piso do estacionamento',
    'Transporte do andaime',
    'Transporte de equipamentos',
    'Aluguel de compressor a gasolina',
    'Retirada e transporte de entulho pela equipe',
    'Deslocamento de móveis pela equipe',
  ])('cria o extra que é outro custo: %s', (descricao) => {
    expect(comExtras(orcamento(), descricao).extras).toMatchObject([{ descricao }]);
  });

  it('não cria andaime quando o orçamento já tem um', () => {
    const doCatalogo: Orcamento = {
      ...orcamento(),
      extras: [{ ...novoExtra('andaime-torre-aluguel', 'SP'), descricao: 'Torre' }],
    };
    expect(comExtras(doCatalogo, 'Andaime', 'Montagem de andaimes')).toEqual(doCatalogo);

    const digitadoSemPreco: Orcamento = {
      ...orcamento(),
      extras: [{ id: 'x1', descricao: 'Andaime', quantidade: 2, preco: semPreco }],
    };
    const novo = comExtras(digitadoSemPreco, 'andaime', 'Aluguel de andaime', 'Lona');
    // O que já existe recebe o preço; só o andaime novo fica de fora.
    expect(novo.extras.map((e) => e.descricao)).toEqual(['Andaime', 'Lona']);
    expect(novo.extras[0]?.preco.centavos).toBe(1234);
  });

  it('cria os extras de andaime quando não há nenhum', () => {
    const novo = comExtras(orcamento(), 'Aluguel de andaime', 'Montagem de andaime');
    expect(novo.extras).toHaveLength(2);
  });

  it('troca preço de referência ou nulo e acrescenta embalagem nova', () => {
    const base = comServico();
    const insumoId = base.insumos[0]!.id;
    const funcaoId = base.funcoes[0]!.id;
    const novo = aplicarSugestao(
      base,
      {
        ...vazia,
        embalagens: [embalagem(insumoId, 1, 12.34), embalagem(insumoId, 18, 111.11)],
        funcoes: [{ funcaoId, precoHoraReais: 22.22, fonteUrl: null }],
      },
      'anthropic',
      HOJE,
    );
    const origem = {
      tipo: 'ia',
      provedor: 'anthropic',
      url: 'https://loja-ficticia.example/lata',
      data: HOJE,
    };
    expect(novo.insumos[0]?.embalagens.map((e) => [e.tamanho, e.preco])).toEqual([
      [1, { centavos: 1234, origem }],
      [18, { centavos: 11111, origem }],
    ]);
    expect(novo.funcoes[0]?.precoHora).toEqual({
      centavos: 2222,
      origem: { tipo: 'ia', provedor: 'anthropic', url: null, data: HOJE },
    });
  });

  it('preserva preço digitado e de loja', () => {
    const base = comServico();
    const insumoId = base.insumos[0]!.id;
    const funcaoId = base.funcoes[0]!.id;
    const editado: Orcamento = {
      ...base,
      insumos: base.insumos.map((i) => ({
        ...i,
        embalagens: [{ id: 'e1', tamanho: 18, preco: deLoja }],
      })),
      funcoes: base.funcoes.map((f) => ({ ...f, precoHora: digitado })),
    };
    const novo = aplicarSugestao(
      editado,
      {
        ...vazia,
        embalagens: [embalagem(insumoId, 18, 1)],
        funcoes: [{ funcaoId, precoHoraReais: 1, fonteUrl: null }],
      },
      'openai',
      HOJE,
    );
    expect(novo.insumos).toEqual(editado.insumos);
    expect(novo.funcoes).toEqual(editado.funcoes);
  });

  it.each([
    ['digitado', digitado],
    ['de loja', deLoja],
  ])('com preço %s, não acrescenta embalagem e o material não muda', (_nome, doUsuario) => {
    const base = comServico();
    const insumoId = base.insumos[0]!.id;
    // Embalagem do usuário ao lado da de referência, que o cálculo ignora.
    const editado: Orcamento = {
      ...base,
      insumos: base.insumos.map((i) => ({
        ...i,
        embalagens: [...i.embalagens, { id: 'e1', tamanho: 18, preco: doUsuario }],
      })),
    };
    const sugestao = {
      ...vazia,
      embalagens: [embalagem(insumoId, 1, 0.01), embalagem(insumoId, 3.6, 0.02)],
    };
    const material = (o: Orcamento) =>
      calcular(o).materiais.find((m) => m.insumoId === insumoId);

    const novo = aplicarSugestao(editado, sugestao, 'openai', HOJE);
    expect(novo.insumos).toEqual(editado.insumos);
    expect(material(novo)?.subtotal).toBeGreaterThan(0);
    expect(material(novo)).toEqual(material(editado));

    // Controle: sem preço do usuário, a mesma sugestão muda o material.
    const semUsuario = aplicarSugestao(base, sugestao, 'openai', HOJE);
    expect(material(semUsuario)?.subtotal).not.toBe(material(base)?.subtotal);
  });

  it('preço não achado não altera nada', () => {
    const base = comServico();
    const novo = aplicarSugestao(
      base,
      {
        ...vazia,
        embalagens: [embalagem(base.insumos[0]!.id, 18, null)],
        funcoes: [{ funcaoId: base.funcoes[0]!.id, precoHoraReais: null, fonteUrl: null }],
      },
      'openai',
      HOJE,
    );
    expect(novo).toEqual(base);
  });

  it('extra sem preço fica pendente; extra digitado com o mesmo nome não é duplicado', () => {
    const base: Orcamento = {
      ...orcamento(),
      extras: [{ id: 'x1', descricao: 'Andaime', quantidade: 2, preco: digitado }],
    };
    const novo = aplicarSugestao(
      base,
      {
        ...vazia,
        extras: [
          { descricao: ' andaime ', quantidade: 9, precoReais: 1, fonteUrl: null },
          { descricao: 'Caçamba', quantidade: 1, precoReais: null, fonteUrl: null },
        ],
      },
      'openai',
      HOJE,
    );
    expect(novo.extras).toHaveLength(2);
    expect(novo.extras[0]).toEqual(base.extras[0]);
    expect(novo.extras[1]).toMatchObject({
      descricao: 'Caçamba',
      preco: { centavos: null, origem: null },
    });
  });
});

describe('pedirSugestao', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Simula a OpenAI devolvendo `sugestao`. */
  async function sugerir(o: Orcamento, sugestao: Sugestao) {
    const content = [{ type: 'output_text', text: JSON.stringify(sugestao) }];
    const corpo = { status: 'completed', output: [{ type: 'message', content }] };
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(sseOpenAI(corpo)),
    );
    const resposta = await pedirSugestao({
      provedor: 'openai',
      chave: 'chave-ficticia',
      modelo: 'gpt-6.3-astra',
      pedido: montarPedido(o, [], 'pintar'),
      sinal: new AbortController().signal,
    });
    return resposta.sugestao;
  }

  it('tira os extras que a IA não pode criar ou mudar e conta nos avisos', async () => {
    const o: Orcamento = { ...orcamento(), extras: [novoExtra('andaime-fachada-aluguel', 'SP')] };
    const extra = (descricao: string) => ({
      descricao,
      quantidade: 1,
      precoReais: null,
      fonteUrl: null,
    });
    const lida = await sugerir(o, {
      ...vazia,
      extras: [
        'aluguel de andaime de fachada',
        'Montagem de andaime',
        'Pedágio',
        'Transporte de entulho',
        'Lona',
      ].map(extra),
    });
    expect(lida.extras).toEqual([extra('Transporte de entulho'), extra('Lona')]);
    expect(lida.avisos).toEqual([
      'Extras sugeridos que ficaram de fora (o app calcula o deslocamento, não muda extra com unidade própria e não repete andaime): 3. Se algum for outro custo, inclua à mão: “aluguel de andaime de fachada”; “Montagem de andaime”; “Pedágio”.',
    ]);
  });

  it('cita no aviso a descrição retirada numa linha só e cortada em 80 caracteres', async () => {
    const descricao = `Pedágio\n\u202E<b>${'x'.repeat(200)}</b>`;
    const lida = await sugerir(orcamento(), {
      ...vazia,
      extras: [{ descricao, quantidade: 1, precoReais: null, fonteUrl: null }],
    });
    // Marcação fica como texto: quem mostra o aviso não interpreta HTML.
    const curta = `Pedágio <b>${'x'.repeat(68)}…`;
    expect([...curta]).toHaveLength(80);
    expect(lida.avisos[0]?.endsWith(`inclua à mão: “${curta}”.`)).toBe(true);
  });

  it('tira os serviços que não cabem no ambiente e conta nos avisos', async () => {
    const valido = {
      catalogoId: SERVICO,
      ambienteId: 'amb1',
      superficie: 'paredes' as const,
      demaos: 2,
    };
    const sugestao = await sugerir(orcamento(), {
      ...vazia,
      servicos: [
        valido,
        { ...valido, catalogoId: 'pintura-parede-externa' },
        { ...valido, catalogoId: 'pintura-teto' },
        { ...valido, catalogoId: 'id-inventado' },
      ],
      avisos: ['Confira.'],
    });
    expect(sugestao.servicos).toEqual([valido]);
    expect(sugestao.avisos).toEqual([
      'Confira.',
      'Serviços sugeridos que não servem ao ambiente ou à superfície e ficaram de fora: 3. Pintura de parede externa de casa (premium); Pintura de teto (premium).',
    ]);
  });
});
