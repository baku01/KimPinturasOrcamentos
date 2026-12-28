// Regras das telas sem React: o que entra, o que sai e o que precisa de confirmação.
import {
  CATALOGO,
  aplicarRegiao,
  adicionarServico,
  removerServico,
  superficiesDoServico,
} from '../../padroes';
import type {
  Ambiente,
  Insumo,
  Medidas,
  Orcamento,
  Preco,
  Resultado,
  Superficie,
} from '../../tipos';
import { NOME_SUPERFICIE, numero } from '../comum';

export const TODOS = 'todos';
export type Onde = 'paredes' | 'teto';

// --- Ambientes ----------------------------------------------------------------------------

export function nomeNovoAmbiente(ambientes: Ambiente[]): string {
  const usados = new Set(ambientes.map((a) => a.nome.trim().toLowerCase()));
  let n = ambientes.length + 1;
  while (usados.has(`ambiente ${n}`)) n += 1;
  return `Ambiente ${n}`;
}

export function temMedidas({ medidas }: Ambiente): boolean {
  const valores =
    medidas.tipo === 'area'
      ? [medidas.areaM2]
      : [medidas.comprimentoM, medidas.larguraM, medidas.peDireitoM];
  return valores.some((v) => v > 0);
}

function semServicosDo(o: Orcamento, ambienteId: string): Orcamento {
  return o.servicos
    .filter((s) => s.ambienteId === ambienteId)
    .reduce((parcial, s) => removerServico(parcial, s.id), o);
}

export function removerAmbiente(o: Orcamento, ambienteId: string): Orcamento {
  const limpo = semServicosDo(o, ambienteId);
  return { ...limpo, ambientes: limpo.ambientes.filter((a) => a.id !== ambienteId) };
}

/** Os serviços do ambiente saem: superfície nunca é movida nem fundida. */
export function trocarMedida(o: Orcamento, ambienteId: string, tipo: Medidas['tipo']): Orcamento {
  const limpo = semServicosDo(o, ambienteId);
  const medidas: Medidas =
    tipo === 'area'
      ? { tipo, areaM2: 0 }
      : { tipo, comprimentoM: 0, larguraM: 0, peDireitoM: 0 };
  return {
    ...limpo,
    ambientes: limpo.ambientes.map((a) => (a.id === ambienteId ? { ...a, medidas } : a)),
  };
}

const informado = (p: Preco) =>
  p.centavos !== null && (p.origem?.tipo === 'digitado' || p.origem?.tipo === 'loja');

/** Preços informados pelo usuário que existem em `antes` e somem em `depois`. */
export function precosPerdidos(antes: Orcamento, depois: Orcamento): string[] {
  const perdas: string[] = [];
  for (const insumo of antes.insumos) {
    if (depois.insumos.some((i) => i.id === insumo.id)) continue;
    for (const e of insumo.embalagens) {
      if (informado(e.preco)) {
        perdas.push(`preço de ${insumo.nome} (${numero(e.tamanho)} ${insumo.unidade})`);
      }
    }
  }
  for (const funcao of antes.funcoes) {
    if (!depois.funcoes.some((f) => f.id === funcao.id) && informado(funcao.precoHora)) {
      perdas.push(`valor por hora de ${funcao.nome}`);
    }
  }
  for (const servico of antes.servicos) {
    if (depois.servicos.some((s) => s.id === servico.id)) continue;
    if (servico.maoDeObra.modo === 'm2' && informado(servico.maoDeObra.preco)) {
      perdas.push(`preço por m² de ${servico.nome}`);
    }
  }
  return perdas;
}

// --- Serviços -----------------------------------------------------------------------------

/** Superfícies do cômodo em que o serviço cabe. Serviço externo só cabe nas paredes. */
function superficiesNoComodo(catalogoId: string): Superficie[] {
  const { superficies, ambiente } = superficiesDoServico(catalogoId);
  return ambiente === 'externo' ? ['paredes'] : superficies.filter((s) => s !== 'area');
}

/** Só há o que escolher quando algum serviço cabe tanto na parede quanto no teto. */
export function precisaEscolherSuperficie(catalogoIds: string[]): boolean {
  return catalogoIds.some((id) => superficiesNoComodo(id).length > 1);
}

export interface ItemPlanejado {
  catalogoId: string;
  ambienteId: string;
  superficie: Superficie;
}

export interface Plano {
  itens: ItemPlanejado[];
  adicionados: string[]; // um texto por item
  confirmar: string[]; // dúvidas que o usuário precisa aceitar antes
  ignorados: string[]; // o que ficou de fora e por quê
}

const catalogo = (id: string) => CATALOGO.find((c) => c.id === id);

