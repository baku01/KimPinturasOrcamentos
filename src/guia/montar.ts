// (orçamento, respostas) -> orçamento. Repetível: recria só o que tem `guia`, mantém o que a
// pessoa incluiu e o que ela editou num item do guia. As respostas anteriores vêm de `o.guia`,
// então só `montar` grava esse campo com um orçamento já montado.
import { areaLiquida } from '../calculo';
import { diariaDoPerfil } from '../equipe';
import {
  NOMES_INSUMO,
  adicionarServico,
  aplicarRegiao,
  jaTemServico,
  novoExtra,
  removerServico,
} from '../padroes';
import type {
  Ambiente,
  Equipe,
  Extra,
  Fornecedor,
  HorasFixas,
  Insumo,
  Orcamento,
  PerfilProfissional,
  Servico,
  Superficie,
} from '../tipos';
import {
  SEM_DIAGNOSTICO,
  servicosDaParede,
  tetoDoComodo,
  type Onde,
  type ServicoPlanejado,
} from './diagnostico';
import {
  ambienteDoComodo,
  areaDaPeca,
  areaDoPiso,
  areaExterna,
  rolosDeFita,
  tudoAzulejado,
} from './medidas';
import { EQUIPE_DITA, GERADO } from './perguntas';
import type { Diagnostico, Peca, RespostasGuia } from './tipos';

const FITA = 'sinapi:12815';
const FATOR_DA_EXECUCAO = { normal: 1, dificil: 1.3, 'muito-dificil': 1.6 }; // hipótese
const SEM_DIFICULDADE = new Set([
  'limpeza-parede',
  'limpeza-final',
  'protecao-piso',
  'tratamento-mofo',
]);
// --- O que cada superfície pede -----------------------------------------------------------

export interface Alvo {
  ambienteId: string;
  superficie: Superficie;
  onde: Onde;
  diagnostico: Diagnostico; // o teto já com a sua regra
}

export function alvosDoGuia(r: RespostasGuia): Alvo[] {
  const paredes = r.elementos.includes('paredes-internas');
  const comodos = r.comodos.flatMap((c): Alvo[] => {
    const d = c.diagnostico ?? r.paredes ?? SEM_DIAGNOSTICO;
    const alvos: Alvo[] = [];
    if (paredes && !tudoAzulejado(c)) {
      alvos.push({ ambienteId: c.id, superficie: 'paredes', onde: 'parede', diagnostico: d });
    }
    if (r.elementos.includes('tetos')) {
      // Sem pintar as paredes, o diagnóstico geral já é o do teto.
      const doTeto = paredes ? tetoDoComodo(r, c) : d;
      alvos.push({ ambienteId: c.id, superficie: 'teto', onde: 'teto', diagnostico: doTeto });
    }
    return alvos;
  });
  const externas = r.externas.map((a): Alvo => {
    const diagnostico = a.diagnostico ?? SEM_DIAGNOSTICO;
    return { ambienteId: a.id, superficie: 'area', onde: 'externa', diagnostico };
  });
  return [...comodos, ...externas];
}

/** Com umidade, nada até a pessoa confirmar que o conserto será feito antes. */
export function servicosDoAlvo(alvo: Alvo, consertoAntes: boolean): ServicoPlanejado[] {
  const d = alvo.diagnostico;
  if (!consertoAntes) return servicosDaParede(d, alvo.onde);
  const condicoes = d.condicoes.filter((c) => c.condicao !== 'umidade');
  return servicosDaParede({ ...d, condicoes }, alvo.onde);
}

const MADEIRA_E_FERRO: Record<string, string> = {
  'lixamento-madeira': 'Lixar para a tinta pegar.',
  'remocao-madeira': 'Tirar o acabamento velho que está ruim.',
  'fundo-madeira': 'O fundo fecha a madeira antes do esmalte.',
  'esmalte-madeira': 'Acabamento em esmalte.',
  'verniz-madeira': 'Acabamento em verniz.',
  'lixamento-metal': 'Lixar para a tinta pegar.',
  'remocao-metal': 'Tirar a tinta velha e a ferrugem.',
  'fundo-metal': 'O fundo protege o ferro da ferrugem.',
  'repintura-fundo-metal': 'O fundo protege o ferro da ferrugem.',
  'esmalte-metal': 'Acabamento em esmalte.',
  'repintura-metal': 'Acabamento em esmalte.',
};

