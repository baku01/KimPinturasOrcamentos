// Quais perguntas fazer, em que ordem, e o que cada resposta grava.
//
// Valor que `responder` espera, por id (':<alvo>' = cômodo ou área externa):
//   perfil-diaria, perfil-gastos, perfil-ajudante   qualquer: quem grava o perfil é a tela
//   imovel            Imovel
//   elementos         Elemento[]
//   comodos           { [tipo de cômodo]: quantidade }
//   medir             'medidas' | 'direto' | 'olho'
//   tamanho:<id>      Tamanho
//   vaos:<id>         { portas: Vaos, janelas: Vaos }
//   azulejo:<id>      altura em metros; 0 = não tem
//   estado[:<alvo>]   Condicao[]
//   parte[:<alvo>]    { [condição]: Parte }   (opções da pergunta = condições; botões = PARTES)
//   acabamento[:<alvo>]  ('brilho' | 'liso' | 'nenhum')[]
//   teto              'bom' | 'igual'
//   cor[:<alvo>]      Cor
//   diferente         ids dos cômodos diferentes; [] = nenhum
//   horas-buracos, horas-moveis, piso   número
//   conserto-umidade  'sim' | 'nao'
//   area:<id>         { larguraM, alturaM, areaM2 }, com null no que não informou
//   peca:<elemento>   Peca sem `id` e `elemento`, ou uma lista delas
//   moveis            'vazio' | 'poucos' | 'muitos'
//   proteger          'sim' | 'nao'
//   execucao          'normal' | 'dificil' | 'muito-dificil'
//   andaime           'nao' | { alturaM, meses }
//   materiais         'profissional' | 'cliente'
//   regiao            qualquer: quem grava a cidade é a tela
import type { PerfilProfissional } from '../tipos';
import { CONDICOES_COM_PARTE } from './diagnostico';
import {
  AZULEJO_ATE_O_TETO,
  PECAS_PADRAO,
  REFERENCIAS,
  dimensoes,
  vaosPadrao,
} from './medidas';
import type {
  AreaExterna,
  Comodo,
  Condicao,
  Cor,
  Diagnostico,
  Elemento,
  Imovel,
  Parte,
  Peca,
  RespostasGuia,
  Tamanho,
  TipoComodo,
  Vaos,
} from './tipos';

export interface Opcao {
  valor: string;
  rotulo: string;
  ajuda?: string;
  icone: string;
}

export interface Pergunta {
  id: string;
  grupo: 'voce' | 'obra' | 'tamanho' | 'estado' | 'execucao' | 'final';
  texto: string;
  ajuda?: string;
  tipo:
    | 'uma'
    | 'varias'
    | 'contadores'
    | 'tamanho'
    | 'vaos'
    | 'partes'
    | 'dinheiro'
    | 'horas'
    | 'numero'
    | 'regiao'
    | 'peca'
    | 'area';
  opcoes: Opcao[];
  opcional: boolean;
  alvo?: string; // id do cômodo, área ou peça
}

/** Todos os nomes de ícone usados nas opções, para a tela desenhar. */
export const ICONES = [
  'alvenaria',
  'apartamento',
  'area',
  'azulejo',
  'balde',
  'banheiro',
  'brilho',
  'buraco',
  'carro',
  'casa',
  'cliente',
  'comercio',
  'corredor',
  'cozinha',
  'descascando',
  'escada',
  'fachada',
  'gota-alerta',
  'grade',
  'interrogacao',
  'janela',
  'lisa',
  'mancha',
  'mofo',
  'moveis',
  'muro',
  'nao',
  'olho',
  'parede',
  'parte',
  'pintor',
  'piso',
  'po',
  'pontos',
  'porta',
  'portao',
  'quarto',
  'regua',
  'sala',
  'sim',
  'teto',
  'textura',
] as const;

type Icone = (typeof ICONES)[number];

const opcao = (valor: string, rotulo: string, icone: Icone, ajuda?: string): Opcao => ({
  valor,
  rotulo,
  icone,
  ...(ajuda === undefined ? {} : { ajuda }),
});

/** Prefixo das anotações de `montar` em `respondidas`. */
export const GERADO = 'gerado:';

const SIM_NAO = [opcao('sim', 'Sim', 'sim'), opcao('nao', 'Não', 'nao')];

