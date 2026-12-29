type Evento = { type: string; [campo: string]: unknown };

/** Os eventos num corpo `text/event-stream`, como os dois provedores mandam. */
export function sseDeEventos(eventos: Evento[]): Response {
  const corpo = eventos.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  return new Response(corpo, { headers: { 'content-type': 'text/event-stream' } });
}

/** Resposta da Responses API: o evento final segue o `status` e leva o objeto inteiro. */
export function sseOpenAI(response: { status?: string; [campo: string]: unknown }): Response {
  const fim = response.status === 'failed' || response.status === 'incomplete'
    ? response.status
    : 'completed';
  return sseDeEventos([
    { type: 'response.created', response: { status: 'in_progress', output: [] } },
    { type: `response.${fim}`, response },
  ]);
}

/** Resposta em SSE, no formato de streaming da Messages API. */
export function sse(
  content: { type: string; text?: string }[],
  stopReason: string | null,
): Response {
  const eventos: Evento[] = [
    {
      type: 'message_start',
      message: {
        id: 'msg_teste',
        type: 'message',
        role: 'assistant',
        model: 'modelo-teste',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 100, output_tokens: 1 },
      },
    },
  ];
  content.forEach((bloco, index) => {
    const ehTexto = bloco.type === 'text';
    eventos.push({
      type: 'content_block_start',
      index,
      content_block: ehTexto ? { type: 'text', text: '' } : bloco,
    });
    if (ehTexto) {
      eventos.push({
        type: 'content_block_delta',
        index,
        delta: { type: 'text_delta', text: bloco.text },
      });
    }
    eventos.push({ type: 'content_block_stop', index });
  });
  eventos.push(
    {
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: {
        output_tokens: 20,
        server_tool_use: {
          web_search_requests: content.filter((b) => b.type === 'web_search_tool_result').length,
        },
      },
    },
    { type: 'message_stop' },
  );
  return sseDeEventos(eventos);
}