function servicosDaPeca(p: Peca): { catalogoId: string; demaos?: number }[] {
  const ruim = p.estado === 'ruim' || p.estado === 'ferrugem';
  let ids: string[];
  if (p.material === 'madeira') {
    const verniz = p.acabamento === 'verniz';
    const acabamento = verniz ? 'verniz-madeira' : 'esmalte-madeira';
    // Fundo branco esconderia a madeira: com verniz, só o lixamento.
    const preparo =
      p.estado === 'boa' || verniz ? 'lixamento-madeira' : 'fundo-madeira';
    ids = [...(ruim ? ['remocao-madeira'] : []), preparo, acabamento];
  } else if (ruim) {
    ids = ['remocao-metal', 'repintura-fundo-metal', 'repintura-metal'];
  } else {
    ids =
      p.estado === 'nova'
        ? ['lixamento-metal', 'fundo-metal', 'esmalte-metal']
        : ['lixamento-metal', 'repintura-metal'];
  }
  return ids.map((catalogoId) =>
    catalogoId === 'verniz-madeira' && p.estado === 'nova'
      ? { catalogoId, demaos: 3 }
      : { catalogoId },
  );
}

// --- O plano ------------------------------------------------------------------------------

interface Item extends ServicoPlanejado {
  guia: string;
  ambienteId: string;
  superficie: Superficie;
}
type HorasDoGuia = HorasFixas & { guia: string };
interface ExtraDoGuia {
  guia: string;
  catalogoId: string;
  quantidade: number;
}
interface Plano {
  ambientes: Ambiente[];
  itens: Item[];
  horas: HorasDoGuia[];
  extras: ExtraDoGuia[];
}

const NOME_DA_PECA: Record<Peca['elemento'], string> = {
  portas: 'Portas',
  janelas: 'Janelas',
  grades: 'Grades',
  portoes: 'Portões',
};

const ambientePorArea = (id: string, nome: string, areaM2: number): Ambiente => ({
  id,
  nome,
  medidas: { tipo: 'area', areaM2 },
  vaos: [],
});

const inteiro = (catalogoId: string, motivo: string): ServicoPlanejado => ({
  catalogoId,
  parteArea: 1,
  fatorHoras: 1,
  motivo,
});

// `atuais` segura o ambiente cujo tamanho vai ser informado de novo, com o que há nele.
function planejar(r: RespostasGuia, atuais: readonly Ambiente[]): Plano {
  const ambientes: Ambiente[] = [];
  const itens: Item[] = [];
  const dificuldade = FATOR_DA_EXECUCAO[r.execucao ?? 'normal'];
  const incluir = (ambienteId: string, superficie: Superficie, s: ServicoPlanejado): void => {
    const fatorHoras = SEM_DIFICULDADE.has(s.catalogoId)
      ? s.fatorHoras
      : Math.max(s.fatorHoras, dificuldade);
    const guia = `serv:${ambienteId}:${superficie}:${s.catalogoId}`;
    itens.push({ ...s, fatorHoras, guia, ambienteId, superficie });
  };
  const alvos = alvosDoGuia(r);
  const doAmbiente = (id: string): [Superficie, ServicoPlanejado][] =>
    alvos
      .filter((a) => a.ambienteId === id)
      .flatMap((a) =>
        servicosDoAlvo(a, r.consertoAntes).map(
          (s): [Superficie, ServicoPlanejado] => [a.superficie, s],
        ),
      );
  const pintarPiso = r.elementos.includes('pisos');
  const limpezaFinal = inteiro('limpeza-final', 'Entregar o lugar limpo.');

  for (const c of r.comodos) {
    const ambiente = ambienteDoComodo(c) ?? atuais.find((a) => a.id === c.id);
    if (!ambiente) continue;
    ambientes.push(ambiente);
    const servicos = doAmbiente(c.id);
    const temPiso = areaDoPiso(ambiente) !== null;
    if (temPiso && pintarPiso) {
      servicos.push(['piso', inteiro('pintura-piso', 'Pintura do piso.')]);
    }
    // Cômodo sem serviço (azulejo até o teto, umidade) não ganha nem proteção nem limpeza.
    if (temPiso && servicos.length > 0) {
      if (r.protegerPiso) {
        incluir(c.id, 'piso', inteiro('protecao-piso', 'O piso fica coberto contra respingos.'));
      }
      servicos.push(['piso', limpezaFinal]);
    }
    for (const [superficie, s] of servicos) incluir(c.id, superficie, s);
  }

  for (const a of r.externas) {
    const area = areaExterna(a);
    const ambiente =
      area > 0 ? ambientePorArea(a.id, a.nome, area) : atuais.find((x) => x.id === a.id);
    if (!ambiente) continue;
    ambientes.push(ambiente);
    for (const [superficie, s] of doAmbiente(a.id)) incluir(a.id, superficie, s);
  }

  for (const p of r.pecas) {
    const area = areaDaPeca(p);
    if (!(area > 0)) continue;
    const iguais = r.pecas.filter((x) => x.elemento === p.elemento);
    const numero = iguais.length > 1 ? ` ${String(iguais.indexOf(p) + 1)}` : '';
    ambientes.push(ambientePorArea(p.id, `${NOME_DA_PECA[p.elemento]}${numero}`, area));
    for (const { catalogoId, demaos } of servicosDaPeca(p)) {
      incluir(p.id, 'area', {
        ...inteiro(catalogoId, MADEIRA_E_FERRO[catalogoId] ?? ''),
        ...(demaos === undefined ? {} : { demaos }),
      });
    }
  }

  const piso = r.pisoM2 ?? 0;
  if (pintarPiso && r.comodos.length === 0 && piso > 0) {
    ambientes.push(ambientePorArea('piso', 'Piso', piso));
    incluir('piso', 'area', inteiro('pintura-piso', 'Pintura do piso.'));
    incluir('piso', 'area', limpezaFinal);
  }

  const horas: HorasDoGuia[] = [];
  const horaFixa = (guia: string, descricao: string, h: number | null, motivo: string): void => {
    if (h === null || !(h > 0)) return;
    horas.push({ id: guia, guia, descricao, horasPintor: h, horasAjudante: 0, motivo });
  };
  if (r.moveis === 'poucos' || r.moveis === 'muitos') {
    horaFixa(
      'horas:moveis',
      'Arrastar e cobrir os móveis',
      r.horasMoveis,
      'Os móveis precisam sair do caminho e ficar protegidos.',
    );
  }
  const temBuracos = alvos.some(
    (a) =>
      a.diagnostico.condicoes.some((c) => c.condicao === 'buracos') &&
      servicosDoAlvo(a, r.consertoAntes).length > 0,
  );
  if (temBuracos) {
    horaFixa('horas:buracos', 'Fechar buracos', r.horasBuracos, 'Fechar antes de passar a massa.');
  }

  return { ambientes, itens, horas, extras: andaimes(r) };
}

