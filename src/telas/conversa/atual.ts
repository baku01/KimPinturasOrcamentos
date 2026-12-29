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
