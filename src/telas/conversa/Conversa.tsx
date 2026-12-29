// Orçamento guiado: uma pergunta por vez, cada resposta vira uma bolha que dá para mudar. Com
// chave de IA, a mesma obra também se conta escrevendo. As perguntas e a montagem do orçamento
// são de src/guia; aqui só se mostra e se grava.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  apagarRascunho,
  gravarRascunho,
  lerConfig,
  lerTextoDaConversa,
  obter,
  salvar,
  salvarConfig,
} from '../../armazenamento';
import { calcular } from '../../calculo';
import { filaDaEntrevista } from '../../guia/entrevista';
import { montar } from '../../guia/montar';
import {
  EQUIPE_DITA,
  novasRespostas,
  perguntas,
  proxima,
  responder,
  respostaEmTexto,
  type Pergunta,
} from '../../guia/perguntas';
import type { RespostasGuia } from '../../guia/tipos';
import { novoOrcamento } from '../../padroes';
import type { Orcamento, PerfilProfissional, Regiao } from '../../tipos';
import {
  anunciar,
  dinheiro,
  irAte,
  irPara,
  marcarSemRascunho,
  medirBarra,
  mensagemDeErro,
  textoDoTotal,
  useAviso,
} from '../comum';
import { Icone, Lata } from '../icones';
import { confirmar } from '../Dialogo';
import { contarOrcamentosGuardados, nomeDoOrcamento } from '../historico';
import { ValorAnimado } from '../ValorAnimado';
import { JanelaDaEdicao } from '../orcamento/Edicao';
import { alvoDaPendencia, usePdf } from '../orcamento/Resumo';
import { diariasDaEquipe } from '../../ajudantes';
import { PERFIL_INICIAL, equipeComResposta, perfilDoOrcamento, quantosAjudantes } from '../perfil';
import { adotarEnderecoDaConversa, guardarConversa, lerConversa, obterConversa } from './atual';
import { CartaoCotacao, Compositor, Conta, Espera, Falas } from './Chat';
import { tintaDe, ultimaCor } from './cores';
import { ETAPA_DA_VISITA } from './Controles';
import { Resposta } from './Respostas';
import { ResultadoDaConversa } from './Resultado';
import { perguntaDaPendencia, regiaoRecebida, respostasDoFormulario, temConta, type Turno } from './turno';
import { acessoIa, useIA } from './useIA';

const PERGUNTA_CIDADE: Pergunta = {
  id: 'regiao',
  grupo: 'final',
  tipo: 'regiao',
  texto: 'Em que cidade é a obra?',
  ajuda: 'Para procurar as lojas da região.',
  opcoes: [],
  opcional: false,
};

/** A conversa aberta reabre de onde parou; o orçamento novo só é gravado na primeira resposta. */
function carregar(nova: boolean, id: string | null) {
  const alvo = id ?? (nova ? null : lerConversa());
  const guardado = obterConversa(true, alvo);
  const { prestador } = lerConfig();
  if (!guardado) {
    const o = novoOrcamento(new Date().toISOString(), prestador);
    const retomado = alvo !== null && lerTextoDaConversa(alvo) !== '';
    return { o: { ...o, id: retomado ? alvo : o.id, versao: 2 as const }, guardado: false, retomado };
  }
  // Nome informado em Configurações depois de começar também vale: sem ele o PDF sai anônimo.
  const o = !guardado.prestador.nome && prestador.nome ? { ...guardado, prestador } : guardado;
  return { o, guardado: true, retomado: false };
}