/** Fachada usa andaime de fachada (m²); o resto, torre (metros de altura). */
function andaimes(r: RespostasGuia): ExtraDoGuia[] {
  const andaime = r.andaime;
  if (andaime === null || andaime === 'nao') return [];
  const fachada = r.externas.find((a) => a.elemento === 'fachada');
  const informado = fachada ? areaExterna(fachada) : (andaime.alturaM ?? 0);
  const tamanho = informado > 0 ? informado : 0; // zero fica pendente, à vista
  const extra = (catalogoId: string, quantidade: number): ExtraDoGuia => ({
    guia: `extra:${catalogoId}`,
    catalogoId,
    quantidade: Math.round(quantidade * 100) / 100,
  });
  const tipo = fachada ? 'andaime-fachada' : 'andaime-torre';
  return [
    extra(`${tipo}-aluguel`, tamanho * andaime.meses),
    extra(`${tipo}-montagem`, tamanho),
  ];
}

// --- Aplicação ----------------------------------------------------------------------------

/** A pessoa editou quando o valor atual não é o que o guia tinha gerado. */
const escolher = <T>(atual: T, gerado: T | undefined, novo: T): T =>
  gerado !== undefined && atual !== gerado ? atual : novo;

function ajustar(s: Servico, item: Item, antigo: Item | undefined): Servico {
  const parteArea = escolher(s.parteArea ?? 1, antigo?.parteArea, item.parteArea);
  const fatorHoras = escolher(s.fatorHoras ?? 1, antigo?.fatorHoras, item.fatorHoras);
  const demaos = escolher(
    s.demaos,
    antigo && (antigo.demaos ?? s.demaosPadrao),
    item.demaos ?? s.demaosPadrao,
  );
  const pronto: Servico = { ...s, demaos, motivo: item.motivo, guia: item.guia };
  delete pronto.parteArea;
  delete pronto.fatorHoras;
  if (parteArea < 1) pronto.parteArea = parteArea;
  if (fatorHoras > 1) pronto.fatorHoras = fatorHoras;
  return pronto;
}

const fornecedorDe = (i: Insumo, f: Fornecedor): Insumo => {
  const novo: Insumo = { ...i };
  delete novo.fornecedor;
  if (f !== 'profissional') novo.fornecedor = f;
  return novo;
};

