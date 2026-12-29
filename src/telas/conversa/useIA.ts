// A ligação da conversa com o provedor: manda, cota, espera, para e desfaz. As contas de cada
// passo são de turno.ts.
import { useLayoutEffect, useRef, useState } from 'react';
import {
  guardarTextoDaConversa,
  lerChave,
  lerConfig,
  lerTextoDaConversa,
  salvarConfig,
} from '../../armazenamento';
import { calcular } from '../../calculo';
import { marcarPesquisa } from '../../guia/entrevista';
import { MODELO } from '../../ia';
import { conversar, limparTextoDaPessoa } from '../../ia/conversa';
import {
  aplicarPrecos,
  type Cotacao,
  type EtapaCotacao,
  type ItemDePreco,
} from '../../ia/cotacao';
import type { Orcamento, PerfilProfissional, Provedor } from '../../tipos';
import {
  anunciar,
  marcarPedidoIa,
  marcarPendenciaDeAtualizacao,
  mensagemDeErro,
  textoDoTotal,
} from '../comum';
import { notificarFim } from '../AvisoPesquisa';
import { dispensarPesquisa, pesquisar, usePesquisa } from './pesquisas';
import {
  FECHAR,
  alternarOpcao,
  desfazerPasso,
  fecharTurno,
  mudouAObra,
  pedidoDaConversa,
  premissasDaCotacao,
  type Passo,
  type Turno,
} from './turno';

interface AcessoIA {
  provedor: Provedor;
  modelo: string;
}

/** Só o provedor escolhido pode receber a conversa e cobrar pela cotação. */
export function acessoIa(): AcessoIA | null {
  const config = lerConfig();
  const { provedor } = config;
  if (!provedor || !lerChave(provedor)) return null;
  return { provedor, modelo: MODELO[provedor].id };
}

type CotacaoNaTela =
  | { estado: 'resultado'; cotacao: Cotacao; premissas: string; cidade: string }
  | { estado: 'usados'; de: string; para: string; pensamento?: string };

type Espera = { tipo: 'conversa'; texto: string } | { tipo: 'cotacao'; etapa: EtapaCotacao };

/** Só o campo de resposta observa o texto. O envio também pode limpá-lo ou restaurá-lo. */
function rascunhoDeResposta(inicial: string) {
  let texto = inicial;
  const ouvintes = new Set<() => void>();
  return {
    ler: () => texto,
    observar: (ouvinte: () => void) => {
      ouvintes.add(ouvinte);
      return () => { ouvintes.delete(ouvinte); };
    },
    definir: (novo: string) => {
      if (novo === texto) return;
      texto = novo;
      ouvintes.forEach(ouvinte => ouvinte());
    },
  };
}

