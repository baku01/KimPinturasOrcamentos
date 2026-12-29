import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent, RefObject } from 'react';
import { usePesquisas } from './telas/conversa/pesquisas';
import { faltasDoPerfil } from './telas/perfil';
import { guardarMenuRecolhido, lerMenuRecolhido, lerConfig } from './armazenamento';
import {
  abrirTela,
  atualizarSePuder,
  ehIosNaoInstalado,
  observarInstalacao,
} from './pwa';
import { ouvirAnuncios, podeSair, revelarCampo, useOnline } from './telas/comum';
import { TelaConfig } from './telas/Config';
import { TelaConversa } from './telas/conversa/Conversa';
import { Dialogos } from './telas/Dialogo';
import { Icone } from './telas/icones';
import { Lista } from './telas/Lista';
import { Historico } from './telas/MenuHistorico';
import { Privacidade } from './telas/Privacidade';
import { TelaOrcamento } from './telas/Orcamento';
import { observarRota, paginaDe } from './telas/rotas';

const MARCA = 'icones/icone-192.png';
const TELA_LARGA = '(min-width: 64rem)';

interface Rota {
  endereco: string;
  vez: number; // muda a cada troca de tela, para remontar
}

function useRota(recolher: (voltarAoBotao: boolean) => void): Rota {
  // Lido só no `hashchange`: trocar o endereço ao salvar não remonta a tela.
  const [rota, setRota] = useState(() => ({ endereco: window.location.hash, vez: 0 }));
  useEffect(() => observarRota(podeSair, (endereco) => {
    recolher(false);
    abrirTela();
    setRota(({ vez }) => ({ endereco, vez: vez + 1 }));
    window.scrollTo(0, 0);
  }, () => recolher(true)), [recolher]);

  // Ao trocar de tela, o foco vai para o título. Os efeitos da tela nova já rodaram, então o que
  // ela marcou como não gravado segura a atualização.
  useEffect(() => {
    if (rota.vez === 0) return;
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
    atualizarSePuder();
  }, [rota.vez]);

  return rota;
}

type MostrarOrcamento = (id: string, nome?: string, editar?: () => void) => void;

// Abrir o menu ou perder a rede não refaz as contas da tela aberta.
const Tela = memo(function Tela({ endereco, vez, mostrarOrcamento }: Rota & {
  mostrarOrcamento: MostrarOrcamento;
}) {
  const { pagina, parametro } = paginaDe(endereco);
  if (pagina === 'config') return <TelaConfig key={vez} voltar={parametro} />;
  if (pagina === 'edicao') {
    return <TelaOrcamento key={vez} id={parametro} mostrarOrcamento={mostrarOrcamento} />;
  }
  if (pagina === 'orcamentos') return <Lista key={vez} />;
  if (pagina === 'privacidade') return <Privacidade key={vez} />;
  const faltas = faltasDoPerfil(lerConfig().perfil);
  if (faltas.length) {
    return (
      <section className="cartao bloco-cartao">
        <h1 tabIndex={-1}>Configure seu orçamento</h1>
        <p>Antes de conversar, informe os dados que faltam em Configurações.</p>
        <ul>{faltas.map(falta => <li key={falta}>{falta}</li>)}</ul>
        <a className="botao principal largo" href="#/config">Configurar meu trabalho</a>
      </section>
    );
  }
  return (
    <TelaConversa
      key={vez}
      endereco={endereco}
      nova={endereco === '#/nova'}
      id={parametro}
      mostrarOrcamento={mostrarOrcamento}
    />
  );
});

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

function Anuncios() {
  const [anuncio, setAnuncio] = useState('');
  useEffect(() => ouvirAnuncios(setAnuncio), []);
  return <div className="so-leitor" aria-live="polite">{anuncio}</div>;
}

function AtalhosDePesquisa({ conversaAtual }: { conversaAtual: string | null }) {
  const pesquisas = usePesquisas();
  return [...pesquisas.values()].filter(p => p.id !== conversaAtual).map(p => (
    <a key={p.id} href={`#/conversa/${encodeURIComponent(p.id)}`} className="botao largo">
      {p.controle ? 'Cotando materiais' : p.erro ? 'Cotação interrompida' : 'Cotação pronta'} · {p.cidade}
    </a>
  ));
}

export function App() {
  const online = useOnline();
  const botaoAbrir = useRef<HTMLButtonElement>(null);
  const botaoFechar = useRef<HTMLButtonElement>(null);
  const gaveta = useGaveta(botaoAbrir, botaoFechar);
  const rota = useRota(gaveta.recolher);
  const { vez } = rota;
  const larga = useSyncExternalStore(observarLargura, telaLarga, () => true);
  const [aberto, setAberto] = useState<{ vez: number; id: string; nome?: string; editar?: () => void }>();
  const mostrarOrcamento = useCallback<MostrarOrcamento>((id, nome, editar) => {
    setAberto({ vez, id, nome, editar });
  }, [vez]);
  // Lido já no primeiro render: o menu recolhido nunca aparece aberto.
  const [recolhido, setRecolhido] = useState(lerMenuRecolhido);
  useCampoVisivel();

  const { pagina, parametro } = paginaDe(rota.endereco);
  const atual = aberto?.vez === vez ? aberto : null;
  const tituloDaConversa = pagina === 'conversa' ? atual?.nome : undefined;
  const nomeNoTopo = tituloDaConversa || 'Kim Pinturas';
  const escolheu = (e: MouseEvent<HTMLAnchorElement>, id?: string) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const hash = window.location.hash;
    const conversaJaNaTela = pagina === 'conversa' &&
      (parametro === null || atual !== null || hash !== rota.endereco);
    const mesmo = id === undefined
      ? (conversaJaNaTela && e.currentTarget.hash === '#/') || e.currentTarget.hash === (hash || '#/')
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
          {pagina === 'conversa' && atual?.editar ? (
            <button type="button" className="topo-nome discreto editar-titulo"
              onClick={atual.editar} title={nomeNoTopo} aria-label={`Editar título da conversa: ${nomeNoTopo}`}>
              <span>{nomeNoTopo}</span><Icone nome="pencil" />
            </button>
          ) : pagina === 'conversa' && !tituloDaConversa ? (
            <span className="topo-marca">
              <img src={MARCA} alt="Kim Pinturas" width={36} height={36} />
            </span>
          ) : <span className="topo-nome" title={nomeNoTopo}>{nomeNoTopo}</span>}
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
          <AtalhosDePesquisa conversaAtual={pagina === 'conversa' ? atual?.id ?? null : null} />
          <Tela {...rota} mostrarOrcamento={mostrarOrcamento} />
          <Anuncios />
        </main>
      </div>
      <Dialogos />
    </div>
  );
}