/** A fita vai nos consumos da pintura de parede de cada cômodo. */
function comFita(o: Orcamento): Orcamento {
  let usou = false;
  const servicos = o.servicos.map((s) => {
    if (s.guia === undefined || s.catalogoId !== 'pintura-parede-interna') return s;
    const ambiente = o.ambientes.find((a) => a.id === s.ambienteId);
    if (!ambiente) return s;
    const consumos = s.consumos.filter((c) => c.insumoId !== FITA);
    const rolos = rolosDeFita(ambiente);
    const area = areaLiquida(ambiente, s.superficie);
    // Dividido pela área e pelas demãos, para o total do cômodo ser o número de rolos.
    const base = (area ?? 0) * (s.parteArea ?? 1) * s.demaos;
    if (rolos > 0 && base > 0) {
      usou = true;
      consumos.push({ insumoId: FITA, porDemaoM2: Math.round((rolos / base) * 1e8) / 1e8 });
    }
    return { ...s, consumos };
  });
  if (!usou || o.insumos.some((i) => i.id === FITA)) return { ...o, servicos };
  const fita: Insumo = {
    id: FITA,
    nome: NOMES_INSUMO[12815] ?? 'Fita crepe',
    unidade: 'un',
    perdaPct: 0,
    embalagens: [
      { id: crypto.randomUUID(), tamanho: 1, preco: { centavos: null, origem: null } },
    ],
  };
  const novo = fornecedorDe(fita, o.materiaisPor ?? 'profissional');
  return { ...o, servicos, insumos: [...o.insumos, novo] };
}

export function equipeDoPerfil(p: PerfilProfissional): Equipe {
  const { ferramentas, equipamentos, outras } = p.despesasMes;
  return {
    voce: diariaDoPerfil(p),
    outros:
      p.ajudantes > 0
        ? [
            {
              id: 'ajudante',
              funcao: 'ajudante',
              quantidade: p.ajudantes,
              diaria: p.diariaAjudante,
            },
          ]
        : [],
    transporteDia: p.transporteDia,
    alimentacaoDia: p.alimentacaoDia,
    despesasDia:
      p.diasMes > 0 ? Math.round((ferramentas + equipamentos + outras) / p.diasMes) : 0,
    jornadaH: p.jornadaH,
    rendimentoExtraPct: p.rendimentoExtraPct,
    diasInformados: null,
  };
}

const chaves = (o: Orcamento): string[] =>
  [...o.servicos, ...(o.horasFixas ?? []), ...o.extras].flatMap((x) =>
    x.guia === undefined ? [] : [x.guia],
  );

const idsDoGuia = (r: RespostasGuia): string[] => [
  ...[...r.comodos, ...r.externas, ...r.pecas].map((x) => x.id),
  'piso',
];

