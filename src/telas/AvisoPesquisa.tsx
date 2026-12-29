import { useState } from 'react';

export function AvisoPesquisa() {
  const [permissao, definir] = useState(() =>
    typeof Notification === 'undefined' ? null : Notification.permission,
  );
  return (
    <div className="nota">
      Pode trocar de aba. Mantenha esta página aberta até terminar.
      {permissao === 'default' ? (
        <button type="button" className="discreto" onClick={() => {
          void Notification.requestPermission().then(definir).catch(() => definir(null));
        }}>Avisar quando terminar</button>
      ) : (
        <span role="status">{permissao === 'granted'
          ? ' Notificações ativadas.'
          : ' Confira o resultado nesta página.'}</span>
      )}
    </div>
  );
}

export async function notificarPesquisa(mensagem: string) {
  if (typeof document === 'undefined' || !document.hidden) return;
  const titulo = document.title;
  document.title = mensagem;
  document.addEventListener('visibilitychange', () => { document.title = titulo; }, { once: true });
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const opcoes = { body: mensagem, data: { pagina: location.href } };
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