/** O bloco inteiro acima da barra fixa; o que não couber na tela começa pelo alto. */
function mostrarBloco(bloco: Element): void {
  const topo = document.querySelector<HTMLElement>('.topo');
  const barra = document.querySelector<HTMLElement>('.rodape:not(.solto)');
  const alturaDoTopo = topo && getComputedStyle(topo).position === 'sticky' ? topo.offsetHeight : 0;
  const alturaVisivel = window.visualViewport?.height ?? window.innerHeight;
  const modos = document.querySelector<HTMLElement>('.modo-resposta');
  const alturaModos = modos && getComputedStyle(modos).position === 'sticky' ? modos.offsetHeight : 0;
  const livre = alturaVisivel - alturaModos - alturaDoTopo - (barra?.offsetHeight ?? 0) - 16;
  bloco.scrollIntoView({ block: bloco.getBoundingClientRect().height > livre ? 'start' : 'nearest' });
}

const mostrar = (titulo: HTMLElement): void =>
  mostrarBloco(titulo.closest('.em-foco') ?? titulo.closest('li') ?? titulo.parentElement ?? titulo);

const TECLAS_DE_ROLAGEM = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
/** Depois da resposta ainda mudam a barra do total, o teclado do celular e os cartões. */
const ACOMODACAO_MS = 1500;

/**
 * Rola até o que chegou e repete enquanto a altura da tela muda, senão a última linha fica
 * escondida atrás da barra. Para quando a pessoa rola ou toca, ou depois de `duracao`.
 */
function acompanhar(rolar: () => void, duracao?: number): () => void {
  const parar = new AbortController();
  const { signal } = parar;
  const observador = new ResizeObserver(rolar);
  const encerrar = () => {
    observador.disconnect();
    clearTimeout(prazo);
    parar.abort();
  };
  const prazo = duracao === undefined ? undefined : setTimeout(encerrar, duracao);
  for (const alvo of document.querySelectorAll('.conversa, .conversa > .rodape')) observador.observe(alvo);
  window.visualViewport?.addEventListener('resize', rolar, { signal });
  for (const gesto of ['wheel', 'touchmove', 'pointerdown'] as const) {
    window.addEventListener(gesto, encerrar, { signal, passive: true });
  }
  window.addEventListener('keydown', (e) => {
    const escrevendo = e.target instanceof Element && e.target.matches('input, textarea, select');
    if (!escrevendo && TECLAS_DE_ROLAGEM.has(e.key)) encerrar();
  }, { signal });
  rolar();
  return encerrar;
}

/** O perfil e a cidade não ficam nas respostas: vêm do orçamento. */
function textoDaResposta(o: Orcamento, g: RespostasGuia, p: Pergunta): string {
  const e = o.equipe;
  switch (p.id) {
    case 'perfil-diaria': {
      const sua = e?.voce ?? null;
      return sua === null ? 'Não informado' : `${dinheiro(sua)} por dia`;
    }
    case 'perfil-gastos':
      return `Condução ${dinheiro(e?.transporteDia ?? 0)}, comida ${dinheiro(e?.alimentacaoDia ?? 0)}`;
    case 'perfil-ajudante': {
      const quantos = e ? quantosAjudantes(e) : 0;
      if (quantos === 0) return 'Trabalho sozinho';
      const valores = e ? diariasDaEquipe(e) : [];
      if (new Set(valores).size > 1) {
        return `${quantos} ajudantes: ${valores.map(v => v === null ? 'a definir' : dinheiro(v)).join(', ')} por dia`;
      }
      const diaria = valores[0] ?? null;
      const cada = diaria === null ? '' : `, ${dinheiro(diaria)} por dia cada`;
      return `${String(quantos)} ajudante${quantos > 1 ? 's' : ''}${cada}`;
    }
    case 'regiao':
      return o.regiao ? `${o.regiao.cidade} - ${o.regiao.uf}` : '';
    default:
      return respostaEmTexto(g, p);
  }
}

function AtalhoDosOrcamentos() {
  const [guardados] = useState(contarOrcamentosGuardados);
  return guardados > 0 ? (
    <a className="botao" href="#/orcamentos">Seus orçamentos ({guardados})</a>
  ) : null;
}