export function montar(o: Orcamento, r: RespostasGuia, perfil: PerfilProfissional): Orcamento {
  const plano = planejar(r, o.ambientes);
  const antes = o.guia ? planejar(o.guia, o.ambientes) : null;

  // O que o guia criou da última vez e já não está no orçamento, a pessoa removeu.
  const presentes = new Set(chaves(o));
  const removidos = (o.guia?.respondidas ?? [])
    .filter((x) => x.startsWith(GERADO))
    .map((x) => x.slice(GERADO.length))
    .filter((k) => !presentes.has(k));
  const descartados = new Set([...(o.guia?.descartados ?? []), ...r.descartados, ...removidos]);
  const itens = plano.itens.filter((i) => !descartados.has(i.guia));

  const doGuia = new Set([...idsDoGuia(r), ...(o.guia ? idsDoGuia(o.guia) : [])]);
  const novos = new Map(plano.ambientes.map((a) => [a.id, a]));
  const mantidos = o.ambientes.flatMap((a) => {
    const novo = novos.get(a.id);
    novos.delete(a.id);
    if (!novo) return doGuia.has(a.id) ? [] : [a];
    // Resposta que não mudou o ambiente: vale o do orçamento, talvez ajustado à mão. As duas
    // versões saem do mesmo código, então a ordem das chaves é a mesma.
    const antigo = antes?.ambientes.find((x) => x.id === a.id);
    return [JSON.stringify(antigo) === JSON.stringify(novo) ? a : novo];
  });
  let atual: Orcamento = { ...o, ambientes: [...mantidos, ...novos.values()] };
  // Antes de incluir serviços: os insumos novos já nascem com o fornecedor certo.
  delete atual.materiaisPor;
  if (r.materiais) atual.materiaisPor = r.materiais;

  for (const item of itens) {
    let servico = atual.servicos.find((s) => s.guia === item.guia);
    const antigo = servico && antes?.itens.find((i) => i.guia === item.guia);
    if (!servico) {
      const { catalogoId, ambienteId, superficie } = item;
      // A pessoa já incluiu este serviço à mão: não duplicar.
      if (jaTemServico(atual, catalogoId, ambienteId, superficie)) continue;
      const com = adicionarServico(atual, catalogoId, ambienteId, superficie);
      if (com === atual) continue;
      atual = com;
      servico = com.servicos[com.servicos.length - 1];
    }
    if (!servico) continue;
    const id = servico.id;
    const pronto = ajustar(servico, item, antigo);
    atual = { ...atual, servicos: atual.servicos.map((s) => (s.id === id ? pronto : s)) };
  }
  atual = comFita(atual);

  // Só depois de incluir: assim o insumo que continua em uso não perde o preço.
  const ambientes = new Set(atual.ambientes.map((a) => a.id));
  const planejados = new Set(itens.map((i) => i.guia));
  for (const s of atual.servicos) {
    const saiu = s.guia !== undefined && !planejados.has(s.guia);
    if (saiu || !ambientes.has(s.ambienteId)) atual = removerServico(atual, s.id);
  }

  const horas = [
    ...(o.horasFixas ?? []).filter((h) => h.guia === undefined),
    ...plano.horas
      .filter((h) => !descartados.has(h.guia))
      .map((h): HorasFixas => {
        const existente = o.horasFixas?.find((x) => x.guia === h.guia);
        if (!existente) return h;
        const antigo = antes?.horas.find((x) => x.guia === h.guia);
        return {
          ...h,
          id: existente.id,
          horasPintor: escolher(existente.horasPintor, antigo?.horasPintor, h.horasPintor),
          horasAjudante: escolher(
            existente.horasAjudante,
            antigo?.horasAjudante,
            h.horasAjudante,
          ),
        };
      }),
  ];

  const planoDeExtras = plano.extras.filter((x) => !descartados.has(x.guia));
  const extras = o.extras.flatMap((e): Extra[] => {
    if (e.guia === undefined) return [e];
    const novo = planoDeExtras.find((x) => x.guia === e.guia);
    if (!novo) return [];
    const antigo = antes?.extras.find((x) => x.guia === e.guia);
    return [{ ...e, quantidade: escolher(e.quantidade, antigo?.quantidade, novo.quantidade) }];
  });
  for (const x of planoDeExtras) {
    if (extras.some((e) => e.guia === x.guia || e.catalogoId === x.catalogoId)) continue;
    const extra = novoExtra(x.catalogoId, o.regiao?.uf ?? null);
    extras.push({ ...extra, quantidade: x.quantidade, guia: x.guia });
  }

  // Quem compra: muda só os insumos que seguiam a escolha anterior.
  const anterior = o.materiaisPor ?? 'profissional';
  const escolha = r.materiais ?? 'profissional';
  const antigos = new Set(o.insumos.map((i) => i.id));
  const insumos = atual.insumos.map((i) =>
    antigos.has(i.id) && (i.fornecedor ?? 'profissional') !== anterior
      ? i
      : fornecedorDe(i, escolha),
  );

  // O perfil vale para o orçamento que começa; depois, quem manda é o que está nele.
  const comecando = !o.equipe || o.servicos.length === 0;
  // A equipe dita na conversa vale mais que o perfil, mesmo antes do primeiro serviço.
  const dita = r.respondidas.includes(EQUIPE_DITA) ? o.equipe : undefined;
  const pronto: Orcamento = {
    ...atual,
    versao: 2,
    insumos,
    extras,
    equipe: dita ?? (comecando ? equipeDoPerfil(perfil) : o.equipe),
    percentuais: comecando
      ? {
          ...o.percentuais,
          reservaPct: perfil.reservaPct,
          lucroPct: perfil.lucroPct,
          impostoPct: perfil.impostoPct,
        }
      : o.percentuais,
  };
  if (horas.length > 0 || o.horasFixas) pronto.horasFixas = horas;
  pronto.guia = {
    ...r,
    respondidas: [
      ...r.respondidas.filter((x) => !x.startsWith(GERADO)),
      ...chaves(pronto).map((k) => `${GERADO}${k}`),
    ],
    descartados: [...descartados],
  };
  return o.regiao ? aplicarRegiao(pronto, o.regiao) : pronto;
}
