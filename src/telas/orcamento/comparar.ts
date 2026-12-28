// O que "Aplicar sugestão" muda de fato, comparando o orçamento antes e depois.
import type { Sugestao } from '../../ia';
import type { Orcamento, Preco } from '../../tipos';
import { NOME_SUPERFICIE, dinheiro, numero } from '../comum';

export interface Mudanca {
  chave: string;
  texto: string;
  preco: Preco | null; // preço que passa a valer, para mostrar a fonte
}

const informadoPeloUsuario = (p: Preco) =>
  p.centavos !== null && (p.origem?.tipo === 'digitado' || p.origem?.tipo === 'loja');

const url = (p: Preco) => (p.origem && p.origem.tipo !== 'digitado' ? p.origem.url : null);

const mudou = (antes: Preco, depois: Preco) =>
  antes.centavos !== depois.centavos ||
  antes.origem?.tipo !== depois.origem?.tipo ||
  url(antes) !== url(depois);

const valor = (p: Preco) => (p.centavos === null ? 'sem preço' : dinheiro(p.centavos));

const mesmaDescricao = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR');

export function compararSugestao(
  antes: Orcamento,
  depois: Orcamento,
  s: Sugestao,
): { mudancas: Mudanca[]; mantidos: string[] } {
  const mudancas: Mudanca[] = [];
  const somar = (chave: string, texto: string, preco: Preco | null = null) =>
    mudancas.push({ chave, texto, preco });

  for (const servico of depois.servicos) {
    if (antes.servicos.some((x) => x.id === servico.id)) continue;
    const ambiente = depois.ambientes.find((a) => a.id === servico.ambienteId)?.nome ?? '';
    somar(
      servico.id,
      `Serviço novo: ${servico.nome}, ${ambiente} (${NOME_SUPERFICIE[servico.superficie]}), ${numero(servico.demaos)} demãos`,
    );
  }

  for (const insumo of depois.insumos) {
    const anterior = antes.insumos.find((x) => x.id === insumo.id);
    // Havendo preço de outra origem, o de referência não entra no cálculo.
    const temOutro = insumo.embalagens.some(
      (e) => e.preco.centavos !== null && e.preco.origem?.tipo !== 'referencia',
    );
    for (const embalagem of insumo.embalagens) {
      const velha = anterior?.embalagens.find((e) => e.id === embalagem.id);
      if (velha && !mudou(velha.preco, embalagem.preco)) continue;
      if (!anterior && temOutro && embalagem.preco.origem?.tipo === 'referencia') continue;
      somar(
        embalagem.id,
        `${insumo.nome}, ${numero(embalagem.tamanho)} ${insumo.unidade}: ${valor(embalagem.preco)}`,
        embalagem.preco,
      );
    }
  }

  for (const funcao of depois.funcoes) {
    const anterior = antes.funcoes.find((x) => x.id === funcao.id);
    if (anterior && !mudou(anterior.precoHora, funcao.precoHora)) continue;
    somar(funcao.id, `${funcao.nome}, por hora: ${valor(funcao.precoHora)}`, funcao.precoHora);
  }

  for (const extra of depois.extras) {
    const anterior = antes.extras.find((x) => x.id === extra.id);
    if (anterior && !mudou(anterior.preco, extra.preco)) continue;
    somar(
      extra.id,
      `${anterior ? 'Extra' : 'Extra novo'}: ${extra.descricao}, ${numero(extra.quantidade)} × ${valor(extra.preco)}`,
      extra.preco,
    );
  }

  const mantidos = new Set<string>();
  for (const item of s.servicos) {
    const atual = antes.servicos.find(
      (x) =>
        x.catalogoId === item.catalogoId &&
        x.ambienteId === item.ambienteId &&
        x.superficie === item.superficie,
    );
    if (atual && atual.demaos !== item.demaos) mantidos.add(`demãos de ${atual.nome}`);
  }
  for (const item of s.embalagens) {
    const insumo = antes.insumos.find((x) => x.id === item.insumoId);
    if (item.precoReais !== null && insumo?.embalagens.some((e) => informadoPeloUsuario(e.preco))) {
      mantidos.add(insumo.nome);
    }
  }
  for (const item of s.funcoes) {
    const funcao = antes.funcoes.find((x) => x.id === item.funcaoId);
    if (item.precoHoraReais !== null && funcao && informadoPeloUsuario(funcao.precoHora)) {
      mantidos.add(`valor por hora de ${funcao.nome}`);
    }
  }
  for (const item of s.extras) {
    const extra = antes.extras.find((x) => mesmaDescricao(x.descricao, item.descricao));
    if (item.precoReais !== null && extra && informadoPeloUsuario(extra.preco)) {
      mantidos.add(extra.descricao);
    }
  }

  return { mudancas, mantidos: [...mantidos] };
}
