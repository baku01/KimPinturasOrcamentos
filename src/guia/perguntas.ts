// Quais perguntas fazer, em que ordem, e o que cada resposta grava.
//
// Valor que `responder` espera, por id (':<alvo>' = cômodo ou área externa):
//   perfil-diaria, perfil-ajudante, perfil-gastos   qualquer: quem grava o perfil é a tela
//   imovel            Imovel
//   elementos         Elemento[]
//   comodos           { [tipo de cômodo]: quantidade }
//   tamanho:<id>      Tamanho (o `modo` usado fica em jeitoDeMedir, de lembrança)
//   vaos:<id>         { portas: Vaos, janelas: Vaos }
//   azulejo:<id>      altura em metros; 0 = não tem
//   estado[:<alvo>]   (Condicao | 'brilho' | 'liso')[]   marcadas hoje: marcadasDoEstado(d)
//   parte[:<alvo>]    { [condição]: Parte }   (opções da pergunta = condições; botões = PARTES)
//   teto[:<cômodo>]   Teto
//   parte-teto[:<cômodo>]  { mofo | descascando: Parte }, como em `parte`
//   cor[:<alvo>]      Cor
//   cor-nova[:<alvo>] tipo 'cor', só se a cor muda: nome de uma opção ou texto livre.
//                     Vale mais que o `corNova` do cômodo, que sai.
//   diferente         ids dos cômodos diferentes; [] = nenhum
//   horas-buracos, horas-moveis   número, ou null em "Não sei agora"
//   piso              número
//   piso:<cômodo>     número, só para proteger o chão de quem só sabe a área das paredes
//   conserto-umidade  'sim' | 'nao', ou as superfícies que vão ser consertadas (chaveDoAlvo)
//   area:<id>         medidas, e para 'outros' também nome, material, estadoPeca e acabamento
//   peca:<elemento>   Peca sem `id` e `elemento`, ou uma lista delas
//   moveis            'vazio' | 'poucos' | 'muitos'
//   proteger          'sim' | 'nao'
//   execucao          'normal' | 'dificil' | 'muito-dificil'
//   andaime           'nao' | { alturaM, meses }
//   modalidade        'empreita' | 'diaria'
//   materiais         'profissional' | 'cliente'
//   regiao            qualquer: quem grava a cidade é a tela
import type { PerfilProfissional } from '../tipos';
import {
  CONDICOES_COM_PARTE,
  TETO_GERAL,
  alvosUmidos,
  chaveDoAlvo,
  corDoComodo,
  diagnosticoDoTeto,
  tetoDoComodo,
  vaiConsertar,
} from './diagnostico';
import {
  AZULEJO_ATE_O_TETO,
  PECAS_PADRAO,
  REFERENCIAS,
  areaDeAlvenaria,
  areaExterna,
  areasSomaveis,
  dimensoes,
  faltaAreaDoPiso,
  faltaIdentificarArea,
  somarMedidasDeArea,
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
  Teto,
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
    | 'area'
    | 'cor';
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

/**
 * Em `respondidas`: a equipe foi dita na conversa, e `montar` não volta à do perfil. Com
 * `:<pergunta de perfil>`, ela foi coberta só neste orçamento e não faz o guia abrir as outras.
 */
export const EQUIPE_DITA = 'equipe-dita';
export const TINTA_CLIENTE = 'tinta-cliente';
export const TINTA_PROFISSIONAL = 'tinta-profissional';
export const LADO_MEDIDO = 'lado-medido:';
export const ESTADO_PERDIDO = 'estado-perdido:';
export const PULADA = 'pulada:';
/** Com `transporte` ou `alimentacao`: o gasto que a conversa ainda não ouviu. */
export const GASTO_EM_ABERTO = 'gasto-em-aberto:';
export const PESQUISA_FEITA = 'entrevista:pesquisa-feita';
// Só até montar: uma medida repetida também corrige um ajuste da edição avançada.
export const MEDIDA_DITA = 'medida-dita:';
export const medidaDaAreaFoiDita = (respondidas: readonly string[], id: string): boolean =>
  respondidas.includes(`${MEDIDA_DITA}${id}:todos`);
export const somaDaArea = (id: string): string => `${MEDIDA_DITA}${id}:soma:`;

export function quemCompraTinta(r: RespostasGuia): 'cliente' | 'profissional' {
  if (r.respondidas.includes(TINTA_PROFISSIONAL)) return 'profissional';
  if (r.respondidas.includes(TINTA_CLIENTE)) return 'cliente';
  return r.materiais ?? 'profissional';
}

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
    ['conservada', 'Pintura em bom estado', 'lisa', 'Já tem tinta, sem defeito.'],
    ['nova', 'Sem pintura', 'alvenaria', 'Reboco ou massa sem tinta.'],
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
  opcao('25', 'Pouco (1/4)', 'parte'),
  opcao('50', 'Metade', 'parte'),
  opcao('75', 'Quase tudo (3/4)', 'parte'),
  opcao('100', 'Tudo', 'parede'),
];

const ESTADOS: Opcao[] = [
  ...CONDICOES,
  opcao('brilho', 'Com brilho', 'brilho', 'A tinta de hoje brilha.'),
  opcao('liso', 'Quero bem lisa', 'lisa', 'Massa na parede toda.'),
];