export function TelaConversa({ endereco, nova, id, mostrarOrcamento }: {
  endereco: string;
  nova: boolean;
  id: string | null;
  mostrarOrcamento: (id: string, nome?: string, editar?: () => void) => void;
}) {
  const [inicial] = useState(() => carregar(nova, id));
  const [o, setO] = useState(inicial.o);
  const [perfil, setPerfil] = useState(() => lerConfig().perfil);
  const [editando, setEditando] = useState<string | null>(null);
  const [semRascunho, setSemRascunho] = useState(false);
  const [aviso, avisar] = useAviso();
  // Edição avançada aberta por cima da conversa: o item que recebe o foco, ou '' para o título.
  const [itemEmEdicao, setItemEmEdicao] = useState<string | null>(null);
  const pdf = usePdf();

  // Depois de uma confirmação ou espera, vale o orçamento de agora: a IA pode ter respondido.
  const atual = useRef(o);
  useLayoutEffect(() => {
    atual.current = o;
  }, [o]);
  const aberturaPendente = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(aberturaPendente.current), []);

  const g = o.guia ?? novasRespostas();
  const contexto = { perfil, temRegiao: o.regiao !== null };
  const lista = perguntas(g, contexto);
  const pendente = proxima(g, contexto);
  const respondidas = lista.filter((p) => g.respondidas.includes(p.id)).length;
  const r = useMemo(() => calcular(o), [o]);
  const haConta = temConta(o);
  const temValor = haConta && (r.total !== null || r.parcial > 0);
  // Antes de haver o que somar, a barra mostra só o andamento.
  const valor = temValor ? textoDoTotal(r) : null;
  // Até escolher o que pintar e os cômodos, a lista ainda salta (de 7 para mais de 20).
  const vaiCrescer =
    !g.respondidas.includes('elementos') ||
    (lista.some((p) => p.id === 'comodos') && !g.respondidas.includes('comodos'));
  const andamento =
    pendente === null
      ? 'Tudo respondido'
      : vaiCrescer
        ? `${String(respondidas)} ${respondidas === 1 ? 'respondida' : 'respondidas'}`
        : `${String(respondidas)} de ${String(lista.length)} respondidas`;

  // A tinta da lata e da passada: a escolhida agora, ou a última das respostas.
  const [escolhida, setEscolhida] = useState<string>();
  const cor = escolhida ?? ultimaCor(g);

  const guardar = (novo: Orcamento) => {
    atual.current = novo; // duas mudanças seguidas, ou uma depois do GPS, partem da última
    setO(novo);
    const gravou = gravarRascunho(novo);
    guardarConversa(novo.id);
    adotarEnderecoDaConversa(endereco, novo.id);
    marcarSemRascunho(!gravou);
    setSemRascunho(!gravou);
    avisar('');
  };

  const mudar = (f: (a: Orcamento) => Orcamento) => guardar(f(atual.current));

  // Quem já vinha pelos botões continua neles; a conversa aberta reabre conversando.
  const [acesso] = useState(acessoIa);
  const [porBotoes, setPorBotoes] = useState(() => !o.conversa?.length && o.guia !== undefined);

  const revisarPendencias = () => {
    const titulo = document.getElementById('titulo-avisos') ??
      document.getElementById('titulo-resultado');
    if (!titulo) return;
    const detalhes = titulo.closest('details');
    if (detalhes) detalhes.open = true;
    requestAnimationFrame(() => irAte(titulo.id));
  };

  /** Leva direto ao formulário do que falta; o que não tem um aqui, à edição avançada. */
  const irAoQueFaltaNoOrcamento = () => {
    const agora = atual.current;
    const conta = calcular(agora);
    for (const { itemId } of conta.pendencias) {
      const medida = perguntaDaPendencia(agora, itemId, lista);
      if (medida && abrirPergunta(medida)) return;
    }
    const daEquipe = conta.pendencias.some(({ itemId }) =>
      itemId === 'voce' || itemId.startsWith('equipe:') ||
      agora.equipe?.outros.some((p) => p.id === itemId));
    const alvo = document.querySelector('[id^="falta-"]')?.id ?? (daEquipe ? 'equipe-da-obra' : null);
    const [primeira] = conta.pendencias;
    if (alvo && document.getElementById(alvo)) irPara(alvo);
    else if (primeira && ia.esperando?.tipo !== 'conversa') {
      setItemEmEdicao(alvoDaPendencia(agora, conta, primeira));
    } else revisarPendencias();
  };

  const aoAbrir = (destino: NonNullable<Turno['abrir']>, novo: Orcamento) => {
    clearTimeout(aberturaPendente.current);
    if (destino === 'avisos' || destino === 'conta') {
      aberturaPendente.current = setTimeout(() => destino === 'conta' ? irAte('conta') : revisarPendencias(), 100);
      return;
    }
    if (destino === 'pdf') void pdf.gerar(novo, false);
    aberturaPendente.current = setTimeout(() => {
      const id = destino === 'lista' ? 'lista-de-compras' : 'titulo-proposta';
      const alvo = document.getElementById(id);
      if (!alvo) return;
      const resultado = alvo.closest('details');
      if (resultado) resultado.open = true;
      const detalhes = alvo.querySelector('details');
      if (detalhes) detalhes.open = true;
      const titulo = destino === 'lista' ? alvo.querySelector('summary') : alvo;
      titulo?.focus({ preventScroll: true });
      const mostrar = destino === 'pdf' ? document.getElementById('pdf-proposta') : alvo;
      mostrar?.scrollIntoView({ block: 'start' });
    }, 100);
  };

  const ia = useIA({
    o,
    acesso,
    perfil,
    guardar,
    aoAbrir,
    aoPedirCidade: () => setEditando('cotar'),
    aguardandoCidade: editando === 'cotar',
    identificarConversa: () => {
      if (inicial.guardado || inicial.retomado || window.location.hash !== endereco) return;
      guardarConversa(o.id);
      adotarEnderecoDaConversa(endereco, o.id);
    },
    aoEnviar: () => {
      adotarEnderecoDaConversa(endereco, o.id);
      setEditando(null);
      setEscolhida(undefined);
    },
  });

  const falas = o.conversa?.length ?? 0;
  const modo =
    !acesso || porBotoes
      ? 'botoes'
      : falas > 0 || ia.esperando || o.guia || haConta
        ? 'conversa'
        : 'inicio';
  const comecada = inicial.guardado || o.guia !== undefined || falas > 0;
  const aberturaPorBotoes = modo === 'botoes' && !comecada;
  const abertura = modo === 'inicio' || aberturaPorBotoes;
  const nome = comecada ? nomeDoOrcamento(o) : null;
  const primeiraMensagem = ia.esperando?.tipo === 'conversa' ? ia.esperando.texto : undefined;
  const tituloDoTopo = nome ?? (primeiraMensagem ? nomeDoOrcamento(o, primeiraMensagem) : null);
  const dialogoTitulo = useRef<HTMLDialogElement>(null);
  const publicouTitulo = useRef(false);
  const idAberto = o.id;
  const podeEditarTitulo = nome !== null;
  useLayoutEffect(() => {
    if (tituloDoTopo === null) {
      if (publicouTitulo.current) mostrarOrcamento(idAberto);
      publicouTitulo.current = false;
      return;
    }
    publicouTitulo.current = true;
    mostrarOrcamento(idAberto, tituloDoTopo, podeEditarTitulo ? () => {
      dialogoTitulo.current?.showModal();
      dialogoTitulo.current?.querySelector('input')?.select();
    } : undefined);
  }, [idAberto, tituloDoTopo, podeEditarTitulo, mostrarOrcamento]);

  // A cotação pode precisar da cidade antes de o guia perguntar quem compra o material.
  const fila = modo === 'botoes' ? [] : filaDaEntrevista(o, perfil);
  const confirmarEquipe = fila[0]?.id === 'perfil-ajudante' && perfil !== null && ia.esperando === null;
  const ativa =
    editando === 'cotar'
      ? PERGUNTA_CIDADE
      : lista.find((p) => p.id === editando) ?? (modo === 'botoes' ? pendente : confirmarEquipe ? fila[0] : null);
  const visiveis = modo === 'botoes' ? lista : ativa ? [ativa] : [];

  // A nova pergunta recebe o foco, e é assim que o leitor de tela a anuncia.
  const foco = ativa
    ? `pergunta-${ativa.id}`
    : modo === 'botoes'
      ? 'titulo-resultado'
      : 'campo-conversa';
  const focoAnterior = useRef(foco);
  const retomada = useRef(o.guia !== undefined && modo === 'botoes');
  useEffect(() => {
    if (focoAnterior.current === foco) return;
    focoAnterior.current = foco;
    if (foco === 'campo-conversa' && document.activeElement?.closest('.compositor, .modo-resposta')) return;
    const titulo = document.getElementById(foco);
    titulo?.focus({ preventScroll: true });
    if (titulo) return acompanhar(() => mostrar(titulo), ACOMODACAO_MS);
  }, [foco]);
  useEffect(() => {
    const titulo = retomada.current ? document.getElementById(focoAnterior.current) : null;
    if (titulo) mostrar(titulo);
  }, []);
  // O que acabou de chegar (mensagem, espera ou preços) fica à vista, acima do campo.
  const estadoDosPrecos = ia.cotacao?.estado;
  const esperando = ia.esperando !== null;
  const falasAnteriores = useRef(falas);
  const precosAnteriores = useRef(estadoDosPrecos);
  useEffect(() => {
    const chegou = falas > falasAnteriores.current;
    const mudaramOsPrecos = estadoDosPrecos !== precosAnteriores.current;
    falasAnteriores.current = falas;
    precosAnteriores.current = estadoDosPrecos;
    if (modo !== 'conversa' || ativa) return;
    const ultima = document.querySelector<HTMLElement>('.falas > li:last-child');
    const pergunta = ultima?.querySelector<HTMLElement>('.pergunta-ia[tabindex]');
    // Quem tocou numa resposta perdeu o botão: o foco vai à pergunta nova ou, no fim, à última
    // fala, mesmo com a pesquisa já começando. Quem digitou continua no campo.
    if (chegou && document.activeElement === document.body) {
      (pergunta ?? ultima)?.focus({ preventScroll: true });
    }
    if (esperando) {
      return acompanhar(() => {
        const espera = document.querySelector('.espera-bloco');
        if (espera) mostrarBloco(espera);
      });
    }
    // Uma cotação antiga continua na tela: só leva a rolagem quando é ela que acabou de mudar.
    const precos = mudaramOsPrecos && !chegou ? document.querySelector('.cotacao') : null;
    return acompanhar(() => {
      if (precos) precos.scrollIntoView({ block: estadoDosPrecos === 'resultado' ? 'start' : 'nearest' });
      else if (pergunta) mostrar(pergunta);
      else if (ultima) mostrarBloco(ultima);
    }, ACOMODACAO_MS);
  }, [modo, ativa, falas, esperando, estadoDosPrecos]);
  useLayoutEffect(() => {
    if (inicial.guardado || inicial.retomado) {
      guardarConversa(inicial.o.id);
      adotarEnderecoDaConversa(endereco, inicial.o.id);
    } else if (nova) {
      guardarConversa(null);
    }
  }, [endereco, nova, inicial]);
  useEffect(() => () => marcarSemRascunho(false), []);

  const aplicar = (
    p: Pergunta,
    resposta: unknown,
    base: Orcamento,
    doPerfil: PerfilProfissional,
  ) => {
    const respostas = responder(base.guia ?? novasRespostas(), p.id, resposta);
    let novo = montar(base, respostas, doPerfil);
    if (p.grupo === 'voce' && novo.equipe) {
      novo = { ...novo, equipe: equipeComResposta(novo.equipe, p.id, doPerfil) };
    }
    guardar(novo);
    setEditando(null);
    if (p.tipo === 'cor' && typeof resposta === 'string') setEscolhida(tintaDe(resposta));
    return novo;
  };

  // Os ajudantes são desta obra. Do resto, só o que a pergunta mudou vai para o perfil.
  const aoPerfil = (p: Pergunta, mudanca: Partial<PerfilProfissional>) => {
    if (p.id === 'perfil-ajudante' && perfil) {
      const respondidas = [...new Set([...g.respondidas, EQUIPE_DITA, EQUIPE_DITA + ':' + p.id])];
      aplicar(p, null, { ...o, guia: { ...g, respondidas } }, { ...perfil, ...mudanca });
      return;
    }
    const novoPerfil = { ...(perfil ?? PERFIL_INICIAL), ...mudanca };
    try {
      salvarConfig({ ...lerConfig(), perfil: novoPerfil });
    } catch (erro) {
      anunciar(mensagemDeErro(erro, 'Não foi possível guardar o seu perfil.'));
    }
    setPerfil(novoPerfil);
    aplicar(p, null, o, novoPerfil);
  };

  const aoRegiao = (p: Pergunta, regiao: Regiao) => {
    const pergunta = editando === 'cotar' ? 'cotar' : ativa?.tipo === 'regiao' ? 'regiao' : null;
    const recebida = regiaoRecebida(o, regiao, pergunta);
    if (!recebida) return;
    if (recebida.cotar && !o.guia && o.servicos.length) {
      guardar(recebida.base);
      setEditando(null);
      ia.pedirCotacao(recebida.base);
      return;
    }
    const novo = aplicar(p, null, recebida.base, perfil ?? PERFIL_INICIAL);
    if (recebida.cotar) ia.pedirCotacao(novo);
  };

  const abrirPergunta = (id: string): boolean => {
    if (!lista.some((p) => p.id === id)) return false;
    if (ativa?.id === id) document.getElementById(`pergunta-${id}`)?.focus();
    else setEditando(id);
    return true;
  };

  const aoSalvar = async () => {
    const guardado = obter(o.id);
    if (
      !guardado &&
      o.atualizadoEm !== o.criadoEm &&
      o.atualizadoEm.includes('T') &&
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
      guardarConversa(o.id);
      setO(versao);
      setSemRascunho(false);
      marcarSemRascunho(false);
      // Pede ao navegador para não descartar os dados quando faltar espaço.
      if (!guardado) void navigator.storage?.persist?.().catch(() => undefined);
      avisar('Versão guardada para exportar nas Configurações.');
    } catch (erro) {
      avisar(mensagemDeErro(erro, 'Não foi possível guardar a versão para exportar.'));
    }
  };

  const resultado = (
    <ResultadoDaConversa
      pdf={pdf}
      o={o}
      r={r}
      perfil={perfil ?? PERFIL_INICIAL}
      cor={cor}
      mudar={mudar}
      aoEscolherCor={(nome) => setEscolhida(tintaDe(nome))}
      abrirPergunta={abrirPergunta}
      aoSalvar={() => void aoSalvar()}
      aoRevisar={irAoQueFaltaNoOrcamento}
      aoEditar={ia.esperando?.tipo === 'conversa' ? undefined : setItemEmEdicao}
      aviso={aviso}
    />
  );

  const trocarModo = (botoes: boolean) => {
    if (esperando || botoes === porBotoes) return;
    setEditando(null);
    setPorBotoes(botoes);
  };
  const privacidade = !comecada && !esperando ? (
    <p className="nota privacidade-na-conversa">
      <span>Seus dados ficam só neste aparelho.</span> <a href="#/privacidade">Privacidade e fontes</a>
    </p>
  ) : null;

  const classe = abertura ? 'conversa abertura' : 'conversa';
  const conteudo = (
    <div className={aberturaPorBotoes ? `${classe} guiada` : classe}>
      {acesso ? (
        <div className="modo-resposta" role="group" aria-label="Como responder">
          <button type="button" aria-pressed={!porBotoes} disabled={esperando}
            onClick={() => trocarModo(false)}>Conversa</button>
          <button type="button" aria-pressed={porBotoes} disabled={esperando}
            onClick={() => trocarModo(true)}>Por botões</button>
        </div>
      ) : null}
      {modo === 'conversa' ? (
        <h1 tabIndex={-1} className="so-leitor">
          Que pintura vamos orçar?
        </h1>
      ) : (
        <div className={abertura ? 'heroi curto' : 'heroi'}>
          <h1 tabIndex={-1}>Que pintura vamos orçar?</h1>
          <p className="nota">
            {modo === 'inicio'
              ? 'Eu pergunto, você responde. No fim eu pesquiso os preços.'
              : 'Uma pergunta por vez. Dá para mudar qualquer resposta.'}
          </p>
          {/* Quem já usava o app abre numa conversa vazia: os orçamentos continuam à mão. */}
          {aberturaPorBotoes ? <AtalhoDosOrcamentos /> : null}
        </div>
      )}

      {semRascunho ? (
        <p className="aviso" role="alert">
          O rascunho não está sendo guardado neste aparelho (sem espaço ou bloqueado): sair desta
          tela ou fechar perde as respostas.
        </p>
      ) : null}

      {modo !== 'botoes' ? (
        <>
          <Falas o={o} ia={ia} fila={fila} editando={ativa !== null}
            aoEditar={ia.esperando ? undefined : () => setItemEmEdicao('')} />
          <Espera ia={ia} />
          <CartaoCotacao ia={ia} o={o} r={r} />
        </>
      ) : null}

      {visiveis.length > 0 ? (
        <ol id="perguntas">
          {visiveis.map((p) => {
            const feita = g.respondidas.includes(p.id);
            if (ativa?.id === p.id) {
              return (
                <li key={editando === 'cotar' ? 'cotar' : p.id} className="turno pergunta em-foco entra">
                  {comecada ? <p className="etapa-visita">{ETAPA_DA_VISITA[p.grupo]}</p> : null}
                  <h2 id={`pergunta-${p.id}`} tabIndex={-1}>
                    {p.texto}
                  </h2>
                  {p.ajuda ? <p className="nota">{p.ajuda}</p> : null}
                  <Resposta
                    p={p}
                    g={respostasDoFormulario(o, p)}
                    regiao={o.regiao}
                    perfil={perfilDoOrcamento(perfil ?? PERFIL_INICIAL, o.equipe)}
                    respondida={feita}
                    aoResponder={(resposta) => aplicar(p, resposta, o, perfil ?? PERFIL_INICIAL)}
                    aoPerfil={(mudanca) => aoPerfil(p, mudanca)}
                    aoRegiao={(regiao) => aoRegiao(p, regiao)}
                  />
                  {/* A escolha de paredes e tetos é uma só para todos os cômodos. */}
                  {(p.id === 'elementos' || p.id === 'diferente') && haConta && g.comodos.length > 1 ? (
                    <div className="partes-por-comodo">
                      <p className="nota">Vai pintar partes diferentes em cada cômodo?</p>
                      <button type="button" className="discreto" onClick={() => setItemEmEdicao('')}>
                        Escolher na edição avançada
                      </button>
                    </div>
                  ) : null}
                  {feita || (modo !== 'botoes' && !confirmarEquipe) ? (
                    <div>
                      <button type="button" className="discreto" onClick={() => setEditando(null)}>
                        {feita ? 'Deixar como estava' : 'Deixar para depois'}
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            }
            if (!feita) return null;
            return (
              <li key={p.id} className="turno">
                <p className="fala">{p.texto}</p>
                <div className="resposta">
                  <button
                    type="button"
                    className="icone"
                    aria-label={`Mudar: ${p.texto}`}
                    title="Mudar"
                    onClick={() => setEditando(p.id)}
                  >
                    <Icone nome="pencil" />
                  </button>
                  <p>{textoDaResposta(o, g, p)}</p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}

      {modo === 'conversa' && haConta && (fila.length === 0 || temValor) ? (
        <>
          <Conta o={o} r={r} ia={ia} pdf={pdf} entrevistando={fila.length > 0} aoRevisar={irAoQueFaltaNoOrcamento} />
          <details className="detalhes-conversa">
            <summary>Ver detalhes</summary>
            {resultado}
          </details>
        </>
      ) : null}
      {modo === 'botoes' && pendente === null ? resultado : null}

      {modo === 'botoes' ? privacidade : null}

      <div
        className={modo === 'inicio' ? 'rodape solto' : 'rodape'}
        ref={modo === 'inicio' ? undefined : medirBarra}
      >
        {acesso && modo !== 'botoes' ? (
          <Compositor
            ia={ia}
            provedor={acesso.provedor}
            destaque={modo === 'inicio'}
            conta={modo === 'conversa' && temValor && fila.length > 0 ? r : null}
          />
        ) : null}
        {modo === 'botoes' ? (
          <div className="total-fixo" role="region" aria-label="Total do orçamento">
            <div>
              {/* Enquanto a lista vai crescer, a lata enche como num orçamento comum, de umas 20. */}
              <Lata
                cheia={respondidas / Math.max(lista.length, vaiCrescer ? 20 : 1)}
                cor={cor}
              />
              <p>
                {valor === null ? null : <span>{r.total === null ? 'Total parcial' : 'Total'}</span>}
                {andamento}
              </p>
              <span aria-live="polite" aria-atomic="true">
                {valor === null ? null : (
                  <>
                    <ValorAnimado centavos={r.parcial} pincel={valor} />
                    <strong className="so-leitor">{valor}</strong>
                  </>
                )}
              </span>
            </div>
            {/* Enquanto há perguntas, a pendência é só resposta que falta. */}
            {pendente === null && haConta && r.pendencias.length > 0 ? (
              <details>
                <summary>
                  {r.pendencias.length === 1
                    ? '1 pendência'
                    : `${r.pendencias.length} pendências`}
                </summary>
                <ul>
                  {r.pendencias.map((x) => (
                    <li key={`${x.motivo}:${x.itemId}`}>{x.descricao}</li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ) : null}
      </div>

    </div>
  );

  return (
    <>
      {conteudo}
      {nome !== null ? (
        <dialog ref={dialogoTitulo} className="dialogo" aria-labelledby="editar-titulo">
          <form className="dialogo-corpo" onSubmit={evento => {
            evento.preventDefault();
            if (ia.esperando) return;
            const tituloChat = String(new FormData(evento.currentTarget).get('titulo') ?? '').trim();
            if (tituloChat !== nome) guardar({ ...o, tituloChat });
            dialogoTitulo.current?.close();
          }} onReset={() => dialogoTitulo.current?.close()}>
            <h2 id="editar-titulo">Editar título da conversa</h2>
            <div className="campo">
              <label htmlFor="nome-conversa">Título</label>
              <input id="nome-conversa" name="titulo" defaultValue={nome} maxLength={80} />
            </div>
            <p>{ia.esperando ? 'Aguarde a resposta para salvar.' : 'Em branco, o título volta a ser automático.'}</p>
            <div className="dialogo-acoes">
              <button type="reset">Cancelar</button>
              <button type="submit" disabled={!!ia.esperando} className="principal">Salvar título</button>
            </div>
          </form>
        </dialog>
      ) : null}
      {modo === 'inicio' ? privacidade : null}
      {itemEmEdicao !== null ? (
        <JanelaDaEdicao o={o} mudar={mudar} item={itemEmEdicao} aoFechar={() => setItemEmEdicao(null)} />
      ) : null}
    </>
  );
}
