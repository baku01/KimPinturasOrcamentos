import type { Orcamento, PerfilProfissional } from '../tipos';
import {
  CONDICOES_COM_PARTE,
  DEMAOS_POR_COR,
  SEM_DIAGNOSTICO,
  diagnosticoDoTeto,
  tetoDoComodo,
} from './diagnostico';
import { AZULEJO_ATE_O_TETO, POR_PORTE, REFERENCIAS } from './medidas';
import {
  CONDICOES,
  GASTO_EM_ABERTO,
  PESQUISA_FEITA,
  PULADA,
  novasRespostas,
  perguntas,
  respostaEmTexto,
  type Pergunta,
} from './perguntas';
import type { Comodo, Cor, Diagnostico, Parte, RespostasGuia } from './tipos';

const ordem: Record<Pergunta['grupo'], number> = {
  obra: 0,
  tamanho: 1,
  estado: 2,
  execucao: 3,
  voce: 4,
  final: 5,
};

// Um número só precisa de um destino: na conversa, um gasto por vez.
const GASTOS = [
  ['transporte', 'transporte', 'Quanto gasta por dia com transporte?'],
  ['alimentacao', 'alimentação', 'E com alimentação, quanto por dia?'],
] as const;

const DIARIA_DO_AJUDANTE: Pergunta = {
  id: 'perfil-ajudante',
  grupo: 'voce',
  tipo: 'dinheiro',
  texto: 'Qual a diária do ajudante?',
  opcoes: [],
  opcional: false,
};

/** Dentro de "voce": a sua diária, o ajudante e os gastos. */
const posicao = (p: Pergunta): number =>
  p.id === 'perfil-ajudante' ? 1 : p.id === 'perfil-gastos' ? 2 : 0;

function abertas(r: RespostasGuia, perfil: PerfilProfissional | null, temRegiao: boolean): Pergunta[] {
  // A cidade já entra na fila para que “fechar com o que já tem” pule as duas de uma vez.
  const guia: RespostasGuia = { ...r, materiais: r.materiais ?? 'profissional' };
  return perguntas(guia, { perfil, temRegiao }).filter((p) => {
    if (p.opcional || p.id === 'conserto-umidade') return false;
    // Sem nada para pintar ou sem cômodo não há orçamento: nem pular tira da fila.
    if (p.id === 'elementos' && r.elementos.length === 0) return true;
    if (p.id === 'comodos') return r.comodos.length === 0;
    if (p.id === 'regiao' && temRegiao) return false;
    return !r.respondidas.includes(p.id) && !r.respondidas.includes(PULADA + p.id);
  });
}

export function filaDaEntrevista(o: Orcamento, perfil: PerfilProfissional | null): Pergunta[] {
  const g = o.guia;
  // Edição avançada: dizer a equipe ou quem compra cria um guia, mas não abre a entrevista.
  const semObra = !g?.elementos.length && !g?.comodos.length && !g?.externas.length;
  if (o.servicos.length > 0 && semObra) return [];
  const r = g ?? novasRespostas();
  const completo = perfil && (perfil.diaria !== null || perfil.rendaMensal !== null);
  let fila = abertas(r, completo ? perfil : null, !!o.regiao?.cidade.trim());

  // Ter dito quantos são não responde quanto cada um ganha.
  const semDiaria = o.equipe?.outros.some(
    (x) => x.funcao === 'ajudante' && x.quantidade > 0 && x.diaria === null,
  );
  if (semDiaria && !r.respondidas.includes(PULADA + 'perfil-ajudante')) {
    fila = [...fila.filter((p) => p.id !== 'perfil-ajudante'), DIARIA_DO_AJUDANTE];
  }

  // O mesmo id, uma pergunta por vez: o texto é o do primeiro gasto que falta.
  const semGastos = fila.some((p) => p.id === 'perfil-gastos');
  const falta = r.respondidas.includes(PULADA + 'perfil-gastos')
    ? undefined
    : GASTOS.find(([gasto]) => semGastos || r.respondidas.includes(GASTO_EM_ABERTO + gasto));
  fila = fila.filter((p) => p.id !== 'perfil-gastos');
  if (falta) {
    fila.push({
      id: 'perfil-gastos',
      grupo: 'voce',
      tipo: 'dinheiro',
      texto: falta[2],
      ajuda: 'Somando todos que vão à obra.',
      opcoes: [],
      opcional: false,
    });
  }

  return fila.sort((a, b) => ordem[a.grupo] - ordem[b.grupo] || posicao(a) - posicao(b));
}

