// Envio pelo WhatsApp (R14, decisão 19). O link leva só texto: o PDF é anexado pela pessoa.
import type { Centavos, Orcamento } from '../../tipos';
import { dinheiro, numero } from '../comum';

/**
 * Número no formato do wa.me, ou `null` se o contato não for um telefone reconhecível.
 * 10 ou 11 dígitos ganham o 55; 12 ou 13 só valem se já começam por 55.
 */
export function telefoneWhatsapp(contato: string): string | null {
  const digitos = contato.replace(/\D/g, '');
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  return (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55') ? digitos : null;
}

/** Sem número reconhecível, o WhatsApp abre para a pessoa escolher a conversa. */
export function linkWhatsapp(contato: string, mensagem: string): string {
  return `https://wa.me/${telefoneWhatsapp(contato) ?? ''}?text=${encodeURIComponent(mensagem)}`;
}

/** Prestador, total e validade: o endereço da obra não vai. */
export function mensagemWhatsapp(o: Orcamento, total: Centavos): string {
  // Mesma validade que o PDF mostra.
  const dias = o.validadeDias > 0 ? o.validadeDias : 10;
  const nome = o.prestador.nome.trim();
  return [
    'Olá! Segue o orçamento de pintura.',
    ...(nome ? [nome] : []),
    `Total: ${dinheiro(total)}`,
    `Validade: ${numero(dias)} dias a contar do recebimento.`,
  ].join('\n');
}