const IMOVEIS = [
  opcao('casa', 'Casa', 'casa'),
  opcao('apartamento', 'Apartamento', 'apartamento'),
  opcao('comercio', 'Comércio', 'comercio'),
  opcao('outro', 'Outro', 'interrogacao'),
];

const ELEMENTOS = [
  opcao('paredes-internas', 'Paredes de dentro', 'parede'),
  opcao('tetos', 'Tetos', 'teto'),
  opcao('paredes-externas', 'Paredes de fora', 'alvenaria'),
  opcao('fachada', 'Fachada', 'fachada'),
  opcao('muro', 'Muro', 'muro'),
  opcao('portas', 'Portas', 'porta'),
  opcao('janelas', 'Janelas', 'janela'),
  opcao('grades', 'Grades', 'grade'),
  opcao('portoes', 'Portões', 'portao'),
  opcao('pisos', 'Pisos', 'piso'),
  opcao('outros', 'Outra coisa', 'interrogacao'),
];

export const COMODOS: (Opcao & { valor: TipoComodo })[] = (
  [
    ['quarto', 'Quarto', 'quarto'],
    ['sala', 'Sala', 'sala'],
    ['cozinha', 'Cozinha', 'cozinha'],
    ['banheiro', 'Banheiro', 'banheiro'],
    ['corredor', 'Corredor', 'corredor'],
    ['garagem', 'Garagem', 'carro'],
    ['outro', 'Outro cômodo', 'area'],
  ] as const
).map(([valor, rotulo, icone]) => ({ valor, rotulo, icone }));

export const CONDICOES: (Opcao & { valor: Condicao })[] = (
  [
    ['conservada', 'Pintada e boa', 'lisa', 'Já tem tinta, sem defeito.'],
    ['nova', 'Parede nova', 'alvenaria', 'Reboco ou massa sem tinta.'],
    ['pequenas', 'Poucos defeitos', 'pontos', 'Riscos e furinhos em alguns lugares.'],
    ['muitas', 'Muitos defeitos', 'parte', 'Ondas e riscos na parede quase toda.'],
    ['descascando', 'Descascando', 'descascando', 'A tinta levanta, faz bolha ou sai na unha.'],
    ['buracos', 'Buracos', 'buraco', 'Cabe a ponta do dedo ou falta reboco.'],
    ['manchas', 'Manchas', 'mancha', 'Gordura, mão, caneta ou fumaça.'],
    ['mofo', 'Mofo', 'mofo', 'Pontos pretos ou verdes, cheiro de guardado.'],
    ['umidade', 'Umidade', 'gota-alerta', 'Parede molhada ou fria, mancha que cresce com chuva.'],
    ['po', 'Soltando pó', 'po', 'Passou a mão e saiu pó ou esfarelou.'],
    ['textura', 'Com textura', 'textura', 'Tem relevo ou grão.'],
    ['nao-sei', 'Não sei', 'interrogacao', 'Vai precisar conferir no local.'],
  ] as const
).map(([valor, rotulo, icone, ajuda]) => ({ valor, rotulo, icone, ajuda }));

export const PARTES: Opcao[] = [
  opcao('pontos', 'Só alguns pontos', 'pontos'),
  opcao('25', 'Um quarto', 'parte'),
  opcao('50', 'Metade', 'parte'),
  opcao('75', 'Quase tudo', 'parte'),
  opcao('100', 'Tudo', 'parede'),
];

const ACABAMENTOS = [
  opcao('brilho', 'A tinta de hoje tem brilho', 'brilho'),
  opcao('liso', 'O cliente quer bem lisa', 'lisa'),
  opcao('nenhum', 'Nenhum dos dois', 'nao'),
];

const CORES = [
  opcao('parecida', 'Parecida', 'balde'),
  opcao('escura-clara', 'De escura para clara', 'balde'),
  opcao('clara-escura', 'De clara para escura', 'balde'),
  opcao('viva', 'Cor forte', 'balde', 'Amarelo, vermelho, laranja...'),
];

const INTERNOS: Elemento[] = ['paredes-internas', 'tetos'];
const EXTERNOS = ['paredes-externas', 'fachada', 'muro', 'outros'] as const;
const PECAS = ['portas', 'janelas', 'grades', 'portoes'] as const;

const NOME_EXTERNO: Record<(typeof EXTERNOS)[number], string> = {
  'paredes-externas': 'Paredes de fora',
  fachada: 'Fachada',
  muro: 'Muro',
  outros: 'Outra área',
};

