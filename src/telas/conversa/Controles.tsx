// Controles que se repetem nas respostas e no resultado.
import type { ReactNode } from 'react';
import type { Opcao } from '../../guia/perguntas';
import { Icone } from '../icones';

/** `marcadas` null: são ações, não escolhas com estado. */
export function Escolhas({
  opcoes,
  marcadas,
  aoTocar,
}: {
  opcoes: readonly Opcao[];
  marcadas: readonly string[] | null;
  aoTocar: (valor: string) => void;
}) {
  return (
    <div className="escolhas">
      {opcoes.map((o) => {
        const marcada = marcadas?.includes(o.valor) ?? false;
        return (
          <button
            key={o.valor}
            type="button"
            className="escolha"
            aria-pressed={marcadas === null ? undefined : marcada}
            onClick={() => aoTocar(o.valor)}
          >
            <Icone nome={o.icone} />
            <span>
              {o.rotulo}
              {o.ajuda ? <span>{o.ajuda}</span> : null}
            </span>
            {marcada ? (
              <span className="marca-escolha">
                <Icone nome="check" />
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function Contador({
  rotulo,
  icone,
  valor,
  aoMudar,
  maximo = 20,
}: {
  rotulo: string;
  icone?: string;
  valor: number;
  aoMudar: (valor: number) => void;
  maximo?: number;
}) {
  // aria-disabled, e não disabled: o foco não se perde quando o limite é alcançado.
  const passo = (quanto: number) => {
    const novo = Math.min(maximo, Math.max(0, valor + quanto));
    if (novo !== valor) aoMudar(novo);
  };
  return (
    <div className="contador" role="group" aria-label={rotulo}>
      <span className="nome">
        {icone ? <Icone nome={icone} /> : null}
        {rotulo}
      </span>
      <button
        type="button"
        className="icone"
        aria-label={`Menos: ${rotulo}`}
        aria-disabled={valor <= 0}
        onClick={() => passo(-1)}
      >
        <Icone nome="minus" />
      </button>
      <output>{valor}</output>
      <button
        type="button"
        className="icone"
        aria-label={`Mais: ${rotulo}`}
        aria-disabled={valor >= maximo}
        onClick={() => passo(1)}
      >
        <Icone nome="plus" />
      </button>
    </div>
  );
}

/** Resposta de várias partes: Enter envia, como o botão. */
export function Formulario({
  pode,
  rotulo = 'Continuar',
  aoEnviar,
  children,
}: {
  pode: boolean;
  rotulo?: string;
  aoEnviar: () => void;
  children: ReactNode;
}) {
  return (
    <form
      className="campos"
      onSubmit={(e) => {
        e.preventDefault();
        if (pode) aoEnviar();
      }}
    >
      {children}
      <div className="acoes">
        <button type="submit" className="principal" disabled={!pode}>
          {rotulo}
        </button>
      </div>
    </form>
  );
}
