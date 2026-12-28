import { useEffect, useState } from 'react';
import { REFERENCIA } from './padroes';
import { ehIosNaoInstalado, observarInstalacao, registrarPwa } from './pwa';
import { ouvirAnuncios, podeSair, useOnline } from './telas/comum';
import { TelaConfig } from './telas/Config';
import { Lista } from './telas/Lista';
import { TelaOrcamento } from './telas/Orcamento';

function Tela() {
  // Lido só no `hashchange`: trocar o endereço ao salvar não remonta a tela.
  const [rota, setRota] = useState(() => ({ endereco: window.location.hash, vez: 0 }));
  useEffect(() => {
    const ler = (evento: HashChangeEvent) => {
      if (!podeSair()) {
        window.history.replaceState(null, '', evento.oldURL);
        return;
      }
      setRota(({ vez }) => ({ endereco: window.location.hash, vez: vez + 1 }));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', ler);
    return () => window.removeEventListener('hashchange', ler);
  }, []);

  // Ao trocar de tela, o foco vai para o título.
  useEffect(() => {
    if (rota.vez > 0) document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }, [rota.vez]);

  const { endereco, vez } = rota;
  const config = /^#\/config(?:\/([^/]+))?$/.exec(endereco);
  if (config) return <TelaConfig key={vez} voltar={config[1] ?? null} />;
  const achado = /^#\/orcamento\/([^/]+)$/.exec(endereco);
  if (achado?.[1]) {
    const id = achado[1] === 'novo' ? null : achado[1];
    return <TelaOrcamento key={vez} id={id} />;
  }
  return <Lista key={vez} />;
}

/** Mantém o campo em foco acima da barra fixa, inclusive quando o teclado abre. */
function useCampoVisivel() {
  useEffect(() => {
    const revelar = () => {
      const campo = document.activeElement;
      // Caixa de marcar, opção e arquivo ficam fora: o mousedown já dá o foco, e rolar no meio
      // do clique faz o mouseup cair em outro elemento, perdendo a marcação (visto no WebKit).
      const seletor = 'textarea, select, input:not([type="checkbox"], [type="radio"], [type="file"])';
      if (campo instanceof HTMLElement && campo.matches(seletor)) {
        campo.scrollIntoView({ block: 'nearest' });
      }
    };
    const janela = window.visualViewport;
    document.addEventListener('focusin', revelar);
    janela?.addEventListener('resize', revelar);
    return () => {
      document.removeEventListener('focusin', revelar);
      janela?.removeEventListener('resize', revelar);
    };
  }, []);
}

function Instalar() {
  const [instalar, setInstalar] = useState<(() => Promise<void>) | null>(null);
  const [ios, setIos] = useState(ehIosNaoInstalado);
  useEffect(() => observarInstalacao((f) => setInstalar(() => f)), []);

  if (instalar) {
    return (
      <div className="faixa">
        <p>Instale para abrir direto da tela do celular, mesmo sem internet.</p>
        <button type="button" onClick={() => void instalar()}>Instalar aplicativo</button>
      </div>
    );
  }
  if (!ios) return null;
  return (
    <div className="faixa">
      <p>Para instalar no iPhone ou iPad: toque em Compartilhar e em "Adicionar à Tela de Início".</p>
      <button type="button" onClick={() => setIos(false)}>Agora não</button>
    </div>
  );
}

export function App() {
  const online = useOnline();
  const [atualizar, setAtualizar] = useState<(() => void) | null>(null);
  const [anuncio, setAnuncio] = useState('');
  useCampoVisivel();
  useEffect(() => registrarPwa((f) => setAtualizar(() => f)), []);
  useEffect(() => ouvirAnuncios(setAnuncio), []);

  return (
    <>
      <header className="topo">
        <a className="marca" href="#/">Orçamento de pintura</a>
        <nav aria-label="Principal">
          <a href="#/">Orçamentos</a>
          <a href="#/config">Configurações</a>
        </nav>
      </header>

      <main>
        {atualizar ? (
          <div className="faixa" role="status">
            <p>Há uma versão nova. O rascunho é mantido.</p>
            <button type="button" onClick={() => (podeSair() ? atualizar() : undefined)}>
              Atualizar agora
            </button>
          </div>
        ) : null}
        {!online ? (
          <p className="faixa" role="status">
            Sem internet. Você pode criar, editar, salvar e gerar PDF; lojas, CEP e IA ficam
            indisponíveis.
          </p>
        ) : null}
        <Instalar />
        <Tela />
        <div className="so-leitor" aria-live="polite">{anuncio}</div>
      </main>

      <footer>
        <p>
          Seus dados ficam só neste aparelho. A localização, o CEP e a cidade vão para os serviços
          de mapa e de CEP quando você busca. Com a IA, a cidade, a descrição, os itens e as lojas
          vão para o provedor escolhido.
        </p>
        <p>
          Preços de referência: {REFERENCIA.fonte}, {REFERENCIA.mes}. Mapas e lojas:{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
            © colaboradores do OpenStreetMap
          </a>
        </p>
      </footer>
    </>
  );
}