const NOME_PECA: Record<Peca['elemento'], string> = {
  portas: 'Portas',
  janelas: 'Janelas',
  grades: 'Grades',
  portoes: 'Portões',
};

const temInterno = (r: RespostasGuia): boolean => r.elementos.some((e) => INTERNOS.includes(e));

const diagnosticos = (r: RespostasGuia): Diagnostico[] =>
  [
    ...(r.comodos.length > 0 ? [r.paredes] : []),
    ...r.comodos.map((c) => c.diagnostico),
    ...r.externas.map((a) => a.diagnostico),
  ].filter((d): d is Diagnostico => d !== null && d !== undefined);

const tem = (r: RespostasGuia, condicao: Condicao): boolean =>
  diagnosticos(r).some((d) => d.condicoes.some((c) => c.condicao === condicao));

const peDireitoAlto = (r: RespostasGuia): boolean =>
  r.comodos.some((c) => (dimensoes(c)?.alturaM ?? 0) > 3);

type Contexto = { perfil: PerfilProfissional | null; temRegiao: boolean };

/** Só as perguntas que valem para as respostas dadas, na ordem. */
export function perguntas(r: RespostasGuia, c: Contexto): Pergunta[] {
  const lista: Pergunta[] = [];
  const perguntar = (
    id: string,
    grupo: Pergunta['grupo'],
    tipo: Pergunta['tipo'],
    texto: string,
    resto: Partial<Pick<Pergunta, 'opcoes' | 'ajuda' | 'opcional' | 'alvo'>> = {},
  ): void => {
    lista.push({ id, grupo, tipo, texto, opcoes: [], opcional: false, ...resto });
  };

  // Depois da primeira resposta o perfil já existe, mas as três continuam neste orçamento.
  const perfilNovo = c.perfil === null || r.respondidas.some((id) => id.startsWith('perfil-'));
  if (perfilNovo) {
    perguntar('perfil-diaria', 'voce', 'dinheiro', 'Quanto você quer ganhar por dia?');
    perguntar('perfil-gastos', 'voce', 'dinheiro', 'Quanto gasta por dia?', {
      ajuda: 'Condução e comida.',
    });
    perguntar('perfil-ajudante', 'voce', 'contadores', 'Trabalha com ajudante?', {
      ajuda: 'Quantos, e a diária de cada um.',
      opcoes: [opcao('ajudante', 'Ajudante', 'pintor')],
    });
  }

  perguntar('imovel', 'obra', 'uma', 'Onde é o serviço?', { opcoes: IMOVEIS });
  perguntar('elementos', 'obra', 'varias', 'O que vai pintar?', { opcoes: ELEMENTOS });

  if (temInterno(r)) {
    perguntar('comodos', 'obra', 'contadores', 'Quais cômodos?', { opcoes: COMODOS });
    perguntar('medir', 'tamanho', 'uma', 'Como quer medir?', {
      opcoes: [
        opcao('medidas', 'Tenho as medidas', 'regua'),
        opcao('direto', 'Sei os metros quadrados', 'area'),
        opcao('olho', 'No olho', 'olho', 'O preço fica aproximado.'),
      ],
    });
  }

  const paredes = r.elementos.includes('paredes-internas');
  if (r.jeitoDeMedir) {
    for (const comodo of r.comodos) {
      const alvo = comodo.id;
      const nome = comodo.nome;
      perguntar(`tamanho:${alvo}`, 'tamanho', 'tamanho', `${nome}: qual o tamanho?`, {
        alvo,
        opcoes:
          r.jeitoDeMedir === 'olho'
            ? REFERENCIAS.filter((x) => comodo.tipo === 'outro' || x.tipo === comodo.tipo).map((x) =>
                opcao(x.id, x.nome, 'regua'),
              )
            : [],
      });
      if (!paredes || r.jeitoDeMedir === 'direto') continue;
      perguntar(`vaos:${alvo}`, 'tamanho', 'vaos', `${nome}: quantas portas e janelas?`, {
        alvo,
        opcoes: [opcao('portas', 'Portas', 'porta'), opcao('janelas', 'Janelas', 'janela')],
      });
      if (comodo.tipo !== 'cozinha' && comodo.tipo !== 'banheiro') continue;
      perguntar(`azulejo:${alvo}`, 'tamanho', 'numero', `${nome}: até que altura tem azulejo?`, {
        alvo,
        opcoes: [
          opcao('0', 'Não tem', 'nao'),
          opcao('1.5', 'Meia parede (1,50 m)', 'azulejo'),
          opcao('2.1', 'Até a porta (2,10 m)', 'azulejo'),
          opcao(String(AZULEJO_ATE_O_TETO), 'Até o teto', 'azulejo'),
        ],
      });
    }
  }

  // Estado, parte, acabamento e cor de um alvo (sem alvo: as paredes em geral).
  const diagnosticar = (d: Diagnostico | null, onde: string, alvo?: string): void => {
    const id = (nome: string): string => (alvo === undefined ? nome : `${nome}:${alvo}`);
    const extra = alvo === undefined ? {} : { alvo };
    perguntar(id('estado'), 'estado', 'varias', `${onde}: como está?`, {
      ...extra,
      ajuda: 'Pode marcar mais de um.',
      opcoes: CONDICOES,
    });
    const comParte = CONDICOES.filter(
      (o) =>
        CONDICOES_COM_PARTE.includes(o.valor) &&
        d?.condicoes.some((x) => x.condicao === o.valor),
    );
    if (comParte.length > 0) {
      perguntar(id('parte'), 'estado', 'partes', `${onde}: quanto está assim?`, {
        ...extra,
        opcoes: comParte,
      });
    }
    if (alvo === undefined && paredes && r.elementos.includes('tetos')) {
      perguntar('teto', 'estado', 'uma', 'O teto está bom ou tem o mesmo problema?', {
        opcoes: [
          opcao('bom', 'Está bom, só pintar', 'sim'),
          opcao('igual', 'Tem o mesmo problema', 'teto'),
        ],
      });
    }
    perguntar(id('acabamento'), 'estado', 'varias', `${onde}: mais alguma coisa?`, {
      ...extra,
      opcoes: ACABAMENTOS,
      opcional: true,
    });
    perguntar(id('cor'), 'estado', 'uma', `${onde}: como a cor vai mudar?`, {
      ...extra,
      opcoes: CORES,
    });
  };

  if (temInterno(r)) {
    diagnosticar(r.paredes, paredes ? 'Paredes' : 'Tetos');
    if (r.comodos.length > 1) {
      perguntar('diferente', 'estado', 'varias', 'Algum cômodo está diferente?', {
        ajuda: 'Se todos estão iguais, é só continuar.',
        opcoes: r.comodos.map((x) => opcao(x.id, x.nome, 'area')),
        opcional: true,
      });
      for (const x of r.comodos) {
        if (x.diagnostico) diagnosticar(x.diagnostico, x.nome, x.id);
      }
    }
  }

  for (const area of r.externas) {
    perguntar(`area:${area.id}`, 'tamanho', 'area', `${area.nome}: qual o tamanho?`, {
      alvo: area.id,
      ajuda: 'Largura e altura, ou os metros quadrados.',
    });
    diagnosticar(area.diagnostico, area.nome, area.id);
  }

  if (tem(r, 'buracos')) {
    perguntar('horas-buracos', 'estado', 'horas', 'Quantas horas para fechar os buracos?', {
      opcional: true,
    });
  }
  if (tem(r, 'umidade')) {
    perguntar('conserto-umidade', 'estado', 'uma', 'A umidade vai ser consertada antes?', {
      ajuda: 'Sem o conserto a tinta nova estraga. Ele não entra neste orçamento.',
      opcoes: SIM_NAO,
    });
  }

  for (const elemento of PECAS) {
    if (!r.elementos.includes(elemento)) continue;
    const padrao = PECAS_PADRAO[elemento];
    perguntar(`peca:${elemento}`, 'tamanho', 'peca', `${NOME_PECA[elemento]}: como são?`, {
      alvo: elemento,
      ajuda: `Medida comum: ${String(padrao.larguraM)} × ${String(padrao.alturaM)} m.`,
    });
  }

  if (r.elementos.includes('pisos') && r.comodos.length === 0) {
    perguntar('piso', 'tamanho', 'numero', 'Quantos metros quadrados de piso?');
  }

  if (r.comodos.length > 0) {
    perguntar('moveis', 'execucao', 'uma', 'O lugar tem móveis?', {
      opcoes: [
        opcao('vazio', 'Está vazio', 'nao'),
        opcao('poucos', 'Poucos', 'moveis'),
        opcao('muitos', 'Muitos', 'moveis'),
      ],
    });
    if (r.moveis === 'poucos' || r.moveis === 'muitos') {
      perguntar('horas-moveis', 'execucao', 'horas', 'Quantas horas para mover e cobrir os móveis?', {
        opcional: true,
      });
    }
    perguntar('proteger', 'execucao', 'uma', 'Precisa proteger o piso?', { opcoes: SIM_NAO });
  }

  perguntar('execucao', 'execucao', 'uma', 'Como é para trabalhar lá?', {
    opcoes: [
      opcao('normal', 'Normal', 'sim'),
      opcao('dificil', 'Difícil', 'escada', 'Muito recorte ou canto apertado.'),
      opcao('muito-dificil', 'Muito difícil', 'escada', 'Lugar alto ou de acesso ruim.'),
    ],
  });
  if (r.externas.length > 0 || peDireitoAlto(r)) {
    perguntar('andaime', 'execucao', 'numero', 'Vai precisar de andaime?', {
      opcoes: [opcao('nao', 'Não', 'nao'), opcao('sim', 'Sim', 'escada')],
    });
  }

  perguntar('materiais', 'final', 'uma', 'Quem compra o material?', {
    opcoes: [
      opcao('profissional', 'Eu compro', 'pintor'),
      opcao('cliente', 'O cliente compra', 'cliente'),
    ],
  });
  if (r.materiais === 'profissional' && (!c.temRegiao || r.respondidas.includes('regiao'))) {
    perguntar('regiao', 'final', 'regiao', 'Em que cidade é a obra?', {
      ajuda: 'Para usar o preço da região.',
    });
  }

  return lista;
}

