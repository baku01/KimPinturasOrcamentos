import { useEffect, useState } from 'react';
import { excluir, gravarRascunho, lerConfig, lerRascunho, obter, salvar } from '../armazenamento';
import { calcular } from '../calculo';
import { novoOrcamento } from '../padroes';
import type { Coordenadas, Loja, Orcamento } from '../tipos';
import {
  agoraIso,
  hojeIso,
  irAte,
  mensagemDeErro,
  navegar,
  textoDoTotal,
  trocarEndereco,
} from './comum';
import { Ambientes } from './orcamento/Ambientes';
import { ClienteRegiao } from './orcamento/ClienteRegiao';
import { Custos } from './orcamento/Custos';
import { Ia } from './orcamento/Ia';
import { Lojas } from './orcamento/Lojas';
import { Resumo } from './orcamento/Resumo';
import { Servicos } from './orcamento/Servicos';

interface Inicial {
  o: Orcamento;
  salvo: boolean; // já existe no aparelho
  alterado: boolean; // há mudanças só no rascunho
}

function carregar(id: string | null): Inicial | null {
  const rascunho = lerRascunho();
  if (id === null) {
    // Recarregar a tela de um orçamento novo continua de onde parou.
    const o =
      rascunho && !obter(rascunho.id)
        ? rascunho
        : novoOrcamento(hojeIso(), lerConfig().prestador);
    return { o, salvo: false, alterado: true };
  }
  const salvo = obter(id);
  if (rascunho?.id === id) return { o: rascunho, salvo: salvo !== null, alterado: true };
  return salvo ? { o: salvo, salvo: true, alterado: false } : null;
}

export function TelaOrcamento({ id }: { id: string | null }) {
  const [inicial] = useState(() => carregar(id));
  if (!inicial) {
    return (
      <>
        <h1>Orçamento não encontrado</h1>
        <p>Ele pode ter sido excluído ou estar em outro aparelho.</p>
        <a className="botao" href="#/">Ver orçamentos</a>
      </>
    );
  }
  return <Editor inicial={inicial} />;
}

const ETAPAS = [
  ['sec-regiao', 'Região'],
  ['sec-ambientes', 'Ambientes'],
  ['sec-servicos', 'Serviços'],
  ['sec-custos', 'Custos'],
  ['sec-resumo', 'Resumo'],
] as const;

function Editor({ inicial }: { inicial: Inicial }) {
  const [o, setO] = useState(inicial.o);
  const [salvo, setSalvo] = useState(inicial.salvo);
  const [alterado, setAlterado] = useState(inicial.alterado);
  const [aviso, setAviso] = useState('');
  const [achadas, setAchadas] = useState<{ de: Coordenadas | null; lojas: Loja[] } | null>(null);
  const r = calcular(o);

  useEffect(() => {
    if (alterado) gravarRascunho(o);
  }, [o, alterado]);

  const mudar = (f: (atual: Orcamento) => Orcamento) => {
    setO((atual) => ({ ...f(atual), atualizadoEm: agoraIso() }));
    setAlterado(true);
    setAviso('');
  };

  // Lojas buscadas para outra posição não valem mais.
  const coords = o.regiao?.coords ?? null;
  const lojas = achadas && achadas.de === coords ? achadas.lojas : null;

  const gravar = () => {
    try {
      salvar(o);
      gravarRascunho(null);
      setSalvo(true);
      setAlterado(false);
      trocarEndereco(`/orcamento/${o.id}`);
      setAviso('Orçamento salvo neste aparelho.');
    } catch (erro) {
      setAviso(mensagemDeErro(erro, 'Não foi possível salvar.'));
    }
  };

  const sair = () => {
    gravarRascunho(null);
    navegar('/');
  };

  const descartar = () => {
    const pergunta = salvo
      ? 'Descartar as alterações e manter o orçamento salvo?'
      : 'Descartar este orçamento? Não dá para desfazer.';
    if (window.confirm(pergunta)) sair();
  };

  const apagar = () => {
    if (!window.confirm('Excluir este orçamento? Não dá para desfazer.')) return;
    excluir(o.id);
    sair();
  };

  return (
    <>
      <h1>{salvo ? 'Orçamento' : 'Novo orçamento'}</h1>
      <nav className="etapas" aria-label="Etapas">
        {ETAPAS.map(([secao, nome]) => (
          <button key={secao} type="button" onClick={() => irAte(secao)}>{nome}</button>
        ))}
      </nav>

      <ClienteRegiao o={o} mudar={mudar} />
      <Ambientes o={o} mudar={mudar} />
      <Servicos o={o} r={r} mudar={mudar} />
      <Custos o={o} r={r} mudar={mudar} />
      <Lojas o={o} lojas={lojas} aoAchar={(novas) => setAchadas({ de: coords, lojas: novas })} />
      <Ia o={o} lojas={lojas ?? []} mudar={mudar} />
      <Resumo o={o} r={r} mudar={mudar} />

      <div className="acoes">
        <button type="button" className="principal" onClick={gravar}>Salvar orçamento</button>
        {!salvo || alterado ? (
          <button type="button" onClick={descartar}>
            {salvo ? 'Descartar alterações' : 'Descartar orçamento'}
          </button>
        ) : null}
        {salvo ? (
          <button type="button" className="perigo" onClick={apagar}>Excluir orçamento</button>
        ) : null}
      </div>
      <p role="status" className={aviso ? 'aviso' : 'nota'}>{aviso}</p>

      <div className="barra" role="region" aria-label="Total do orçamento">
        <p aria-live="polite">
          <span>{r.total === null ? 'Total parcial' : 'Total'}</span>
          <strong>{textoDoTotal(r)}</strong>
        </p>
        <button type="button" onClick={() => irAte('sec-resumo')}>
          {r.pendencias.length === 0
            ? 'Ver resumo'
            : r.pendencias.length === 1
              ? 'Ver 1 pendência'
              : `Ver ${r.pendencias.length} pendências`}
        </button>
      </div>
    </>
  );
}
