// Mantém a cotação enquanto a aba existir, mesmo trocando de tela. A chave nunca entra no
// estado da tarefa nem no que se guarda na aba.
import { useSyncExternalStore } from 'react';
import { guardarPesquisaDaAba, lerPesquisasDaAba } from '../../armazenamento';
import { cotarMateriais, type Cotacao, type EtapaCotacao } from '../../ia/cotacao';
import type { Orcamento, Provedor } from '../../tipos';
import { notificarFim } from '../AvisoPesquisa';
import { anunciar, hojeIso, marcarPesquisaAtiva, mensagemDeErro } from '../comum';
import { enderecoDaConversa } from '../rotas';
import { ordemDasOpcoes, premissasDaCotacao } from './turno';

export interface Pesquisa {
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

// --- O que sobrevive a recarregar a página ----------------------------------------------------

// Muda quando o formato de `Cotacao` mudar: o que outra versão do app guardou é descartado.
const FORMATO = 1;
const INTERROMPIDA =
  'A página foi fechada ou recarregada durante a cotação, e a resposta se perdeu. Toque em Cotar materiais para tentar de novo.';

/** Só o necessário para reabrir: em andamento, vai sem resultado. */
function guardarNaAba({ id, cidade, inicio, premissas, resultado }: Pesquisa) {
  guardarPesquisaDaAba(
    id,
    JSON.stringify({ formato: FORMATO, cidade, inicio, premissas, resultado }),
  );
}

const ehTexto = (valor: unknown): valor is string => typeof valor === 'string';

function pareceCotacao(valor: unknown): valor is Cotacao {
  const c = valor as Partial<Cotacao> | null;
  return typeof c === 'object' && c !== null && Array.isArray(c.materiais) &&
    c.materiais.every((m) => ehTexto(m?.insumoId) && Array.isArray(m.opcoes)) &&
    Array.isArray(c.semPreco) && Array.isArray(c.avisos);
}

export function lerGuardada(id: string, texto: string): Pesquisa | null {
  let guardada: Record<string, unknown> | null;
  try {
    guardada = JSON.parse(texto) as Record<string, unknown> | null;
  } catch {
    return null;
  }
  if (guardada?.formato !== FORMATO) return null;
  const { cidade, premissas, inicio, resultado } = guardada;
  if (!ehTexto(cidade) || !ehTexto(premissas) || typeof inicio !== 'number') return null;
  const base: Pesquisa = {
    id, cidade, premissas, inicio, controle: null, etapa: 'precos', detalhe: '', pensamento: '',
  };
  if (resultado === undefined) return { ...base, erro: INTERROMPIDA };
  return pareceCotacao(resultado) ? { ...base, resultado } : null;
}

function recuperar(): Map<string, Pesquisa> {
  const achadas = new Map<string, Pesquisa>();
  for (const { id, texto } of lerPesquisasDaAba()) {
    const pesquisa = lerGuardada(id, texto);
    if (pesquisa) achadas.set(id, pesquisa);
    // O aviso de interrupção aparece uma vez só; o que não se entende sai.
    if (!pesquisa?.resultado) guardarPesquisaDaAba(id, null);
  }
  return achadas;
}

// --- As tarefas ---------------------------------------------------------------------------------

let tarefas = recuperar();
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

/** O resultado foi usado ou descartado, ou o erro já foi visto. */
export function dispensarPesquisa(id: string) {
  const tarefa = tarefas.get(id);
  if (!tarefa || tarefa.controle) return;
  guardarPesquisaDaAba(id, null);
  publicar(id);
}

/** O orçamento deixou de existir: para o pedido, que senão seguiria gastando, e o esquece. */
export function encerrarPesquisa(id: string) {
  const tarefa = tarefas.get(id);
  if (!tarefa) return;
  guardarPesquisaDaAba(id, null);
  publicar(id);
  tarefa.controle?.abort();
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
  // Encerrada ou trocada por outra, esta tarefa não escreve mais nada.
  const vale = () => tarefas.get(id)?.controle === controle;
  const atualizar = (parte: Partial<Pesquisa>) => {
    if (!vale()) return;
    estado = { ...estado, ...parte };
    publicar(id, estado);
  };
  const avisar = (mensagem: string) => {
    const { origin, pathname, search } = location;
    void notificarFim(mensagem, `${origin}${pathname}${search}#${enderecoDaConversa(id)}`);
  };
  publicar(id, estado);
  guardarNaAba(estado);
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
    guardarNaAba(estado);
    anunciar('Cotação pronta. Confira antes de usar os preços.');
    avisar('Cotação pronta. Confira os preços.');
  } catch (erro) {
    if (!vale()) return;
    guardarPesquisaDaAba(id, null);
    atualizar({ controle: null, erro: controle.signal.aborted
      ? 'Cotação parada. Nada mudou.'
      : mensagemDeErro(erro, 'Não foi possível cotar os materiais.') });
    if (!controle.signal.aborted) avisar('Não foi possível concluir a cotação.');
  }
}