export function proxima(r: RespostasGuia, c: Contexto): Pergunta | null {
  return perguntas(r, c).find((p) => !r.respondidas.includes(p.id)) ?? null;
}

// --- Respostas ----------------------------------------------------------------------------

export function novasRespostas(): RespostasGuia {
  return {
    teto: null,
    imovel: null,
    elementos: [],
    jeitoDeMedir: null,
    comodos: [],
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
}

const nomeDoComodo = (tipo: TipoComodo, i: number, total: number): string => {
  const rotulo = COMODOS.find((o) => o.valor === tipo)?.rotulo ?? 'Cômodo';
  return total > 1 ? `${rotulo} ${String(i)}` : rotulo;
};

function comodosDe(
  quantos: Partial<Record<TipoComodo, number>>,
  atuais: readonly Comodo[],
): Comodo[] {
  return COMODOS.flatMap(({ valor: tipo }) => {
    const total = Math.max(0, Math.floor(quantos[tipo] ?? 0));
    return Array.from({ length: total }, (_, i): Comodo => {
      const id = `${tipo}-${String(i + 1)}`;
      const nome = nomeDoComodo(tipo, i + 1, total);
      const atual = atuais.find((x) => x.id === id);
      return atual
        ? { ...atual, nome }
        : { id, tipo, nome, tamanho: null, ...vaosPadrao(tipo), azulejoAteM: null };
    });
  });
}

const vazio = (cor: Cor = 'parecida'): Diagnostico => ({
  condicoes: [],
  brilho: false,
  liso: false,
  cor,
});

/** Muda o diagnóstico do alvo; sem alvo, o geral. */
function mudarDiagnostico(
  r: RespostasGuia,
  alvo: string | undefined,
  mudar: (d: Diagnostico) => Diagnostico,
): RespostasGuia {
  if (alvo === undefined) return { ...r, paredes: mudar(r.paredes ?? vazio()) };
  return {
    ...r,
    comodos: r.comodos.map((x) =>
      x.id === alvo ? { ...x, diagnostico: mudar(x.diagnostico ?? vazio()) } : x,
    ),
    externas: r.externas.map((x) =>
      x.id === alvo ? { ...x, diagnostico: mudar(x.diagnostico ?? vazio()) } : x,
    ),
  };
}

const numero = (valor: unknown): number | null =>
  typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? valor : null;

const lista = (valor: unknown): string[] =>
  Array.isArray(valor) ? valor.filter((x): x is string => typeof x === 'string') : [];

function gravar(r: RespostasGuia, p: Pergunta, valor: unknown): RespostasGuia {
  const [nome] = p.id.split(':');
  const alvo = p.alvo;
  const noComodo = (mudar: (x: Comodo) => Comodo): RespostasGuia => ({
    ...r,
    comodos: r.comodos.map((x) => (x.id === alvo ? mudar(x) : x)),
  });

  switch (nome) {
    case 'imovel':
      return { ...r, imovel: valor as Imovel };
    case 'elementos':
      return { ...r, elementos: lista(valor) as Elemento[] };
    case 'comodos':
      return {
        ...r,
        comodos: comodosDe(valor as Partial<Record<TipoComodo, number>>, r.comodos),
      };
    case 'medir':
      return { ...r, jeitoDeMedir: valor as RespostasGuia['jeitoDeMedir'] };
    case 'tamanho':
      return noComodo((x) => ({ ...x, tamanho: valor as Tamanho }));
    case 'vaos':
      return noComodo((x) => ({ ...x, ...(valor as { portas: Vaos; janelas: Vaos }) }));
    case 'azulejo':
      // A tela pode mandar o valor da opção, que é texto.
      return noComodo((x) => ({ ...x, azulejoAteM: numero(Number(valor)) || null }));
    case 'estado':
      return mudarDiagnostico(r, alvo, (d) => ({
        ...d,
        condicoes: (lista(valor) as Condicao[]).map((condicao) => ({
          condicao,
          parte: d.condicoes.find((x) => x.condicao === condicao)?.parte ?? 100,
        })),
      }));
    case 'parte': {
      const partes = valor as Partial<Record<Condicao, Parte>>;
      return mudarDiagnostico(r, alvo, (d) => ({
        ...d,
        condicoes: d.condicoes.map((x) => ({ ...x, parte: partes[x.condicao] ?? x.parte })),
      }));
    }
    case 'acabamento': {
      const marcados = lista(valor);
      return mudarDiagnostico(r, alvo, (d) => ({
        ...d,
        brilho: marcados.includes('brilho'),
        liso: marcados.includes('liso'),
      }));
    }
    case 'teto':
      return { ...r, teto: valor as RespostasGuia['teto'] };
    case 'cor':
      return mudarDiagnostico(r, alvo, (d) => ({ ...d, cor: valor as Cor }));
    case 'diferente': {
      const ids = lista(valor);
      return {
        ...r,
        comodos: r.comodos.map((x) => {
          const { diagnostico, ...resto } = x;
          return ids.includes(x.id)
            ? { ...resto, diagnostico: diagnostico ?? vazio(r.paredes?.cor) }
            : resto;
        }),
      };
    }
    case 'area': {
      const medidas = valor as Pick<AreaExterna, 'larguraM' | 'alturaM' | 'areaM2'>;
      return {
        ...r,
        externas: r.externas.map((x) => (x.id === alvo ? { ...x, ...medidas } : x)),
      };
    }
    case 'peca': {
      const elemento = alvo as Peca['elemento'];
      const novas = (Array.isArray(valor) ? valor : [valor]) as Omit<Peca, 'id' | 'elemento'>[];
      return {
        ...r,
        pecas: [
          ...r.pecas.filter((x) => x.elemento !== elemento),
          ...novas.map((x, i) => ({ ...x, id: `${elemento}-${String(i + 1)}`, elemento })),
        ],
      };
    }
    case 'piso':
      return { ...r, pisoM2: numero(valor) };
    case 'moveis':
      return { ...r, moveis: valor as RespostasGuia['moveis'] };
    case 'horas-moveis':
      return { ...r, horasMoveis: numero(valor) };
    case 'horas-buracos':
      return { ...r, horasBuracos: numero(valor) };
    case 'proteger':
      return { ...r, protegerPiso: valor === 'sim' || valor === true };
    case 'execucao':
      return { ...r, execucao: valor as RespostasGuia['execucao'] };
    case 'andaime':
      return { ...r, andaime: valor as RespostasGuia['andaime'] };
    case 'materiais':
      return { ...r, materiais: valor as RespostasGuia['materiais'] };
    case 'conserto-umidade':
      return { ...r, consertoAntes: valor === 'sim' };
    default:
      return r; // perfil e cidade são gravados pela tela
  }
}

/** Apaga o que as respostas atuais deixaram sem sentido. */
function limpar(antes: RespostasGuia, depois: RespostasGuia): RespostasGuia {
  let r = depois;
  const interno = temInterno(r);
  const externas = EXTERNOS.filter((e) => r.elementos.includes(e)).map(
    (elemento): AreaExterna =>
      r.externas.find((x) => x.id === elemento) ?? {
        id: elemento,
        elemento,
        nome: NOME_EXTERNO[elemento],
        larguraM: null,
        alturaM: null,
        areaM2: null,
        diagnostico: null,
      },
  );
  const comodos = (interno ? r.comodos : []).map((x) => {
    const { diagnostico, ...comodo } = x;
    return {
      ...comodo,
      tamanho: x.tamanho?.modo === r.jeitoDeMedir ? x.tamanho : null,
      azulejoAteM: r.elementos.includes('paredes-internas') ? x.azulejoAteM : null,
      ...(diagnostico && r.comodos.length > 1 ? { diagnostico } : {}),
    };
  });
  r = {
    ...r,
    externas,
    comodos,
    pecas: r.pecas.filter((x) => r.elementos.includes(x.elemento)),
    jeitoDeMedir: interno ? r.jeitoDeMedir : null,
    paredes: interno ? r.paredes : null,
    moveis: comodos.length > 0 ? r.moveis : null,
    protegerPiso: comodos.length > 0 ? r.protegerPiso : null,
    pisoM2: r.elementos.includes('pisos') && comodos.length === 0 ? r.pisoM2 : null,
  };
  r = {
    ...r,
    horasMoveis: r.moveis === 'poucos' || r.moveis === 'muitos' ? r.horasMoveis : null,
    horasBuracos: tem(r, 'buracos') ? r.horasBuracos : null,
    andaime: r.externas.length > 0 || peDireitoAlto(r) ? r.andaime : null,
    teto:
      interno && r.elementos.includes('paredes-internas') && r.elementos.includes('tetos')
        ? r.teto
        : null,
    consertoAntes: tem(r, 'umidade') && r.consertoAntes,
  };

  // Respostas que precisam ser dadas de novo.
  const refazer = new Set<string>();
  if (antes.jeitoDeMedir !== r.jeitoDeMedir) {
    for (const x of r.comodos) refazer.add(`tamanho:${x.id}`).add(`vaos:${x.id}`);
  }
  const alvos = (s: RespostasGuia): [string, Diagnostico | null | undefined][] => [
    ['parte', s.paredes],
    ...[...s.comodos, ...s.externas].map(
      (x): [string, Diagnostico | null | undefined] => [`parte:${x.id}`, x.diagnostico],
    ),
  ];
  const anteriores = new Map(alvos(antes));
  for (const [id, d] of alvos(r)) {
    const novas = d?.condicoes.some(
      (x) =>
        CONDICOES_COM_PARTE.includes(x.condicao) &&
        !anteriores.get(id)?.condicoes.some((y) => y.condicao === x.condicao),
    );
    if (novas) refazer.add(id);
  }

  const validas = new Set(perguntas(r, { perfil: null, temRegiao: false }).map((p) => p.id));
  return {
    ...r,
    respondidas: r.respondidas.filter(
      (id) => id.startsWith(GERADO) || (validas.has(id) && !refazer.has(id)),
    ),
  };
}

export function responder(r: RespostasGuia, id: string, valor: unknown): RespostasGuia {
  const p = perguntas(r, { perfil: null, temRegiao: false }).find((x) => x.id === id);
  if (!p) return r;
  const gravado = gravar(r, p, valor);
  return limpar(r, {
    ...gravado,
    respondidas: [...gravado.respondidas.filter((x) => x !== id), id],
  });
}

// --- Bolha da conversa --------------------------------------------------------------------

const decimal = (x: number | null): string =>
  x === null ? '?' : x.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

const rotulos = (opcoes: readonly Opcao[], valores: readonly string[]): string =>
  valores.map((v) => opcoes.find((o) => o.valor === v)?.rotulo ?? v).join(', ');

function tamanhoEmTexto(t: Tamanho | null | undefined): string {
  if (!t) return '';
  if (t.modo === 'direto') {
    return [
      t.paredesM2 === null ? '' : `paredes ${decimal(t.paredesM2)} m²`,
      t.tetoM2 === null ? '' : `teto ${decimal(t.tetoM2)} m²`,
    ]
      .filter(Boolean)
      .join(', ');
  }
  if (t.modo === 'medidas') {
    return `${decimal(t.comprimentoM)} × ${decimal(t.larguraM)} m, altura ${decimal(t.alturaM)} m`;
  }
  const nome = REFERENCIAS.find((x) => x.id === t.referencia)?.nome ?? 'No olho';
  const a = t.ajuste;
  return a
    ? `${nome}: ${decimal(a.comprimentoM)} × ${decimal(a.larguraM)} m, altura ${decimal(a.alturaM)} m`
    : nome;
}

/** Vazio para perfil e cidade, que não ficam nas respostas. */
export function respostaEmTexto(r: RespostasGuia, p: Pergunta): string {
  const [nome] = p.id.split(':');
  const comodo = r.comodos.find((x) => x.id === p.alvo);
  const area = r.externas.find((x) => x.id === p.alvo);
  const d = p.alvo === undefined ? r.paredes : (comodo?.diagnostico ?? area?.diagnostico);
  const horas = (h: number | null): string => (h === null ? 'Não informado' : `${decimal(h)} h`);
  const escolha = (valor: string | null): string =>
    valor === null ? '' : rotulos(p.opcoes, [valor]);

  switch (nome) {
    case 'imovel':
      return escolha(r.imovel);
    case 'elementos':
      return rotulos(p.opcoes, r.elementos);
    case 'comodos':
      return r.comodos.map((x) => x.nome).join(', ');
    case 'medir':
      return escolha(r.jeitoDeMedir);
    case 'tamanho':
      return tamanhoEmTexto(comodo?.tamanho);
    case 'vaos':
      return comodo
        ? `Portas: ${String(comodo.portas.quantidade)}, janelas: ${String(comodo.janelas.quantidade)}`
        : '';
    case 'azulejo':
      if (!comodo?.azulejoAteM) return 'Não tem';
      return comodo.azulejoAteM >= AZULEJO_ATE_O_TETO
        ? 'Até o teto'
        : `Até ${decimal(comodo.azulejoAteM)} m`;
    case 'estado':
      return rotulos(CONDICOES, d?.condicoes.map((x) => x.condicao) ?? []);
    case 'parte':
      return (d?.condicoes ?? [])
        .filter((x) => CONDICOES_COM_PARTE.includes(x.condicao))
        .map((x) => `${rotulos(CONDICOES, [x.condicao])}: ${rotulos(PARTES, [String(x.parte)])}`)
        .join('; ');
    case 'acabamento': {
      const marcados = [...(d?.brilho ? ['brilho'] : []), ...(d?.liso ? ['liso'] : [])];
      return rotulos(ACABAMENTOS, marcados.length > 0 ? marcados : ['nenhum']);
    }
    case 'teto':
      return escolha(r.teto);
    case 'cor':
      return escolha(d?.cor ?? null);
    case 'diferente': {
      const nomes = r.comodos.filter((x) => x.diagnostico).map((x) => x.nome);
      return nomes.length > 0 ? nomes.join(', ') : 'Todos iguais';
    }
    case 'area':
      return area
        ? area.areaM2 !== null
          ? `${decimal(area.areaM2)} m²`
          : `${decimal(area.larguraM)} × ${decimal(area.alturaM)} m`
        : '';
    case 'peca':
      return r.pecas
        .filter((x) => x.elemento === p.alvo)
        .map((x) => `${String(x.quantidade)} de ${x.material}`)
        .join(', ');
    case 'piso':
      return r.pisoM2 === null ? '' : `${decimal(r.pisoM2)} m²`;
    case 'moveis':
      return escolha(r.moveis);
    case 'horas-moveis':
      return horas(r.horasMoveis);
    case 'horas-buracos':
      return horas(r.horasBuracos);
    case 'proteger':
      return r.protegerPiso === null ? '' : r.protegerPiso ? 'Sim' : 'Não';
    case 'execucao':
      return escolha(r.execucao);
    case 'andaime':
      if (r.andaime === null) return '';
      return r.andaime === 'nao' ? 'Não' : `Sim, ${decimal(r.andaime.meses)} mês(es)`;
    case 'materiais':
      return escolha(r.materiais);
    case 'conserto-umidade':
      return r.consertoAntes ? 'Sim' : 'Não';
    default:
      return '';
  }
}
