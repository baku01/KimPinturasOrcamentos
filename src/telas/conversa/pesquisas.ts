// Mantém a cotação enquanto a aba existir. A chave nunca entra no estado da tarefa.
import { useSyncExternalStore } from 'react';
import { cotarMateriais, type Cotacao, type EtapaCotacao } from '../../ia/cotacao';
import type { Orcamento, Provedor } from '../../tipos';
import { notificarPesquisa } from '../AvisoPesquisa';
import { anunciar, hojeIso, marcarPesquisaAtiva, mensagemDeErro } from '../comum';
import { ordemDasOpcoes, premissasDaCotacao } from './turno';

interface Pesquisa {
  id: string;
  cidade: string;
  inicio: number;
  premissas: string;
  controle: AbortController | null;
  etapa: EtapaCotacao;
  detalhe: string;
  pensamento: string;
  resultado?: Cotacao;
  erro?: string;
}

let tarefas = new Map<string, Pesquisa>();
const ouvintes = new Set<() => void>();
const observar = (avisar: () => void) => {
  ouvintes.add(avisar);
  return () => { ouvintes.delete(avisar); };
};

export function usePesquisas() {
  return useSyncExternalStore(observar, () => tarefas, () => tarefas);
}

export function usePesquisa(id: string) {
  const ler = () => tarefas.get(id);
  return useSyncExternalStore(observar, ler, ler);
}

function publicar(id: string, valor?: Pesquisa) {
  tarefas = new Map(tarefas);
  if (valor) tarefas.set(id, valor);
  else tarefas.delete(id);
  marcarPesquisaAtiva([...tarefas.values()].some(p => p.controle));
  ouvintes.forEach(fn => fn());
}

export function dispensarPesquisa(id: string) {
  if (tarefas.has(id) && !tarefas.get(id)?.controle) publicar(id);
}

export async function pesquisar(o: Orcamento, acesso: { provedor: Provedor; modelo: string }, chave: string) {
  const id = o.id;
  const cidade = o.regiao?.cidade.trim();
  if (!cidade || tarefas.get(id)?.controle) return;
  const controle = new AbortController();
  let estado: Pesquisa = {
    id, cidade, controle, inicio: Date.now(), premissas: premissasDaCotacao(o),
    etapa: 'lojas', detalhe: 'Localizando a obra…', pensamento: '',
  };
  const atualizar = (parte: Partial<Pesquisa>) => {
    estado = { ...estado, ...parte };
    publicar(id, estado);
  };
  publicar(id, estado);
  try {
    const resultado = await cotarMateriais({
      ...acesso, o, chave, hoje: hojeIso(), sinal: controle.signal,
      aoAndar: etapa => atualizar({ etapa }),
      aoPensar: pensamento => atualizar({ pensamento }),
      aoEtapa: detalhe => atualizar({ detalhe }),
    });
    controle.signal.throwIfAborted();
    const materiais = resultado.materiais.map(m => ({ ...m, opcoes: ordemDasOpcoes(m.opcoes) }));
    atualizar({ controle: null, resultado: { ...resultado, materiais } });
    anunciar('Cotação pronta. Confira antes de usar os preços.');
    void notificarPesquisa('Cotação pronta. Confira os preços.');
  } catch (erro) {
    atualizar({ controle: null, erro: controle.signal.aborted
      ? 'Cotação parada. Nada mudou.'
      : mensagemDeErro(erro, 'Não foi possível cotar os materiais.') });
    if (!controle.signal.aborted) void notificarPesquisa('Não foi possível concluir a cotação.');
  }
}
