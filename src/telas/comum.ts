// Formatação, navegação e pequenos utilitários das telas.
import { useSyncExternalStore } from 'react';
import type { Origem, Provedor, Resultado, Superficie } from '../tipos';

export const NOME_PROVEDOR: Record<Provedor, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI (mesma chave de API do Codex)',
};

export const NOME_SUPERFICIE: Record<Superficie, string> = {
  paredes: 'paredes',
  teto: 'teto',
  area: 'área informada',
};

/** Preço da IA cuja página não foi confirmada: a tela precisa avisar. */
export function semFonte(origem: Origem | null): boolean {
  return origem?.tipo === 'ia' && !origem.url;
}

export function dinheiro(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Total ou parcial. Sem nada conhecido ainda, "Pendente" em vez de R$ 0,00. */
export function textoDoTotal(r: Pick<Resultado, 'total' | 'parcial'>): string {
  return r.total === null && r.parcial === 0 ? 'Pendente' : dinheiro(r.parcial);
}

export function numero(valor: number, casas = 2): string {
  return valor.toLocaleString('pt-BR', { maximumFractionDigits: casas });
}

/** Aceita "3,5", "3.5" e "1.234,56". Devolve `null` se vazio ou inválido. */
export function lerNumero(texto: string): number | null {
  let limpo = texto.replace(/\s/g, '');
  if (limpo.includes(',')) limpo = limpo.replace(/\./g, '').replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(limpo)) return null;
  const valor = Number(limpo);
  return Number.isFinite(valor) ? valor : null;
}

/** Data local em AAAA-MM-DD. */
export function hojeIso(agora = new Date()): string {
  const doisDigitos = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}`;
}

/** Data e hora locais, para ordenar os orçamentos salvos. */
export function agoraIso(agora = new Date()): string {
  return `${hojeIso(agora)}T${agora.toTimeString().slice(0, 8)}`;
}

export function dataBr(iso: string): string {
  return iso.slice(0, 10).split('-').reverse().join('/');
}

export function descreverOrigem(origem: Origem | null): string {
  if (!origem) return 'Sem preço';
  const quando = dataBr(origem.data);
  switch (origem.tipo) {
    case 'digitado':
      return `Digitado por você em ${quando}`;
    case 'referencia':
      return `Tabela de referência (estimativa): ${origem.fonte}, ${quando}`;
    case 'loja':
      return `Loja ${origem.nome}, ${quando}`;
    case 'ia':
      return origem.url
        ? `IA ${NOME_PROVEDOR[origem.provedor]}, ${quando}`
        : `IA ${NOME_PROVEDOR[origem.provedor]}, ${quando}: preço da IA sem fonte verificada`;
  }
}

/** Devolve o endereço se for http(s); senão `null`. */
export function linkSeguro(texto: string): string | null {
  try {
    const url = new URL(texto.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

export function dominio(url: string): string {
  return linkSeguro(url) ? new URL(url).hostname.replace(/^www\./, '') : '';
}

export function mensagemDeErro(erro: unknown, padrao: string): string {
  return erro instanceof Error && erro.message ? erro.message : padrao;
}

export function navegar(caminho: string): void {
  window.location.hash = caminho;
}

/** Troca o endereço sem remontar a tela. */
export function trocarEndereco(caminho: string): void {
  window.history.replaceState(null, '', `#${caminho}`);
}

function assinarRede(avisar: () => void): () => void {
  window.addEventListener('online', avisar);
  window.addEventListener('offline', avisar);
  return () => {
    window.removeEventListener('online', avisar);
    window.removeEventListener('offline', avisar);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    assinarRede,
    () => navigator.onLine,
    () => true,
  );
}

/** Rola até o começo de um bloco, sem abrir o teclado do celular. */
export function irAte(idElemento: string): void {
  const alvo = document.getElementById(idElemento);
  alvo?.scrollIntoView({ block: 'start' });
  alvo?.focus({ preventScroll: true });
}

/** Rola até o bloco e coloca o foco no primeiro campo vazio dele. */
export function irPara(idElemento: string): void {
  const alvo = document.getElementById(idElemento) ?? document.getElementById('sec-servicos');
  if (!alvo) return;
  for (let pai: HTMLElement | null = alvo; pai; pai = pai.parentElement) {
    if (pai instanceof HTMLDetailsElement) pai.open = true;
  }
  const campos = Array.from(
    alvo.querySelectorAll<HTMLInputElement>(
      'input:not([type=radio]):not([type=checkbox]), select, textarea',
    ),
  );
  const visiveis = campos.filter((c) => !c.closest('details:not([open])'));
  const campo = visiveis.find((c) => c.value === '') ?? visiveis[0] ?? alvo;
  alvo.scrollIntoView({ block: 'start' });
  campo.focus();
}
