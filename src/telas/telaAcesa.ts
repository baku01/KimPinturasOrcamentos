// Enquanto a IA responde, a tela do celular não apaga sozinha: com ela apagada o sistema
// suspende a página, a conexão cai e a resposta, já paga, se perde.

let desejada = false;
let pedindo = false;
let trava: WakeLockSentinel | null = null;

async function ajustar(): Promise<void> {
  if (!desejada) {
    const antiga = trava;
    trava = null;
    await antiga?.release().catch(() => undefined);
    return;
  }
  const naTela = document.visibilityState === 'visible';
  if (trava || pedindo || !naTela || !('wakeLock' in navigator)) return;
  pedindo = true;
  try {
    const nova = await navigator.wakeLock.request('screen');
    if (desejada) {
      trava = nova;
      // O navegador solta a trava ao trocar de aba; na volta ela é pedida de novo.
      nova.addEventListener('release', () => {
        if (trava === nova) trava = null;
      });
    } else {
      await nova.release();
    }
  } catch {
    // Bateria fraca ou recurso bloqueado: a tela segue o ajuste do aparelho.
  } finally {
    pedindo = false;
  }
}

const aoMudarVisibilidade = () => void ajustar();

export function manterTelaAcesa(ativa: boolean): void {
  if (ativa === desejada || typeof document === 'undefined') return;
  desejada = ativa;
  if (ativa) document.addEventListener('visibilitychange', aoMudarVisibilidade);
  else document.removeEventListener('visibilitychange', aoMudarVisibilidade);
  void ajustar();
}
