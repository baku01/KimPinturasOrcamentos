import { lerRascunho, obter } from '../../armazenamento';
import { trocarEndereco } from '../comum';
import { enderecoDaConversa } from '../rotas';

// Qual orçamento a conversa está montando. Só o id; os dados ficam no rascunho e nos salvos.
const CHAVE = 'orc:v1:conversa';

function guardarNaAba(id: string | null): void {
  try {
    // Vazio significa que a aba escolheu uma conversa nova; ausência consulta a reserva.
    sessionStorage.setItem(CHAVE, id ?? '');
  } catch {
    // O armazenamento da sessão pode estar indisponível.
  }
}

export function lerConversa(): string | null {
  try {
    const id = sessionStorage.getItem(CHAVE);
    if (id !== null) return id || null;
  } catch {
    // Ainda tenta a reserva local.
  }
  let id: string | null = null;
  try {
    id = localStorage.getItem(CHAVE);
  } catch {
    // Sem reserva local, a aba começa vazia.
  }
  guardarNaAba(id);
  return id;
}

export function guardarConversa(id: string | null): void {
  guardarNaAba(id);
  try {
    if (id === null) localStorage.removeItem(CHAVE);
    else localStorage.setItem(CHAVE, id);
  } catch {
    // Sem a reserva local, a conversa ainda reabre na mesma aba se a sessão estiver disponível.
  }
}

/** Um endereço explícito resolve só aquele orçamento, mesmo se ele tiver sido excluído. */
export function obterConversa(nova: boolean, id: string | null) {
  const alvo = id ?? (nova ? null : lerConversa());
  return alvo === null ? null : lerRascunho(alvo) ?? obter(alvo);
}

/** Adota o id sem criar outra entrada ou remontar a tela. */
export function adotarEnderecoDaConversa(origem: string, id: string): void {
  const caminho = enderecoDaConversa(id);
  // Se uma navegação já começou, deixa o hashchange conduzi-la.
  if (window.location.hash === origem && origem !== `#${caminho}`) trocarEndereco(caminho);
}
