type Pagina = 'conversa' | 'orcamentos' | 'config' | 'edicao' | 'privacidade';

function lerId(segmento: string): string {
  try {
    return decodeURIComponent(segmento);
  } catch {
    return segmento;
  }
}

export function paginaDe(endereco: string): { pagina: Pagina; parametro: string | null } {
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

export const enderecoDeEdicao = (id: string): string =>
  `/orcamento/${id === 'novo' ? '%6Eovo' : encodeURIComponent(id)}`;

export const enderecoDaConversa = (id: string): string => `/conversa/${encodeURIComponent(id)}`;

/** Ao recusar, a entrada visitada passa a apontar para a tela que ficou aberta. */
export function observarRota(
  podeSair: () => boolean | Promise<boolean>,
  abrir: (endereco: string) => void,
  recusar: () => void,
): () => void {
  let perguntando = false;
  let destinoPendente = '';
  const ler = (evento: HashChangeEvent) => {
    const destino = window.location.hash;
    if (perguntando) {
      destinoPendente = destino;
      window.history.replaceState(null, '', evento.oldURL);
      return;
    }
    const decisao = podeSair();
    if (typeof decisao === 'boolean') {
      if (!decisao) {
        // O endereço antes da navegação já inclui qualquer id adotado na tela aberta.
        window.history.replaceState(null, '', evento.oldURL);
        recusar();
        return;
      }
      abrir(destino);
      return;
    }
    perguntando = true;
    destinoPendente = destino;
    window.history.replaceState(null, '', evento.oldURL);
    void decisao.then((aceitou) => {
      perguntando = false;
      const alvo = destinoPendente;
      destinoPendente = '';
      if (!aceitou) {
        recusar();
        return;
      }
      window.history.replaceState(null, '', alvo);
      abrir(alvo);
    });
  };
  window.addEventListener('hashchange', ler);
  return () => window.removeEventListener('hashchange', ler);
}
