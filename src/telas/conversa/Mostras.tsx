// Desenhos coloridos das opções: amostra de parede, troca de cor, tamanho e parte afetada.
// Só enfeite: o nome da opção está escrito ao lado. As cores são da ilustração, e não do tema.
import type { ReactNode } from 'react';

const TINTA = '#e6d3a8';
const REBOCO = '#aaa59a';
const ESCURA = '#4a5468';
const CLARA = '#f1ead9';

const risco = (d: string, cor: string, largura = 2) => (
  <path d={d} fill="none" stroke={cor} strokeWidth={largura} strokeLinecap="round" strokeLinejoin="round" />
);

const pontos = (cor: string, lista: readonly (readonly [number, number, number])[]) => (
  <>
    {lista.map(([x, y, r]) => (
      <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill={cor} />
    ))}
  </>
);

const visto = risco('M17 29l8 8 15-17', '#1d6b3a', 5);

/** Cada estado da parede ou do teto: a cor de fundo e o defeito por cima. */
const PAREDES: Record<string, [fundo: string, defeito: ReactNode]> = {
  conservada: [TINTA, visto],
  bom: [TINTA, visto],
  nova: [
    REBOCO,
    <>
      {pontos('#86817a', [[10, 12, 1.5], [24, 8, 1], [41, 15, 1.5], [15, 30, 1], [33, 27, 1.5], [47, 37, 1], [9, 45, 1.5], [27, 43, 1]])}
      {risco('M12 21q10-5 20 0M22 37q10-5 22-1', '#c6c2b8')}
    </>,
  ],
  pequenas: [
    TINTA,
    <>
      {pontos('#8a7448', [[14, 16, 2], [39, 22, 2], [22, 40, 2]])}
      {risco('M31 40l9 4', '#8a7448', 1.5)}
    </>,
  ],
  muitas: [
    TINTA,
    <>
      {pontos('#8a7448', [[10, 10, 2], [26, 14, 1.5], [44, 9, 2], [18, 26, 1.5], [37, 29, 2], [9, 40, 2], [29, 45, 1.5], [46, 42, 2]])}
      {risco('M5 19q5-4 10 0t10 0M29 21l12-4M13 34l11 3M31 37q4-4 8 0t8 0M34 50l10-3', '#8a7448', 1.5)}
    </>,
  ],
  descascando: [
    '#d99a5b',
    <>
      <path d="M56 17 38 20 29 31 33 41 22 56H56Z" fill={REBOCO} />
      {/* A película levantada, enrolando na ponta. */}
      <path d="M38 20C28 17 17 21 17 29c0 6 9 6 8 1-.6-3-4-2-3 0 2-5 8-3 7 1Z" fill="#f3c795" />
      {risco('M38 20C28 17 17 21 17 29c0 6 9 6 8 1', '#7a4a1f', 1.5)}
    </>,
  ],
  buracos: [
    TINTA,
    <g stroke="#f8efd8" strokeWidth="2" strokeLinejoin="round" fill="#4a3d2a">
      <path d="M13 12l8-2 3 6-3 7-7-1-4-5Z" />
      <path d="M36 28l7 1 3 7-6 7-8-3-1-7Z" />
      <path d="M17 40l5 1 1 5-5 3-4-4Z" />
    </g>,
  ],
  manchas: [
    TINTA,
    <g fill="#8a6434">
      <path d="M13 13c6-5 11 1 15 3s2 10-5 9-8 3-12-1-2-8 2-11Z" opacity="0.75" />
      <path d="M35 33c7-2 14 2 11 8s-7 3-11 7-9-1-7-6 2-8 7-9Z" opacity="0.6" />
      <circle cx="42" cy="16" r="4" opacity="0.5" />
    </g>,
  ],
  mofo: [
    TINTA,
    <>
      {pontos('#24382a', [[39, 9, 4], [47, 15, 3], [33, 15, 2], [43, 23, 2.5], [50, 7, 2], [29, 7, 1.5], [36, 25, 1.5], [49, 29, 1.5]])}
      {pontos('#3f5c3f', [[9, 44, 3], [16, 49, 2], [8, 35, 1.5], [20, 41, 1.5]])}
    </>,
  ],
  umidade: [
    TINTA,
    <>
      <path d="M0 34q9-7 18-2t18-3 20 1V56H0Z" fill="#8d8a6c" />
      <path d="M0 44q10-4 20 0t36-2V56H0Z" fill="#6f7260" />
      <path d="M28 6c6 8 9 12 9 17a9 9 0 0 1-18 0c0-5 3-9 9-17Z" fill="#3d8fd1" />
      {risco('M24 23a4 4 0 0 0 4 4', '#d8eefc')}
    </>,
  ],
  po: [
    TINTA,
    <>
      {pontos('#fffdf6', [[12, 9, 2], [23, 15, 1.5], [36, 8, 2], [45, 19, 1.5], [16, 24, 1.5], [30, 27, 2], [42, 33, 1.5], [22, 36, 2], [11, 37, 1], [34, 40, 1.5]])}
      <path d="M3 56q9-12 18-8 8-9 17-2 9-3 15 10Z" fill="#fffdf6" />
    </>,
  ],
  textura: [
    TINTA,
    risco(
      'M4 11q4-5 8 0t8 0 8 0 8 0 8 0 8 0M4 23q4-5 8 0t8 0 8 0 8 0 8 0 8 0M4 35q4-5 8 0t8 0 8 0 8 0 8 0 8 0M4 47q4-5 8 0t8 0 8 0 8 0 8 0 8 0',
      '#a88f5c',
      2.5,
    ),
  ],
  brilho: [
    '#4f86c0',
    <>
      {risco('M8 34 30 8M14 46 40 15', '#ffffff', 5)}
      <path d="M43 31l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5Z" fill="#ffffff" />
    </>,
  ],
  liso: [
    CLARA,
    <>
      {risco('M10 26 28 9', '#ffffff', 4)}
      {/* Desempenadeira: a parede vai receber massa. */}
      <path d="M13 41h30v7H13Z" fill="#7b8190" />
      {risco('M21 41v-6h14v6', '#5d6270', 3)}
    </>,
  ],
  'nao-sei': [
    '#c9c5bb',
    <>
      {risco('M20 21a8 8 0 1 1 11 7q-3 1.500-3 7', '#3f3d38', 4)}
      <circle cx="28" cy="44" r="3" fill="#3f3d38" />
    </>,
  ],
  igual: [
    TINTA,
    <>
      {risco('M28 4v48', '#c7b17f')}
      <rect x="15" y="19" width="26" height="18" rx="9" fill="#fffaf0" />
      {risco('M22 25h12M22 31h12', '#4a3d2a', 3)}
    </>,
  ],
};

