// Campos com rótulo acessível, usados em todas as telas.
import { useId, useState } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import type { Preco } from '../tipos';
import {
  descreverOrigem,
  dominio,
  hojeIso,
  lerNumero,
  linkSeguro,
  paraCampo,
  semFonte,
} from './comum';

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

/**
 * Número com vírgula e teclado decimal. Vazio vira `null`. Texto não entendido não muda o
 * valor, para não apagar o que já valia (com `vazioSeRecusado`, vira `null`: é para quem
 * só usa o valor ao enviar). Ao sair do campo o valor é reescrito como foi entendido.
 * Com `zeroVazio`, o zero recebido aparece como campo em branco.
 */
export function CampoNumero({
  rotulo,
  valor,
  aoMudar,
  casas = 4,
  zeroVazio = false,
  reais = false,
  vazioSeRecusado = false,
  descricao,
}: {
  rotulo: string;
  valor: number | null;
  aoMudar: (valor: number | null) => void;
  casas?: number;
  zeroVazio?: boolean;
  reais?: boolean;
  vazioSeRecusado?: boolean;
  descricao?: ReactNode;
}) {
  const id = useId();
  // Número salvo sem valor volta como NaN: aparece em branco.
  const normal = (v: number | null) =>
    v === null || Number.isNaN(v) || (zeroVazio && v === 0) ? null : v;
  const escrever = (v: number | null) => {
    const n = normal(v);
    return n === null ? '' : paraCampo(n, casas, reais);
  };
  const [texto, setTexto] = useState(() => escrever(valor));
  const [anterior, setAnterior] = useState(valor);

  // O valor mudou por fora (preço de referência, IA): atualiza o texto.
  if (!Object.is(valor, anterior)) {
    setAnterior(valor);
    if (normal(lerNumero(texto)) !== normal(valor)) setTexto(escrever(valor));
  }
  const recusado = texto.trim() !== '' && lerNumero(texto) === null;
  const notas = [recusado ? `${id}-erro` : '', descricao ? `${id}-nota` : ''].join(' ').trim();

  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={texto}
        aria-invalid={recusado}
        aria-describedby={notas || undefined}
        onBlur={() => {
          if (!recusado) setTexto(escrever(valor));
        }}
        onChange={(e) => {
          const digitado = e.target.value;
          setTexto(digitado);
          const lido = lerNumero(digitado);
          if (lido !== null || digitado.trim() === '' || vazioSeRecusado) aoMudar(lido);
        }}
      />
      {recusado ? (
        <p className="alerta" id={`${id}-erro`}>
          Número não entendido. Escreva como 1.500,50.
          {escrever(valor) ? ` Continua valendo: ${escrever(valor)}.` : ''}
        </p>
      ) : null}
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
      reais
      aoMudar={(valor) =>
        aoMudar(
          valor === null
            ? { centavos: null, origem: null }
            : {
                centavos: Math.round(valor * 100),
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
