import { useState } from 'react';
import {
  excluir,
  gravarRascunho,
  itensIgnorados,
  lerRascunho,
  listar,
  obter,
} from '../armazenamento';
import { calcular } from '../calculo';
import type { Orcamento } from '../tipos';
import { dataBr, navegar, textoDoTotal } from './comum';

/** Rascunho com alterações que se perderiam ao abrir outro orçamento. */
function rascunhoPendente(): Orcamento | null {
  const r = lerRascunho();
  if (!r) return null;
  const temConteudo =
    r.ambientes.length > 0 || r.extras.length > 0 || r.regiao !== null || r.cliente.nome !== '';
  return obter(r.id) || temConteudo ? r : null;
}

const nomeDe = (o: Orcamento) => o.cliente.nome.trim() || 'Cliente sem nome';

export function Lista() {
  const [lista, setLista] = useState(() => listar());
  const [rascunho, setRascunho] = useState(rascunhoPendente);
  const [ignorados] = useState(itensIgnorados);

  /** Pede confirmação antes de perder alterações de outro orçamento. */
  const trocar = (destino: string, id: string | null) => {
    if (rascunho && rascunho.id !== id) {
      const pergunta = `Há alterações não salvas no orçamento de ${nomeDe(rascunho)}. Descartar e continuar?`;
      if (!window.confirm(pergunta)) return;
    }
    if (!rascunho || rascunho.id !== id) gravarRascunho(null);
    navegar(destino);
  };

  const apagar = (o: Orcamento) => {
    if (!window.confirm(`Excluir o orçamento de ${nomeDe(o)}? Não dá para desfazer.`)) return;
    excluir(o.id);
    if (rascunho?.id === o.id) {
      gravarRascunho(null);
      setRascunho(null);
    }
    setLista(listar());
  };

  return (
    <>
      <h1>Orçamentos</h1>
      <button type="button" className="principal largo" onClick={() => trocar('/orcamento/novo', null)}>
        Novo orçamento
      </button>

      {rascunho ? (
        <div className="aviso">
          <p>Há alterações não salvas no orçamento de {nomeDe(rascunho)}.</p>
          <button
            type="button"
            onClick={() => navegar(obter(rascunho.id) ? `/orcamento/${rascunho.id}` : '/orcamento/novo')}
          >
            Continuar rascunho
          </button>
        </div>
      ) : null}

      {ignorados > 0 ? (
        <p className="aviso" role="alert">
          {ignorados} orçamento(s) com dados danificados não puderam ser abertos. Eles continuam
          guardados no aparelho.
        </p>
      ) : null}

      {lista.length === 0 ? <p>Nenhum orçamento salvo ainda.</p> : null}
      <ul className="orcamentos">
        {lista.map((o) => {
          const r = calcular(o);
          return (
            <li key={o.id} className="cartao">
              <h2>{nomeDe(o)}</h2>
              <p>
                {o.regiao ? `${o.regiao.cidade} - ${o.regiao.uf}, ` : ''}
                atualizado em {dataBr(o.atualizadoEm)}
              </p>
              <p>
                <strong>
                  {r.total === null ? `Incompleto. Parcial: ${textoDoTotal(r)}` : textoDoTotal(r)}
                </strong>
              </p>
              <div className="acoes">
                <button type="button" aria-label={`Abrir orçamento de ${nomeDe(o)}`} onClick={() => trocar(`/orcamento/${o.id}`, o.id)}>
                  Abrir
                </button>
                <button type="button" className="perigo" aria-label={`Excluir orçamento de ${nomeDe(o)}`} onClick={() => apagar(o)}>
                  Excluir
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
