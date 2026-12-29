import { useEffect, useState, type MouseEvent } from 'react';
import { lerConfig, listar, listarRascunhos, observarOrcamentos } from '../armazenamento';
import { novoOrcamento } from '../padroes';
import { montarHistorico } from './historico';

const lerHistorico = () =>
  montarHistorico(listar(), listarRascunhos(), novoOrcamento('', lerConfig().prestador));

export function Historico({ aberto, escolher }: {
  aberto: string | null;
  escolher: (e: MouseEvent<HTMLAnchorElement>, id?: string) => void;
}) {
  const [{ itens, temMais }, setHistorico] = useState(lerHistorico);
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const parar = observarOrcamentos(() => {
      clearTimeout(espera);
      espera = setTimeout(() => setHistorico(lerHistorico()), 300);
    });
    return () => {
      parar();
      clearTimeout(espera);
    };
  }, []);

  if (!itens.length) return null;
  return (
    <nav className="historico" aria-label="Histórico">
      <h2>Recentes</h2>
      <ul>
        {itens.map(({ id, href, nome, cor }) => (
          <li key={id}>
            <a href={href} title={nome} aria-current={id === aberto ? 'true' : undefined} onClick={(e) => escolher(e, id)}>
              <span className="amostra-recente" aria-hidden="true" style={{ backgroundColor: cor }} />
              <span className="titulo-recente">{nome}</span>
            </a>
          </li>
        ))}
        {temMais ? <li><a href="#/orcamentos" onClick={escolher}>Ver todos</a></li> : null}
      </ul>
    </nav>
  );
}
