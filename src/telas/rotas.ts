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

/** Conserva a entrada original quando a pessoa cancela Voltar, Avançar ou um novo link. */
export function observarRota(podeSair: () => boolean, abrir: (endereco: string) => void): () => void {
  const { history } = window;
  const posicaoDaEntrada = (): number | undefined => {
    const estado = history.state as { posicaoOrcamento?: number } | null;
    return estado?.posicaoOrcamento;
  };
  const marcar = (posicaoOrcamento: number) => history.replaceState({ posicaoOrcamento }, '');
  let atual = posicaoDaEntrada() ?? 0;
  let comprimento = history.length;
  if (posicaoDaEntrada() === undefined) marcar(atual);
  let voltando = false;

  const ler = (evento: HashChangeEvent) => {
    if (voltando) {
      voltando = false;
      return;
    }
    const marcada = posicaoDaEntrada();
    const destino = marcada ?? atual + 1;
    if (!podeSair()) {
      const retorno = atual - destino;
      if (retorno !== 0 && (marcada !== undefined || history.length > comprimento)) {
        voltando = true;
        history.go(retorno);
      } else {
        history.replaceState({ posicaoOrcamento: atual }, '', evento.oldURL);
      }
      return;
    }
    atual = destino;
    comprimento = history.length;
    if (marcada === undefined) marcar(atual);
    abrir(window.location.hash);
  };
  window.addEventListener('hashchange', ler);
  return () => window.removeEventListener('hashchange', ler);
}