export function planejarServicos(
  o: Orcamento,
  alvo: string, // id do ambiente ou TODOS
  catalogoIds: string[],
  onde: Onde,
): Plano {
  const plano: Plano = { itens: [], adicionados: [], confirmar: [], ignorados: [] };
  const escolheSuperficie = precisaEscolherSuperficie(catalogoIds);

  for (const ambiente of o.ambientes.filter((a) => alvo === TODOS || a.id === alvo)) {
    for (const catalogoId of catalogoIds) {
      const servico = catalogo(catalogoId);
      if (!servico) continue;
      const { superficies, ambiente: uso } = superficiesDoServico(catalogoId);
      const em = `${servico.nome} em ${ambiente.nome || 'ambiente sem nome'}`;
      const ignorar = (motivo: string) => plano.ignorados.push(`${em}: ${motivo}`);
      let superficie: Superficie = 'area';
      let duvida = '';

      if (ambiente.medidas.tipo === 'comodo') {
        const possiveis = superficiesNoComodo(catalogoId);
        const primeira = possiveis[0];
        if (!primeira) {
          ignorar('precisa de um ambiente medido por área');
          continue;
        }
        if (escolheSuperficie && !possiveis.includes(onde)) {
          ignorar(onde === 'teto' ? 'é de parede, não vai no teto' : 'é de teto, não vai na parede');
          continue;
        }
        superficie = escolheSuperficie ? onde : primeira;
        if (uso === 'externo') duvida = 'é serviço de área externa e o ambiente é um cômodo';
      } else {
        if (!superficies.includes('area')) {
          ignorar('é de teto e só entra em cômodo');
          continue;
        }
        if (uso === 'interno') {
          duvida = 'é serviço de área interna e o ambiente é medido por área';
        }
      }

      const noMesmoLugar = [...o.servicos, ...plano.itens].filter(
        (s) => s.ambienteId === ambiente.id && s.superficie === superficie,
      );
      if (noMesmoLugar.some((s) => s.catalogoId === catalogoId)) {
        ignorar('já está no orçamento');
        continue;
      }
      // "Todos os ambientes" só aplica onde o serviço combina.
      if (duvida && alvo === TODOS) {
        ignorar(`${duvida}. Para incluir, escolha só esse ambiente`);
        continue;
      }

      const rotulo = `${em} (${NOME_SUPERFICIE[superficie]})`;
      if (duvida) plano.confirmar.push(`${rotulo}: ${duvida}`);
      if (servico.categoria === 'acabamento') {
        const outros = noMesmoLugar
          .map((s) => catalogo(s.catalogoId ?? ''))
          .filter((c) => c?.categoria === 'acabamento')
          .map((c) => c?.nome ?? '');
        if (outros.length > 0) {
          plano.confirmar.push(
            `${rotulo}: já há outro acabamento nessa superfície (${outros.join(', ')}), e os dois serão cobrados`,
          );
        }
      }
      plano.itens.push({ catalogoId, ambienteId: ambiente.id, superficie });
      plano.adicionados.push(rotulo);
    }
  }
  return plano;
}

export function aplicarPlano(o: Orcamento, itens: ItemPlanejado[]): Orcamento {
  return itens.reduce(
    (parcial, i) => adicionarServico(parcial, i.catalogoId, i.ambienteId, i.superficie),
    o,
  );
}

export function mensagemDoPlano({ adicionados, ignorados }: Plano): string {
  const entrou =
    adicionados.length > 0 ? `Adicionado: ${adicionados.join('; ')}.` : 'Nada foi adicionado.';
  return ignorados.length > 0 ? `${entrou} Ignorado: ${ignorados.join('; ')}.` : entrou;
}

// --- Materiais ----------------------------------------------------------------------------

/** Preço de referência por L, kg ou unidade; `null` sem região ou sem preço publicado. */
export function referenciaPorUnidade(o: Orcamento, insumoId: string): number | null {
  if (!o.regiao) return null;
  const vazio: Orcamento = {
    ...o,
    insumos: o.insumos.map((i) => ({
      ...i,
      embalagens: [{ id: 'referencia', tamanho: 1, preco: { centavos: null, origem: null } }],
    })),
  };
  const insumo = aplicarRegiao(vazio, o.regiao).insumos.find((i) => i.id === insumoId);
  return insumo?.embalagens[0]?.preco.centavos ?? null;
}

/** Preço por unidade muito acima da referência: provavelmente é o preço da lata. */
export function pareceLataNoCampoPorUnidade(preco: Preco, referencia: number | null): boolean {
  return informado(preco) && referencia !== null && (preco.centavos ?? 0) > 4 * referencia;
}

/** Um tamanho por vez: informar de novo o mesmo tamanho troca o preço. */
export function definirEmbalagem(insumo: Insumo, tamanho: number, preco: Preco): Insumo {
  const existe = insumo.embalagens.some((e) => e.tamanho === tamanho);
  return {
    ...insumo,
    embalagens: existe
      ? insumo.embalagens.map((e) => (e.tamanho === tamanho ? { ...e, preco } : e))
      : [...insumo.embalagens, { id: crypto.randomUUID(), tamanho, preco }],
  };
}

// --- Resumo e rascunho --------------------------------------------------------------------

/** Grupos cujo subtotal não pode ser mostrado como valor fechado. */
export function gruposPendentes(
  o: Orcamento,
  r: Resultado,
): { materiais: boolean; maoDeObra: boolean; extras: boolean } {
  const comDado = new Set(r.pendencias.filter((p) => p.motivo === 'dado').map((p) => p.itemId));
  const algum = (itens: { id: string }[]) => itens.some((i) => comDado.has(i.id));
  const semValor = (linhas: { subtotal: number | null }[]) =>
    linhas.some((l) => l.subtotal === null);
  const servico = algum(o.servicos);
  return {
    materiais: servico || algum(o.insumos) || semValor(r.materiais),
    maoDeObra: servico || algum(o.funcoes) || semValor(r.maoDeObra),
    extras: algum(o.extras) || semValor(r.extras),
  };
}

/** Texto com as chaves em ordem, para comparar orçamentos de origens diferentes. */
const emOrdem = (valor: unknown) =>
  JSON.stringify(valor, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

/** Qualquer campo preenchido ou mudado em relação a um orçamento em branco. */
export function rascunhoTemConteudo(o: Orcamento, branco: Orcamento): boolean {
  const conteudo = (x: Orcamento) => emOrdem({ ...x, id: '', criadoEm: '', atualizadoEm: '' });
  return conteudo(o) !== conteudo(branco);
}
