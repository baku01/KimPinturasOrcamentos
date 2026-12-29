import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { dinheiro } from './comum';
import { observarPreferencia, semMovimento } from './movimento';

const TEMPO_DO_TOTAL = 400;

/** Cada quadro atualiza só o valor visual. Os leitores de tela recebem o total final. */
export function ValorAnimado({ centavos, pincel, inline }: {
  centavos: number;
  pincel?: string;
  inline?: boolean;
}) {
  const reduzido = useSyncExternalStore(observarPreferencia, semMovimento, () => true);
  const [visivel, setVisivel] = useState(centavos);
  const anterior = useRef(centavos);

  useLayoutEffect(() => {
    const de = anterior.current;
    if (reduzido) {
      anterior.current = centavos;
      return;
    }

    let quadro: number;
    let inicio: number | undefined;
    const pintar = (agora: number) => {
      inicio ??= agora;
      const parte = de === centavos ? 1 : Math.min(1, (agora - inicio) / TEMPO_DO_TOTAL);
      const novo = Math.round(de + (centavos - de) * (1 - (1 - parte) ** 3));
      anterior.current = novo;
      setVisivel(novo);
      if (parte < 1) quadro = requestAnimationFrame(pintar);
    };
    quadro = requestAnimationFrame(pintar);
    return () => cancelAnimationFrame(quadro);
  }, [reduzido, centavos]);

  const texto = dinheiro(reduzido ? centavos : visivel);
  return inline ? <span aria-hidden="true">{texto}</span> : (
    <strong key={pincel} className={pincel ? 'pincel' : undefined} aria-hidden="true">{texto}</strong>
  );
}