/** Só a entrevista pula. A mesma pergunta continua aberta nos botões. */
export function pular(r: RespostasGuia, ids: readonly string[]): RespostasGuia {
  const pedidas = abertas(r, null, false)
    .map((p) => p.id)
    .filter((id) => ids.includes(id) && id !== 'comodos')
    .filter((id) => id !== 'elementos' || r.elementos.length > 0);
  // Estas duas podem seguir na fila já respondidas no formulário: a diária e o segundo gasto.
  if (ids.includes('perfil-ajudante')) pedidas.push('perfil-ajudante');
  if (ids.includes('perfil-gastos')) pedidas.push('perfil-gastos');
  const puladas = [...new Set(pedidas)].filter((id) => !r.respondidas.includes(PULADA + id));
  if (!puladas.length) return r;
  const guia = { ...r, respondidas: [...r.respondidas, ...puladas.map((id) => PULADA + id)] };
  if (puladas.includes('materiais')) guia.materiais ??= 'profissional';
  if (puladas.includes('execucao')) guia.execucao ??= 'normal';
  if (puladas.includes('moveis')) guia.moveis ??= 'vazio';
  if (puladas.includes('proteger')) guia.protegerPiso ??= false;
  if (puladas.includes('andaime')) guia.andaime ??= 'nao';
  guia.comodos = r.comodos.map((c): Comodo => {
    if (c.tamanho || !puladas.includes(`tamanho:${c.id}`)) return c;
    return { ...c, tamanho: { modo: 'olho', referencia: POR_PORTE[c.tipo][1] } };
  });
  return guia;
}

// --- O que o pulo assume ------------------------------------------------------------------

const decimal = (x: number): string => x.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

const emReais = (centavos: number): string => {
  const casas = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `R$ ${(centavos / 100).toLocaleString('pt-BR', casas)}`;
};

