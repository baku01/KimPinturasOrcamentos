// Chamada à Responses API da OpenAI com um único `fetch`, recebida em streaming: esperando a
// resposta inteira, o navegador desiste por falta de dados (o Firefox, em 5 min).
import { z } from 'zod';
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
import { lerSSE } from './sse';

// Esforço alto com busca demora, e resposta abandonada é paga e perdida. Dá para cancelar.
const LIMITE_MS = 20 * 60 * 1000;

// Como o provedor identifica um erro: no HTTP, no evento `error` e em `response.failed`.
const detalhe = z.object({ type: z.string().nullish(), code: z.string().nullish() });

// Só o que se usa; o resto da resposta é ignorado.
const link = z.object({ url: z.string().nullish() });
const formatoResposta = z.object({
  status: z.string(),
  error: detalhe.nullish().catch(null),
  incomplete_details: z.object({ reason: z.string().nullish() }).nullish(),
  output: z.array(
    z.object({
      type: z.string(),
      content: z
        .array(
          z.object({
            type: z.string(),
            text: z.string().nullish(),
            annotations: z.array(link).nullish(),
          }),
        )
        .nullish(),
      action: z
        .object({
          type: z.string().nullish(),
          url: z.string().nullish(),
          sources: z.array(link).nullish(),
        })
        .nullish(),
    }),
  ),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).nullish(),
});

const formatoErro = z.object({ error: detalhe });

const SEM_SALDO = /^(insufficient_quota|credit_balance_exhausted)$|_(spend|usage)_limit_exceeded$/;
const LIMITE_DE_USO = /^(rate_limit_(exceeded|error)|too_many_requests)$/;

// Os três trazem em `response` o mesmo objeto de um pedido sem streaming.
const FINAIS = ['response.completed', 'response.incomplete', 'response.failed'];
// Sem `.optional()`, o zod 4.6 recusa o evento em que a chave falta, e cada um traz só a sua.
// O `error` vem com `code` no topo (documentação) ou dentro de `error` (serviço real).
const formatoEvento = z.object({
  type: z.string(),
  code: z.unknown().optional(),
  error: detalhe.nullish().catch(null),
  response: z.unknown().optional(),
});

function lerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

/** Saldo ou limite, pelo tipo ou código. O texto do provedor nunca é repassado. */
function erroPorCodigo(...codigos: unknown[]): ErroIA | null {
  const textos = codigos.filter((c) => typeof c === 'string');
  if (textos.some((c) => SEM_SALDO.test(c))) return new ErroIA('saldo');
  return textos.some((c) => LIMITE_DE_USO.test(c)) ? new ErroIA('limite') : null;
}

function erroHttp(status: number, corpo: unknown): ErroIA {
  const lido = formatoErro.safeParse(corpo);
  const erro = lido.success ? lido.data.error : null;
  return erroPorCodigo(erro?.type, erro?.code) ?? erroPorStatus(status);
}

/** A resposta do evento que encerra o stream. Os outros eventos não interessam. */
function eventoFinal(dados: string): { resposta: unknown } | undefined {
  const lido = formatoEvento.safeParse(lerJson(dados));
  if (!lido.success) return undefined;
  const { type, code, error, response } = lido.data;
  if (type === 'error') {
    throw erroPorCodigo(code, error?.type, error?.code) ?? new ErroIA('indisponivel');
  }
  return FINAIS.includes(type) ? { resposta: response } : undefined;
}

