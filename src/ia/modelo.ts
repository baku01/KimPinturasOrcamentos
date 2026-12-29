// Um modelo por provedor, sempre o mesmo. Fica à parte, sem import de execução, para o
// armazenamento usar os ids sem puxar o resto da IA.
import type { Provedor } from '../tipos';

export const MODELO: Record<Provedor, { id: string; nome: string }> = {
  anthropic: { id: 'claude-sonnet-5-6', nome: 'Sonnet 5.6' },
  openai: { id: 'gpt-6.3-astra', nome: 'GPT-6.3-Astra' },
};
