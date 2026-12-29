// Instalação e atualização do aplicativo (PWA). O service worker está em public/sw.js.
import { haPendenciaDeAtualizacao } from './telas/comum';

interface PedidoDeInstalacao extends Event {
  prompt(): Promise<unknown>;
}

type Instalar = (() => Promise<void>) | null;

let pedido: PedidoDeInstalacao | null = null;
const ouvintes = new Set<(instalar: Instalar) => void>();

async function instalar(): Promise<void> {
  const atual = pedido;
  if (!atual) return;
  pedido = null; // o navegador só aceita um prompt por evento
  try {
    await atual.prompt();
  } finally {
    avisarTodos();
  }
}

function avisarTodos(): void {
  for (const avisar of ouvintes) avisar(pedido ? instalar : null);
}

// Registrado ao carregar o módulo: o evento pode chegar antes de a tela montar.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (evento) => {
    evento.preventDefault();
    pedido = evento as PedidoDeInstalacao;
    avisarTodos();
  });
  window.addEventListener('appinstalled', () => {
    pedido = null;
    avisarTodos();
  });
}

/** Avisa já e a cada mudança se há como instalar. Devolve a função que cancela. */
export function observarInstalacao(avisar: (instalar: Instalar) => void): () => void {
  ouvintes.add(avisar);
  avisar(pedido ? instalar : null);
  return () => {
    ouvintes.delete(avisar);
  };
}

/** No iOS não há prompt: a tela deve orientar "Adicionar à Tela de Início". */
export function ehIosNaoInstalado(): boolean {
  const aparelho = navigator.userAgent;
  // O iPad recente se apresenta como Mac, mas tem tela de toque.
  const ios =
    /iPad|iPhone|iPod/.test(aparelho) ||
    (aparelho.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const instalado =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
  return ios && !instalado;
}

// --- Atualização: automática, no primeiro momento em que recarregar não perde nada ---------

const TEMPO_ESCONDIDA = 30 * 60 * 1000;
const CAMPO_DE_DIGITAR =
  'textarea, input:is(:not([type]), [type="text"], [type="search"], [type="url"], ' +
  '[type="tel"], [type="email"], [type="password"], [type="number"])';
let telaTocada = false;
let telaSeguraAoVoltar = false;
let registro: ServiceWorkerRegistration | null = null;
let recargaPendente = false;
let recarregou = false;

// Ao carregar o módulo, para não perder o primeiro toque. `click` cobre o leitor de tela, que
// pode acionar botões sem `pointerdown` nem tecla.
if (typeof window !== 'undefined') {
  const tocar = () => {
    telaTocada = true;
  };
  for (const tipo of ['pointerdown', 'keydown', 'input', 'click']) {
    window.addEventListener(tipo, tocar, true);
  }
}

function focoEmOutroCampo(): boolean {
  const campo = document.activeElement;
  return !!campo && campo.id !== 'campo-conversa' &&
    (campo.matches(CAMPO_DE_DIGITAR) || (campo as HTMLElement).isContentEditable);
}

function haEdicaoEmCurso(): boolean {
  return haPendenciaDeAtualizacao() || focoEmOutroCampo();
}

export function declararTelaSeguraAoVoltar(segura: boolean): void {
  telaSeguraAoVoltar = segura;
}

/** A troca de tela foi aceita: o que se tocou antes não conta contra a tela nova. */
export function abrirTela(): void {
  telaTocada = false;
  telaSeguraAoVoltar = false;
}

/** A mesma decisão vale antes de ativar e antes de recarregar. */
export function atualizarSePuder(): void {
  if (recarregou || telaTocada || haEdicaoEmCurso()) return;
  if (recargaPendente) {
    recarregou = true;
    location.reload();
    return;
  }
  const espera = registro?.waiting;
  if (!espera || espera.state !== 'installed') return;
  const controlador = navigator.serviceWorker.controller;
  if (!controlador || espera === controlador) return;
  try {
    espera.postMessage({ tipo: 'ATIVAR' });
  } catch {
    // Se ainda estiver em espera, a próxima retomada ou troca de tela tenta de novo.
  }
}

/** Registra o service worker e aplica sozinho as versões novas. */
export function registrarPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  const trabalhadores = navigator.serviceWorker;
  let anterior = trabalhadores.controller;

  trabalhadores.addEventListener('controllerchange', () => {
    const atual = trabalhadores.controller;
    if (!atual) return;
    // A primeira instalação não é versão nova, mesmo que o aviso dela chegue em dobro (WebKit).
    const trocou = anterior !== null && atual !== anterior;
    anterior = atual;
    if (trocou) {
      recargaPendente = true;
      atualizarSePuder();
    }
  });

  const acompanhar = (novo: ServiceWorker | null) => {
    novo?.addEventListener('statechange', () => {
      if (novo.state === 'installed') atualizarSePuder();
    });
  };

  let escondidaDesde = document.visibilityState === 'hidden' ? Date.now() : null;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      escondidaDesde ??= Date.now();
    } else if (document.visibilityState === 'visible') {
      const passouOIntervalo = escondidaDesde !== null && Date.now() - escondidaDesde >= TEMPO_ESCONDIDA;
      escondidaDesde = null;
      if (passouOIntervalo && telaSeguraAoVoltar && !haEdicaoEmCurso()) {
        telaTocada = false;
      }
      atualizarSePuder();
      // App instalado volta do segundo plano sem navegar: procura versão nova.
      registro?.update().catch(() => {});
    }
  });

  trabalhadores.register('./sw.js')
    .then((novoRegistro) => {
      registro = novoRegistro;
      acompanhar(novoRegistro.installing);
      novoRegistro.addEventListener('updatefound', () => acompanhar(novoRegistro.installing));
      atualizarSePuder();
    })
    .catch(() => {
      // Sem service worker o aplicativo funciona normalmente, só não abre offline.
    });
}
