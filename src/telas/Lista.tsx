import { useState } from 'react';
import {
  apagarRascunho,
  excluir,
  itensIgnorados,
  lerConfig,
  listar,
  listarRascunhos,
  obter,
} from '../armazenamento';
import { calcular } from '../calculo';
import { novoOrcamento } from '../padroes';
import { ehIosNaoInstalado } from '../pwa';
import type { Orcamento } from '../tipos';
import { AVISO_IOS, anunciar, dataDe, focar, navegar, textoDoTotal } from './comum';
import { rascunhoTemConteudo } from './orcamento/regras';

const nomeDe = (o: Orcamento) => o.cliente.nome.trim() || 'Cliente sem nome';

/** Rascunhos em aberto: os de orçamento salvo e os novos com algo preenchido. */
function emAberto(): { o: Orcamento; salvo: boolean }[] {
  const branco = novoOrcamento('', lerConfig().prestador);
  return listarRascunhos()
    .map((o) => ({ o, salvo: obter(o.id) !== null }))
    .filter(({ o, salvo }) => salvo || rascunhoTemConteudo(o, branco));
}

export function Lista() {
  const [lista, setLista] = useState(() => listar());
  const [rascunhos, setRascunhos] = useState(emAberto);
  const [ignorados] = useState(itensIgnorados);

  const recarregar = (oQueHouve: string) => {
    setLista(listar());
    setRascunhos(emAberto());
    anunciar(oQueHouve);
    focar('titulo-lista');
  };

  const apagar = (o: Orcamento) => {
    if (!window.confirm(`Excluir o orçamento de ${nomeDe(o)}? Não dá para desfazer.`)) return;
    excluir(o.id);
    apagarRascunho(o.id);
    recarregar(`Orçamento de ${nomeDe(o)} excluído.`);
  };

  const descartar = (o: Orcamento) => {
    if (!window.confirm(`Descartar o rascunho de ${nomeDe(o)}? Não dá para desfazer.`)) return;
    apagarRascunho(o.id);
    recarregar(`Rascunho de ${nomeDe(o)} descartado.`);
  };

  return (
    <>
      <h1 id="titulo-lista" tabIndex={-1}>Orçamentos</h1>
      <button type="button" className="principal largo" onClick={() => navegar('/orcamento/novo')}>
        Novo orçamento
      </button>

      {ehIosNaoInstalado() ? <p className="aviso">{AVISO_IOS}</p> : null}

      {ignorados > 0 ? (
        <p className="aviso" role="alert">
          {ignorados} orçamento(s) com dados danificados não puderam ser abertos. Eles continuam
          guardados no aparelho.
        </p>
      ) : null}

      {rascunhos.length > 0 ? (
        <section aria-labelledby="titulo-rascunhos">
          <h2 id="titulo-rascunhos">Rascunhos não salvos</h2>
          <ul className="orcamentos">
            {rascunhos.map(({ o, salvo }) => (
              <li key={o.id} className="cartao">
                <h3>{nomeDe(o)}</h3>
                <p>{salvo ? 'Alterações não salvas em um orçamento salvo.' : 'Orçamento ainda não salvo.'}</p>
                <div className="acoes">
                  <button type="button" aria-label={`Retomar rascunho de ${nomeDe(o)}`} onClick={() => navegar(`/orcamento/${o.id}`)}>
                    Retomar
                  </button>
                  <button type="button" className="perigo" aria-label={`Descartar rascunho de ${nomeDe(o)}`} onClick={() => descartar(o)}>
                    Descartar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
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
                atualizado em {dataDe(o.atualizadoEm)}
              </p>
              <p>
                <strong>
                  {r.total === null ? `Incompleto. Parcial: ${textoDoTotal(r)}` : textoDoTotal(r)}
                </strong>
              </p>
              <div className="acoes">
                <button type="button" aria-label={`Abrir orçamento de ${nomeDe(o)}`} onClick={() => navegar(`/orcamento/${o.id}`)}>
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