const juntar = (nomes: string[]): string =>
  nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1) ?? ''}` : nomes.join('');

const quantas = (n: number, nome: string): string =>
  n === 0 ? `nenhuma ${nome}` : `${String(n)} ${nome}${n > 1 ? 's' : ''}`;

const COR: Record<Cor, string> = {
  parecida: 'cor parecida com a de hoje',
  'escura-clara': 'cor de escura para clara',
  'clara-escura': 'cor de clara para escura',
  viva: 'cor forte',
};

const TRABALHO = {
  normal: 'acesso normal',
  dificil: 'trabalho difícil',
  'muito-dificil': 'trabalho muito difícil',
};

const EXTENSAO: Record<Parte, string> = {
  pontos: 'em alguns pontos',
  25: 'em um quarto da área',
  50: 'em metade da área',
  75: 'em três quartos da área',
  100: 'na área toda',
};

const rotulo = (condicao: string): string =>
  CONDICOES.find((o) => o.valor === condicao)?.rotulo.toLowerCase() ?? condicao;

/** "em bom estado" quando nada marcado pede preparo. */
function estadoAssumido(d: Diagnostico): string {
  const marcas = d.condicoes
    .filter((x) => x.condicao !== 'conservada')
    .map((x) => rotulo(x.condicao));
  if (d.brilho) marcas.push('com brilho');
  if (d.liso) marcas.push('com massa para alisar');
  return marcas.length ? `com ${marcas.join(', ')}` : 'em bom estado';
}

const parteAssumida = (d: Diagnostico): string =>
  d.condicoes
    .filter((x) => CONDICOES_COM_PARTE.includes(x.condicao))
    .map((x) => `${rotulo(x.condicao)} ${EXTENSAO[x.parte]}`)
    .join(', ');

/**
 * Frases curtas do que pular esses ids assume e mexe no preço, no estado de antes de pular.
 * Diária, cidade e medidas sem valor comum não entram: ficam pendentes. `equipe` é a do
 * orçamento montado: ajudante e gastos podem vir do perfil, e a frase diz o que a conta usa.
 */
export function supostasDoPulo(
  r: RespostasGuia,
  ids: readonly string[],
  equipe?: Orcamento['equipe'],
): string[] {
  const depois = pular(r, ids);
  const frases = new Map<string, Set<string | null>>();
  const dizer = (texto: string, lugar: string | null = null): void => {
    if (texto) frases.set(texto, (frases.get(texto) ?? new Set()).add(lugar));
  };
  const dosVaos = new Set<string>();
  const paredes = r.elementos.includes('paredes-internas');

  for (const marca of depois.respondidas) {
    if (!marca.startsWith(PULADA) || r.respondidas.includes(marca)) continue;
    const id = marca.slice(PULADA.length);
    const [nome, alvo] = id.split(':');
    const comodo = depois.comodos.find((c) => c.id === alvo);
    const area = depois.externas.find((a) => a.id === alvo);
    const lugar = comodo?.nome ?? area?.nome ?? null;
    const d = (comodo ? (comodo.diagnostico ?? r.paredes) : area ? area.diagnostico : r.paredes) ??
      SEM_DIAGNOSTICO;
    const superficie = area ? '' : paredes ? 'paredes ' : 'tetos ';
    const doTeto = comodo
      ? tetoDoComodo(depois, comodo)
      : diagnosticoDoTeto(r.teto, r.tetoParte, r.paredes ?? SEM_DIAGNOSTICO);
    // O geral não vale para quem tem o seu: havendo um assim, a frase diz a quem vale.
    const dizerDoAlvo = (texto: string, temOSeu = (c: Comodo) => !!c.diagnostico): void => {
      if (alvo !== undefined) {
        dizer(texto, lugar);
        return;
      }
      const usam = depois.comodos.filter((c) => !temOSeu(c));
      if (usam.length === depois.comodos.length) dizer(texto);
      else for (const c of usam) dizer(texto, c.nome);
    };
    const temOSeuTeto = (c: Comodo): boolean => !!c.diagnostico && !!c.teto;

    switch (nome) {
      case 'elementos': {
        const p = perguntas(r, { perfil: null, temRegiao: false }).find((x) => x.id === id);
        if (p) dizer(`vai pintar só ${respostaEmTexto(r, p).toLowerCase()}`);
        break;
      }
      case 'tamanho': {
        const t = comodo?.tamanho;
        if (t?.modo !== 'olho') break;
        const referencia = REFERENCIAS.find((x) => x.id === t.referencia)?.nome.toLowerCase() ?? '';
        const medida = t.ajuste
          ? `${decimal(t.ajuste.comprimentoM)} × ${decimal(t.ajuste.larguraM)} m`
          : referencia;
        dizer(`tamanho no olho (${medida})`, lugar);
        break;
      }
      case 'vaos': {
        if (!comodo) break;
        const portas = quantas(comodo.portas.quantidade, 'porta');
        const vaos = `${portas} e ${quantas(comodo.janelas.quantidade, 'janela')}`;
        dosVaos.add(vaos);
        dizer(vaos, lugar);
        break;
      }
      case 'azulejo': {
        const altura = comodo?.azulejoAteM;
        dizer(
          !altura
            ? 'sem azulejo'
            : altura >= AZULEJO_ATE_O_TETO
              ? 'azulejo até o teto'
              : `azulejo até ${decimal(altura)} m`,
          lugar,
        );
        break;
      }
      case 'estado':
        dizerDoAlvo(superficie + estadoAssumido(d));
        break;
      case 'parte':
        dizerDoAlvo(parteAssumida(d));
        break;
      case 'teto':
        dizerDoAlvo(`teto ${estadoAssumido(doTeto)}`, temOSeuTeto);
        break;
      case 'parte-teto': {
        const partes = parteAssumida(doTeto);
        if (partes) dizerDoAlvo(`teto: ${partes}`, temOSeuTeto);
        break;
      }
      case 'cor':
        dizerDoAlvo(`${COR[d.cor]} (${String(DEMAOS_POR_COR[d.cor])} demãos)`);
        break;
      case 'moveis':
        dizer(depois.moveis === 'vazio' ? 'lugar sem móveis' : `móveis: ${depois.moveis ?? ''}`);
        break;
      case 'piso':
        if (comodo) dizer('sem proteção de piso', lugar);
        break;
      case 'proteger':
        dizer(depois.protegerPiso ? 'piso protegido' : 'sem proteção de piso');
        break;
      case 'execucao':
        dizer(TRABALHO[depois.execucao ?? 'normal']);
        break;
      case 'andaime':
        dizer(
          depois.andaime === null || depois.andaime === 'nao'
            ? 'sem andaime'
            : `andaime por ${String(depois.andaime.meses)} mês(es)`,
        );
        break;
      case 'materiais':
        dizer(`${depois.materiais === 'cliente' ? 'o cliente' : 'você'} compra o material`);
        break;
      case 'perfil-ajudante': {
        // Já respondida, o que se pula é só a diária, que fica pendente.
        if (r.respondidas.includes(id)) break;
        const quantos = (equipe?.outros ?? [])
          .filter((x) => x.funcao === 'ajudante')
          .reduce((total, x) => total + x.quantidade, 0);
        dizer(quantos > 0 ? quantas(quantos, 'ajudante') : 'sem ajudante');
        break;
      }
      case 'perfil-gastos': {
        const faltam = GASTOS.filter(
          ([gasto]) =>
            !r.respondidas.includes(id) || r.respondidas.includes(GASTO_EM_ABERTO + gasto),
        ).map(([gasto, nome]) => ({
          nome,
          valor: (gasto === 'transporte' ? equipe?.transporteDia : equipe?.alimentacaoDia) ?? 0,
        }));
        for (const x of faltam) {
          if (x.valor > 0) dizer(`${emReais(x.valor)} por dia de ${x.nome}`);
        }
        const semGasto = faltam.filter((x) => x.valor === 0).map((x) => x.nome);
        if (semGasto.length) dizer(`sem gasto com ${juntar(semGasto)}`);
        break;
      }
    }
  }

  return [...frases].map(([texto, lugares]) => {
    const nomes = [...lugares].filter((x) => x !== null);
    if (lugares.has(null)) return texto;
    const todos = dosVaos.has(texto) && nomes.length === r.comodos.length && nomes.length > 1;
    return todos ? `${texto} em cada cômodo` : `${juntar(nomes)}: ${texto}`;
  });
}

export const pesquisaFeita = (o: Orcamento): boolean =>
  o.guia?.respondidas.includes(PESQUISA_FEITA) ?? false;

export function marcarPesquisa(o: Orcamento): Orcamento {
  // Com serviços e sem guia não se cria um: mudaria a separação das tintas por cor.
  if (pesquisaFeita(o) || (!o.guia && o.servicos.length > 0)) return o;
  const g = o.guia ?? novasRespostas();
  return { ...o, guia: { ...g, respondidas: [...g.respondidas, PESQUISA_FEITA] } };
}