const TETOS = [
  opcao('bom', 'Pintura em bom estado', 'sim', 'É só pintar.'),
  opcao('mofo', 'Mofo', 'mofo'),
  opcao('descascando', 'Descascando', 'descascando'),
  opcao('umidade', 'Umidade', 'gota-alerta'),
  opcao('igual', 'Igual às paredes', 'parede'),
];

const DEFINIR_DEPOIS = 'Definir depois';
const NOMES_DE_COR = [
  'Branco neve',
  'Areia',
  'Amarelo palha',
  'Pêssego',
  'Terracota',
  'Verde sálvia',
  'Azul céu',
  'Cinza grafite',
  DEFINIR_DEPOIS,
].map((nome) => opcao(nome, nome, 'balde'));

const CORES = [
  opcao('parecida', 'Parecida', 'balde'),
  opcao('escura-clara', 'De escura para clara', 'balde'),
  opcao('clara-escura', 'De clara para escura', 'balde'),
  opcao('viva', 'Cor forte', 'balde', 'Amarelo, vermelho, laranja...'),
];

const FORA_DO_APARTAMENTO: readonly Elemento[] = ['paredes-externas', 'fachada', 'muro', 'portoes'];
export const permiteApartamento = (r: RespostasGuia): boolean =>
  !r.elementos.some((e) => FORA_DO_APARTAMENTO.includes(e));

export const perguntarImovel = (r: RespostasGuia): boolean =>
  r.elementos.some((e) => INTERNOS.includes(e) || e === 'paredes-externas' || e === 'fachada');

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

const temParedesETetos = (r: RespostasGuia): boolean =>
  r.elementos.includes('paredes-internas') && r.elementos.includes('tetos');

const diagnosticos = (r: RespostasGuia): Diagnostico[] =>
  [
    ...r.comodos.map((c) => c.diagnostico ?? r.paredes),
    ...(temParedesETetos(r) ? r.comodos.map((c) => tetoDoComodo(r, c)) : []),
    ...r.externas.filter(areaDeAlvenaria).map((a) => a.diagnostico),
  ].filter((d): d is Diagnostico => d !== null && d !== undefined);

const tem = (r: RespostasGuia, condicao: Condicao): boolean =>
  diagnosticos(r).some((d) => d.condicoes.some((c) => c.condicao === condicao));

const peDireitoAlto = (r: RespostasGuia): boolean =>
  r.comodos.some((c) => (dimensoes(c)?.alturaM ?? 0) > 3);

