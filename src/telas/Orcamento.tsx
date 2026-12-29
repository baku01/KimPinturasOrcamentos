import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { enderecoDeEdicao } from './rotas';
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
  irAte,
  marcarPedidoIa,
  marcarSemRascunho,
  medirBarra,
  mensagemDeErro,
  navegar,
  podeInterromperIa,
  textoDoTotal,
  trocarEndereco,
  useAviso,
} from './comum';
import { confirmar } from './Dialogo';
import { encerrarPesquisa } from './conversa/pesquisas';
import { ValorAnimado } from './ValorAnimado';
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
    const o = novoOrcamento(new Date().toISOString(), lerConfig().prestador);
    return { o, salvo: false, alterado: false };
  }
  const salvo = obter(id);
  const rascunho = lerRascunho(id);
  if (rascunho) return { o: rascunho, salvo: salvo !== null, alterado: true };
  return salvo ? { o: salvo, salvo: true, alterado: false } : null;
}

export function TelaOrcamento({ id, mostrarOrcamento }: {
  id: string | null;
  mostrarOrcamento: (id: string) => void;
}) {
  const [inicial] = useState(() => carregar(id));
  useLayoutEffect(() => {
    if (inicial) mostrarOrcamento(inicial.o.id);
  }, [inicial, mostrarOrcamento]);
  if (!inicial) {
    return (
      <>
        <h1 tabIndex={-1}>Orçamento não encontrado</h1>
        <p>Ele pode ter sido excluído ou estar em outro aparelho.</p>
        <a className="botao" href="#/orcamentos">Ver orçamentos</a>
      </>
    );
  }
  return <Editor inicial={inicial} />;
}

