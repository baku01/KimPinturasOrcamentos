import { useEffect, useState } from 'react';
import {
  apagarRascunho,
  excluir,
  gravarRascunho,
  lerConfig,
  lerRascunho,
  obter,
  salvar,
} from '../armazenamento';
import { calcular } from '../calculo';
import { novoOrcamento } from '../padroes';
import { ehIosNaoInstalado } from '../pwa';
import type { Coordenadas, Loja, Orcamento } from '../tipos';
import {
  AVISO_IOS,
  anunciar,
  hojeIso,
  irAte,
  mensagemDeErro,
  navegar,
  podeInterromperIa,
  textoDoTotal,
  trocarEndereco,
} from './comum';
import type { OrigemDaPosicao } from './Localizar';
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
  if (id === null) {
    const o = novoOrcamento(hojeIso(), lerConfig().prestador);
    return { o, salvo: false, alterado: false };
  }
  const salvo = obter(id);
  const rascunho = lerRascunho(id);
  if (rascunho) return { o: rascunho, salvo: salvo !== null, alterado: true };
  return salvo ? { o: salvo, salvo: true, alterado: false } : null;
}

export function TelaOrcamento({ id }: { id: string | null }) {
  const [inicial] = useState(() => carregar(id));
  if (!inicial) {
    return (
      <>
        <h1 tabIndex={-1}>Orçamento não encontrado</h1>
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
  // `atualizadoEm` só muda ao salvar: indica em que versão guardada a edição se baseia.
  const [o, setO] = useState(inicial.o);
  const [salvo, setSalvo] = useState(inicial.salvo);
  const [alterado, setAlterado] = useState(inicial.alterado);
  const [aviso, setAviso] = useState('');
  const [semRascunho, setSemRascunho] = useState(false);
  const [achadas, setAchadas] = useState<{ de: Coordenadas | null; lojas: Loja[] } | null>(null);
  const [posicao, setPosicao] = useState<{ de: Coordenadas | null; origem: OrigemDaPosicao } | null>(null);
  const r = calcular(o);

  useEffect(() => {
    if (!alterado) return;
    const gravou = gravarRascunho(o);
    // Com rascunho, o endereço passa a ser o dele: recarregar ou voltar reabre este.
    if (gravou) trocarEndereco(`/orcamento/${o.id}`);
    // O aviso é um estado só: continua na tela sem se repetir a cada tecla.
    const depois = setTimeout(() => setSemRascunho(!gravou), 0);
    return () => clearTimeout(depois);
  }, [o, alterado]);

  const mudar = (f: (atual: Orcamento) => Orcamento) => {
    setO(f);
    setAlterado(true);
    setAviso('');
  };

  // Lojas buscadas para outra posição não valem mais.
  const coords = o.regiao?.coords ?? null;
  const lojas = achadas && achadas.de === coords ? achadas.lojas : null;
  const origemDaPosicao = posicao && posicao.de === coords ? posicao.origem : null;

  const gravar = () => {
    const guardado = obter(o.id);
    const jaTinhaSido = salvo || o.atualizadoEm.includes('T');
    if (
      !guardado &&
      jaTinhaSido &&
      !window.confirm('Este orçamento foi excluído em outra aba. Salvar vai criá-lo de novo. Continuar?')
    ) {
      return;
    }
    if (
      guardado &&
      guardado.atualizadoEm !== o.atualizadoEm &&
      !window.confirm(
        'Este orçamento foi alterado em outra aba depois que você o abriu. Salvar substitui aquela versão. Salvar mesmo assim?',
      )
    ) {
      return;
    }
    const versao = { ...o, atualizadoEm: new Date().toISOString() };
    try {
      salvar(versao);
      apagarRascunho(o.id);
      setO(versao);
      setSalvo(true);
      setAlterado(false);
      setSemRascunho(false);
      trocarEndereco(`/orcamento/${o.id}`);
      // Pede ao navegador para não descartar os dados quando faltar espaço.
      if (!salvo) void navigator.storage?.persist?.().catch(() => undefined);
      setAviso('Orçamento salvo neste aparelho.');
    } catch (erro) {
      setAviso(mensagemDeErro(erro, 'Não foi possível salvar.'));
    }
  };

  const sair = (oQueHouve: string) => {
    apagarRascunho(o.id);
    anunciar(oQueHouve);
    navegar('/');
  };

  const descartar = () => {
    if (!podeInterromperIa()) return;
    const pergunta = salvo
      ? 'Descartar as alterações e manter o orçamento salvo?'
      : 'Descartar este orçamento? Não dá para desfazer.';
    if (window.confirm(pergunta)) sair(salvo ? 'Alterações descartadas.' : 'Orçamento descartado.');
  };

  const apagar = () => {
    if (!podeInterromperIa()) return;
    if (!window.confirm('Excluir este orçamento? Não dá para desfazer.')) return;
    excluir(o.id);
    sair('Orçamento excluído.');
  };

  return (
    <>
      <h1 tabIndex={-1}>{salvo ? 'Orçamento' : 'Novo orçamento'}</h1>
      <nav className="etapas" aria-label="Etapas">
        {ETAPAS.map(([secao, nome]) => (
          <button key={secao} type="button" onClick={() => irAte(secao)}>{nome}</button>
        ))}
      </nav>

      <ClienteRegiao o={o} mudar={mudar} aoLocalizar={(de, origem) => setPosicao({ de, origem })} />
      <Ambientes o={o} mudar={mudar} />
      <Servicos o={o} r={r} mudar={mudar} />
      <Custos o={o} r={r} mudar={mudar} semRascunho={semRascunho} />
      <Lojas o={o} lojas={lojas} origem={origemDaPosicao} aoAchar={(novas) => setAchadas({ de: coords, lojas: novas })} />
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
      {salvo && ehIosNaoInstalado() ? <p className="aviso">{AVISO_IOS}</p> : null}

      <div className="barra" role="region" aria-label="Total do orçamento">
        {/* As mensagens ficam na barra: sempre à vista. */}
        <p role="status" className="barra-aviso">
          {semRascunho
            ? 'O rascunho não está sendo guardado neste aparelho. Antes de sair, salve o orçamento; para ter uma cópia fora do aparelho, exporte em Configurações.'
            : ''}
        </p>
        <p role="status" className="barra-aviso">{aviso}</p>
        <p className="barra-total" aria-live="polite">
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
