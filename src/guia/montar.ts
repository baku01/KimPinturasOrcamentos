// (orçamento, respostas) -> orçamento. Repetível: recria só o que tem `guia`, mantém o que a
// pessoa incluiu e o que ela editou num item do guia. As respostas anteriores vêm de `o.guia`,
// então só `montar` grava esse campo com um orçamento já montado.
import { areaLiquida, tintaDeParedeOuTeto } from '../calculo';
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
  areaComMedidaAvancada,
  areaDaPeca,
  areaDeAlvenaria,
  areaDoPiso,
  areaExterna,
  faltaIdentificarArea,
  rolosDeFita,
  somarMedidasDeArea,
  tudoAzulejado,
} from './medidas';
import { EQUIPE_DITA, GERADO, MEDIDA_DITA, quemCompraTinta, somaDaArea } from './perguntas';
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
  const externas = r.externas
    .filter(areaDeAlvenaria)
    .map((a): Alvo => ({
      ambienteId: a.id, superficie: 'area', onde: 'externa',
      diagnostico: a.diagnostico ?? SEM_DIAGNOSTICO,
    }));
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

type PreparoDaPeca = Pick<Peca, 'material' | 'estado' | 'acabamento'>;

function servicosDaPeca(p: PreparoDaPeca): { catalogoId: string; demaos?: number }[] {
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
  semMedida: Servico[];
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

function planejar(r: RespostasGuia): Plano {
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

  // Sem o cômodo ou o lote ainda não dá para escolher um serviço do catálogo.
  const semMedida: Servico[] = [];
  const falta = (id: string, nome: string): void => {
    const ambienteId = `medir:${id}`;
    ambientes.push(ambientePorArea(ambienteId, nome, NaN));
    semMedida.push({
      id: ambienteId,
      guia: ambienteId,
      ambienteId,
      nome: 'Pintura a definir',
      catalogoId: null,
      superficie: 'area',
      demaos: NaN,
      demaosPadrao: NaN,
      consumos: [],
      horas: [],
      maoDeObra: { modo: 'hora' },
    });
  };
  if (!r.comodos.length && !r.respondidas.includes('comodos')) {
    if (r.elementos.includes('paredes-internas')) falta('paredes', 'Paredes internas');
    if (r.elementos.includes('tetos')) falta('tetos', 'Tetos');
  }
  for (const e of ['portas', 'janelas', 'grades', 'portoes'] as const) {
    if (r.elementos.includes(e) && !r.pecas.some((x) => x.elemento === e)) falta(e, NOME_DA_PECA[e]);
  }

  for (const c of r.comodos) {
    const ambiente: Ambiente = ambienteDoComodo(c) ?? {
      id: c.id,
      nome: c.nome,
      medidas: { tipo: 'direto', paredesM2: null, tetoM2: null },
      vaos: [],
    };
    ambientes.push(ambiente);
    const servicos = doAmbiente(c.id);
    const temPiso = areaDoPiso(ambiente) !== null;
    if (pintarPiso) {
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

  const incluirPeca = (id: string, dados: PreparoDaPeca): void => {
    for (const { catalogoId, demaos } of servicosDaPeca(dados)) {
      incluir(id, 'area', {
        ...inteiro(catalogoId, MADEIRA_E_FERRO[catalogoId] ?? ''),
        ...(demaos === undefined ? {} : { demaos }),
      });
    }
  };

  for (const a of r.externas) {
    if (faltaIdentificarArea(a)) {
      falta(a.id, a.nome || 'Outra coisa: informe o nome e o material');
      continue;
    }
    ambientes.push(ambientePorArea(a.id, a.nome, areaExterna(a)));
    if (a.material === 'ferro' || a.material === 'madeira') {
      incluirPeca(a.id, {
        material: a.material,
        estado: a.estadoPeca ?? 'boa',
        acabamento: a.material === 'ferro' ? 'esmalte' : a.acabamento ?? 'esmalte',
      });
    } else {
      for (const [superficie, s] of doAmbiente(a.id)) incluir(a.id, superficie, s);
    }
  }

  for (const p of r.pecas) {
    const area = areaDaPeca(p);
    const iguais = r.pecas.filter((x) => x.elemento === p.elemento);
    const numero = iguais.length > 1 ? ` ${String(iguais.indexOf(p) + 1)}` : '';
    ambientes.push(ambientePorArea(p.id, `${NOME_DA_PECA[p.elemento]}${numero}`, area));
    incluirPeca(p.id, p);
  }

  const piso = r.pisoM2 ?? NaN;
  if (pintarPiso && r.comodos.length === 0) {
    ambientes.push(ambientePorArea('piso', 'Piso', piso));
    incluir('piso', 'area', inteiro('pintura-piso', 'Pintura do piso.'));
    if (piso > 0) incluir('piso', 'area', limpezaFinal);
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

  return { ambientes, itens, semMedida, horas, extras: andaimes(r) };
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

/** Começa sem ajudante: quantos vão se pergunta em cada obra. */
export function equipeDoPerfil(p: PerfilProfissional): Equipe {
  const { ferramentas, equipamentos, outras } = p.despesasMes;
  return {
    voce: diariaDoPerfil(p),
    outros: [],
    transporteDia: p.transporteDia,
    alimentacaoDia: p.alimentacaoDia,
    despesasDia:
      p.diasMes > 0 ? Math.round((ferramentas + equipamentos + outras) / p.diasMes) : 0,
    jornadaH: p.jornadaH,
    rendimentoExtraPct: p.rendimentoExtraPct,
    diasInformados: null,
  };
}

/** Sem a pergunta no guia (orçamento antigo), fica o que estava. */
function comModalidade(e: Equipe | undefined, modalidade: RespostasGuia['modalidade']): Equipe | undefined {
  if (!e || modalidade === undefined || (e.modalidade ?? null) === modalidade) return e;
  const nova = { ...e };
  if (modalidade === null) delete nova.modalidade;
  else nova.modalidade = modalidade;
  return nova;
}

const chaves = (o: Orcamento): string[] =>
  [...o.servicos, ...(o.horasFixas ?? []), ...o.extras].flatMap((x) =>
    x.guia === undefined ? [] : [x.guia],
  );

const idsDoGuia = (r: RespostasGuia): string[] => [
  ...[...r.comodos, ...r.externas, ...r.pecas].map((x) => x.id),
  'piso',
];

/** A medida repetida de propósito também prevalece sobre a edição avançada. */
function mesclarAmbiente(atual: Ambiente, antes: Ambiente, novo: Ambiente, r: RespostasGuia): Ambiente {
  const a = antes.medidas;
  const m = atual.medidas;
  const n = novo.medidas;
  const prefixo = MEDIDA_DITA + atual.id + ':';
  const dita = (campo: string) => r.respondidas.includes(prefixo + campo);
  const pronto = { ...novo, nome: antes.nome === novo.nome ? atual.nome : novo.nome };
  if (a.tipo === n.tipo && m.tipo === n.tipo) {
    pronto.vaos = atual.vaos.flatMap((v) => {
      const antigo = antes.vaos.find((x) => x.id === v.id);
      if (!antigo) return [v];
      const vao = novo.vaos.find((x) => x.id === v.id);
      if (!vao) return [];
      return [
        {
          id: v.id,
          larguraM: antigo.larguraM === vao.larguraM ? v.larguraM : vao.larguraM,
          alturaM: antigo.alturaM === vao.alturaM ? v.alturaM : vao.alturaM,
          quantidade: antigo.quantidade === vao.quantidade ? v.quantidade : vao.quantidade,
        },
      ];
    });
    pronto.vaos.push(...novo.vaos.filter((v) => !antes.vaos.some((x) => x.id === v.id)));
  }
  if (dita('todos')) return pronto;
  if (a.tipo === 'comodo' && m.tipo === 'comodo' && n.tipo === 'comodo') {
    pronto.medidas = {
      tipo: 'comodo',
      comprimentoM:
        !dita('comprimentoM') && a.comprimentoM === n.comprimentoM ? m.comprimentoM : n.comprimentoM,
      larguraM: !dita('larguraM') && a.larguraM === n.larguraM ? m.larguraM : n.larguraM,
      peDireitoM: !dita('alturaM') && a.peDireitoM === n.peDireitoM ? m.peDireitoM : n.peDireitoM,
    };
  } else if (a.tipo === 'direto' && m.tipo === 'direto' && n.tipo === 'direto') {
    pronto.medidas = {
      tipo: 'direto',
      paredesM2: !dita('paredesM2') && a.paredesM2 === n.paredesM2 ? m.paredesM2 : n.paredesM2,
      tetoM2: !dita('tetoM2') && a.tetoM2 === n.tetoM2 ? m.tetoM2 : n.tetoM2,
    };
  } else if (JSON.stringify(a) === JSON.stringify(n)) pronto.medidas = m;
  return pronto;
}

/** No direto, null costuma excluir a superfície. Se foi pedida, ainda falta medi-la. */
function incluirServico(o: Orcamento, item: Item): Orcamento {
  const { ambienteId, superficie, catalogoId } = item;
  const ambientes = o.ambientes.map((a): Ambiente => {
    if (a.id !== ambienteId || a.medidas.tipo !== 'direto') return a;
    const campo = superficie === 'paredes' ? 'paredesM2' : 'tetoM2';
    if (a.medidas[campo] !== null) return a;
    return { ...a, medidas: { ...a.medidas, [campo]: NaN } };
  });
  const base = { ...o, ambientes };
  const com = adicionarServico(base, catalogoId, ambienteId, superficie);
  return com === base ? o : { ...com, ambientes: o.ambientes };
}

/** O botão envia só a área editada. A outra mantém a medida vigente ao fazer a soma. */
function completarSomasDeArea(o: Orcamento, r: RespostasGuia): RespostasGuia {
  if (!r.respondidas.some((x) => x.startsWith(MEDIDA_DITA) && x.includes(':soma:'))) return r;
  const externas = r.externas.map((a) => {
    const prefixo = somaDaArea(a.id);
    const marca = r.respondidas.find((x) => x.startsWith(prefixo));
    if (!marca) return a;
    const [id, medidaUsada, medidaEditada] = marca.slice(prefixo.length).split(':');
    const outra = o.guia?.externas.find((x) => x.id === id);
    const medida = Number(medidaEditada);
    // Por texto a soma pode já ter usado a medida avançada.
    if (!outra || areaExterna(outra) !== Number(medidaUsada) || !Number.isFinite(medida) || !(medida > 0)) {
      return a;
    }
    const ajustada = areaComMedidaAvancada(o, outra);
    return ajustada === outra ? a : {
      ...a,
      areaM2: somarMedidasDeArea(areaExterna(ajustada), medida),
    };
  });
  return { ...r, externas };
}

export function montar(o: Orcamento, respostas: RespostasGuia, perfil: PerfilProfissional): Orcamento {
  const r = completarSomasDeArea(o, respostas);
  const plano = planejar(r);
  const antes = o.guia ? planejar(o.guia) : null;

  // O que o guia criou da última vez e já não está no orçamento, a pessoa removeu.
  const presentes = new Set(chaves(o));
  const removidos = (o.guia?.respondidas ?? [])
    .filter((x) => x.startsWith(GERADO))
    .map((x) => x.slice(GERADO.length))
    .filter((k) => !presentes.has(k));
  const descartados = new Set([...(o.guia?.descartados ?? []), ...r.descartados, ...removidos]);
  const itens = plano.itens.filter((i) => !descartados.has(i.guia));

  const doGuia = new Set([...idsDoGuia(r), ...(o.guia ? idsDoGuia(o.guia) : [])]);
  for (const s of antes?.semMedida ?? []) doGuia.add(s.ambienteId);
  const novos = new Map(plano.ambientes.map((a) => [a.id, a]));
  const mantidos = o.ambientes.flatMap((a) => {
    const novo = novos.get(a.id);
    novos.delete(a.id);
    if (!novo) return doGuia.has(a.id) ? [] : [a];
    const antigo = antes?.ambientes.find((x) => x.id === a.id);
    return [antigo ? mesclarAmbiente(a, antigo, novo, r) : novo];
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
      const com = incluirServico(atual, item);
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
  const insumos = atual.insumos.map((i) => {
    const tinta =
      tintaDeParedeOuTeto(i.id) || ['sinapi:7348', 'sinapi:7311', 'sinapi:10481'].includes(i.id);
    const antes = tinta && o.guia ? quemCompraTinta(o.guia) : anterior;
    if (antigos.has(i.id) && (i.fornecedor ?? 'profissional') !== antes) return i;
    return fornecedorDe(i, tinta ? quemCompraTinta(r) : escolha);
  });

  // O perfil vale para o orçamento que começa; depois, quem manda é o que está nele.
  const comecando = !o.equipe || o.servicos.length === 0;
  // A equipe dita na conversa vale mais que o perfil, mesmo antes do primeiro serviço.
  const dita = r.respondidas.includes(EQUIPE_DITA) ? o.equipe : undefined;
  const pronto: Orcamento = {
    ...atual,
    versao: 2,
    servicos: [...atual.servicos, ...plano.semMedida],
    insumos,
    extras,
    equipe: comModalidade(dita ?? (comecando ? equipeDoPerfil(perfil) : o.equipe), r.modalidade),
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
      ...r.respondidas.filter((x) => !x.startsWith(GERADO) && !x.startsWith(MEDIDA_DITA)),
      ...chaves(pronto).map((k) => `${GERADO}${k}`),
    ],
    descartados: [...descartados],
  };
  return o.regiao ? aplicarRegiao(pronto, o.regiao) : pronto;
}
