// O que parece esquecido ou incoerente antes da proposta: os exemplos da seção 11 do pedido e
// os de docs/orcamento-guiado.md, seção 6.
//
// `acao.alvo`: em 'incluir-servico', "catalogoId:ambienteId:superficie"; em 'abrir-pergunta', o
// id da pergunta; em 'abrir-item', o id do serviço ou insumo, 'valor' (valor final) ou 'dias'
// (apagar `equipe.diasInformados`, voltando aos dias calculados).
import { calcular, materiaisPorCor } from '../calculo';
import { estimarKmIdaVolta } from '../deslocamento';
import { CATALOGO, jaTemServico } from '../padroes';
import type { Coordenadas, Orcamento, Resultado, Superficie } from '../tipos';
import {
  DEMAOS_POR_COR,
  alvosDoGuia,
  alvosUmidos,
  servicosDoAlvo,
  vaiConsertar,
  type Alvo,
} from './diagnostico';
import { PE_DIREITO_M, areaDoPiso, comAlturaSuposta } from './medidas';
import type { Condicao } from './tipos';

export interface Alerta {
  id: string;
  nivel: 'indispensavel' | 'sugestao';
  texto: string;
  acao?: { rotulo: string; tipo: 'incluir-servico' | 'abrir-pergunta' | 'abrir-item'; alvo: string };
}

const FITA = 'sinapi:12815';
const LIXA = 'sinapi:3767';
const ALTURA_DE_BALANCIM_M = 6; // hipótese
const LINHA_RETA_LONGE_KM = 30; // hipótese
const PREPAROS = [
  'raspagem',
  'tratamento-mofo',
  'fundo-preparador',
  'fundo-preparador-teto',
  'selador-interno',
  'selador-teto',
  'selador-externo',
  'massa-corrida',
  'massa-corrida-teto',
  'massa-acrilica',
];
const PINTURAS = ['pintura-parede-interna', 'pintura-teto', 'pintura-parede-externa'];

const nomeDoServico = (id: string): string => CATALOGO.find((s) => s.id === id)?.nome ?? id;

const decimal = (dias: number): string => dias.toLocaleString('pt-BR');

export function exclusoesPorUmidade(o: Orcamento): string[] {
  const g = o.guia;
  if (!g) return [];
  return alvosUmidos(g)
    .filter((a) => !vaiConsertar(g, a))
    .map(({ ambienteId, onde }) => {
      const comodo = g.comodos.find((c) => c.id === ambienteId);
      const externa = g.externas.find((a) => a.id === ambienteId);
      const nome = (comodo?.nome || externa?.nome || ambienteId).toLocaleLowerCase('pt-BR');
      const artigo = externa?.elemento === 'paredes-externas'
        ? 'das'
        : /^(sala|cozinha|garagem|fachada|outra)\b/u.test(nome) ? 'da' : 'do';
      const parte = onde === 'teto' ? 'do teto ' : onde === 'parede' ? 'das paredes ' : '';
      return `Não inclui a pintura ${parte}${artigo} ${nome}: antes é preciso consertar a umidade.`;
    });
}

const AVISO_DE_CUSTO = 'Esse valor não cobre os custos e a sua diária.';
const abaixoDoCusto = (o: Orcamento, r: Resultado): boolean =>
  o.valorFinal !== undefined && o.valorFinal !== null && o.valorFinal < r.minimo;

export function avisosDaProposta(o: Orcamento, r: Resultado): string[] {
  const avisos = exclusoesPorUmidade(o);
  if (abaixoDoCusto(o, r)) avisos.push(AVISO_DE_CUSTO);
  return avisos;
}