export function MostraDeParede({ valor }: { valor: string }) {
  const amostra = PAREDES[valor];
  if (!amostra) return null;
  const [fundo, defeito] = amostra;
  return (
    <svg className="mostra" viewBox="0 0 56 56" aria-hidden="true">
      <rect width="56" height="56" fill={fundo} />
      {defeito}
    </svg>
  );
}

const TROCAS: Record<string, [de: string, para: string]> = {
  parecida: [TINTA, '#dcc592'],
  'escura-clara': [ESCURA, CLARA],
  'clara-escura': [CLARA, ESCURA],
  viva: [CLARA, '#f2661b'],
};

/** Como a cor muda: a de hoje à esquerda, a nova à direita. */
export function MostraDeCor({ valor }: { valor: string }) {
  const troca = TROCAS[valor];
  if (!troca) return null;
  return (
    <svg className="mostra" viewBox="0 0 56 56" aria-hidden="true">
      <rect width="28" height="56" fill={troca[0]} />
      <rect x="28" width="28" height="56" fill={troca[1]} />
      <circle cx="28" cy="28" r="10" fill="#ffffff" />
      {risco('M23 28h9M29 24l4 4-4 4', '#26231d')}
    </svg>
  );
}

/** O chão do cômodo visto de cima, na mesma escala para todos os tamanhos da lista. */
export function MostraDeTamanho({
  comprimentoM,
  larguraM,
  maiorM,
}: {
  comprimentoM: number;
  larguraM: number;
  maiorM: number;
}) {
  const escala = 48 / maiorM;
  const largura = comprimentoM * escala;
  const altura = larguraM * escala;
  return (
    <svg className="mostra planta" viewBox="0 0 56 56" aria-hidden="true">
      <rect x={28 - largura / 2} y={28 - altura / 2} width={largura} height={altura} rx="2" />
    </svg>
  );
}

/** Quanto da superfície está afetado: o quadrado enche de baixo para cima. */
export function MostraDaParte({ valor }: { valor: string }) {
  const cheio = (Number(valor) / 100) * 16;
  return (
    <svg className="mostra-parte" viewBox="0 0 18 18" aria-hidden="true">
      {valor === 'pontos' ? (
        pontos('currentColor', [[5, 6, 1.5], [12, 9, 1.5], [7, 13, 1.5]])
      ) : (
        <rect x="1" y={17 - cheio} width="16" height={cheio} fill="currentColor" />
      )}
      <rect x="1" y="1" width="16" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
