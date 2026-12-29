import { useEffect, useRef, useState } from 'react';
import type { MouseEvent, RefObject } from 'react';
import { guardarMenuRecolhido, lerMenuRecolhido } from './armazenamento';
import { REFERENCIA } from './padroes';
import {
  abrirTela,
  atualizarSePuder,
  ehIosNaoInstalado,
  observarInstalacao,
  registrarPwa,
} from './pwa';
import { ouvirAnuncios, podeSair, revelarCampo, useOnline } from './telas/comum';
import { TelaConfig } from './telas/Config';
import { TelaConversa } from './telas/conversa/Conversa';
import { Icone } from './telas/icones';
import { Lista } from './telas/Lista';
import { TelaOrcamento } from './telas/Orcamento';

const MARCA = 'icones/icone-192.png';
const TELA_LARGA = '(min-width: 64rem)';

interface Rota {
  endereco: string;
  vez: number; // muda a cada troca de tela, para remontar
}

function useRota(): Rota {
  // Lido só no `hashchange`: trocar o endereço ao salvar não remonta a tela.
  const [rota, setRota] = useState(() => ({ endereco: window.location.hash, vez: 0 }));
  useEffect(() => {
    const ler = (evento: HashChangeEvent) => {
      if (!podeSair()) {
        window.history.replaceState(null, '', evento.oldURL);
        return;
      }
      abrirTela();
      setRota(({ vez }) => ({ endereco: window.location.hash, vez: vez + 1 }));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', ler);
    return () => window.removeEventListener('hashchange', ler);
  }, []);

  // Ao trocar de tela, o foco vai para o título. Os efeitos da tela nova já rodaram, então o que
  // ela marcou como não gravado segura a atualização.
  useEffect(() => {
    if (rota.vez === 0) return;
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
    atualizarSePuder();
  }, [rota.vez]);

  return rota;
}

type Pagina = 'conversa' | 'orcamentos' | 'config' | 'edicao';

function paginaDe(endereco: string): { pagina: Pagina; parametro: string | null } {
  const config = /^#\/config(?:\/([^/]+))?$/.exec(endereco);
  if (config) return { pagina: 'config', parametro: config[1] ?? null };
  const edicao = /^#\/orcamento\/([^/]+)$/.exec(endereco);
  if (edicao?.[1]) return { pagina: 'edicao', parametro: edicao[1] };
  if (endereco === '#/orcamentos') return { pagina: 'orcamentos', parametro: null };
  return { pagina: 'conversa', parametro: endereco === '#/nova' ? 'nova' : null };
}

function Tela({ endereco, vez }: Rota) {
  const { pagina, parametro } = paginaDe(endereco);
  if (pagina === 'config') return <TelaConfig key={vez} voltar={parametro} />;
  if (pagina === 'edicao') {
    return <TelaOrcamento key={vez} id={parametro === 'novo' ? null : parametro} />;
  }
  if (pagina === 'orcamentos') return <Lista key={vez} />;
  return <TelaConversa key={vez} nova={parametro === 'nova'} />;
}

const ITENS = [
  { href: '#/nova', nome: 'Nova conversa', icone: 'compose', pagina: null },
  { href: '#/', nome: 'Conversa', icone: 'roller', pagina: 'conversa' },
  { href: '#/orcamentos', nome: 'Orçamentos', icone: 'file', pagina: 'orcamentos' },
  { href: '#/config', nome: 'Configurações', icone: 'sliders', pagina: 'config' },
] as const;

/** Menu fixo no computador e gaveta no celular. */
function useGaveta(
  abrir: RefObject<HTMLButtonElement | null>,
  fechar: RefObject<HTMLButtonElement | null>,
) {
  const [aberta, setAberta] = useState(false);
  const devolver = useRef(false);

  useEffect(() => {
    const larga = window.matchMedia(TELA_LARGA);
    const mudou = () => setAberta(false);
    larga.addEventListener('change', mudou);
    return () => larga.removeEventListener('change', mudou);
  }, []);

  useEffect(() => {
    if (aberta) {
      fechar.current?.focus();
      const tecla = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        devolver.current = true;
        setAberta(false);
      };
      document.addEventListener('keydown', tecla);
      return () => document.removeEventListener('keydown', tecla);
    }
    // Só depois de o resto da tela deixar de estar inerte.
    if (devolver.current) abrir.current?.focus();
    devolver.current = false;
    return undefined;
  }, [aberta, abrir, fechar]);

  const recolher = (voltarAoBotao: boolean) => {
    devolver.current = voltarAoBotao && aberta;
    setAberta(false);
  };
  return { aberta, mostrar: () => setAberta(true), recolher };
}

