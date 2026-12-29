import type { Orcamento, PerfilProfissional } from '../tipos';
import { POR_PORTE } from './medidas';
import { PESQUISA_FEITA, PULADA, novasRespostas, perguntas, type Pergunta } from './perguntas';
import type { Comodo, RespostasGuia } from './tipos';

const ordem: Record<Pergunta['grupo'], number> = {
  obra: 0,
  tamanho: 1,
  estado: 2,
  execucao: 3,
  voce: 4,
  final: 5,
};

function abertas(r: RespostasGuia, perfil: PerfilProfissional | null, temRegiao: boolean): Pergunta[] {
  // A cidade já entra na fila para que “fechar com o que já tem” pule as duas de uma vez.
  const guia: RespostasGuia = { ...r, materiais: r.materiais ?? 'profissional' };
  return perguntas(guia, { perfil, temRegiao }).filter((p) => {
    if (p.opcional || p.id === 'conserto-umidade') return false;
    if (p.id === 'elementos') return r.elementos.length === 0;
    if (p.id === 'comodos') return r.comodos.length === 0;
    if (p.id === 'regiao' && temRegiao) return false;
    return !r.respondidas.includes(p.id) && !r.respondidas.includes(PULADA + p.id);
  });
}

export function filaDaEntrevista(o: Orcamento, perfil: PerfilProfissional | null): Pergunta[] {
  if (!o.guia && o.servicos.length > 0) return [];
  const completo = perfil && (perfil.diaria !== null || perfil.rendaMensal !== null);
  return abertas(o.guia ?? novasRespostas(), completo ? perfil : null, !!o.regiao?.cidade.trim())
    .sort((a, b) => ordem[a.grupo] - ordem[b.grupo]);
}

/** Só a entrevista pula. A mesma pergunta continua aberta nos botões. */
export function pular(r: RespostasGuia, ids: readonly string[]): RespostasGuia {
  const puladas = abertas(r, null, false)
    .filter((p) => ids.includes(p.id) && p.id !== 'elementos' && p.id !== 'comodos')
    .map((p) => p.id);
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

export const pesquisaFeita = (o: Orcamento): boolean =>
  o.guia?.respondidas.includes(PESQUISA_FEITA) ?? false;

export function marcarPesquisa(o: Orcamento): Orcamento {
  // Até um guia vazio mudaria a separação das tintas por cor.
  const g = o.guia;
  if (!g || pesquisaFeita(o)) return o;
  return { ...o, guia: { ...g, respondidas: [...g.respondidas, PESQUISA_FEITA] } };
}
