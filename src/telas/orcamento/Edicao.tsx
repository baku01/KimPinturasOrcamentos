// As seções da edição avançada: na tela própria ou na janela que abre por cima da conversa.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { calcular } from '../../calculo';
import type { Coordenadas, Loja, Orcamento, Resultado } from '../../tipos';
import { irAte, irPara, podeInterromperIa, textoDoTotal } from '../comum';
import { Icone } from '../icones';
import type { OrigemDaPosicao } from '../Localizar';
import { animarSaida } from '../movimento';
import { ValorAnimado } from '../ValorAnimado';
import { Ambientes } from './Ambientes';
import { ClienteRegiao } from './ClienteRegiao';
import { Custos } from './Custos';
import { Ia } from './Ia';
import { Lojas } from './Lojas';
import { Resumo } from './Resumo';
import { Servicos } from './Servicos';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

const ETAPAS = [
  ['sec-regiao', 'Região'],
  ['sec-ambientes', 'Ambientes'],
  ['sec-servicos', 'Serviços'],
  ['sec-custos', 'Custos'],
  ['sec-resumo', 'Resumo'],
] as const;

export function SecoesDaEdicao({ o, r, mudar }: { o: Orcamento; r: Resultado; mudar: Mudar }) {
  const [achadas, setAchadas] = useState<{ de: Coordenadas | null; lojas: Loja[] } | null>(null);
  const [posicao, setPosicao] = useState<{ de: Coordenadas | null; origem: OrigemDaPosicao } | null>(null);
  // Lojas buscadas para outra posição não valem mais.
  const coords = o.regiao?.coords ?? null;
  const lojas = achadas && achadas.de === coords ? achadas.lojas : null;
  const origemDaPosicao = posicao && posicao.de === coords ? posicao.origem : null;

  return (
    <>
      <nav className="etapas" aria-label="Etapas">
        {ETAPAS.map(([secao, nome]) => (
          <button key={secao} type="button" onClick={() => irAte(secao)}>{nome}</button>
        ))}
      </nav>

      <ClienteRegiao o={o} mudar={mudar} aoLocalizar={(de, origem) => setPosicao({ de, origem })} />
      <Ambientes o={o} mudar={mudar} />
      <Servicos o={o} r={r} mudar={mudar} />
      <Custos o={o} r={r} mudar={mudar} />
      <Lojas o={o} lojas={lojas} origem={origemDaPosicao} aoAchar={(novas) => setAchadas({ de: coords, lojas: novas })} />
      <Ia o={o} lojas={lojas ?? []} mudar={mudar} />
      <Resumo o={o} r={r} mudar={mudar} />
    </>
  );
}

/**
 * Edita o mesmo orçamento da conversa, sem sair dela: cada mudança já vale na tela de trás.
 * `item` é o elemento que recebe o foco ao abrir; vazio, o título.
 */
export function JanelaDaEdicao({ o, mudar, item, aoFechar }: {
  o: Orcamento;
  mudar: Mudar;
  item: string;
  aoFechar: () => void;
}) {
  const janela = useRef<HTMLDialogElement>(null);
  const saindo = useRef(false);
  const idTitulo = useId();
  const [antes] = useState(o);
  const r = useMemo(() => calcular(o), [o]);

  useLayoutEffect(() => {
    const el = janela.current;
    if (el && !el.open) el.showModal();
  }, []);
  useEffect(() => {
    if (item) irPara(item);
    else document.getElementById(idTitulo)?.focus({ preventScroll: true });
  }, [item, idTitulo]);

  const fechar = async () => {
    if (saindo.current) return;
    saindo.current = true;
    // Uma sugestão da IA pedida aqui dentro se perde ao fechar.
    if (!(await podeInterromperIa())) {
      saindo.current = false;
      return;
    }
    if (janela.current?.open) {
      await animarSaida(janela.current);
      janela.current?.close();
    }
    aoFechar();
  };

  return (
    <dialog
      ref={janela}
      className="dialogo janela"
      aria-labelledby={idTitulo}
      onCancel={(e) => {
        // O seletor de arquivo e os campos também emitem `cancel`.
        if (e.target !== janela.current) return;
        e.preventDefault();
        void fechar();
      }}
      onClose={(e) => {
        if (e.target === janela.current && !saindo.current) aoFechar();
      }}
      onClick={(e) => {
        if (e.target === janela.current) void fechar();
      }}
    >
      <div className="janela-cabeca">
        <h2 id={idTitulo} tabIndex={-1}>Edição avançada</h2>
        <button type="button" className="icone" aria-label="Fechar edição avançada" onClick={() => void fechar()}>
          <Icone nome="x" />
        </button>
      </div>
      <div className="janela-corpo">
        <SecoesDaEdicao o={o} r={r} mudar={mudar} />
      </div>
      <div className="janela-pe">
        <p>
          <span>{r.total === null ? 'Total parcial' : 'Total'}</span>
          <ValorAnimado centavos={r.parcial} />
          <strong className="so-leitor" role="status">{textoDoTotal(r)}</strong>
        </p>
        {o !== antes ? (
          <button type="button" onClick={() => mudar(() => antes)}>Desfazer mudanças</button>
        ) : null}
        <button type="button" className="principal" onClick={() => void fechar()}>Concluir</button>
      </div>
    </dialog>
  );
}
