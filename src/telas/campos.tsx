// Campos com rótulo acessível, usados em todas as telas.
import { useId, useState } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import type { Preco } from '../tipos';
import {
  anunciar,
  descreverOrigem,
  dominio,
  formatarDigitacao,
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
      <div className="controle-campo">
        <input {...resto} id={id} value={valor} onChange={(e) => aoMudar(e.target.value)} />
      </div>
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
      <div className="controle-campo">
        <textarea id={id} rows={3} value={valor} onChange={(e) => aoMudar(e.target.value)} />
      </div>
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
      <div className="controle-campo">
        <select id={id} value={valor} onChange={(e) => aoMudar(e.target.value)}>
          {children}
        </select>
      </div>
    </div>
  );
}

/**
 * Número com vírgula e teclado decimal. Vazio vira `null`. Texto não entendido não muda o
 * valor, para não apagar o que já valia (com `vazioSeRecusado`, vira `null`: é para quem
 * só usa o valor ao enviar). Ao sair do campo o valor é reescrito como foi entendido; se o
 * texto ficou não entendido, volta o valor de antes do foco, porque o que se digitou no meio
 * ("4" de "4O") não é o que a pessoa quis. Quem guarda mais que o número usa `aoFocar` e
 * `aoRestaurar`.
 * Com `zeroVazio`, o zero recebido aparece como campo em branco.
 * Com `reais`, o texto é formatado enquanto se digita (`formatarDigitacao`).
 */
export function CampoNumero({
  rotulo,
  valor,
  aoMudar,
  casas = 4,
  zeroVazio = false,
  reais = false,
  vazioSeRecusado = false,
  aoFocar,
  aoRestaurar,
  descricao,
}: {
  rotulo: string;
  valor: number | null;
  aoMudar: (valor: number | null) => void;
  casas?: number;
  zeroVazio?: boolean;
  reais?: boolean;
  vazioSeRecusado?: boolean;
  aoFocar?: () => void;
  aoRestaurar?: () => void;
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
  const [antesDoFoco, setAntesDoFoco] = useState(valor);
  const [enviou, setEnviou] = useState(false); // algum valor saiu do campo desde o foco

  // O valor mudou por fora (preço de referência, IA): atualiza o texto.
  if (!Object.is(valor, anterior)) {
    setAnterior(valor);
    if (normal(lerNumero(texto)) !== normal(valor)) setTexto(escrever(valor));
  }
  const recusado = texto.trim() !== '' && lerNumero(texto) === null;
  const notas = [recusado ? `${id}-erro` : '', descricao ? `${id}-nota` : ''].join(' ').trim();
  const queVale = (v: number | null) =>
    escrever(v) ? `Continua valendo: ${escrever(v)}.` : 'O campo está sem valor.';

  return (
    <div className={recusado ? 'campo campo-invalido' : 'campo'}>
      <label htmlFor={id}>{rotulo}</label>
      <div className="controle-campo">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={texto}
          aria-invalid={recusado}
          aria-describedby={notas || undefined}
          onFocus={() => {
            setAntesDoFoco(valor);
            setEnviou(false);
            aoFocar?.();
          }}
          onBlur={() => {
            if (!recusado) {
              setTexto(escrever(valor));
            } else if (enviou && !vazioSeRecusado) {
              if (aoRestaurar) aoRestaurar();
              else aoMudar(normal(antesDoFoco));
              setAnterior(antesDoFoco); // o texto recusado fica, com o aviso
              anunciar(`Número não entendido. ${queVale(antesDoFoco)}`);
            }
          }}
          onChange={(e) => {
            const entrada = e.target;
            let digitado = entrada.value;
            if (reais) {
              const { inputType } = e.nativeEvent as InputEvent;
              const feito = formatarDigitacao(
                texto,
                digitado,
                entrada.selectionStart ?? digitado.length,
                inputType?.endsWith('Forward'),
              );
              if (feito.texto !== digitado) {
                // Escrito já no campo: assim o React não joga o cursor para o fim.
                entrada.value = feito.texto;
                entrada.setSelectionRange(feito.cursor, feito.cursor);
              }
              // Só mudou ponto ou terceira casa: não reenvia, para não marcar como digitado.
              if (feito.texto === texto) return;
              digitado = feito.texto;
            }
            setTexto(digitado);
            const lido = lerNumero(digitado);
            if (lido !== null || digitado.trim() === '' || vazioSeRecusado) {
              setEnviou(true);
              aoMudar(lido);
            }
          }}
        />
      </div>
      {recusado ? (
        <p className="alerta campo-erro" id={`${id}-erro`} role="alert">
          Número não entendido. Escreva como 1.500,50. {queVale(valor)}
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
  // Repor só o número marcaria como digitado um preço de referência.
  const [antes, setAntes] = useState(preco);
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
      aoFocar={() => setAntes(preco)}
      aoRestaurar={() => aoMudar(antes)}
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
