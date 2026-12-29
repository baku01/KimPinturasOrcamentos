import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import {
  apagarRascunho,
  excluir,
  lerConfig,
  listar,
  listarRascunhos,
  observarOrcamentos,
} from '../armazenamento';
import { novoOrcamento } from '../padroes';
import { anunciar, focar, navegar, podeSair } from './comum';
import { encerrarPesquisa } from './conversa/pesquisas';
import { confirmar } from './Dialogo';
import { montarHistorico } from './historico';
import { animarSaida } from './movimento';

const lerHistorico = () =>
  montarHistorico(listar(), listarRascunhos(), novoOrcamento('', lerConfig().prestador));

const SEGURAR_MS = 500;
const TREMOR_PX = 10;

/** O toque longo também termina em clique: ele não pode abrir a conversa nem fechar o diálogo. */
function ignorarOClique(): void {
  const engolir = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const fim = new AbortController();
  const ouvir = { capture: true, signal: fim.signal };
  // O clique vem logo depois de soltar; um toque novo já é outra intenção.
  const soltou = () => setTimeout(() => fim.abort(), 300);
  window.addEventListener('click', engolir, ouvir);
  window.addEventListener('pointerup', soltou, ouvir);
  window.addEventListener('pointercancel', soltou, ouvir);
  window.addEventListener('pointerdown', () => fim.abort(), ouvir);
}

/** Segurar um item, com o dedo ou o mouse. Mover para rolar a lista desiste. */
function useSegurar(aoSegurar: (id: string, item: HTMLElement) => void) {
  const espera = useRef<{ prazo: ReturnType<typeof setTimeout>; x: number; y: number; agir: () => void } | null>(null);
  const desistir = () => {
    clearTimeout(espera.current?.prazo);
    espera.current = null;
  };
  useEffect(() => () => clearTimeout(espera.current?.prazo), []);

  return (id: string) => ({
    onPointerDown: (e: PointerEvent<HTMLAnchorElement>) => {
      desistir();
      if (!e.isPrimary || e.button !== 0) return;
      const item = e.currentTarget;
      const agir = () => {
        desistir();
        ignorarOClique();
        navigator.vibrate?.(15);
        aoSegurar(id, item);
      };
      espera.current = { prazo: setTimeout(agir, SEGURAR_MS), x: e.clientX, y: e.clientY, agir };
    },
    onPointerMove: (e: PointerEvent<HTMLAnchorElement>) => {
      const inicio = espera.current;
      if (inicio && Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > TREMOR_PX) desistir();
    },
    onPointerUp: desistir,
    onPointerCancel: desistir,
    onPointerLeave: desistir,
    // No Android, segurar um link abre o menu do navegador, às vezes antes do nosso prazo.
    onContextMenu: (e: MouseEvent<HTMLAnchorElement>) => {
      const nativo = e.nativeEvent;
      if (!(nativo instanceof window.PointerEvent) || nativo.pointerType === 'mouse') return;
      e.preventDefault();
      espera.current?.agir();
    },
  });
}

export function Historico({ aberto, escolher }: {
  aberto: string | null;
  escolher: (e: MouseEvent<HTMLAnchorElement>, id?: string) => void;
}) {
  const [{ itens, temMais }, setHistorico] = useState(lerHistorico);
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const parar = observarOrcamentos(() => {
      clearTimeout(espera);
      espera = setTimeout(() => setHistorico(lerHistorico()), 300);
    });
    return () => {
      parar();
      clearTimeout(espera);
    };
  }, []);

  const apagar = async (id: string, item: HTMLElement) => {
    const nome = item.textContent?.trim() ?? '';
    const aceitou = await confirmar({
      titulo: `Excluir “${nome}”?`,
      texto: 'A conversa e o orçamento saem deste aparelho. Não dá para desfazer.',
      acao: 'Excluir',
      perigo: true,
    });
    // A conversa aberta sai da tela antes: a resposta da IA que chegasse a gravaria de novo.
    if (!aceitou || (id === aberto && !(await podeSair()))) return;
    const linha = item.closest('li');
    if (linha) await animarSaida(linha);
    excluir(id);
    apagarRascunho(id);
    encerrarPesquisa(id);
    setHistorico(lerHistorico());
    anunciar(`${nome} foi excluído.`);
    if (id === aberto) navegar('/nova');
    else focar('titulo-historico');
  };
  const segurar = useSegurar((id, item) => void apagar(id, item));

  if (!itens.length) return null;
  return (
    <nav className="historico" aria-label="Histórico">
      <h2 id="titulo-historico" tabIndex={-1}>Orçamentos recentes</h2>
      <ul className="historico-lista">
        {itens.map(({ id, href, nome }) => (
          <li key={id}>
            <a
              href={href}
              title={nome}
              draggable={false}
              aria-current={id === aberto ? 'true' : undefined}
              aria-keyshortcuts="Delete"
              onClick={(e) => escolher(e, id)}
              onKeyDown={(e) => {
                if (e.key === 'Delete') void apagar(id, e.currentTarget);
              }}
              {...segurar(id)}
            >
              <span className="titulo-recente">{nome}</span>
            </a>
          </li>
        ))}
        {temMais ? <li><a href="#/orcamentos" onClick={escolher}>Ver todos</a></li> : null}
      </ul>
    </nav>
  );
}