/** `base` é de onde o profissional sai; sem ela não se sabe se a obra é longe. */
export function verificar(o: Orcamento, r: Resultado, base?: Coordenadas | null): Alerta[] {
  const alertas: Alerta[] = [];
  const avisar = (
    id: string,
    nivel: Alerta['nivel'],
    texto: string,
    acao?: Alerta['acao'],
  ): void => {
    alertas.push({ id, nivel, texto, ...(acao ? { acao } : {}) });
  };
  const sugerir = (id: string, texto: string, acao?: Alerta['acao']): void => {
    avisar(id, 'sugestao', texto, acao);
  };
  const exigir = (id: string, texto: string, acao?: Alerta['acao']): void => {
    avisar(id, 'indispensavel', texto, acao);
  };
  const abrir = (rotulo: string, pergunta: string): Alerta['acao'] => ({
    rotulo,
    tipo: 'abrir-pergunta',
    alvo: pergunta,
  });

  const g = o.guia;
  const alvos = g ? alvosDoGuia(g) : [];
  const nomeDoAmbiente = (id: string): string => o.ambientes.find((a) => a.id === id)?.nome ?? id;
  const onde = (a: { ambienteId: string; superficie: Superficie }): string =>
    `${a.superficie === 'teto' ? 'teto de ' : ''}${nomeDoAmbiente(a.ambienteId)}`;
  const com = (condicao: Condicao): Alvo[] =>
    alvos.filter((a) => a.diagnostico.condicoes.some((c) => c.condicao === condicao));

  const molhados = g ? alvosUmidos(g).filter((a) => !vaiConsertar(g, a)) : [];
  if (molhados.length > 0) {
    const nomes = [...new Set(molhados.map(onde))].join(', ');
    exigir(
      'umidade',
      `${nomes}: há umidade. Não pinte antes de um profissional achar a causa e consertar.`,
      abrir('Responder', 'conserto-umidade'),
    );
  }

  for (const alvo of alvos) {
    const { ambienteId, superficie } = alvo;
    const pintura = o.servicos.find(
      (s) =>
        s.ambienteId === ambienteId &&
        s.superficie === superficie &&
        PINTURAS.includes(s.catalogoId ?? ''),
    );
    if (!pintura) continue;
    for (const s of g ? servicosDoAlvo(alvo, g) : []) {
      const { catalogoId } = s;
      if (!PREPAROS.includes(catalogoId)) continue;
      if (jaTemServico(o, catalogoId, ambienteId, superficie)) continue;
      sugerir(
        `falta:${catalogoId}:${ambienteId}:${superficie}`,
        `Falta ${nomeDoServico(catalogoId).toLowerCase()} (${onde(alvo)}). ${s.motivo}`,
        {
          rotulo: 'Incluir',
          tipo: 'incluir-servico',
          alvo: `${catalogoId}:${ambienteId}:${superficie}`,
        },
      );
    }
    const demaos = DEMAOS_POR_COR[alvo.diagnostico.cor];
    if (pintura.demaos < demaos) {
      sugerir(
        `demaos:${pintura.id}`,
        `A cor muda muito (${onde(alvo)}): costuma pedir ${String(demaos)} demãos.`,
        { rotulo: 'Ver demãos', tipo: 'abrir-item', alvo: pintura.id },
      );
    }
  }

  for (const s of o.servicos) {
    if (!s.catalogoId?.startsWith('massa')) continue;
    if (s.consumos.some((c) => c.insumoId === LIXA)) continue;
    if (jaTemServico(o, 'lixamento-parede', s.ambienteId, s.superficie)) continue;
    sugerir(`lixa:${s.id}`, `Há massa sem lixamento (${onde(s)}).`, {
      rotulo: 'Incluir',
      tipo: 'incluir-servico',
      alvo: `lixamento-parede:${s.ambienteId}:${s.superficie}`,
    });
  }

  if (com('manchas').length > 0) {
    sugerir('manchas', 'Se a mancha não sair na limpeza, inclua um bloqueador de manchas.');
  }
  if (com('nova').length > 0) {
    sugerir('cura', 'Reboco novo precisa de 30 dias de cura antes de pintar.');
  }
  if (com('nao-sei').length > 0) {
    sugerir('nao-sei', 'Você marcou "não sei": confira a parede no local antes de fechar o preço.');
  }

  const semAltura = comAlturaSuposta(o);
  const [primeiraAltura] = semAltura;
  if (primeiraAltura) {
    const nomes = semAltura.map((c) => c.nome).join(', ');
    sugerir(
      'altura',
      `Usei ${decimal(PE_DIREITO_M)} m de altura sem medida (${nomes}). Confira antes de fechar o preço.`,
      abrir('Informar', `tamanho:${primeiraAltura.id}`),
    );
  }

  const protegido = (ambienteId: string): boolean =>
    o.servicos.some((s) => s.ambienteId === ambienteId && s.catalogoId === 'protecao-piso');

  const temMoveis = g?.moveis === 'poucos' || g?.moveis === 'muitos';
  const horasDeMoveis = (o.horasFixas ?? []).some(
    (h) => h.guia === 'horas:moveis' || /móve/i.test(h.descricao),
  );
  if (temMoveis && !horasDeMoveis) {
    const informar = abrir('Informar o tempo', 'horas-moveis');
    const semLona = !o.servicos.some((s) => s.catalogoId === 'protecao-piso');
    // Quem respondeu que não protege o piso é cobrado só do tempo.
    if (g?.protegerPiso !== false && semLona) {
      sugerir('moveis', 'O lugar tem móveis e não há proteção nem tempo para arrastar.', informar);
    } else {
      sugerir('tempo-moveis', 'Sem o tempo de arrastar e cobrir os móveis, ele vale zero.', informar);
    }
  }

  const comBuracos = com('buracos').some(
    (a) => g && servicosDoAlvo(a, g).length > 0,
  );
  const horasDeBuracos = (o.horasFixas ?? []).some(
    (h) => h.guia === 'horas:buracos' || /buraco/i.test(h.descricao),
  );
  if (comBuracos && !horasDeBuracos) {
    sugerir(
      'tempo-buracos',
      'Sem o tempo de fechar os buracos, ele vale zero.',
      abrir('Informar o tempo', 'horas-buracos'),
    );
  }

  const semConsumivel = o.servicos.some((s) => {
    if (s.catalogoId !== 'pintura-parede-interna' && s.catalogoId !== 'pintura-teto') return false;
    const ambiente = o.ambientes.find((a) => a.id === s.ambienteId);
    if (!ambiente || ambiente.medidas.tipo === 'area') return false;
    // Não cobrar o que o guia não consegue incluir: sem perímetro não há fita. Sem a área do
    // piso só se cobra a proteção que a pessoa pediu.
    const semFita =
      s.superficie === 'paredes' &&
      ambiente.medidas.tipo === 'comodo' &&
      !s.consumos.some((c) => c.insumoId === FITA);
    const semProtecao =
      (g?.protegerPiso || (g?.protegerPiso !== false && areaDoPiso(ambiente) !== null)) &&
      !protegido(s.ambienteId);
    return semFita || semProtecao;
  });
  if (semConsumivel) {
    const itens = g?.protegerPiso === false ? 'a fita' : 'fita e proteção do piso';
    sugerir('consumiveis', `Confira ${itens}: falta na conta de algum cômodo.`);
  }

  const temAndaime = o.extras.some(
    (e) => e.catalogoId?.startsWith('andaime') && e.quantidade > 0,
  );
  const andaime = g?.andaime && g.andaime !== 'nao' ? g.andaime : null;
  const alturas = [
    ...o.ambientes.map((a) => (a.medidas.tipo === 'comodo' ? a.medidas.peDireitoM : 0)),
    ...(g?.externas.map((a) => a.alturaM ?? 0) ?? []),
    andaime?.alturaM ?? 0,
  ];
  const maisAlto = Math.max(0, ...alturas.filter(Number.isFinite));
  if (andaime && !temAndaime) {
    exigir('andaime', 'Você marcou andaime, mas falta o custo dele.', abrir('Ver', 'andaime'));
  } else if (maisAlto > 3 && !temAndaime) {
    sugerir('andaime', 'Há lugar com mais de 3 m de altura e nenhum andaime na conta.', {
      rotulo: 'Ver',
      tipo: 'abrir-pergunta',
      alvo: 'andaime',
    });
  }
  if (maisAlto > ALTURA_DE_BALANCIM_M) {
    sugerir('balancim', 'Acima de 6 m pode ser preciso balancim, e o app não calcula balancim.');
  }

  const obra = o.regiao?.coords;
  const km = base && obra ? estimarKmIdaVolta(base, obra) : null;
  // A estimativa é linha reta × 1,3, ida e volta.
  const longe = km !== null && km > LINHA_RETA_LONGE_KM * 1.3 * 2;
  const temDeslocamento = o.extras.some(
    (e) => (e.deslocamento || e.catalogoId === 'deslocamento') && e.quantidade > 0,
  );
  if (longe && !temDeslocamento) {
    sugerir('deslocamento', 'A obra é longe e o deslocamento não está na conta.');
  }

  if (o.equipe?.outros.some((p) => p.quantidade > 0 && p.diaria === null)) {
    exigir(
      'ajudante',
      'Falta a diária de quem trabalha com você.',
      abrir('Informar', 'perfil-ajudante'),
    );
  }

  const semPreco = r.pendencias.filter(
    (p) => p.motivo === 'preco' && o.insumos.some((i) => i.id === p.itemId),
  );
  const primeiro = semPreco[0];
  if (primeiro) {
    const texto = semPreco.length === 1
      ? 'Falta o preço de 1 material que você compra.'
      : `Faltam os preços de ${semPreco.length} materiais que você compra.`;
    exigir('precos', texto, {
      rotulo: 'Preencher',
      tipo: 'abrir-item',
      alvo: primeiro.itemId,
    });
  }

  const colorida = materiaisPorCor(r).find(
    (m) =>
      m.cor && !/^branc[oa]\b/i.test(m.cor) &&
      m.fornecedor === 'profissional' &&
      m.embalagens.some((e) => e.origem.tipo === 'referencia' || e.origem.tipo === 'ia'),
  );
  if (colorida) {
    sugerir(
      'tinta-colorida',
      `Confirme na loja o preço da tinta na cor ${colorida.cor ?? ''}: a cor pode mudar o valor.`,
      { rotulo: 'Ver preço', tipo: 'abrir-item', alvo: colorida.insumoId },
    );
  }

  const informados = o.equipe?.diasInformados ?? null;
  if (o.equipe && informados !== null) {
    const calculado = calcular({ ...o, equipe: { ...o.equipe, diasInformados: null } }).prazo?.dias;
    if (calculado !== undefined && informados < calculado) {
      sugerir(
        'prazo',
        `Pela conta, o serviço leva ${decimal(calculado)} dias, e não ${decimal(informados)}.`,
        { rotulo: `Usar ${decimal(calculado)} dias`, tipo: 'abrir-item', alvo: 'dias' },
      );
    }
  }
  if (r.prazo && r.prazo.pessoas > r.prazo.pessoasUteis) {
    sugerir('equipe', 'É gente demais para o espaço: todos recebem e o prazo não diminui.');
  }

  if (abaixoDoCusto(o, r)) {
    sugerir('valor', AVISO_DE_CUSTO, {
      rotulo: 'Rever o valor',
      tipo: 'abrir-item',
      alvo: 'valor',
    });
  }

  const descartados = g?.descartados ?? [];
  return alertas.filter((a) => a.nivel === 'indispensavel' || !descartados.includes(a.id));
}
