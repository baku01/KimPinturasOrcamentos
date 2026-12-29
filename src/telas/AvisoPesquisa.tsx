import { useState } from 'react';

async function pedirPermissao(): Promise<NotificationPermission | null> {
  try {
    // O Safari antigo responde por callback e devolve undefined: vale o estado atual.
    return (await Notification.requestPermission()) ?? Notification.permission;
  } catch {
    return null;
  }
}

export function AvisoPesquisa() {
  const [permissao, definir] = useState(() =>
    typeof Notification === 'undefined' ? null : Notification.permission,
  );
  return (
    <div className="nota">
      Pode trocar de aba. Mantenha esta página aberta até terminar.
      {permissao === 'default' ? (
        <button type="button" className="discreto" onClick={() => {
          void pedirPermissao().then(definir);
        }}>Avisar quando terminar</button>
      ) : (
        <span role="status">{permissao === 'granted'
          ? ' Notificações ativadas.'
          : ' Confira o resultado nesta página.'}</span>
      )}
    </div>
  );
}

// O título de antes do aviso. Dois avisos com a aba escondida não podem guardar um ao outro.
let tituloDaAba: string | null = null;

function devolverTitulo() {
  if (document.hidden || tituloDaAba === null) return;
  document.title = tituloDaAba;
  tituloDaAba = null;
  document.removeEventListener('visibilitychange', devolverTitulo);
}

function avisarNoTitulo(mensagem: string) {
  if (tituloDaAba === null) {
    tituloDaAba = document.title;
    document.addEventListener('visibilitychange', devolverTitulo);
  }
  document.title = mensagem;
}

/** Avisa só quem está em outra aba ou app. `pagina` é a tela que o toque no aviso procura. */
export async function notificarFim(mensagem: string, pagina = location.href) {
  if (typeof document === 'undefined' || !document.hidden) return;
  avisarNoTitulo(mensagem);
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    // Com a mesma `tag`, o aviso novo substitui o anterior em vez de empilhar.
    const opcoes = { body: mensagem, tag: 'pedido-ia', data: { pagina } };
    const registro = await navigator.serviceWorker?.getRegistration();
    if (registro?.active) {
      await registro.showNotification('Kim Pinturas', opcoes);
    } else {
      const aviso = new Notification('Kim Pinturas', opcoes);
      aviso.onclick = () => { window.focus(); aviso.close(); };
    }
  } catch {
    // O título da aba continua sinalizando o fim mesmo sem notificação do sistema.
  }
}
