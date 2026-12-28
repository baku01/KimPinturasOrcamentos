// A parede que se pinta. Só enfeite: o que ela mostra está escrito ao lado.
import { Icone } from '../icones';

const tinta = (demaos: number): string => (demaos > 1 ? 'cheia' : 'rala');

export function Desenho({
  fachada,
  parede,
  teto,
  portas,
  janelas,
}: {
  fachada: boolean;
  parede: number; // demãos; 0 = não vai ser pintada
  teto: number;
  portas: number;
  janelas: number;
}) {
  return (
    <div className="desenho pintar" aria-hidden="true">
      {!fachada && teto > 0 ? <div className={`teto ${tinta(teto)}`} /> : null}
      {parede > 0 ? <div className={`${fachada ? 'fachada' : 'parede'} ${tinta(parede)}`} /> : null}
      <svg className="contorno" viewBox="0 0 240 96">
        <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          {fachada ? (
            <>
              <path d="M1 30 120 3 239 30" />
              <rect x="1" y="30" width="238" height="65" />
            </>
          ) : (
            <>
              <rect x="1" y="1" width="238" height="13" />
              <rect x="1" y="14" width="238" height="81" />
              {Array.from({ length: Math.min(3, portas) }, (_, i) => (
                <g key={`porta-${i}`}>
                  <rect className="vao-desenho" x={14 + i * 32} y="46" width="22" height="49" rx="2" />
                  <path d={`M${31 + i * 32} 71v2`} />
                </g>
              ))}
              {Array.from({ length: Math.min(3, janelas) }, (_, i) => (
                <g key={`janela-${i}`}>
                  <rect className="vao-desenho" x={196 - i * 38} y="34" width="30" height="24" rx="2" />
                  <path d={`M${211 - i * 38} 34v24M${196 - i * 38} 46h30`} />
                </g>
              ))}
            </>
          )}
        </g>
      </svg>
      <span className="passa">
        <Icone nome="roller" />
      </span>
    </div>
  );
}
