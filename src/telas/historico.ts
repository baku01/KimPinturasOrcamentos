import { lerConfig, listar, listarRascunhos } from '../armazenamento';
import { novoOrcamento } from '../padroes';
import type { Orcamento } from '../tipos';
import { dataDe } from './comum';
import { rascunhoTemConteudo } from './orcamento/regras';
import { enderecoDaConversa, enderecoDeEdicao } from './rotas';

export function emAberto(
  salvos: readonly Orcamento[],
  rascunhos: readonly Orcamento[],
  branco: Orcamento,
) {
  const ids = new Set(salvos.map((o) => o.id));
  return rascunhos
    .map((o) => ({ o, salvo: ids.has(o.id) }))
    .filter(({ o, salvo }) => salvo || rascunhoTemConteudo(o, branco));
}

export function nomeDoOrcamento(o: Orcamento, primeiraMensagem?: string): string {
  if (o.tituloChat?.trim()) return o.tituloChat.trim();
  const cliente = o.cliente.nome.trim();
  if (cliente) return cliente;
  const mensagem = (o.conversa?.find(m => m.de === 'pessoa')?.texto ?? primeiraMensagem)
    ?.trim().replace(/\s+/g, ' ');
  if (mensagem) {
    const caracteres = Array.from(mensagem);
    return caracteres.length > 40 ? `${caracteres.slice(0, 39).join('').trimEnd()}…` : mensagem;
  }
  const cidade = o.regiao?.cidade.trim();
  const uf = o.regiao?.uf.trim();
  return `Orçamento de ${dataDe(o.criadoEm)}${cidade ? `, ${cidade}${uf ? ` - ${uf}` : ''}` : ''}`;
}

export const enderecoDoOrcamento = (o: Orcamento): string =>
  o.guia || o.conversa ? enderecoDaConversa(o.id) : enderecoDeEdicao(o.id);

export const rascunhosEmAberto = (salvos: Orcamento[]) =>
  emAberto(salvos, listarRascunhos(), novoOrcamento('', lerConfig().prestador));

export function contarOrcamentosGuardados(): number {
  const salvos = listar();
  return salvos.length + rascunhosEmAberto(salvos).filter(({ salvo }) => !salvo).length;
}

export function montarHistorico(
  salvos: readonly Orcamento[],
  rascunhos: readonly Orcamento[],
  branco: Orcamento,
) {
  const porId = new Map(salvos.map((o) => [o.id, o]));
  for (const { o } of emAberto(salvos, rascunhos, branco)) porId.set(o.id, o);
  const ordenados = [...porId.values()].sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));

  return {
    temMais: ordenados.length > 20,
    itens: ordenados.slice(0, 20).map((o) => ({
      id: o.id,
      nome: nomeDoOrcamento(o),
      href: `#${enderecoDoOrcamento(o)}`,
    })),
  };
}
