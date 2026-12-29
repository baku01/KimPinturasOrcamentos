// Qual orçamento a conversa está montando. Só o id; os dados ficam no rascunho e nos salvos.
const CHAVE = 'orc:v1:conversa';

export function lerConversa(): string | null {
  try {
    return localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
}

export function guardarConversa(id: string | null): void {
  try {
    if (id === null) localStorage.removeItem(CHAVE);
    else localStorage.setItem(CHAVE, id);
  } catch {
    // Sem armazenamento a conversa só não reabre; o rascunho já avisa.
  }
}