/** Revela o campo ao focar e quando o teclado muda a altura útil. */
function useCampoVisivel() {
  useEffect(() => {
    const janela = window.visualViewport;
    document.addEventListener('focusin', revelarCampo);
    janela?.addEventListener('resize', revelarCampo);
    return () => {
      document.removeEventListener('focusin', revelarCampo);
      janela?.removeEventListener('resize', revelarCampo);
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
  const rota = useRota();
  const botaoAbrir = useRef<HTMLButtonElement>(null);
  const botaoFechar = useRef<HTMLButtonElement>(null);
  const gaveta = useGaveta(botaoAbrir, botaoFechar);
  // Lido já no primeiro render: o menu recolhido nunca aparece aberto.
  const [recolhido, setRecolhido] = useState(lerMenuRecolhido);
  const [anuncio, setAnuncio] = useState('');
  useCampoVisivel();
  useEffect(() => registrarPwa(), []);
  useEffect(() => ouvirAnuncios(setAnuncio), []);

  const { pagina } = paginaDe(rota.endereco);
  // Sem troca de endereço não há novo título para receber o foco.
  const escolheu = (e: MouseEvent<HTMLAnchorElement>) =>
    gaveta.recolher(e.currentTarget.hash === (window.location.hash || '#/'));
  // Só no computador; o botão não existe na gaveta do celular.
  const alternarMenu = (e: MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.focus(); // o Safari não foca o botão clicado
    guardarMenuRecolhido(!recolhido);
    setRecolhido(!recolhido);
  };
  const classes = ['app', gaveta.aberta && 'gaveta', recolhido && 'recolhido'];

  return (
    <div className={classes.filter(Boolean).join(' ')}>
      <div className="lado" id="menu-lateral">
        <div className="lado-cabeca">
          <img src={MARCA} alt="" width={28} height={28} />
          <span>Kim Pinturas</span>
          <button
            type="button"
            className="icone recolher"
            aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'}
            aria-expanded={!recolhido}
            aria-controls="menu-lateral"
            onClick={alternarMenu}
          >
            <Icone nome="painel" />
          </button>
          <button
            type="button"
            className="icone fechar"
            ref={botaoFechar}
            aria-label="Fechar menu"
            onClick={() => gaveta.recolher(true)}
          >
            <Icone nome="x" />
          </button>
        </div>
        <nav aria-label="Principal">
          {ITENS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-current={item.pagina === pagina ? 'page' : undefined}
              onClick={escolheu}
            >
              <Icone nome={item.icone} />
              <span className="nome">{item.nome}</span>
            </a>
          ))}
        </nav>
      </div>
      <div className="veu" onClick={() => gaveta.recolher(true)} />

      <div className="coluna" inert={gaveta.aberta}>
        <header className="topo">
          <button
            type="button"
            className="icone"
            ref={botaoAbrir}
            aria-label="Abrir menu"
            aria-controls="menu-lateral"
            aria-expanded={gaveta.aberta}
            onClick={gaveta.mostrar}
          >
            <Icone nome="menu" />
          </button>
          <img src={MARCA} alt="" width={28} height={28} />
          <span>Kim Pinturas</span>
        </header>

        <main>
          {!online ? (
            <p className="faixa" role="status">
              Sem internet. Você pode criar, editar, salvar e gerar PDF; lojas, CEP e IA ficam
              indisponíveis.
            </p>
          ) : null}
          <Instalar />
          <Tela {...rota} />
          <div className="so-leitor" aria-live="polite">{anuncio}</div>
        </main>

        <footer>
          <p>
            Seus dados ficam só neste aparelho. A localização, o CEP, a rua desse CEP e a cidade vão
            para os serviços de mapa e de CEP quando você busca. Com a IA, o que você escreve, a obra,
            a cidade, os itens e as lojas vão para o provedor escolhido.
          </p>
          <p>
            Preços de referência: {REFERENCIA.fonte}, {REFERENCIA.mes}. Mapas e lojas:{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
              © colaboradores do OpenStreetMap
            </a>
          </p>
          <p>
            <a href="licencas-de-terceiros.txt" target="_blank" rel="noopener noreferrer">
              Licenças de terceiros
            </a>
          </p>
        </footer>
      </div>
    </div>
  );
}
