// Controles que se repetem nas respostas e no resultado.
import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Opcao, Pergunta } from '../../guia/perguntas';
import { desmarcarFalta, irAoQueFalta } from '../comum';
import { Icone } from '../icones';
import { tintaDe } from './cores';

export const ETAPA_DA_VISITA: Record<Pergunta['grupo'], string> = {
  obra: 'Serviço',
  tamanho: 'Medidas',
  estado: 'Estado da superfície e acabamento',
  execucao: 'Condições de trabalho',
  voce: 'Equipe e custos',
  final: 'Materiais e preços',
};

/** `marcadas` null: são ações, não escolhas com estado. `desenho` troca o ícone por outro. */
export function Escolhas({
  opcoes,
  marcadas,
  aoTocar,
  desenho,
}: {
  opcoes: readonly Opcao[];
  marcadas: readonly string[] | null;
  aoTocar: (valor: string) => void;
  desenho?: ((valor: string) => ReactNode) | undefined;
}) {
  // Com explicação ou amostra, uma coluna; opção curta cabe em duas no celular.
  const larga = desenho !== undefined || opcoes.some((o) => o.ajuda);
  return (
    <div className={larga ? 'escolhas largas' : 'escolhas'}>
      {opcoes.map((o, i) => {
        const marcada = marcadas?.includes(o.valor) ?? false;
        return (
          <button
            key={o.valor}
            type="button"
            className="escolha"
            style={{ '--indice': Math.min(i, 7) } as CSSProperties}
            aria-pressed={marcadas === null ? undefined : marcada}
            onClick={() => aoTocar(o.valor)}
          >
            {desenho ? desenho(o.valor) : <Icone nome={o.icone} />}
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

/** Cores de parede: nome com amostra vira bolinha; o resto ("Definir depois"), botão. */
export function Amostras({
  nomes,
  marcada,
  aoTocar,
}: {
  nomes: readonly string[];
  marcada: string;
  aoTocar: (nome: string) => void;
}) {
  return (
    <div className="paleta" role="group" aria-label="Cores de parede">
      {nomes.map((nome) => {
        const hex = tintaDe(nome);
        return (
          <button
            key={nome}
            type="button"
            className={hex ? 'tom' : undefined}
            aria-label={hex ? nome : undefined}
            title={hex ? nome : undefined}
            aria-pressed={marcada === nome}
            onClick={() => aoTocar(nome)}
          >
            {hex ? <span className="amostra" style={{ background: hex }} /> : nome}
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

/**
 * Resposta de várias partes: Enter envia, como o botão. Faltando algo, o botão continua ativo e
 * leva ao que falta, em vez de ficar apagado sem dizer por quê.
 */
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
  const [falta, setFalta] = useState('');
  const mudou = (formulario: HTMLElement) => {
    if (!falta) return;
    desmarcarFalta(formulario);
    setFalta('');
  };
  return (
    <form
      className="campos"
      noValidate
      data-incompleto={pode ? undefined : ''}
      onInput={(e) => mudou(e.currentTarget)}
      onClick={(e) => {
        const botao = e.target instanceof Element ? e.target.closest('button') : null;
        if (botao && botao.type !== 'submit') mudou(e.currentTarget);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (pode) aoEnviar();
        else setFalta(irAoQueFalta(e.currentTarget) || 'Falta completar esta resposta.');
      }}
    >
      {children}
      <div className="acoes">
        {falta && !pode ? <p className="falta" role="alert">{falta}</p> : null}
        <button type="submit" className="principal">
          {rotulo}
        </button>
      </div>
    </form>
  );
}
