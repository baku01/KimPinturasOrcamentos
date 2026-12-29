import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent, RefObject } from 'react';
import { guardarMenuRecolhido, lerMenuRecolhido } from './armazenamento';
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
import { Historico } from './telas/MenuHistorico';
import { Privacidade } from './telas/Privacidade';
import { TelaOrcamento } from './telas/Orcamento';

const MARCA = 'icones/icone-192.png';
const TELA_LARGA = '(min-width: 64rem)';

interface Rota {
  endereco: string;
  vez: number; // muda a cada troca de tela, para remontar
}

function useRota(aoNavegar: (voltarAoBotao: boolean) => void): Rota {
  // Lido só no `hashchange`: trocar o endereço ao salvar não remonta a tela.
  const [rota, setRota] = useState(() => ({ endereco: window.location.hash, vez: 0 }));
  useEffect(() => {
    const ler = (evento: HashChangeEvent) => {
      if (!podeSair()) {
        window.history.replaceState(null, '', evento.oldURL);
        return;
      }
      aoNavegar(false);
      abrirTela();
      setRota(({ vez }) => ({ endereco: window.location.hash, vez: vez + 1 }));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', ler);
    return () => window.removeEventListener('hashchange', ler);
  }, [aoNavegar]);

  // Ao trocar de tela, o foco vai para o título. Os efeitos da tela nova já rodaram, então o que
  // ela marcou como não gravado segura a atualização.
  useEffect(() => {
    if (rota.vez === 0) return;
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
    atualizarSePuder();
  }, [rota.vez]);

  return rota;
}

type Pagina = 'conversa' | 'orcamentos' | 'config' | 'edicao' | 'privacidade';

function lerId(segmento: string): string {
  try {
    return decodeURIComponent(segmento);
  } catch {
    return segmento;
  }
}

function paginaDe(endereco: string): { pagina: Pagina; parametro: string | null } {
  const config = /^#\/config(?:\/([^/]+))?$/.exec(endereco);
  if (config) return { pagina: 'config', parametro: config[1] ?? null };
  const edicao = /^#\/orcamento\/([^/]+)$/.exec(endereco);
  if (edicao?.[1]) return { pagina: 'edicao', parametro: edicao[1] === 'novo' ? null : lerId(edicao[1]) };
  const conversa = /^#\/conversa\/([^/]+)$/.exec(endereco);
  if (conversa?.[1]) return { pagina: 'conversa', parametro: lerId(conversa[1]) };
  if (endereco === '#/orcamentos') return { pagina: 'orcamentos', parametro: null };
  if (endereco === '#/privacidade') return { pagina: 'privacidade', parametro: null };
  return { pagina: 'conversa', parametro: null };
}

type MostrarOrcamento = (id: string, nome?: string) => void;

function Tela({ endereco, vez, mostrarOrcamento }: Rota & { mostrarOrcamento: MostrarOrcamento }) {
  const { pagina, parametro } = paginaDe(endereco);
  if (pagina === 'config') return <TelaConfig key={vez} voltar={parametro} />;
  if (pagina === 'edicao') {
    return <TelaOrcamento key={vez} id={parametro} mostrarOrcamento={mostrarOrcamento} />;
  }
  if (pagina === 'orcamentos') return <Lista key={vez} />;
  if (pagina === 'privacidade') return <Privacidade key={vez} />;
  return (
    <TelaConversa key={vez} nova={endereco === '#/nova'} id={parametro} mostrarOrcamento={mostrarOrcamento} />
  );
}

const PRINCIPAL = [
  { href: '#/nova', nome: 'Nova conversa', icone: 'compose', pagina: null },
  { href: '#/', nome: 'Conversa', icone: 'roller', pagina: 'conversa' },
  { href: '#/orcamentos', nome: 'Orçamentos', icone: 'file', pagina: 'orcamentos' },
] as const;

const PREFERENCIAS = [
  { href: '#/privacidade', nome: 'Privacidade e fontes', icone: 'escudo', pagina: 'privacidade' },
  { href: '#/config', nome: 'Configurações', icone: 'sliders', pagina: 'config' },
] as const;

const telaLarga = () => window.matchMedia(TELA_LARGA).matches;

function observarLargura(mudou: () => void) {
  const consulta = window.matchMedia(TELA_LARGA);
  consulta.addEventListener('change', mudou);
  return () => consulta.removeEventListener('change', mudou);
}

/** Menu fixo no computador e gaveta no celular. */
function useGaveta(
  abrir: RefObject<HTMLButtonElement | null>,
  fechar: RefObject<HTMLButtonElement | null>,
) {
  const [aberta, setAberta] = useState(false);
  const devolver = useRef(false);

  useEffect(() => observarLargura(() => setAberta(false)), []);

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

  const recolher = useCallback((voltarAoBotao: boolean) => {
    devolver.current = voltarAoBotao && aberta;
    setAberta(false);
  }, [aberta]);
  return { aberta, mostrar: () => setAberta(true), recolher };
}

/** Revela o campo ao focar e quando o teclado muda a altura útil. */
function useCampoVisivel() {
  useEffect(() => {
    const janela = window.visualViewport;
    document.addEventListener('focusin', revelarCampo);
    const ajustarAltura = () => {
      if (janela) {
        document.documentElement.style.setProperty('--altura-visivel', `${janela.height}px`);
      }
      revelarCampo();
    };
    ajustarAltura();
    janela?.addEventListener('resize', ajustarAltura);
    return () => {
      document.removeEventListener('focusin', revelarCampo);
      janela?.removeEventListener('resize', ajustarAltura);
      document.documentElement.style.removeProperty('--altura-visivel');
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
  const botaoAbrir = useRef<HTMLButtonElement>(null);
  const botaoFechar = useRef<HTMLButtonElement>(null);
  const gaveta = useGaveta(botaoAbrir, botaoFechar);
  const rota = useRota(gaveta.recolher);
  const { vez } = rota;
  const larga = useSyncExternalStore(observarLargura, telaLarga, () => true);
  const [aberto, setAberto] = useState<{ vez: number; id: string; nome?: string }>();
  const mostrarOrcamento = useCallback<MostrarOrcamento>((id, nome) => {
    setAberto({ vez, id, nome });
  }, [vez]);
  // Lido já no primeiro render: o menu recolhido nunca aparece aberto.
  const [recolhido, setRecolhido] = useState(lerMenuRecolhido);
  const [anuncio, setAnuncio] = useState('');
  useCampoVisivel();
  useEffect(() => registrarPwa(), []);
  useEffect(() => ouvirAnuncios(setAnuncio), []);

  const { pagina } = paginaDe(rota.endereco);
  const atual = aberto?.vez === vez ? aberto : null;
  const nomeNoTopo = (pagina === 'conversa' && atual?.nome) || 'Kim Pinturas';
  const escolheu = (e: MouseEvent<HTMLAnchorElement>, id?: string) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const mesmo = id === undefined
      ? e.currentTarget.hash === (window.location.hash || '#/')
      : id === atual?.id;
    if (!mesmo) return;
    e.preventDefault();
    gaveta.recolher(true);
  };
  const faixaRecolhida = larga && recolhido;
  const linkDoMenu = (item: typeof PRINCIPAL[number] | typeof PREFERENCIAS[number]) => (
    <a
      key={item.href}
      href={item.href}
      aria-current={item.pagina === pagina ? 'page' : undefined}
      onClick={escolheu}
    >
      <Icone nome={item.icone} />
      <span className="nome">{item.nome}</span>
    </a>
  );
  // Só no computador; o botão não existe na gaveta do celular.
  const alternarMenu = (e: MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.focus(); // o Safari não foca o botão clicado
    guardarMenuRecolhido(!recolhido);
    setRecolhido(!recolhido);
  };
  const classes = ['app', gaveta.aberta && 'gaveta', recolhido && 'recolhido', pagina === 'conversa' && 'com-topo'];

  return (
    <div className={classes.filter(Boolean).join(' ')}>
      <div className="lado" id="menu-lateral" inert={!larga && !gaveta.aberta}>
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
          {PRINCIPAL.filter((item) => item.pagina !== 'conversa' || faixaRecolhida).map(linkDoMenu)}
        </nav>
        {(larga ? !recolhido : gaveta.aberta) ? (
          <Historico aberto={atual?.id ?? null} escolher={escolheu} />
        ) : null}
        <nav className="lado-pe" aria-label="Preferências">
          {PREFERENCIAS.map(linkDoMenu)}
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
          <span className="topo-nome" title={nomeNoTopo}>{nomeNoTopo}</span>
          <a href="#/nova" className="icone" aria-label="Nova conversa" title="Nova conversa">
            <Icone nome="compose" />
          </a>
        </header>

        <main>
          {!online ? (
            <p className="faixa" role="status">
              Sem internet. Você pode criar, editar, salvar e gerar PDF.
              {' '}{pagina === 'conversa' ? 'Lojas e CEP' : 'Lojas, CEP e IA'} ficam indisponíveis.
            </p>
          ) : null}
          <Instalar />
          <Tela {...rota} mostrarOrcamento={mostrarOrcamento} />
          <div className="so-leitor" aria-live="polite">{anuncio}</div>
        </main>
      </div>
    </div>
  );
}
