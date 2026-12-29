// Instalação e atualização do aplicativo (PWA). O service worker está em public/sw.js.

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

/**
 * Registra o service worker. `aoHaverVersaoNova` recebe a função que a tela chama
 * quando o usuário aceitar; até lá a versão atual continua em uso.
 */
export function registrarPwa(aoHaverVersaoNova: (atualizar: () => void) => void): void {
  if (!('serviceWorker' in navigator)) return;
  const trabalhadores = navigator.serviceWorker;
  const recarregar = () => location.reload();
  let aceitou = false;
  let anterior = trabalhadores.controller;

  trabalhadores.addEventListener('controllerchange', () => {
    const atual = trabalhadores.controller;
    if (aceitou) recarregar();
    // Trocou por aceite em outra aba: oferece recarregar, sem forçar. A primeira instalação não
    // é uma versão nova, mesmo que o aviso dela chegue duas vezes (visto no WebKit).
    else if (anterior && atual !== anterior) aoHaverVersaoNova(recarregar);
    anterior = atual;
  });

  const oferecer = (novo: ServiceWorker) => {
    // Na primeira instalação o `claim` pode chegar antes do aviso de "installed".
    if (novo === trabalhadores.controller) return;
    aoHaverVersaoNova(() => {
      if (novo.state !== 'installed') {
        recarregar(); // já foi ativada em outra aba
        return;
      }
      aceitou = true;
      novo.postMessage({ tipo: 'ATIVAR' });
    });
  };

  const acompanhar = (novo: ServiceWorker | null) => {
    novo?.addEventListener('statechange', () => {
      // Sem controlador, é a primeira instalação.
      if (novo.state === 'installed' && trabalhadores.controller) oferecer(novo);
    });
  };

  trabalhadores
    .register('./sw.js')
    .then((registro) => {
      if (registro.waiting && trabalhadores.controller) oferecer(registro.waiting);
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
