// Chamada à Anthropic pelo SDK oficial, carregado só quando usado.
import type Anthropic from '@anthropic-ai/sdk';
import { ORIGENS } from '../rede';
import {
  ErroIA,
  erroPorStatus,
  ESFORCO,
  localDoUsuario,
  MAX_TOKENS_CONVERSA,
  MAX_TOKENS_SAIDA,
  type Bruta,
  type Chamada,
  type ChamadaConversa,
  type Turno,
} from './esquema';
import { vigiar, type Vigia } from './vigia';

const MAX_CONTINUACOES = 2; // respostas `pause_turn`

function traduzir(
  status: number | undefined,
  tipo: string | null,
  codigo: string | null,
): ErroIA {
  if (tipo === 'billing_error' || codigo === 'enforced_spend_limit_reached') {
    return new ErroIA('saldo');
  }
  if (status !== undefined) return erroPorStatus(status);
  // Sem status: erro enviado no meio do stream (tem tipo) ou falha de conexão (não tem).
  if (tipo === 'rate_limit_error') return new ErroIA('limite');
  return new ErroIA(tipo ? 'indisponivel' : 'rede');
}

const tokensDeEntrada = (uso: Anthropic.Usage): number =>
  uso.input_tokens + (uso.cache_creation_input_tokens ?? 0) + (uso.cache_read_input_tokens ?? 0);

/** Avisa a cada pedaço recebido. O SDK não repassa os `ping`, que são o sinal de vida. */
function buscarVigiado(vigia: Vigia) {
  return async (url: string | URL | Request, opcoes?: RequestInit): Promise<Response> => {
    const resposta = await fetch(url, opcoes);
    vigia.recebeu();
    if (!resposta.body) return resposta;
    const contar = new TransformStream<Uint8Array, Uint8Array>({
      transform(pedaco, saida) {
        vigia.recebeu();
        saida.enqueue(pedaco);
      },
    });
    return new Response(resposta.body.pipeThrough(contar), {
      status: resposta.status,
      statusText: resposta.statusText,
      headers: resposta.headers,
    });
  };
}

/** O SDK e o cliente, e a tradução dos erros dele para os do app. */
async function abrir(chave: string, vigia: Vigia) {
  const { default: Sdk } = await import('@anthropic-ai/sdk').catch(() => {
    throw new ErroIA('rede');
  });

  const cliente = new Sdk({
    apiKey: chave,
    authToken: null,
    baseURL: ORIGENS.anthropic,
    dangerouslyAllowBrowser: true,
    maxRetries: 0, // repetir poderia cobrar duas vezes
    fetch: buscarVigiado(vigia),
    logLevel: 'off',
  });

  const erroDoApp = (erro: unknown): ErroIA => {
    if (erro instanceof ErroIA) return erro;
    const motivo = vigia.motivo();
    if (motivo) return motivo;
    if (erro instanceof Sdk.APIError) return traduzir(erro.status, erro.type, erro.errorCode);
    return new ErroIA('rede');
  };

  return { cliente, erroDoApp };
}

/**
 * O texto fixo, igual em toda chamada, com marca de cache: relê-lo custa menos. Com a marca, a
 * API também guarda sozinha os resultados de cada busca, que de outro modo seriam cobrados
 * inteiros a cada volta da pesquisa. O modo simples não leva a marca.
 */
const textoFixo = (sistema: string, comCache: boolean) =>
  comCache
    ? [{ type: 'text' as const, text: sistema, cache_control: { type: 'ephemeral' as const } }]
    : sistema;

export async function pedirAnthropic(c: Chamada): Promise<Bruta> {
  // Um vigia para o pedido inteiro, com as continuações.
  const vigia = vigiar(c.sinal);
  try {
    return await pesquisarAnthropic(c, vigia);
  } finally {
    vigia.encerrar();
  }
}