/** Cada parede, teto ou área com umidade, com o nome que a pessoa reconhece. */
export function superficiesUmidas(r: RespostasGuia): { chave: string; nome: string; vai: boolean }[] {
  return alvosUmidos(r).map((a) => {
    const lugar = [...r.comodos, ...r.externas].find((x) => x.id === a.ambienteId)?.nome ?? '';
    return {
      chave: chaveDoAlvo(a),
      nome: a.superficie === 'area' ? lugar : `${lugar}: ${a.superficie}`,
      vai: vaiConsertar(r, a),
    };
  });
}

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

  // Depois da primeira resposta o perfil já existe, mas as duas continuam neste orçamento.
  const soNeste = (id: string): boolean => r.respondidas.includes(`${EQUIPE_DITA}:${id}`);
  const perfilNovo =
    c.perfil === null ||
    r.respondidas.some(
      (id) => id.startsWith('perfil-') && id !== 'perfil-ajudante' && !soNeste(id),
    );
  if (perfilNovo || soNeste('perfil-diaria')) {
    perguntar('perfil-diaria', 'voce', 'dinheiro', 'Quanto você quer ganhar por dia?');
  }
  if (perfilNovo || soNeste('perfil-gastos')) {
    const gastos = 'Quanto gasta por dia com transporte e alimentação?';
    perguntar('perfil-gastos', 'voce', 'dinheiro', gastos, {
      ajuda: 'Somando todos que vão à obra.',
    });
  }

  const outras = r.externas.filter((a) => a.elemento === 'outros');
  const legado = outras.length > 0 && outras.every((a) => a.material === undefined);
  if (!legado) perguntar('elementos', 'obra', 'varias', 'O que vai pintar?', { opcoes: ELEMENTOS });
  if (legado || perguntarImovel(r)) {
    perguntar('imovel', 'obra', 'uma', 'Qual o tipo de imóvel?', {
      opcoes: permiteApartamento(r) ? IMOVEIS : IMOVEIS.filter((o) => o.valor !== 'apartamento'),
    });
  }
  if (legado) {
    perguntar('elementos', 'obra', 'varias', 'O que vai pintar?', {
      opcoes: r.imovel === 'apartamento'
        ? ELEMENTOS.filter((o) => !FORA_DO_APARTAMENTO.some((e) => e === o.valor))
        : ELEMENTOS,
    });
  }

  if (temInterno(r)) {
    perguntar('comodos', 'obra', 'contadores', 'Quais cômodos?', { opcoes: COMODOS });
  }

  const paredes = r.elementos.includes('paredes-internas');
  for (const comodo of r.comodos) {
    const alvo = comodo.id;
    const nome = comodo.nome;
    // O jeito de medir se troca no próprio cartão: as referências vão sempre.
    perguntar(`tamanho:${alvo}`, 'tamanho', 'tamanho', `${nome}: qual o tamanho?`, {
      alvo,
      opcoes: REFERENCIAS.filter((x) => comodo.tipo === 'outro' || x.tipo === comodo.tipo).map((x) =>
        opcao(x.id, x.nome, 'regua'),
      ),
    });
    // A área digitada já é a líquida.
    if (!paredes || comodo.tamanho?.modo === 'direto') continue;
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

  // Estado, parte, teto e cor de um alvo (sem alvo: o geral). `teto`: null = a perguntar.
  const diagnosticar = (
    d: Diagnostico | null,
    onde: string,
    comoEsta: string,
    alvo?: string,
    teto?: Teto | null,
  ): void => {
    const id = (nome: string): string => (alvo === undefined ? nome : `${nome}:${alvo}`);
    const extra = alvo === undefined ? {} : { alvo };
    const prefixo = alvo === undefined ? '' : `${onde}: `;
    perguntar(id('estado'), 'estado', 'varias', comoEsta, {
      ...extra,
      ajuda: 'Pode marcar mais de um.',
      opcoes: ESTADOS,
    });
    const comParte = CONDICOES.filter(
      (o) =>
        CONDICOES_COM_PARTE.includes(o.valor) &&
        d?.condicoes.some((x) => x.condicao === o.valor),
    );
    if (comParte.length > 0) {
      perguntar(id('parte'), 'estado', 'partes', `${onde}: qual parte da superfície precisa desse reparo?`, {
        ...extra,
        opcoes: comParte,
      });
    }
    if (teto !== undefined) {
      const texto = alvo === undefined ? 'Como está o teto?' : `${prefixo}como está o teto?`;
      perguntar(id('teto'), 'estado', 'uma', texto, { ...extra, opcoes: TETOS });
      if (teto === 'mofo' || teto === 'descascando') {
        const quanto = alvo === undefined ? 'Quanto do teto' : `${prefixo}quanto do teto`;
        perguntar(id('parte-teto'), 'estado', 'partes', `${quanto} está assim?`, {
          ...extra,
          opcoes: CONDICOES.filter((o) => o.valor === teto),
        });
      }
    }
    perguntar(id('cor'), 'estado', 'uma', `${onde}: como a cor vai mudar?`, {
      ...extra,
      opcoes: CORES,
    });
    // O nome só importa quando a cor muda.
    if (d && d.cor !== 'parecida') {
      perguntar(id('cor-nova'), 'estado', 'cor', `${onde}: qual a cor nova?`, {
        ...extra,
        opcoes: NOMES_DE_COR,
        opcional: true,
      });
    }
  };

  if (temInterno(r)) {
    const doisLados = temParedesETetos(r);
    const comoEsta = paredes ? 'Como estão as paredes?' : 'Como estão os tetos?';
    const unico = r.comodos.length === 1 ? r.comodos[0] : undefined;
    if (!unico?.diagnostico) {
      diagnosticar(
        r.paredes,
        paredes ? 'Paredes' : 'Tetos',
        comoEsta,
        undefined,
        doisLados ? r.teto : undefined,
      );
    }
    if (r.comodos.length > 1) {
      perguntar('diferente', 'estado', 'varias', 'Algum cômodo tem paredes em outro estado ou vai receber outra cor?', {
        ajuda: 'Se todos estão iguais, é só continuar.',
        opcoes: r.comodos.map((x) => opcao(x.id, x.nome, 'area')),
        opcional: true,
      });
    }
    for (const x of r.comodos) {
      if (!x.diagnostico) continue;
      diagnosticar(
        x.diagnostico,
        x.nome,
        `${x.nome}: ${paredes ? 'como estão as paredes?' : 'como está o teto?'}`,
        x.id,
        doisLados ? (x.teto ?? null) : undefined,
      );
    }
  }

  const [primeiraOutraLegada] = areasSomaveis(r.externas, 'outros');
  for (const area of r.externas) {
    const faltaIdentificar = faltaIdentificarArea(area);
    const texto = faltaIdentificar
      ? 'O que é, de que material e qual o tamanho?'
      : `${area.nome}: qual o tamanho?`;
    perguntar(`area:${area.id}`, 'tamanho', 'area', texto, {
      alvo: area.id,
      ajuda: 'Largura e altura, ou os metros quadrados.',
    });
    const diagnosticoProprio = area.elemento === 'outros'
      ? area.material !== undefined || area === primeiraOutraLegada
      : area.separada || area === areasSomaveis(r.externas, area.elemento)[0];
    if (diagnosticoProprio && areaDeAlvenaria(area)) {
      diagnosticar(area.diagnostico, area.nome, `${area.nome}: como está?`, area.id);
    }
  }

  if (tem(r, 'buracos')) {
    perguntar('horas-buracos', 'estado', 'horas', 'Quantas horas para fechar os buracos?', {
      opcional: true,
    });
  }
  const umidas = superficiesUmidas(r);
  if (umidas.length > 0) {
    const varias = umidas.length > 1;
    perguntar(
      'conserto-umidade',
      'estado',
      varias ? 'varias' : 'uma',
      varias ? 'Onde a umidade vai ser consertada antes?' : 'A umidade vai ser consertada antes?',
      {
        ajuda: 'Sem o conserto a tinta nova estraga. Ele não entra neste orçamento.',
        opcoes: varias ? umidas.map((x) => opcao(x.chave, x.nome, 'gota-alerta')) : SIM_NAO,
      },
    );
  }

  for (const elemento of PECAS) {
    if (!r.elementos.includes(elemento)) continue;
    const padrao = PECAS_PADRAO[elemento];
    perguntar(`peca:${elemento}`, 'tamanho', 'peca', `${NOME_PECA[elemento]}: quantas peças, de que material e quais as medidas?`, {
      alvo: elemento,
      ajuda: `Medida comum: ${decimal(padrao.larguraM)} × ${decimal(padrao.alturaM)} m.`,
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
    for (const x of r.protegerPiso ? r.comodos.filter(faltaAreaDoPiso) : []) {
      perguntar(`piso:${x.id}`, 'execucao', 'numero', `${x.nome}: quantos metros quadrados de chão?`, {
        alvo: x.id,
        ajuda: 'Para calcular a proteção do piso.',
      });
    }
  }

  perguntar('execucao', 'execucao', 'uma', 'Há cantos apertados, muitos recortes ou locais altos para pintar?', {
    opcoes: [
      opcao('normal', 'Normal', 'sim', 'Acesso fácil e poucos recortes.'),
      opcao('dificil', 'Difícil', 'escada', 'Muito recorte ou canto apertado.'),
      opcao('muito-dificil', 'Muito difícil', 'escada', 'Lugar alto ou de acesso ruim.'),
    ],
  });
  if (r.externas.length > 0 || peDireitoAlto(r)) {
    perguntar('andaime', 'execucao', 'numero', 'Vai precisar de andaime?', {
      opcoes: [opcao('nao', 'Não', 'nao'), opcao('sim', 'Sim', 'escada')],
    });
  }

  // A equipe e o jeito de cobrar dependem da obra: só se perguntam depois de descrevê-la. Um
  // orçamento terminado antes de existirem estas perguntas reabre terminado.
  const terminadoAntes = r.modalidade === undefined && r.respondidas.includes('materiais');
  if (!terminadoAntes || r.respondidas.includes('perfil-ajudante')) {
    perguntar('perfil-ajudante', 'voce', 'contadores', 'Quantos ajudantes vão com você nesta obra?', {
      ajuda: 'A equipe define o prazo. A resposta vale só para esta obra.',
      opcoes: [opcao('ajudante', 'Ajudante', 'pintor')],
    });
  }
  if (!terminadoAntes) {
    perguntar('modalidade', 'final', 'uma', 'Vai cobrar por empreita ou por diária?', {
      ajuda: 'Muda como o preço aparece para o cliente. O total é o mesmo.',
      opcoes: [
        opcao('empreita', 'Empreita', 'sim', 'Um preço pelo serviço completo.'),
        opcao('diaria', 'Diária', 'pintor', 'Mostra o valor por dia de trabalho.'),
      ],
    });
  }

  perguntar('materiais', 'final', 'uma', 'Quem compra o material?', {
    opcoes: [
      opcao('profissional', 'Eu compro', 'pintor'),
      opcao('cliente', 'O cliente compra', 'cliente'),
    ],
  });
  // O andaime tem preço por estado mesmo quando o cliente compra o material.
  const usaPreco =
    r.materiais === 'profissional' || r.respondidas.includes(TINTA_PROFISSIONAL) ||
    (r.andaime !== null && r.andaime !== 'nao');
  if (usaPreco && (!c.temRegiao || r.respondidas.includes('regiao'))) {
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
    modalidade: null,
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

/** O cômodo que a pergunta de cor descreve: o do alvo ou, na geral, o único que há. */
const donoDaCor = (r: RespostasGuia, alvo: string | undefined): Comodo | undefined =>
  alvo === undefined && r.comodos.length === 1
    ? r.comodos[0]
    : r.comodos.find((x) => x.id === alvo);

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
    case 'tamanho': {
      // O jeito usado fica de lembrança para o próximo cômodo.
      const tamanho = valor as Tamanho;
      return { ...noComodo((x) => ({ ...x, tamanho })), jeitoDeMedir: tamanho.modo };
    }
    case 'vaos':
      return noComodo((x) => ({ ...x, ...(valor as { portas: Vaos; janelas: Vaos }) }));
    case 'azulejo':
      // A tela pode mandar o valor da opção, que é texto.
      return noComodo((x) => ({ ...x, azulejoAteM: numero(Number(valor)) || null }));
    case 'estado': {
      const marcadas = lista(valor);
      const condicoes = marcadas.filter((x) => x !== 'brilho' && x !== 'liso') as Condicao[];
      return mudarDiagnostico(r, alvo, (d) => ({
        ...d,
        brilho: marcadas.includes('brilho'),
        liso: marcadas.includes('liso'),
        condicoes: condicoes.map((condicao) => ({
          condicao,
          parte: d.condicoes.find((x) => x.condicao === condicao)?.parte ?? 100,
        })),
      }));
    }
    case 'parte': {
      const partes = valor as Partial<Record<Condicao, Parte>>;
      return mudarDiagnostico(r, alvo, (d) => ({
        ...d,
        condicoes: d.condicoes.map((x) => ({ ...x, parte: partes[x.condicao] ?? x.parte })),
      }));
    }
    case 'teto': {
      const teto = valor as Teto;
      // Outro problema no teto: a parte informada era do anterior.
      return alvo === undefined
        ? { ...r, teto, tetoParte: teto === r.teto ? r.tetoParte : undefined }
        : noComodo((x) => ({ ...x, teto, tetoParte: teto === x.teto ? x.tetoParte : undefined }));
    }
    case 'parte-teto': {
      const partes = valor as Partial<Record<Teto, Parte>>;
      return alvo === undefined
        ? { ...r, tetoParte: r.teto ? partes[r.teto] : undefined }
        : noComodo((x) => ({ ...x, tetoParte: x.teto ? partes[x.teto] : undefined }));
    }
    case 'cor':
      return mudarDiagnostico(r, alvo, (d) => {
        const { corNova, ...resto } = d;
        const cor = valor as Cor;
        // Com cor parecida não se pergunta o nome: não guardar um que ninguém vê.
        return { ...resto, cor, ...(corNova && cor !== 'parecida' ? { corNova } : {}) };
      });
    case 'cor-nova': {
      // A resposta mais nova vale: a cor só do cômodo passaria na frente dela.
      const dono = donoDaCor(r, alvo)?.id;
      const comodos = r.comodos.map((x) => {
        if (x.id !== dono) return x;
        const semCor = { ...x };
        delete semCor.corNova;
        return semCor;
      });
      return mudarDiagnostico({ ...r, comodos }, alvo, (d) => {
        const semNome = { ...d };
        delete semNome.corNova;
        const nome = typeof valor === 'string' ? valor.trim() : '';
        return nome && nome !== DEFINIR_DEPOIS ? { ...semNome, corNova: nome } : semNome;
      });
    }
    case 'diferente': {
      const ids = lista(valor);
      return {
        ...r,
        comodos: r.comodos.map((x) => {
          const { diagnostico, ...resto } = x;
          if (ids.includes(x.id)) {
            return { ...resto, diagnostico: diagnostico ?? r.paredes ?? vazio() };
          }
          if (umida(diagnostico) || x.teto === 'umidade') return x;
          return resto;
        }),
      };
    }
    case 'area': {
      const { somar = true, ...dados } = valor as Partial<Pick<
        AreaExterna, 'larguraM' | 'alturaM' | 'areaM2' | 'nome' | 'material' | 'estadoPeca' | 'acabamento'
      >> & { somar?: boolean };
      const externas = r.externas.map((x) => {
        if (x.id !== alvo) return x;
        if (x.elemento === 'outros' && x.material === undefined &&
            dados.material === 'alvenaria' && (dados.nome ?? x.nome) === x.nome) {
          // O cartão preenche alvenaria por padrão ao editar um registro antigo.
          return {
            ...x,
            larguraM: dados.larguraM === undefined ? x.larguraM : dados.larguraM,
            alturaM: dados.alturaM === undefined ? x.alturaM : dados.alturaM,
            areaM2: dados.areaM2 === undefined ? x.areaM2 : dados.areaM2,
          };
        }
        return { ...x, ...dados };
      });
      const area = externas.find((x) => x.id === alvo);
      const respondidas = r.respondidas.filter((x) => !x.startsWith(somaDaArea(alvo ?? '')));
      const atualizado = { ...r, externas, respondidas };
      if (!somar || !area) return atualizado;
      const [primeira, segunda] = areasSomaveis(externas, area.elemento);
      if (!primeira || !segunda || (area !== primeira && area !== segunda)) return atualizado;
      const outra = area === primeira ? segunda : primeira;
      const medida = areaExterna(area);
      const medidaDaOutra = areaExterna(outra);
      if (!(medida > 0 && medidaDaOutra > 0)) return atualizado;
      const areaM2 = somarMedidasDeArea(medida, medidaDaOutra);
      // Só consulte a edição avançada ao remontar se a outra parcela não foi dita neste turno.
      const baseDaSoma = medidaDaAreaFoiDita(respondidas, outra.id)
        ? []
        : [`${somaDaArea(primeira.id)}${outra.id}:${medidaDaOutra}:${medida}`];
      return {
        ...atualizado,
        respondidas: [
          ...respondidas.filter((x) => !x.startsWith(somaDaArea(primeira.id))),
          `${MEDIDA_DITA}${primeira.id}:todos`,
          ...baseDaSoma,
        ],
        externas: externas.filter((x) => x !== segunda).map((x) =>
          x === primeira ? { ...x, areaM2, larguraM: null, alturaM: null } : x,
        ),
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
      return alvo === undefined
        ? { ...r, pisoM2: numero(valor) }
        : noComodo((x) => ({ ...x, pisoM2: numero(valor) }));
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
    case 'modalidade':
      return { ...r, modalidade: valor as RespostasGuia['modalidade'] };
    case 'materiais':
      return {
        ...r,
        materiais: valor as RespostasGuia['materiais'],
        respondidas: r.respondidas.filter((id) => id !== TINTA_CLIENTE && id !== TINTA_PROFISSIONAL),
      };
    case 'conserto-umidade':
      return { ...r, consertoAntes: valor === 'sim', consertos: lista(valor) };
    default:
      return r; // perfil e cidade são gravados pela tela
  }
}

const DO_DIAGNOSTICO = ['estado', 'parte', 'teto', 'parte-teto', 'cor', 'cor-nova'];

/** Sobrou um cômodo só, e ele era diferente: o que se disse dele passa a ser o geral. */
function unirComodoUnico(r: RespostasGuia): RespostasGuia {
  const [c, outro] = r.comodos;
  if (!c?.diagnostico || outro || r.respondidas.includes(TETO_GERAL + c.id)) return r;
  const dele = DO_DIAGNOSTICO.filter((nome) => r.respondidas.includes(`${nome}:${c.id}`));
  // O que foi pulado no cômodo continua pulado quando passa a ser o geral.
  const puladas = DO_DIAGNOSTICO.map((nome) => PULADA + nome).filter((x) =>
    r.respondidas.includes(`${x}:${c.id}`),
  );
  // Marcado como diferente mas ainda não descrito: vale o geral.
  if (
    !dele.includes('estado') && !dele.includes('teto') &&
    !umida(c.diagnostico) && c.teto !== 'umidade'
  ) return { ...r, respondidas: [...r.respondidas, ...puladas] };
  const { diagnostico, teto, tetoParte, ...comodo } = c;
  const trocadas = new Set(dele.flatMap((nome) => [nome, `${nome}:${c.id}`]));
  return {
    ...r,
    comodos: [comodo],
    paredes: diagnostico,
    teto: teto ?? r.teto,
    tetoParte: teto ? tetoParte : r.tetoParte,
    respondidas: [...r.respondidas.filter((id) => !trocadas.has(id)), ...dele, ...puladas],
  };
}

const umida = (d: Diagnostico | undefined | null): boolean =>
  d?.condicoes.some((x) => x.condicao === 'umidade') ?? false;

/** Com só o teto, ele ocupa a pergunta de estado. A outra superfície fica na resposta curta. */
function trocarSuperficie(antes: RespostasGuia, r: RespostasGuia): RespostasGuia {
  if (!temInterno(antes) || !temInterno(r)) return r;
  if (antes.elementos.includes('paredes-internas') === r.elementos.includes('paredes-internas')) {
    return r;
  }
  const respondidas = r.respondidas.filter((id) => {
    if (id.startsWith(TETO_GERAL)) return false;
    const [nome = '', alvo] = id.split(':');
    return !DO_DIAGNOSTICO.includes(nome) || r.externas.some((a) => a.id === alvo);
  });
  const voltamParedes = r.elementos.includes('paredes-internas');
  const perdido = ESTADO_PERDIDO + (voltamParedes ? 'tetos' : 'paredes-internas');
  const marcarPerda = () => {
    if (!respondidas.includes(perdido)) respondidas.push(perdido);
  };
  const resumir = (
    d: Diagnostico | null,
    outra: Teto | null,
  ): { teto: Teto | null; tetoParte?: Parte } => {
    if (!d) return { teto: null };
    // A resposta curta guarda uma só condição, sem brilho nem pedido de massa.
    if (d.liso || d.brilho || d.condicoes.length > 1) marcarPerda();
    if (umida(d)) return { teto: 'umidade' };
    if (d.condicoes.every((x) => x.condicao === 'conservada')) return { teto: 'bom' };
    for (const { condicao, parte } of d.condicoes) {
      if (condicao === 'mofo' || condicao === 'descascando') {
        return { teto: condicao, tetoParte: parte };
      }
    }
    // O estado não cabe na resposta curta. Na dúvida, aguardar a confirmação pelos botões.
    marcarPerda();
    return { teto: outra === 'umidade' ? 'umidade' : null };
  };
  const geral = resumir(antes.paredes, antes.teto);
  const restaurar = (d: Diagnostico, teto: Teto | null): Diagnostico =>
    voltamParedes && teto === 'bom'
      ? { ...d, condicoes: [{ condicao: 'conservada', parte: 100 }] }
      : d;
  return {
    ...r,
    paredes: antes.teto
      ? restaurar(diagnosticoDoTeto(antes.teto, antes.tetoParte, antes.paredes ?? vazio()), antes.teto)
      : null,
    teto: geral.teto,
    tetoParte: geral.tetoParte,
    comodos: r.comodos.map((c) => {
      if (!c.diagnostico) return c;
      const local = resumir(c.diagnostico, c.teto ?? antes.teto);
      return {
        ...c,
        diagnostico: restaurar(tetoDoComodo(antes, c), c.teto ?? antes.teto),
        teto: local.teto ?? undefined,
        tetoParte: local.tetoParte,
      };
    }),
    respondidas,
  };
}

/** Apaga o que as respostas atuais deixaram sem sentido. */
function limpar(anterior: RespostasGuia, depois: RespostasGuia): RespostasGuia {
  let r = anterior.comodos.length > 1 ? unirComodoUnico(depois) : depois;
  // O que veio do cômodo já foi respondido: não perguntar de novo.
  const antes =
    r === depois ? anterior : { ...anterior, paredes: r.paredes, teto: r.teto };
  const reverImovel = r.imovel === 'apartamento' && !permiteApartamento(r);
  if (reverImovel) r = { ...r, imovel: null };
  r = trocarSuperficie(antes, r);
  const interno = temInterno(r);
  const externas = EXTERNOS.filter((e) => r.elementos.includes(e)).flatMap(
    (elemento): AreaExterna[] => {
      const atuais = r.externas.filter((x) => x.elemento === elemento);
      if (atuais.length > 0) return atuais;
      return [
        {
          id: elemento,
          elemento,
          nome: elemento === 'outros' ? '' : NOME_EXTERNO[elemento],
          ...(elemento === 'outros' ? { material: null } : {}),
          larguraM: null,
          alturaM: null,
          areaM2: null,
          diagnostico: null,
        },
      ];
    },
  );
  const comodos = (interno ? r.comodos : []).map((x): Comodo => {
    const { diagnostico, teto, tetoParte, pisoM2, ...comodo } = x;
    const diferente =
      diagnostico && (r.comodos.length > 1 || anterior.comodos.length === 1 ||
        r.respondidas.includes(TETO_GERAL + x.id));
    return {
      ...comodo,
      azulejoAteM: r.elementos.includes('paredes-internas') ? x.azulejoAteM : null,
      ...(diferente ? { diagnostico } : {}),
      ...(diferente && teto ? { teto, tetoParte } : {}),
      ...(pisoM2 && r.protegerPiso && faltaAreaDoPiso(x) ? { pisoM2 } : {}),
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
  // Fachada usa outro andaime: a resposta anterior não serve.
  const mudouFachada =
    antes.elementos.includes('fachada') !== r.elementos.includes('fachada');
  const teto = interno ? r.teto : null;
  r = {
    ...r,
    horasMoveis: r.moveis === 'poucos' || r.moveis === 'muitos' ? r.horasMoveis : null,
    andaime: !mudouFachada && (r.externas.length > 0 || peDireitoAlto(r)) ? r.andaime : null,
    teto,
    tetoParte: teto === 'mofo' || teto === 'descascando' ? r.tetoParte : undefined,
  };
  // O conserto confirmado vale só para a superfície em que foi confirmado: umidade nova espera.
  const umidas = superficiesUmidas(r).map((x) => x.chave);
  const jaUmidas = superficiesUmidas(anterior).map((x) => x.chave);
  const confirmadas = !r.consertoAntes
    ? (r.consertos ?? [])
    : anterior.consertoAntes ? jaUmidas : umidas;
  const consertos = umidas.filter((x) => confirmadas.includes(x));
  const todas = umidas.length > 0 && consertos.length === umidas.length;
  r = {
    ...r,
    horasBuracos: tem(r, 'buracos') ? r.horasBuracos : null,
    consertoAntes: todas,
    consertos: todas || consertos.length === 0 ? undefined : consertos,
  };

  // Respostas que precisam ser dadas de novo.
  const refazer = new Set<string>(mudouFachada ? ['andaime'] : []);
  if (reverImovel) refazer.add('imovel');
  const confirmava = anterior.consertoAntes || !!anterior.consertos?.length;
  if (confirmava && umidas.some((x) => !jaUmidas.includes(x))) refazer.add('conserto-umidade');
  for (const a of r.externas) {
    if (!(areaExterna(a) > 0) || faltaIdentificarArea(a)) refazer.add(`area:${a.id}`);
  }
  for (const c of r.comodos) {
    const t = c.tamanho;
    if (t?.modo === 'medidas' && (!t.comprimentoM || !t.larguraM || !t.alturaM)) {
      refazer.add(`tamanho:${c.id}`);
    }
    if (t?.modo !== 'direto') continue;
    const faltaParede = r.elementos.includes('paredes-internas') && !t.paredesM2;
    const faltaTeto = (r.elementos.includes('tetos') || r.elementos.includes('pisos')) && !t.tetoM2;
    if (faltaParede || faltaTeto) refazer.add(`tamanho:${c.id}`);
  }
  if (antes.teto !== r.teto) refazer.add('parte-teto');
  for (const x of r.comodos) {
    if (antes.comodos.find((y) => y.id === x.id)?.teto !== x.teto) {
      refazer.add(`parte-teto:${x.id}`);
    }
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
      (id) =>
        id.startsWith(GERADO) ||
        id === PESQUISA_FEITA ||
        id === PULADA + 'regiao' ||
        (id.startsWith(PULADA) && validas.has(id.slice(PULADA.length)) &&
          !(reverImovel && id === PULADA + 'imovel')) ||
        (id === 'imovel' && !refazer.has(id)) ||
        (id.startsWith(ESTADO_PERDIDO) && r.comodos.length > 0) ||
        (id.startsWith(TETO_GERAL) && r.comodos.some((c) => c.teto && id === TETO_GERAL + c.id)) ||
        (id.startsWith(MEDIDA_DITA) &&
          [...r.comodos, ...r.externas].some((x) => id.startsWith(`${MEDIDA_DITA}${x.id}:`))) ||
        id.startsWith(EQUIPE_DITA) ||
        id.startsWith(GASTO_EM_ABERTO) ||
        id === TINTA_CLIENTE ||
        id === TINTA_PROFISSIONAL ||
        (id.startsWith(LADO_MEDIDO) &&
          r.comodos.some((c) => c.tamanho?.modo === 'olho' && id.startsWith(`${LADO_MEDIDO}${c.id}:`))) ||
        (validas.has(id) && !refazer.has(id)),
    ),
  };
}

export function responder(
  r: RespostasGuia,
  id: string,
  valor: unknown,
  camposMedidos: string[] = ['todos'],
): RespostasGuia {
  const p = perguntas(r, { perfil: null, temRegiao: false }).find((x) => x.id === id);
  if (id === 'imovel' && valor === 'apartamento' && !permiteApartamento(r)) return r;
  if (!p) {
    // O texto pode informar o imóvel antes de dizer o que vai pintar.
    if (id === 'imovel' && r.elementos.length === 0 && typeof valor === 'string') {
      const imovel = IMOVEIS.find((o) => o.valor === valor)?.valor as Imovel | undefined;
      if (imovel) {
        return { ...r, imovel, respondidas: [...r.respondidas.filter((x) => x !== id), id] };
      }
    }
    return r;
  }
  const gravado = gravar(r, p, valor);
  const estadoInterno = id.startsWith('estado') && !r.externas.some((a) => a.id === p.alvo);
  const superficie =
    estadoInterno && r.elementos.includes('paredes-internas') ? 'paredes-internas' : 'tetos';
  const medidas =
    p.tipo === 'tamanho' || p.tipo === 'area'
      ? camposMedidos.map((campo) => `${MEDIDA_DITA}${p.alvo}:${campo}`)
      : [];
  return limpar(r, {
    ...gravado,
    respondidas: [
      ...gravado.respondidas.filter(
        (x) =>
          x !== id &&
          x !== PULADA + id &&
          !(id === 'perfil-gastos' && x.startsWith(GASTO_EM_ABERTO)) &&
          !((estadoInterno || id.startsWith('teto')) && x === ESTADO_PERDIDO + superficie) &&
          !(p.id.startsWith('teto:') && x === TETO_GERAL + p.alvo) &&
          !(p.tipo === 'tamanho' && x.startsWith(`${LADO_MEDIDO}${p.alvo}:`)),
      ),
      id,
      ...medidas,
    ],
  });
}

// --- Bolha da conversa --------------------------------------------------------------------

const decimal = (x: number | null): string =>
  x === null ? '?' : x.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

const rotulos = (opcoes: readonly Opcao[], valores: readonly string[]): string =>
  valores.map((v) => opcoes.find((o) => o.valor === v)?.rotulo ?? v).join(', ');

export function tamanhoEmTexto(t: Tamanho | null | undefined): string {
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

/** O que está marcado em `estado`: as condições, mais brilho e lisa. */
export const marcadasDoEstado = (d: Diagnostico | null | undefined): string[] => [
  ...(d?.condicoes.map((x) => x.condicao) ?? []),
  ...(d?.brilho ? ['brilho'] : []),
  ...(d?.liso ? ['liso'] : []),
];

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
      return rotulos(ESTADOS, marcadasDoEstado(d));
    case 'parte':
      return (d?.condicoes ?? [])
        .filter((x) => CONDICOES_COM_PARTE.includes(x.condicao))
        .map((x) => `${rotulos(CONDICOES, [x.condicao])}: ${rotulos(PARTES, [String(x.parte)])}`)
        .join('; ');
    case 'teto':
      return escolha(p.alvo === undefined ? r.teto : (comodo?.teto ?? null));
    case 'parte-teto': {
      const parte = p.alvo === undefined ? r.tetoParte : comodo?.tetoParte;
      return parte === undefined ? '' : rotulos(PARTES, [String(parte)]);
    }
    case 'cor':
      return escolha(d?.cor ?? null);
    case 'cor-nova': {
      const dono = donoDaCor(r, p.alvo);
      return (dono ? corDoComodo(r, dono) : d?.corNova) || DEFINIR_DEPOIS;
    }
    case 'diferente': {
      const nomes = r.comodos.filter((x) => x.diagnostico).map((x) => x.nome);
      return nomes.length > 0 ? nomes.join(', ') : 'Todos iguais';
    }
    case 'area': {
      if (!area) return '';
      const tamanho = area.areaM2 !== null
        ? `${decimal(area.areaM2)} m²`
        : `${decimal(area.larguraM)} × ${decimal(area.alturaM)} m`;
      return area.elemento === 'outros' && area.material
        ? `${area.nome}, ${area.material}, ${tamanho}`
        : tamanho;
    }
    case 'peca':
      return r.pecas
        .filter((x) => x.elemento === p.alvo)
        .map((x) => `${String(x.quantidade)} de ${x.material}`)
        .join(', ');
    case 'piso':
      return comodo?.pisoM2 || (!comodo && r.pisoM2 !== null)
        ? `${decimal(comodo?.pisoM2 ?? r.pisoM2)} m²`
        : '';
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
    case 'modalidade':
      return escolha(r.modalidade ?? null);
    case 'materiais':
      if (r.respondidas.includes(TINTA_CLIENTE)) return 'O cliente compra tintas, vernizes e esmaltes';
      if (r.respondidas.includes(TINTA_PROFISSIONAL)) return 'Eu compro tintas, vernizes e esmaltes';
      return escolha(r.materiais);
    case 'conserto-umidade':
      if (p.tipo === 'uma') return r.consertoAntes ? 'Sim' : 'Não';
      return superficiesUmidas(r).filter((x) => x.vai).map((x) => x.nome).join(', ') || 'Nenhuma';
    default:
      return '';
  }
}
