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
  cotarMateriais,
  type Cotacao,
  type EtapaCotacao,
  type ItemDePreco,
} from '../../ia/cotacao';
import type { Orcamento, PerfilProfissional, Provedor } from '../../tipos';
import {
  anunciar,
  hojeIso,
  marcarPedidoIa,
  marcarPendenciaDeAtualizacao,
  mensagemDeErro,
  textoDoTotal,
} from '../comum';
import {
  FECHAR,
  alternarOpcao,
  desfazerPasso,
  fecharTurno,
  mudouAObra,
  ordemDasOpcoes,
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
  | { estado: 'usados'; de: string; para: string };

type Espera = { tipo: 'conversa'; texto: string } | { tipo: 'cotacao'; etapa: EtapaCotacao };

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
  const [texto, atualizarTexto] = useState(() => lerTextoDaConversa(o.id));
  const textoAtual = useRef(texto);
  const [esperando, setEsperando] = useState<Espera | null>(null);
  const [aviso, setAviso] = useState('');
  const [removidos, setRemovidos] = useState(0);
  const [passo, setPasso] = useState<Passo | null>(null);
  const [cotacao, setCotacao] = useState<CotacaoNaTela | null>(null);
  const [avisoPendente, setAvisoPendente] = useState(() => !lerConfig().avisoIaVisto);

  const setTexto = (valor: string) => {
    textoAtual.current = valor;
    atualizarTexto(valor);
    marcarPendenciaDeAtualizacao('texto', valor !== '');
    guardarTextoDaConversa(o.id, valor);
    if (valor !== '') identificarConversa();
  };

  const mostrarCotacao = (valor: CotacaoNaTela | null) => {
    marcarPendenciaDeAtualizacao('cotacao', valor?.estado === 'resultado');
    setCotacao(valor);
  };

  // A resposta chega depois: ela lê o orçamento de agora, não o de quando a mensagem saiu.
  const atual = useRef({ o, perfil, aoAbrir });
  useLayoutEffect(() => {
    atual.current = { o, perfil, aoAbrir };
  }, [o, perfil, aoAbrir]);
  const pedido = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    marcarPendenciaDeAtualizacao('texto', textoAtual.current !== '');
    return () => {
      pedido.current?.abort();
      pedido.current = null;
      marcarPedidoIa(false);
      marcarPendenciaDeAtualizacao('texto', false);
      marcarPendenciaDeAtualizacao('cotacao', false);
    };
  }, []);

  /** null se já há um pedido (dois toques valem um) ou se a chave foi apagada. */
  const comecar = (): { controle: AbortController; chave: string } | null => {
    if (!acesso || pedido.current) return null;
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
    const { regiao } = base;
    const inicio = regiao ? comecar() : null;
    if (!acesso || !regiao || !inicio) return;
    const { controle, chave } = inicio;
    // Mesmo parada ou sem resultado, a pesquisa não se repete sozinha.
    const marcado = marcarPesquisa(base);
    if (marcado !== base) {
      guardar(marcado);
      setPasso((p) => (p && !mudouAObra(p.depois, base) ? { ...p, depois: marcado } : p));
    }
    const premissas = premissasDaCotacao(base);
    mostrarCotacao(null);
    setEsperando({ tipo: 'cotacao', etapa: 'lojas' });
    try {
      const resultado = await cotarMateriais({
        ...acesso,
        o: base,
        chave,
        hoje: hojeIso(),
        sinal: controle.signal,
        aoAndar: (etapa) => {
          if (pedido.current === controle) setEsperando({ tipo: 'cotacao', etapa });
        },
      });
      if (controle.signal.aborted) {
        setAviso('Cotação parada. Nada mudou.');
      } else if (premissasDaCotacao(atual.current.o) !== premissas) {
        setAviso('A cidade ou o material mudou durante a cotação. Cote de novo.');
      } else {
        const materiais = resultado.materiais.map((m) => ({
          ...m,
          opcoes: ordemDasOpcoes(m.opcoes),
        }));
        mostrarCotacao({
          estado: 'resultado',
          cotacao: { ...resultado, materiais },
          premissas,
          cidade: regiao.cidade,
        });
        anunciar('Cotação pronta. Confira antes de usar os preços.');
      }
    } catch (erro) {
      setAviso(
        controle.signal.aborted
          ? 'Cotação parada. Nada mudou.'
          : mensagemDeErro(erro, 'Não foi possível cotar os materiais.'),
      );
    } finally {
      terminar(controle);
    }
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
    const digitado = (pronta ?? texto).trim();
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
      const restante = textoAtual.current;
      setTexto(restante ? `${digitado}\n${restante}` : digitado);
    };
    if (!pronta) setTexto('');
    setRemovidos(limpo.removidos);
    setEsperando({ tipo: 'conversa', texto: limpo.texto });
    marcarAvisoVisto();
    aoEnviar();
    try {
      const resposta = await conversar({
        ...acesso,
        chave,
        cliente: antes.cliente,
        pedido: pedidoDaConversa(antes, limpo.texto, atual.current.perfil),
        sinal: controle.signal,
      });
      const agora = atual.current;
      setRemovidos(limpo.removidos + resposta.removidos);
      if (controle.signal.aborted) {
        devolver();
        setAviso('Parado. Nada mudou.');
      } else if (mudouAObra(antes, agora.o)) {
        devolver();
        setAviso('O orçamento mudou enquanto a IA respondia, então nada foi aplicado. Envie de novo.');
      } else {
        turno = fecharTurno({
          o: agora.o,
          mensagem: limpo.texto,
          resposta,
          perfil: agora.perfil,
          passo,
          aguardandoCidade,
          ids: [crypto.randomUUID(), crypto.randomUUID()],
        });
      }
    } catch (erro) {
      devolver();
      setAviso(
        controle.signal.aborted
          ? 'Parado. Nada mudou.'
          : mensagemDeErro(erro, 'Não foi possível consultar a IA.'),
      );
    } finally {
      terminar(controle);
    }
    if (turno) concluir(turno);
  };

  const alternarPreco = (insumoId: string, n: number) => {
    setCotacao((c) =>
      c?.estado === 'resultado' ? { ...c, cotacao: alternarOpcao(c.cotacao, insumoId, n) } : c,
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
    mostrarCotacao({ estado: 'usados', de, para });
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
    texto,
    setTexto,
    esperando,
    aviso,
    removidos,
    passo,
    podeDesfazer,
    cotacao,
    avisoPendente,
    enviar,
    fechar,
    parar: () => pedido.current?.abort(),
    desfazer,
    pedirCotacao,
    alternarPreco,
    usarPrecos,
    descartarCotacao: () => mostrarCotacao(null),
  };
}

export type IA = ReturnType<typeof useIA>;