export function useIA({
  o,
  acesso,
  perfil,
  guardar,
  aoEnviar,
  identificarConversa,
  aoAbrir,
  aoPedirCidade,
  aguardandoCidade,
}: {
  o: Orcamento;
  acesso: AcessoIA | null;
  perfil: PerfilProfissional | null;
  guardar: (novo: Orcamento) => void;
  aoEnviar: () => void;
  identificarConversa: () => void;
  aoAbrir: (destino: NonNullable<Turno['abrir']>, novo: Orcamento) => void;
  aoPedirCidade: () => void;
  aguardandoCidade: boolean;
}) {
  const [rascunho] = useState(() => rascunhoDeResposta(lerTextoDaConversa(o.id)));
  const [mensagemPendente, setEsperando] = useState<Espera | null>(null);
  const [pensamento, setPensamento] = useState('');
  const [etapa, setEtapa] = useState('');
  const [pensamentos, setPensamentos] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState('');
  const [removidos, setRemovidos] = useState(0);
  const [passo, setPasso] = useState<Passo | null>(null);
  const [local, setCotacao] = useState<CotacaoNaTela | null>(null);
  const pesquisa = usePesquisa(o.id);
  const esperando: Espera | null = pesquisa?.controle
    ? { tipo: 'cotacao', etapa: pesquisa.etapa } : mensagemPendente;
  const desatualizada = pesquisa?.resultado && premissasDaCotacao(o) !== pesquisa.premissas;
  const cotacao: CotacaoNaTela | null = desatualizada ? null : local ?? (pesquisa?.resultado
    ? { estado: 'resultado', cotacao: pesquisa.resultado, premissas: pesquisa.premissas, cidade: pesquisa.cidade }
    : null);
  const [avisoPendente, setAvisoPendente] = useState(() => !lerConfig().avisoIaVisto);

  // A mensagem enviada continua guardada na aba até ser aplicada: recarregar ou sair da tela
  // com o pedido no meio a devolve ao campo.
  const emVoo = useRef('');
  const guardarTexto = () => {
    guardarTextoDaConversa(o.id, [emVoo.current, rascunho.ler()].filter(Boolean).join('\n'));
  };

  const setTexto = (valor: string) => {
    rascunho.definir(valor);
    marcarPendenciaDeAtualizacao('texto', valor !== '');
    guardarTexto();
    if (valor !== '') identificarConversa();
  };

  const mostrarCotacao = (valor: CotacaoNaTela | null) => {
    dispensarPesquisa(o.id);
    setCotacao(valor);
  };

  useLayoutEffect(() => {
    marcarPendenciaDeAtualizacao('cotacao', cotacao?.estado === 'resultado');
  }, [cotacao?.estado]);

  // A resposta chega depois: ela lê o orçamento de agora, não o de quando a mensagem saiu.
  const atual = useRef({ o, perfil, aoAbrir });
  useLayoutEffect(() => {
    atual.current = { o, perfil, aoAbrir };
  }, [o, perfil, aoAbrir]);
  const pedido = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    marcarPendenciaDeAtualizacao('texto', rascunho.ler() !== '');
    return () => {
      pedido.current?.abort();
      pedido.current = null;
      marcarPedidoIa(false);
      marcarPendenciaDeAtualizacao('texto', false);
      marcarPendenciaDeAtualizacao('cotacao', false);
    };
  }, [rascunho]);

  /** null se já há um pedido (dois toques valem um) ou se a chave foi apagada. */
  const comecar = (): { controle: AbortController; chave: string } | null => {
    if (!acesso || pedido.current || pesquisa?.controle) return null;
    if (pesquisa?.erro) dispensarPesquisa(o.id);
    const chave = lerChave(acesso.provedor);
    if (!chave) {
      setAviso('A chave foi apagada. Cadastre outra em Configurações.');
      return null;
    }
    const controle = new AbortController();
    pedido.current = controle;
    setAviso('');
    marcarPedidoIa(true);
    return { controle, chave };
  };

  const terminar = (controle: AbortController) => {
    if (pedido.current !== controle) return;
    pedido.current = null;
    marcarPedidoIa(false);
    setEsperando(null);
    setPensamento('');
    setEtapa('');
  };

  const marcarAvisoVisto = () => {
    setAvisoPendente(false);
    try {
      const config = lerConfig();
      if (config.provedor === acesso?.provedor && !config.avisoIaVisto) {
        salvarConfig({ ...config, avisoIaVisto: true });
      }
    } catch {
      // Sem armazenamento o aviso só aparece de novo.
    }
  };

  const cotar = async (base: Orcamento) => {
    // Antes de marcar: sem internet a pesquisa do orçamento não pode ser dada por feita.
    if (!navigator.onLine) {
      setAviso('Sem internet: a pesquisa precisa de conexão. Quando voltar, toque em Cotar materiais.');
      return;
    }
    if (!acesso || !base.regiao || pedido.current || pesquisa?.controle) return;
    const chave = lerChave(acesso.provedor);
    if (!chave) {
      setAviso('A chave foi apagada. Cadastre outra em Configurações.');
      return;
    }
    // Mesmo parada ou sem resultado, a pesquisa não se repete sozinha.
    const marcado = marcarPesquisa(base);
    if (marcado !== base) {
      guardar(marcado);
      setPasso((p) => (p && !mudouAObra(p.depois, base) ? { ...p, depois: marcado } : p));
    }
    setAviso('');
    setCotacao(null);
    await pesquisar(base, acesso, chave);
  };

  /** O toque em "Cotar" ou o "cota aí": sem cidade, pergunta primeiro. */
  const pedirCotacao = (base: Orcamento = atual.current.o) => {
    if (base.regiao?.cidade.trim()) void cotar(base);
    else aoPedirCidade();
  };

  const concluir = (turno: Turno) => {
    guardar(turno.orcamento);
    if (turno.passo?.id !== 'precos') {
      setCotacao((c) => (c?.estado === 'usados' ? null : c));
    }
    setPasso(turno.passo);
    if (turno.abrir) atual.current.aoAbrir(turno.abrir, turno.orcamento);
    anunciar(turno.anuncio);
    if (turno.cotar) pedirCotacao(turno.orcamento);
  };

  const fechar = () => {
    if (pedido.current) return;
    setAviso('');
    concluir(fecharTurno({
      o: atual.current.o,
      mensagem: FECHAR,
      resposta: null,
      perfil: atual.current.perfil,
      passo,
      ids: [crypto.randomUUID(), crypto.randomUUID()],
      semRede: !navigator.onLine,
    }));
  };

  const enviar = async (pronta?: string) => {
    const digitado = (pronta ?? rascunho.ler()).trim();
    const inicio = digitado ? comecar() : null;
    if (!acesso || !inicio) return;
    const { controle, chave } = inicio;
    const antes = atual.current.o;
    const limpo = limparTextoDaPessoa(digitado, antes.cliente);
    // A cotação começa depois que este pedido termina: um de cada vez.
    let turno: Turno | null = null;
    // O texto volta se nada for aplicado, sem apagar o que se escreveu enquanto isso.
    const devolver = () => {
      if (pedido.current !== controle) return;
      emVoo.current = '';
      const restante = rascunho.ler();
      setTexto(restante ? `${digitado}\n${restante}` : digitado);
    };
    emVoo.current = digitado;
    if (pronta) guardarTexto();
    else setTexto('');
    setRemovidos(limpo.removidos);
    setPensamento('');
    setEtapa('Analisando o que você escreveu…');
    setEsperando({ tipo: 'conversa', texto: limpo.texto });
    marcarAvisoVisto();
    aoEnviar();
    let fim = 'A IA respondeu. Confira a conversa.';
    try {
      const resposta = await conversar({
        ...acesso,
        chave,
        cliente: antes.cliente,
        pedido: pedidoDaConversa(antes, limpo.texto, atual.current.perfil),
        sinal: controle.signal,
        aoPensar: (texto) => {
          if (pedido.current === controle) setPensamento(texto);
        },
        aoEtapa: (novaEtapa) => {
          if (pedido.current === controle) setEtapa(novaEtapa);
        },
      });
      const agora = atual.current;
      setRemovidos(limpo.removidos + resposta.removidos);
      if (controle.signal.aborted) {
        devolver();
        setAviso('Parado. Nada mudou.');
      } else if (mudouAObra(antes, agora.o)) {
        devolver();
        fim = 'A resposta da IA não foi aplicada.';
        setAviso('O orçamento mudou enquanto a IA respondia, então nada foi aplicado. Envie de novo.');
      } else {
        const idResposta = crypto.randomUUID();
        if (resposta.pensamento) {
          setPensamentos((p) => ({ ...p, [idResposta]: resposta.pensamento! }));
        }
        turno = fecharTurno({
          o: agora.o,
          mensagem: limpo.texto,
          resposta,
          perfil: agora.perfil,
          passo,
          aguardandoCidade,
          ids: [crypto.randomUUID(), idResposta],
        });
        emVoo.current = '';
        guardarTexto();
      }
    } catch (erro) {
      devolver();
      fim = 'Não foi possível concluir a resposta da IA.';
      setAviso(
        controle.signal.aborted
          ? 'Parado. Nada mudou.'
          : mensagemDeErro(erro, 'Não foi possível consultar a IA.'),
      );
    } finally {
      terminar(controle);
    }
    if (turno) concluir(turno);
    // Quem parou ou saiu já sabe. Com a cotação em seguida, o aviso é o dela.
    const vaiCotar = turno?.cotar && turno.orcamento.regiao?.cidade.trim();
    if (!controle.signal.aborted && !vaiCotar) void notificarFim(fim);
  };

  const alternarPreco = (insumoId: string, n: number) => {
    setCotacao(() =>
      cotacao?.estado === 'resultado' ? { ...cotacao, cotacao: alternarOpcao(cotacao.cotacao, insumoId, n) } : cotacao,
    );
  };

  const usarPrecos = (itens: ItemDePreco[]) => {
    if (pedido.current || cotacao?.estado !== 'resultado') return;
    const antes = atual.current.o;
    if (premissasDaCotacao(antes) !== cotacao.premissas) {
      mostrarCotacao(null);
      setAviso('A cidade ou o material mudou depois da cotação. Cote de novo.');
      return;
    }
    const depois = aplicarPrecos(antes, itens);
    guardar(depois);
    setPasso({ id: 'precos', antes, depois });
    const de = textoDoTotal(calcular(antes));
    const para = textoDoTotal(calcular(depois));
    mostrarCotacao({ estado: 'usados', de, para, pensamento: cotacao.cotacao.pensamento });
    anunciar(`Preços aplicados. O total foi de ${de} para ${para}. Pronto. Confira o total e gere o PDF.`);
  };

  const podeDesfazer = passo !== null && esperando === null && !mudouAObra(passo.depois, o);

  const desfazer = () => {
    const agora = atual.current.o;
    if (!passo || pedido.current || mudouAObra(passo.depois, agora)) return;
    const novo = desfazerPasso(agora, passo, crypto.randomUUID());
    guardar(novo);
    setPasso(null);
    mostrarCotacao(null);
    anunciar(novo.conversa?.at(-1)?.texto ?? '');
  };

  return {
    lerTexto: rascunho.ler,
    observarTexto: rascunho.observar,
    setTexto,
    esperando,
    inicioPesquisa: pesquisa?.inicio,
    pensamento: pesquisa?.controle ? pesquisa.pensamento : pensamento,
    etapa: pesquisa?.controle ? pesquisa.detalhe : etapa,
    pensamentoDe: (id: string) => pensamentos[id],
    aviso: aviso || pesquisa?.erro || (desatualizada ? 'A obra mudou. Cote de novo para atualizar preços e prazo.' : ''),
    removidos,
    passo,
    podeDesfazer,
    cotacao,
    avisoPendente,
    enviar,
    fechar,
    parar: () => (pesquisa?.controle ?? pedido.current)?.abort(),
    desfazer,
    pedirCotacao,
    alternarPreco,
    usarPrecos,
    descartarCotacao: () => mostrarCotacao(null),
  };
}

export type IA = ReturnType<typeof useIA>;
