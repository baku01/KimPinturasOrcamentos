// Diálogo de confirmação do aplicativo (substitui `window.confirm` nativo).
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { animarSaida } from './movimento';

export interface PedidoConfirmacao {
  titulo: string;
  texto?: string;
  acao: string;
  cancelar?: string;
  perigo?: boolean;
}

interface ItemDaFila extends PedidoConfirmacao {
  id: number;
  resolver: (aceitou: boolean) => void;
}

let proximoId = 1;
const fila: ItemDaFila[] = [];
const ouvintes = new Set<() => void>();

function notificar(): void {
  for (const avisar of ouvintes) avisar();
}

function assinar(avisar: () => void): () => void {
  ouvintes.add(avisar);
  return () => {
    ouvintes.delete(avisar);
  };
}

const atualDaFila = (): ItemDaFila | null => fila[0] ?? null;
const semDialogo = (): ItemDaFila | null => null;

export function temDialogoAberto(): boolean {
  return fila.length > 0;
}

/**
 * Abre um diálogo acessível e resolve `true` se o usuário confirmar ou `false` se cancelar.
 * Pedidos simultâneos entram em fila, sem perder nenhum nem travar o anterior.
 */
export function confirmar(pedido: PedidoConfirmacao): Promise<boolean> {
  return new Promise((resolver) => {
    fila.push({ ...pedido, id: proximoId++, resolver });
    if (fila.length === 1) notificar();
  });
}

/** Limpa a fila em testes ou desmontagem; cancela todos os pedidos pendentes. */
export function limparDialogos(): void {
  while (fila.length > 0) {
    const item = fila.shift();
    item?.resolver(false);
  }
  notificar();
}

export function Dialogos() {
  const atual = useSyncExternalStore(assinar, atualDaFila, semDialogo);
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const botaoCancelarRef = useRef<HTMLButtonElement>(null);
  const botaoAcaoRef = useRef<HTMLButtonElement>(null);
  const origemRef = useRef<HTMLElement | null>(null);
  const saindoRef = useRef(false);
  const idTitulo = useId();
  const idTexto = useId();

  useEffect(() => {
    const el = dialogoRef.current;
    if (!el || !atual) return;
    saindoRef.current = false;
    delete el.dataset.saindo;
    origemRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open && typeof el.showModal === 'function') {
      el.showModal();
    }
    const alvo = atual.perigo ? botaoCancelarRef.current : botaoAcaoRef.current;
    alvo?.focus({ preventScroll: true });
  }, [atual]);

  if (!atual) return null;

  const responder = (aceitou: boolean) => {
    if (saindoRef.current) return;
    saindoRef.current = true;
    const item = fila.shift();
    const origem = origemRef.current;
    const el = dialogoRef.current;

    // Devolve o foco ao elemento de origem antes de resolver, para que a tela possa
    // redirecionar o foco logo depois caso o item tenha sido removido.
    if (origem?.isConnected) origem.focus({ preventScroll: true });
    item?.resolver(aceitou);

    const finalizar = () => {
      if (el?.open && typeof el.close === 'function') el.close();
      saindoRef.current = false;
      notificar();
    };

    if (el) {
      void animarSaida(el).then(finalizar);
    } else {
      finalizar();
    }
  };

  return (
    <dialog
      ref={dialogoRef}
      className="dialogo"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={idTitulo}
      aria-describedby={atual.texto ? idTexto : undefined}
      onCancel={(e) => {
        e.preventDefault();
        responder(false);
      }}
      onClick={(e) => {
        if (e.target === dialogoRef.current) responder(false);
      }}
    >
      <div className="dialogo-corpo">
        <h2 id={idTitulo}>{atual.titulo}</h2>
        {atual.texto ? <p id={idTexto}>{atual.texto}</p> : null}
        <div className="dialogo-acoes">
          <button
            ref={botaoCancelarRef}
            type="button"
            onClick={() => responder(false)}
          >
            {atual.cancelar ?? 'Cancelar'}
          </button>
          <button
            ref={botaoAcaoRef}
            type="button"
            className={atual.perigo ? 'perigo-solido' : 'principal'}
            onClick={() => responder(true)}
          >
            {atual.acao}
          </button>
        </div>
      </div>
    </dialog>
  );
}