/** Um `fetch`, com cancelamento e tempo limite; só devolve resposta concluída e com texto. */
async function enviar(chave: string, pedido: object, sinal: AbortSignal) {
  // Sem `AbortSignal.any`, que falta no Safari anterior ao 17.4: um controle só para o
  // cancelamento e o tempo limite. Sinal já abortado é barrado em `chaveParaEnvio`.
  const controle = new AbortController();
  const abortar = () => controle.abort();
  sinal.addEventListener('abort', abortar);
  const temporizador = setTimeout(abortar, LIMITE_MS);
  let recebida: unknown;
  try {
    const resposta = await fetch(`${ORIGENS.openai}/v1/responses`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...pedido, stream: true }),
      signal: controle.signal,
    });
    // Pedido recusado vem em JSON, não em eventos.
    if (!resposta.ok) throw erroHttp(resposta.status, lerJson(await resposta.text()));
    const fim = resposta.body && (await lerSSE(resposta.body, eventoFinal));
    if (!fim) throw new Error('sem evento final');
    recebida = fim.resposta;
  } catch (erro) {
    if (erro instanceof ErroIA) throw erro;
    // O erro original não é repassado: pode conter o cabeçalho com a chave.
    if (sinal.aborted) throw new ErroIA('cancelado');
    // Abortado sem cancelamento do usuário: foi o temporizador.
    if (controle.signal.aborted) {
      throw new ErroIA('indisponivel', 'A IA demorou demais para responder.');
    }
    throw new ErroIA('rede');
  } finally {
    clearTimeout(temporizador);
    sinal.removeEventListener('abort', abortar);
  }

  const lida = formatoResposta.safeParse(recebida);
  if (!lida.success) throw new ErroIA('resposta_invalida');
  const { output, usage, status: situacao, incomplete_details: incompleta } = lida.data;

  const partes = output.flatMap((item) => item.content ?? []);
  if (partes.some((p) => p.type === 'refusal') || incompleta?.reason === 'content_filter') {
    throw new ErroIA('recusa');
  }
  if (situacao === 'failed') {
    const erro = lida.data.error;
    throw erroPorCodigo(erro?.type, erro?.code) ?? new ErroIA('indisponivel');
  }
  if (situacao !== 'completed') throw new ErroIA('resposta_invalida');

  const mensagem = output.filter((item) => item.type === 'message').at(-1);
  const final = (mensagem?.content ?? [])
    .filter((p) => p.type === 'output_text')
    .map((p) => p.text ?? '')
    .join('');
  if (!final) throw new ErroIA('resposta_invalida');

  return {
    final,
    partes,
    output,
    tokensEntrada: usage?.input_tokens ?? 0,
    tokensSaida: usage?.output_tokens ?? 0,
  };
}

export async function pedirOpenAI(c: Chamada): Promise<Bruta> {
  const { final, partes, output, ...consumo } = await enviar(
    c.chave,
    {
      model: c.modelo,
      store: false,
      max_output_tokens: MAX_TOKENS_SAIDA,
      reasoning: { effort: ESFORCO },
      max_tool_calls: c.maxBuscas,
      tools: [{ type: 'web_search', user_location: localDoUsuario(c.local) }],
      include: ['web_search_call.action.sources'],
      ...(c.esquema && {
        text: {
          format: { type: 'json_schema', name: c.nome, strict: true, schema: c.esquema },
        },
      }),
      instructions: c.sistema,
      input: c.mensagem,
    },
    c.sinal,
  );

  const links = [
    ...output.flatMap((item) => [...(item.action?.sources ?? []), { url: item.action?.url }]),
    ...partes.flatMap((p) => p.annotations ?? []),
  ];

  return {
    texto: final,
    urls: links.flatMap((l) => (l.url ? [l.url] : [])),
    buscas: output.filter((i) => i.type === 'web_search_call' && i.action?.type === 'search').length,
    ...consumo,
  };
}

export async function conversarOpenAI(c: ChamadaConversa): Promise<Turno> {
  // O texto fixo vai numa mensagem `developer`, com o ponto de cache logo depois dele:
  // em `instructions` ele não entraria no cache.
  const fixo = {
    role: 'developer',
    content: c.esquema
      ? [{ type: 'input_text', text: c.sistema, prompt_cache_breakpoint: { mode: 'explicit' } }]
      : c.sistema,
  };
  const { final, tokensEntrada, tokensSaida } = await enviar(
    c.chave,
    {
      model: c.modelo,
      store: false,
      max_output_tokens: MAX_TOKENS_CONVERSA,
      reasoning: { effort: ESFORCO },
      ...(c.esquema && {
        prompt_cache_options: { mode: 'explicit' },
        text: {
          format: { type: 'json_schema', name: 'conversa', strict: true, schema: c.esquema },
        },
      }),
      input: [fixo, ...c.mensagens],
    },
    c.sinal,
  );
  return { texto: final, tokensEntrada, tokensSaida };
}
