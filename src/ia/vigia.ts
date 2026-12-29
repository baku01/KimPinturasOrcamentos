// Nenhum pedido à IA fica pendurado: além do cancelamento da pessoa, ele acaba se demorar
// demais, se o provedor parar de mandar dados ou se a internet cair e não voltar.
import { ErroIA } from './esquema';

// A pesquisa com busca pode demorar, e resposta abandonada é paga e perdida.
export const LIMITE_TOTAL_MS = 20 * 60 * 1000;
// Os provedores mandam eventos enquanto trabalham. O Firefox também desiste em 5 min.
export const LIMITE_PARADO_MS = 5 * 60 * 1000;
// Trocar de Wi-Fi para dados móveis derruba a rede por instantes.
export const LIMITE_SEM_REDE_MS = 15 * 1000;

// Celular com a tela apagada: os relógios param e vencem todos na volta. O que chegou nesse
// tempo ainda está por ler, então o pedido ganha uma folga antes de ser dado por perdido.
const ATRASO_DE_SUSPENSAO_MS = 5 * 1000;
const FOLGA_MS = 30 * 1000;

/** Chama `aoVencer` depois do prazo. Devolve a função que cancela. */
function alarme(prazo: number, aoVencer: () => void): () => void {
  const previsto = Date.now() + prazo;
  let relogio = setTimeout(() => {
    if (Date.now() - previsto > ATRASO_DE_SUSPENSAO_MS) relogio = setTimeout(aoVencer, FOLGA_MS);
    else aoVencer();
  }, prazo);
  return () => clearTimeout(relogio);
}

export interface Vigia {
  /** Vai no `fetch`: abortá-lo fecha a conexão, que é como se interrompe a geração. */
  sinal: AbortSignal;
  /** Chegou qualquer dado do provedor. */
  recebeu: () => void;
  /** Por que o pedido foi interrompido, ou null se não foi. */
  motivo: () => ErroIA | null;
  /** Solta relógios e ouvintes. Obrigatório no fim, com ou sem erro. */
  encerrar: () => void;
}

export function vigiar(sinal: AbortSignal): Vigia {
  // Sem `AbortSignal.any`, que falta no Safari anterior ao 17.4: um controle para tudo.
  const controle = new AbortController();
  let motivo: ErroIA | null = null;
  const interromper = (erro: ErroIA) => {
    if (controle.signal.aborted) return;
    motivo = erro;
    controle.abort();
  };
  const cancelar = () => interromper(new ErroIA('cancelado'));
  const demorou = () =>
    interromper(new ErroIA('indisponivel', 'A IA demorou demais para responder.'));

  const semTotal = alarme(LIMITE_TOTAL_MS, demorou);
  let semParado = alarme(LIMITE_PARADO_MS, demorou);
  let semQueda: (() => void) | undefined;
  const voltou = () => {
    semQueda?.();
    semQueda = undefined;
  };
  const caiu = () => {
    voltou();
    semQueda = alarme(LIMITE_SEM_REDE_MS, () => interromper(new ErroIA('rede')));
  };

  if (sinal.aborted) cancelar();
  sinal.addEventListener('abort', cancelar);
  const janela = typeof window === 'undefined' ? null : window;
  janela?.addEventListener('offline', caiu);
  janela?.addEventListener('online', voltou);

  return {
    sinal: controle.signal,
    recebeu: () => {
      semParado();
      semParado = alarme(LIMITE_PARADO_MS, demorou);
      voltou(); // dado chegando prova que há conexão
    },
    motivo: () => motivo,
    encerrar: () => {
      semTotal();
      semParado();
      voltou();
      sinal.removeEventListener('abort', cancelar);
      janela?.removeEventListener('offline', caiu);
      janela?.removeEventListener('online', voltou);
    },
  };
}