async function pesquisarAnthropic(c: Chamada, vigia: Vigia): Promise<Bruta> {
  const { modelo } = c;
  const { cliente, erroDoApp } = await abrir(c.chave, vigia);
  const mensagens: Anthropic.MessageParam[] = [{ role: 'user', content: c.mensagem }];
  const bruta: Bruta = { texto: '', urls: [], buscas: 0, tokensEntrada: 0, tokensSaida: 0 };
  const pensamentos: string[] = [];

  try {
    for (let continuacao = 0; continuacao <= MAX_CONTINUACOES; continuacao++) {
      const interrompido = vigia.motivo();
      if (interrompido) throw interrompido;
      const stream = cliente.messages.stream(
        {
          model: modelo,
          max_tokens: MAX_TOKENS_SAIDA,
          system: textoFixo(c.sistema, c.esquema !== null),
          messages: [...mensagens],
          output_config: {
            effort: ESFORCO,
            ...(c.esquema && { format: { type: 'json_schema', schema: c.esquema } }),
          },
          // Em pause_turn, a API conta as buscas diretas anteriores no mesmo limite.
          tools: [
            {
              type: 'web_search_20260318',
              name: 'web_search',
              max_uses: c.maxBuscas,
              allowed_callers: ['direct'], // resultados na resposta, para conferir as URLs
              user_location: localDoUsuario(c.local),
            },
          ],
        },
        { signal: vigia.sinal },
      );
      let pensamentoTurno = '';
      stream.on('thinking', (_delta, snapshot) => {
        pensamentoTurno = snapshot;
        const acumulado = [...pensamentos, pensamentoTurno].filter(Boolean).join('\n\n');
        c.aoPensar?.(acumulado);
      });
      stream.on('streamEvent', (ev) => {
        if (ev.type === 'content_block_start') {
          if (ev.content_block.type === 'thinking') c.aoEtapa?.('Analisando detalhes da obra…');
          else if (ev.content_block.type === 'server_tool_use') c.aoEtapa?.('Pesquisando preços na internet…');
          else if (ev.content_block.type === 'text') c.aoEtapa?.('Organizando a resposta…');
        }
      });
      const resposta = await stream.finalMessage();

      if (pensamentoTurno.trim()) pensamentos.push(pensamentoTurno.trim());
      else {
        for (const bloco of resposta.content) {
          if (bloco.type === 'thinking' && bloco.thinking.trim()) {
            pensamentos.push(bloco.thinking.trim());
          }
        }
      }

      const uso = resposta.usage;
      bruta.tokensEntrada += tokensDeEntrada(uso);
      bruta.tokensSaida += uso.output_tokens;
      bruta.buscas += uso.server_tool_use?.web_search_requests ?? 0;

      // Sem saída estruturada, as citações da busca partem o JSON em blocos seguidos.
      let ultimoTexto: string | null = null;
      for (const bloco of resposta.content) {
        if (bloco.type === 'text') {
          ultimoTexto = c.esquema ? bloco.text : (ultimoTexto ?? '') + bloco.text;
        } else if (!c.esquema) {
          ultimoTexto = null;
        }
        // Em caso de erro da busca, `content` é um objeto, não uma lista.
        if (bloco.type === 'web_search_tool_result' && Array.isArray(bloco.content)) {
          bruta.urls.push(...bloco.content.map((r) => r.url));
        }
      }

      if (resposta.stop_reason === 'pause_turn') {
        mensagens.push({ role: 'assistant', content: resposta.content });
        continue;
      }
      if (resposta.stop_reason === 'refusal') throw new ErroIA('recusa');
      if (resposta.stop_reason !== 'end_turn' || ultimoTexto === null) {
        throw new ErroIA('resposta_invalida');
      }
      const pensamento = pensamentos.join('\n\n').trim();
      return { ...bruta, texto: ultimoTexto, ...(pensamento ? { pensamento } : {}) };
    }
    throw new ErroIA('resposta_invalida');
  } catch (erro) {
    throw erroDoApp(erro);
  }
}

export async function conversarAnthropic(c: ChamadaConversa): Promise<Turno> {
  const vigia = vigiar(c.sinal);
  try {
    return await responderAnthropic(c, vigia);
  } finally {
    vigia.encerrar();
  }
}

async function responderAnthropic(c: ChamadaConversa, vigia: Vigia): Promise<Turno> {
  const { cliente, erroDoApp } = await abrir(c.chave, vigia);
  try {
    const stream = cliente.messages.stream(
      {
        model: c.modelo,
        max_tokens: MAX_TOKENS_CONVERSA,
        system: textoFixo(c.sistema, c.esquema !== null),
        messages: c.mensagens,
        output_config: {
          effort: ESFORCO,
          ...(c.esquema && { format: { type: 'json_schema', schema: c.esquema } }),
        },
      },
      { signal: vigia.sinal },
    );
    let pensamento = '';
    stream.on('thinking', (_delta, snapshot) => {
      pensamento = snapshot;
      c.aoPensar?.(snapshot);
    });
    stream.on('streamEvent', (ev) => {
      if (ev.type === 'content_block_start') {
        if (ev.content_block.type === 'thinking') c.aoEtapa?.('Analisando detalhes da obra…');
        else if (ev.content_block.type === 'text') c.aoEtapa?.('Organizando a resposta…');
      }
    });
    const resposta = await stream.finalMessage();

    if (resposta.stop_reason === 'refusal') throw new ErroIA('recusa');
    // Antes do texto pode vir o raciocínio.
    const bloco = resposta.content.findLast((b) => b.type === 'text');
    if (resposta.stop_reason !== 'end_turn' || bloco?.type !== 'text') {
      throw new ErroIA('resposta_invalida');
    }
    if (!pensamento.trim()) {
      pensamento = resposta.content
        .flatMap((b) => (b.type === 'thinking' && b.thinking.trim() ? [b.thinking.trim()] : []))
        .join('\n\n');
    }
    return {
      texto: bloco.text,
      tokensEntrada: tokensDeEntrada(resposta.usage),
      tokensSaida: resposta.usage.output_tokens,
      ...(pensamento.trim() ? { pensamento: pensamento.trim() } : {}),
    };
  } catch (erro) {
    throw erroDoApp(erro);
  }
}
