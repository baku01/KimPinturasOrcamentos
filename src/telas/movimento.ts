const PREFERENCIA = '(prefers-reduced-motion: reduce)';

export function semMovimento(): boolean {
  return typeof window === 'undefined' || window.matchMedia?.(PREFERENCIA)?.matches === true;
}

export function observarPreferencia(mudou: () => void) {
  const consulta = window.matchMedia?.(PREFERENCIA);
  consulta?.addEventListener('change', mudou);
  return () => consulta?.removeEventListener('change', mudou);
}

export async function animarSaida(el: HTMLElement): Promise<void> {
  if (semMovimento() || typeof el.animate !== 'function') return;
  el.dataset.saindo = '';
  const animacao = el.animate(
    [
      { opacity: 1, transform: 'translateY(0)' },
      { opacity: 0, transform: 'translateY(-4px)' },
    ],
    { duration: 160, easing: 'cubic-bezier(0.8, 0, 0.4, 1)', fill: 'forwards' },
  );
  const consulta = window.matchMedia(PREFERENCIA);
  const reduzir = () => { if (consulta.matches) animacao.finish(); };
  consulta.addEventListener('change', reduzir);
  try {
    await animacao.finished;
  } catch {
    // O elemento pode sair do documento antes do último quadro.
  } finally {
    consulta.removeEventListener('change', reduzir);
  }
}
