// Instalação e atualização do aplicativo (PWA). O service worker está em public/sw.js.
import { haOQuePerder } from './telas/comum';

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

// Texto não enviado, chave digitada e cotação por aplicar só existem na memória da tela.
let telaTocada = false;
let versaoNova: (() => void) | null = null; // o que fazer quando chegar a hora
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

function recarregar(): void {
  if (recarregou) return;
  recarregou = true;
  location.reload();
}

/** A troca de tela foi aceita: o que se tocou antes não conta contra a tela nova. */
export function abrirTela(): void {
  telaTocada = false;
}

/**
 * A única decisão de hora: tela intocada, nenhum pedido à IA e rascunho gravado. Sem isso,
 * espera calado. Com `haOQuePerder` falso o `beforeunload` está fora e nada pergunta.
 */
export function atualizarSePuder(): void {
  if (!telaTocada && !haOQuePerder()) versaoNova?.();
}

/** Registra o service worker e aplica sozinho as versões novas. */
export function registrarPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  const trabalhadores = navigator.serviceWorker;
  let ativadaAqui = false;
  let anterior = trabalhadores.controller;

  const esperarAHora = (aplicar: () => void) => {
    versaoNova = aplicar;
    atualizarSePuder();
  };

  trabalhadores.addEventListener('controllerchange', () => {
    const atual = trabalhadores.controller;
    // A primeira instalação não é versão nova, mesmo que o aviso dela chegue em dobro (WebKit).
    const trocou = anterior !== null && atual !== anterior;
    anterior = atual;
    if (ativadaAqui) {
      // A hora já foi escolhida ao mandar ativar: só o que surgiu no meio segura.
      ativadaAqui = false;
      if (haOQuePerder()) versaoNova = recarregar;
      else recarregar();
    } else if (trocou) {
      esperarAHora(recarregar); // outra aba ativou
    }
  });

  const preparar = (novo: ServiceWorker) => {
    // Na primeira instalação o `claim` pode chegar antes do aviso de "installed".
    if (novo === trabalhadores.controller) return;
    esperarAHora(() => {
      if (novo.state !== 'installed') {
        recarregar(); // já foi ativada em outra aba
        return;
      }
      ativadaAqui = true;
      novo.postMessage({ tipo: 'ATIVAR' });
    });
  };

  const acompanhar = (novo: ServiceWorker | null) => {
    novo?.addEventListener('statechange', () => {
      // Sem controlador, é a primeira instalação.
      if (novo.state === 'installed' && trabalhadores.controller) preparar(novo);
    });
  };

  trabalhadores
    .register('./sw.js')
    .then((registro) => {
      if (registro.waiting && trabalhadores.controller) preparar(registro.waiting);
      acompanhar(registro.installing);
      registro.addEventListener('updatefound', () => acompanhar(registro.installing));
      // App instalado volta do segundo plano sem navegar: procura versão nova.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registro.update().catch(() => {});
      });
    })
    .catch(() => {
      // Sem service worker o aplicativo funciona normalmente, só não abre offline.
    });
}
