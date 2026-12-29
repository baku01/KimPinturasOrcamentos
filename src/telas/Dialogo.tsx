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

/** O diálogo já fechou: sai da fila antes de responder, porque a resposta pode abrir outro. */
function concluir(item: ItemDaFila, aceitou: boolean): void {
  if (fila[0] !== item) return;
  fila.shift();
  notificar();
  item.resolver(aceitou);
}

export function Dialogos() {
  const atual = useSyncExternalStore(assinar, atualDaFila, semDialogo);
  // A chave dá um elemento novo a cada pedido: o anterior termina a animação de saída invisível.
  return atual ? <Dialogo key={atual.id} item={atual} /> : null;
}

function Dialogo({ item }: { item: ItemDaFila }) {
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const botaoCancelarRef = useRef<HTMLButtonElement>(null);
  const botaoAcaoRef = useRef<HTMLButtonElement>(null);
  const origemRef = useRef<HTMLElement | null>(null);
  const respondidoRef = useRef(false);
  const idTitulo = useId();
  const idTexto = useId();

  useEffect(() => {
    const el = dialogoRef.current;
    if (!el || el.open) return;
    origemRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el.showModal();
    const alvo = item.perigo ? botaoCancelarRef.current : botaoAcaoRef.current;
    alvo?.focus({ preventScroll: true });
  }, [item]);

  const responder = async (aceitou: boolean) => {
    if (respondidoRef.current) return;
    respondidoRef.current = true;
    const el = dialogoRef.current;
    if (el?.open) {
      await animarSaida(el);
      el.close();
    }
    // O foco volta antes da resposta, para a tela poder levá-lo a outro lugar em seguida.
    const origem = origemRef.current;
    if (origem?.isConnected) origem.focus({ preventScroll: true });
    concluir(item, aceitou);
  };

  return (
    <dialog
      ref={dialogoRef}
      className="dialogo"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={idTitulo}
      aria-describedby={item.texto ? idTexto : undefined}
      onCancel={(e) => {
        e.preventDefault();
        void responder(false);
      }}
      // O navegador pode fechar sem passar pelo `cancel` (Esc duas vezes no Chrome).
      onClose={() => void responder(false)}
      onClick={(e) => {
        if (e.target === dialogoRef.current) void responder(false);
      }}
    >
      <div className="dialogo-corpo">
        <h2 id={idTitulo}>{item.titulo}</h2>
        {item.texto ? <p id={idTexto}>{item.texto}</p> : null}
        <div className="dialogo-acoes">
          <button
            ref={botaoCancelarRef}
            type="button"
            onClick={() => void responder(false)}
          >
            {item.cancelar ?? 'Cancelar'}
          </button>
          <button
            ref={botaoAcaoRef}
            type="button"
            className={item.perigo ? 'perigo-solido' : 'principal'}
            onClick={() => void responder(true)}
          >
            {item.acao}
          </button>
        </div>
      </div>
    </dialog>
  );
}
