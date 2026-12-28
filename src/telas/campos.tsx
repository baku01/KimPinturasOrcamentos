// Campos com rótulo acessível, usados em todas as telas.
import { useId, useState } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import type { Preco } from '../tipos';
import { descreverOrigem, dominio, hojeIso, lerNumero, linkSeguro, semFonte } from './comum';

type AtributosTexto = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'id'>;

export function CampoTexto({
  rotulo,
  valor,
  aoMudar,
  ...resto
}: AtributosTexto & { rotulo: string; valor: string; aoMudar: (valor: string) => void }) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <input {...resto} id={id} value={valor} onChange={(e) => aoMudar(e.target.value)} />
    </div>
  );
}

export function CampoArea({
  rotulo,
  valor,
  aoMudar,
}: {
  rotulo: string;
  valor: string;
  aoMudar: (valor: string) => void;
}) {
  const id = useId();
  return (
    <div className="campo campo-largo">
      <label htmlFor={id}>{rotulo}</label>
      <textarea id={id} rows={3} value={valor} onChange={(e) => aoMudar(e.target.value)} />
    </div>
  );
}

export function CampoEscolha({
  rotulo,
  valor,
  aoMudar,
  children,
}: {
  rotulo: string;
  valor: string;
  aoMudar: (valor: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <select id={id} value={valor} onChange={(e) => aoMudar(e.target.value)}>
        {children}
      </select>
    </div>
  );
}

const paraEntrada = (valor: number | null, casas: number) =>
  valor === null
    ? ''
    : valor.toLocaleString('pt-BR', { maximumFractionDigits: casas, useGrouping: false });

/**
 * Número com vírgula e teclado decimal. Vazio ou inválido vira `null`.
 * Com `zeroVazio`, o zero recebido aparece como campo em branco.
 */
export function CampoNumero({
  rotulo,
  valor,
  aoMudar,
  casas = 4,
  zeroVazio = false,
  descricao,
}: {
  rotulo: string;
  valor: number | null;
  aoMudar: (valor: number | null) => void;
  casas?: number;
  zeroVazio?: boolean;
  descricao?: ReactNode;
}) {
  const id = useId();
  // Número salvo sem valor volta como NaN: aparece em branco.
  const normal = (v: number | null) =>
    v === null || Number.isNaN(v) || (zeroVazio && v === 0) ? null : v;
  const [texto, setTexto] = useState(() => paraEntrada(normal(valor), casas));
  const [anterior, setAnterior] = useState(valor);

  // O valor mudou por fora (preço de referência, IA): atualiza o texto.
  if (!Object.is(valor, anterior)) {
    setAnterior(valor);
    if (normal(lerNumero(texto)) !== normal(valor)) setTexto(paraEntrada(normal(valor), casas));
  }

  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={texto}
        aria-invalid={texto.trim() !== '' && lerNumero(texto) === null}
        aria-describedby={descricao ? `${id}-nota` : undefined}
        onChange={(e) => {
          setTexto(e.target.value);
          aoMudar(lerNumero(e.target.value));
        }}
      />
      {descricao ? (
        <p className="nota" id={`${id}-nota`}>
          {descricao}
        </p>
      ) : null}
    </div>
  );
}

/** Preço em reais, sempre com a origem e a data. Editar marca como digitado. */
export function CampoPreco({
  rotulo,
  preco,
  aoMudar,
}: {
  rotulo: string;
  preco: Preco;
  aoMudar: (preco: Preco) => void;
}) {
  const url =
    preco.origem && preco.origem.tipo !== 'digitado' && preco.origem.url
      ? linkSeguro(preco.origem.url)
      : null;
  return (
    <CampoNumero
      rotulo={rotulo}
      valor={preco.centavos === null ? null : preco.centavos / 100}
      casas={2}
      aoMudar={(reais) =>
        aoMudar(
          reais === null
            ? { centavos: null, origem: null }
            : {
                centavos: Math.round(reais * 100),
                origem: { tipo: 'digitado', data: hojeIso() },
              },
        )
      }
      descricao={
        <span className={semFonte(preco.origem) ? 'alerta' : undefined}>
          {descreverOrigem(preco.origem)}
          {url ? (
            <>
              {' '}
              <a href={url} target="_blank" rel="noopener noreferrer">
                Ver fonte em {dominio(url)}
              </a>
            </>
          ) : null}
        </span>
      }
    />
  );
}
