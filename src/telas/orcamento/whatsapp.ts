// Envio pelo WhatsApp (R14, decisão 19). O link leva só texto: o PDF é anexado pela pessoa.
import type { Centavos, Orcamento } from '../../tipos';
import { dinheiro, numero } from '../comum';

// Um trecho contíguo: dígitos com a pontuação de telefone. Letra, vírgula e barra o encerram.
const TRECHO = /[+(\d][+()\d\s.-]*/g;
// Com DDD (sem zero) e, quando são 11 dígitos, o 9 depois dele.
const COM_DDD =
  /^(?:\(?\+\s*55\)?|55)?[\s.-]*(?:\(\s*([1-9]{2})\s*\)|([1-9]{2}))[\s.-]*(9[\s.-]*\d{4}|[2-9]\d{3})[\s.-]*(\d{4})$/;
// Sem DDD ou com "+" de outro país: é telefone, mas não dá para usar.
const OUTRO_TELEFONE = /^\(?\+|^(?:9[\s.]?\d{4}|[2-9]\d{3})[\s.-]?\d{4}$/;

/**
 * Número no formato do wa.me, ou `null` na dúvida: só quando o contato traz um único
 * telefone e ele é brasileiro com DDD. Dígitos de trechos diferentes nunca são somados.
 */
export function telefoneWhatsapp(contato: string): string | null {
  // Contato colado do celular traz hífen especial e marcas invisíveis.
  const limpo = contato.replace(/\p{Cf}/gu, '').replace(/\p{Pd}/gu, '-');
  const telefones = (limpo.match(TRECHO) ?? [])
    .map((trecho) => trecho.replace(/\D+$/, ''))
    .filter((trecho) => COM_DDD.test(trecho) || OUTRO_TELEFONE.test(trecho));
  const [unico, ...outros] = telefones;
  const achado = unico && outros.length === 0 ? COM_DDD.exec(unico) : null;
  return achado ? `55${achado.slice(1).join('').replace(/\D/g, '')}` : null;
}

/** 5511987654321 vira +55 (11) 98765-4321, para a pessoa conferir. */
export function telefoneLegivel(numero: string): string {
  return numero.replace(/^55(\d{2})(\d{4,5})(\d{4})$/, '+55 ($1) $2-$3');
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
