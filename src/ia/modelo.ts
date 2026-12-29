// Modelos de pesquisa por provedor. Fica à parte, sem import de execução, para o
// armazenamento usar os ids sem puxar o resto da IA.
import type { Provedor } from '../tipos';

export const CONVERSA_OPENAI = { id: 'gpt-5.4-mini', nome: 'GPT-5.4 mini' };

export const MODELO: Record<Provedor, { id: string; nome: string }> = {
  anthropic: { id: 'claude-sonnet-5-6', nome: 'Sonnet 5.6' },
  openai: { id: 'gpt-6.2-sol', nome: 'GPT-6.2 Sol' },
};
