// Chamada à Responses API da OpenAI com um único `fetch`, sem streaming.
import { z } from 'zod';
import { ORIGENS } from '../rede';
import {
  ErroIA,
  erroPorStatus,
  ESQUEMA_JSON,
  INSTRUCOES,
  localDoUsuario,
  MAX_BUSCAS,
  MAX_TOKENS_SAIDA,
  type Bruta,
  type Chamada,
} from './esquema';

const LIMITE_MS = 10 * 60 * 1000;

// Só o que se usa; o resto da resposta é ignorado.
const link = z.object({ url: z.string().nullish() });
const formatoResposta = z.object({
  status: z.string(),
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

const formatoErro = z.object({
  error: z.object({ type: z.string().nullish(), code: z.string().nullish() }),
});

const SEM_SALDO = /^(insufficient_quota|credit_balance_exhausted)$|_(spend|usage)_limit_exceeded$/;

function lerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

function erroHttp(status: number, corpo: unknown): ErroIA {
  const lido = formatoErro.safeParse(corpo);
  const erro = lido.success ? lido.data.error : null;
  if (erro && [erro.type, erro.code].some((v) => v && SEM_SALDO.test(v))) {
    return new ErroIA('saldo');
  }
  return erroPorStatus(status);
}

export async function pedirOpenAI({ chave, modelo, pedido, sinal }: Chamada): Promise<Bruta> {
  // Sem `AbortSignal.any`, que falta no Safari anterior ao 17.4: um controle só para o
  // cancelamento e o tempo limite. Sinal já abortado é barrado em `pedirSugestao`.
  const controle = new AbortController();
  const abortar = () => controle.abort();
  sinal.addEventListener('abort', abortar);
  const temporizador = setTimeout(abortar, LIMITE_MS);
  let status: number;
  let texto: string;
  try {
    const resposta = await fetch(`${ORIGENS.openai}/v1/responses`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelo,
        store: false,
        max_output_tokens: MAX_TOKENS_SAIDA,
        max_tool_calls: MAX_BUSCAS,
        tools: [{ type: 'web_search', user_location: localDoUsuario(pedido) }],
        include: ['web_search_call.action.sources'],
        text: {
          format: { type: 'json_schema', name: 'orcamento', strict: true, schema: ESQUEMA_JSON },
        },
        instructions: INSTRUCOES,
        input: JSON.stringify(pedido),
      }),
      signal: controle.signal,
    });
    status = resposta.status;
    texto = await resposta.text();
  } catch {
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

  const corpo = lerJson(texto);
  if (status < 200 || status >= 300) throw erroHttp(status, corpo);

  const lida = formatoResposta.safeParse(corpo);
  if (!lida.success) throw new ErroIA('resposta_invalida');
  const { output, usage, status: situacao, incomplete_details: incompleta } = lida.data;

  const partes = output.flatMap((item) => item.content ?? []);
  if (partes.some((p) => p.type === 'refusal') || incompleta?.reason === 'content_filter') {
    throw new ErroIA('recusa');
  }
  if (situacao === 'failed') throw new ErroIA('indisponivel');
  if (situacao !== 'completed') throw new ErroIA('resposta_invalida');

  const mensagem = output.filter((item) => item.type === 'message').at(-1);
  const final = (mensagem?.content ?? [])
    .filter((p) => p.type === 'output_text')
    .map((p) => p.text ?? '')
    .join('');
  if (!final) throw new ErroIA('resposta_invalida');

  const links = [
    ...output.flatMap((item) => [...(item.action?.sources ?? []), { url: item.action?.url }]),
    ...partes.flatMap((p) => p.annotations ?? []),
  ];

  return {
    texto: final,
    urls: links.flatMap((l) => (l.url ? [l.url] : [])),
    buscas: output.filter((i) => i.type === 'web_search_call' && i.action?.type === 'search').length,
    tokensEntrada: usage?.input_tokens ?? 0,
    tokensSaida: usage?.output_tokens ?? 0,
  };
}