/** O endereço passa a ser o do rascunho: recarregar ou voltar reabre este. */
export function adotarEndereco(id: string): void {
  // Quem já saiu da edição, com o `hashchange` por chegar, não é puxado de volta.
  if (window.location.hash.startsWith('#/orcamento/')) trocarEndereco(enderecoDeEdicao(id));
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
  const [aviso, avisar] = useAviso();
  const [semRascunho, setSemRascunho] = useState(false);
  // Aberto já com alterações de um orçamento salvo: avisa até salvar ou descartar.
  const [vindoDoRascunho, setVindoDoRascunho] = useState(inicial.salvo && inicial.alterado);
  const [achadas, setAchadas] = useState<{ de: Coordenadas | null; lojas: Loja[] } | null>(null);
  const [posicao, setPosicao] = useState<{ de: Coordenadas | null; origem: OrigemDaPosicao } | null>(null);
  const r = useMemo(() => calcular(o), [o]);
  // Depois de uma confirmação, vale o orçamento de agora: a IA ou o GPS podem ter respondido.
  const atual = useRef(o);
  useLayoutEffect(() => {
    atual.current = o;
  }, [o]);

  useEffect(() => {
    if (!alterado) return;
    const gravou = gravarRascunho(o);
    if (gravou) adotarEndereco(o.id);
    // Enquanto não grava, sair da tela ou fechar pede confirmação.
    marcarSemRascunho(!gravou);
    // O aviso é um estado só: continua na tela sem se repetir a cada tecla.
    const depois = setTimeout(() => setSemRascunho(!gravou), 0);
    return () => clearTimeout(depois);
  }, [o, alterado]);

  useEffect(() => () => marcarSemRascunho(false), []);

  const mudar = (f: (atual: Orcamento) => Orcamento) => {
    setO(f);
    setAlterado(true);
    avisar('');
  };

  // Lojas buscadas para outra posição não valem mais.
  const coords = o.regiao?.coords ?? null;
  const lojas = achadas && achadas.de === coords ? achadas.lojas : null;
  const origemDaPosicao = posicao && posicao.de === coords ? posicao.origem : null;

  const temValor = r.total !== null || r.parcial > 0;

  const gravar = async () => {
    const guardado = obter(o.id);
    const jaTinhaSido = salvo || (o.atualizadoEm !== o.criadoEm && o.atualizadoEm.includes('T'));
    if (
      !guardado &&
      jaTinhaSido &&
      !(await confirmar({
        titulo: 'Criar o orçamento novamente?',
        texto: 'Este orçamento foi excluído em outra aba. Salvar vai criá-lo de novo.',
        acao: 'Salvar',
      }))
    ) {
      return;
    }
    if (
      guardado &&
      guardado.atualizadoEm !== o.atualizadoEm &&
      !(await confirmar({
        titulo: 'Substituir a versão salva?',
        texto: 'Este orçamento foi alterado em outra aba depois que você o abriu.',
        acao: 'Substituir',
        perigo: true,
      }))
    ) {
      return;
    }
    const versao = { ...atual.current, atualizadoEm: new Date().toISOString() };
    try {
      salvar(versao);
      apagarRascunho(o.id);
      setO(versao);
      setSalvo(true);
      setAlterado(false);
      setSemRascunho(false);
      marcarSemRascunho(false);
      setVindoDoRascunho(false);
      trocarEndereco(enderecoDeEdicao(o.id));
      // Pede ao navegador para não descartar os dados quando faltar espaço.
      if (!salvo) void navigator.storage?.persist?.().catch(() => undefined);
      avisar('Orçamento salvo neste aparelho.');
    } catch (erro) {
      avisar(mensagemDeErro(erro, 'Não foi possível salvar.'));
    }
  };

  const sair = (oQueHouve: string) => {
    apagarRascunho(o.id);
    if (!obter(o.id)) encerrarPesquisa(o.id);
    // A saída já foi confirmada.
    marcarPedidoIa(false);
    marcarSemRascunho(false);
    anunciar(oQueHouve);
    navegar('/orcamentos');
  };

  const descartar = async () => {
    if (!(await podeInterromperIa())) return;
    const aceitou = await confirmar({
      titulo: salvo ? 'Descartar as alterações?' : 'Descartar este orçamento?',
      texto: salvo ? 'O orçamento volta ao último estado salvo.' : 'Não dá para desfazer.',
      acao: 'Descartar',
      perigo: true,
    });
    if (aceitou) sair(salvo ? 'Alterações descartadas.' : 'Orçamento descartado.');
  };

  const apagar = async () => {
    if (!(await podeInterromperIa())) return;
    const aceitou = await confirmar({
      titulo: 'Excluir este orçamento?',
      texto: 'Não dá para desfazer.',
      acao: 'Excluir',
      perigo: true,
    });
    if (!aceitou) return;
    excluir(o.id);
    sair('Orçamento excluído.');
  };

  return (
    <>
      <h1 tabIndex={-1}>{salvo ? 'Orçamento' : 'Novo orçamento'}</h1>
      {vindoDoRascunho ? (
        <div className="faixa fixo">
          <p>Você está vendo alterações não salvas.</p>
          <button type="button" onClick={() => void descartar()}>Descartar alterações</button>
        </div>
      ) : null}
      {semRascunho ? (
        <p className="aviso">
          O rascunho não está sendo guardado neste aparelho (sem espaço ou bloqueado): sair desta
          tela, atualizar ou fechar perde as alterações. Salve o orçamento; se não der, gere o PDF
          no Resumo antes de sair. O PDF só sai com o orçamento completo.
        </p>
      ) : null}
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

      <div className="acoes">
        <button type="button" className="principal" onClick={() => void gravar()}>Salvar orçamento</button>
        {!salvo || alterado ? (
          <button type="button" onClick={() => void descartar()}>
            {salvo ? 'Descartar alterações' : 'Descartar orçamento'}
          </button>
        ) : null}
        {salvo ? (
          <button type="button" className="perigo" onClick={() => void apagar()}>Excluir orçamento</button>
        ) : null}
      </div>
      {salvo && ehIosNaoInstalado() ? <p className="aviso">{AVISO_IOS}</p> : null}

      <div className="barra" role="region" aria-label="Total do orçamento" ref={medirBarra}>
        {/* As mensagens ficam na barra: sempre à vista. */}
        <p role="status" className="barra-aviso">
          {/* Com outra mensagem a barra ficaria alta demais; o aviso longo segue no topo. */}
          {semRascunho && !aviso ? 'Rascunho não guardado. Gere o PDF antes de sair.' : ''}
        </p>
        <p role="status" className="barra-aviso">{aviso}</p>
        <p className="barra-total" aria-live="polite">
          <span>{r.total === null ? 'Total parcial' : 'Total'}</span>
          {temValor ? (
            <>
              <ValorAnimado centavos={r.parcial} />
              <strong className="so-leitor">{textoDoTotal(r)}</strong>
            </>
          ) : (
            <strong>{textoDoTotal(r)}</strong>
          )}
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
