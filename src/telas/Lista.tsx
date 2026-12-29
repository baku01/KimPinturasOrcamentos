import { useEffect, useState } from 'react';
import {
  apagarRascunho,
  apagarRascunhosIlegiveis,
  excluir,
  itensIgnorados,
  listar,
  observarOrcamentos,
  obter,
  rascunhosIlegiveis,
} from '../armazenamento';
import { calcular } from '../calculo';
import { ehIosNaoInstalado } from '../pwa';
import type { Orcamento } from '../tipos';
import { AVISO_IOS, anunciar, dataDe, focar, navegar, textoDoTotal } from './comum';
import { encerrarPesquisa } from './conversa/pesquisas';
import { confirmar } from './Dialogo';
import { enderecoDoOrcamento, rascunhosEmAberto } from './historico';
import { animarSaida } from './movimento';
import { enderecoDeEdicao } from './rotas';
import {
  detalheDoRascunho,
  nomeDoCliente as nomeDe,
  rotuloDoRascunho,
} from './orcamento/regras';

export function Lista() {
  const [lista, setLista] = useState(() => listar());
  const [rascunhos, setRascunhos] = useState(() => rascunhosEmAberto(lista));
  const [ignorados] = useState(itensIgnorados);
  const [ilegiveis, setIlegiveis] = useState(rascunhosIlegiveis);
  const abertos = rascunhos.map((x) => x.o);

  // O menu ao lado e outra aba também excluem.
  useEffect(() => observarOrcamentos(() => {
    const salvos = listar();
    setLista(salvos);
    setRascunhos(rascunhosEmAberto(salvos));
  }), []);

  const recarregar = (oQueHouve: string) => {
    const salvos = listar();
    setLista(salvos);
    setRascunhos(rascunhosEmAberto(salvos));
    anunciar(oQueHouve);
    focar('titulo-lista');
  };

  const apagar = async (o: Orcamento) => {
    const aceitou = await confirmar({
      titulo: `Excluir o orçamento de ${nomeDe(o)}?`,
      texto: 'Não dá para desfazer.',
      acao: 'Excluir',
      perigo: true,
    });
    if (!aceitou) return;
    const el = document.getElementById(`orc-${o.id}`);
    if (el) await animarSaida(el);
    excluir(o.id);
    apagarRascunho(o.id);
    encerrarPesquisa(o.id);
    recarregar(`Orçamento de ${nomeDe(o)} excluído.`);
  };

  const descartar = async (o: Orcamento) => {
    const rotulo = rotuloDoRascunho(o, abertos);
    const aceitou = await confirmar({
      titulo: `Descartar o rascunho de ${rotulo}?`,
      texto: 'Não dá para desfazer.',
      acao: 'Descartar',
      perigo: true,
    });
    if (!aceitou) return;
    const el = document.getElementById(`rasc-${o.id}`);
    if (el) await animarSaida(el);
    apagarRascunho(o.id);
    if (!obter(o.id)) encerrarPesquisa(o.id);
    recarregar(`Rascunho de ${rotulo} descartado.`);
  };

  const apagarIlegiveis = async () => {
    const aceitou = await confirmar({
      titulo: 'Apagar os rascunhos que não abrem?',
      texto: 'Não dá para desfazer.',
      acao: 'Apagar',
      perigo: true,
    });
    if (!aceitou) return;
    apagarRascunhosIlegiveis();
    setIlegiveis(rascunhosIlegiveis());
    recarregar('Rascunhos ilegíveis apagados.');
  };

  return (
    <>
      <h1 id="titulo-lista" tabIndex={-1}>Orçamentos</h1>
      <button type="button" className="principal largo ajustado" onClick={() => navegar('/orcamento/novo')}>
        Novo orçamento
      </button>

      {ehIosNaoInstalado() ? <p className="aviso">{AVISO_IOS}</p> : null}

      {ignorados > 0 ? (
        <p className="aviso" role="alert">
          {ignorados} orçamento(s) com dados danificados não puderam ser abertos. Eles continuam
          guardados no aparelho.
        </p>
      ) : null}

      {ilegiveis > 0 ? (
        <div className="aviso">
          <p>
            {ilegiveis} rascunho(s) com dados danificados não abrem, mas continuam guardando dados
            neste aparelho.
          </p>
          <button type="button" className="perigo" onClick={() => void apagarIlegiveis()}>
            Apagar rascunhos ilegíveis
          </button>
        </div>
      ) : null}

      {rascunhos.length > 0 ? (
        <section aria-labelledby="titulo-rascunhos">
          <h2 id="titulo-rascunhos">Em andamento</h2>
          <ul className="orcamentos">
            {rascunhos.map(({ o, salvo }) => (
              <li key={o.id} id={`rasc-${o.id}`} className="cartao cartao-orcamento">
                <div className="cartao-orcamento-topo">
                  <div>
                    <h3>{nomeDe(o)}</h3>
                    <p className="nota">
                      {salvo ? 'Alterações guardadas automaticamente neste aparelho.' : 'Orçamento guardado automaticamente neste aparelho.'}
                    </p>
                  </div>
                  <span className="selo">Rascunho</span>
                </div>
                <p className="nota">{detalheDoRascunho(o)}</p>
                <div className="acoes">
                  <button type="button" className="secundario" aria-label={`Retomar rascunho de ${rotuloDoRascunho(o, abertos)}`} onClick={() => navegar(enderecoDoOrcamento(o))}>
                    Retomar
                  </button>
                  <button type="button" className="discreto perigo" aria-label={`Descartar rascunho de ${rotuloDoRascunho(o, abertos)}`} onClick={() => void descartar(o)}>
                    Descartar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {lista.length === 0 && rascunhos.length === 0 ? (
        <div className="cartao estado-vazio">
          <p>Nenhum orçamento neste aparelho.</p>
          <p className="nota">Comece um orçamento pela conversa guiada ou pela edição avançada.</p>
        </div>
      ) : null}
      {lista.length > 0 ? <h2>Versões guardadas</h2> : null}
      <ul className="orcamentos">
        {lista.map((o) => {
          const r = calcular(o);
          return (
            <li key={o.id} id={`orc-${o.id}`} className="cartao cartao-orcamento">
              <div className="cartao-orcamento-topo">
                <div className="cartao-orcamento-info">
                  <h2>{nomeDe(o)}</h2>
                  <p className="nota">
                    {o.regiao ? `${o.regiao.cidade} - ${o.regiao.uf} · ` : ''}
                    Atualizado em {dataDe(o.atualizadoEm)}
                  </p>
                </div>
                <p className="cartao-orcamento-valor">
                  <strong>
                    {r.total === null ? `Incompleto · ${textoDoTotal(r)}` : textoDoTotal(r)}
                  </strong>
                </p>
              </div>
              <div className="acoes">
                <button type="button" className="secundario" aria-label={`Abrir orçamento de ${nomeDe(o)}`} onClick={() => navegar(enderecoDeEdicao(o.id))}>
                  Abrir
                </button>
                <button type="button" className="discreto perigo" aria-label={`Excluir orçamento de ${nomeDe(o)}`} onClick={() => void apagar(o)}>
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
