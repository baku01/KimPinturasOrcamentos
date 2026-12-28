import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pedirSugestao, type PedidoIA } from './index';

// Todos os dados são fictícios; `fetch` é simulado.
const CHAVE = 'chave-ficticia-anthropic';
const URL_LOJA = 'https://loja-ficticia.example/lata';
const fetchFalso = vi.fn<typeof fetch>();

const pedido: PedidoIA = {
  cidade: 'Cidade Fictícia',
  uf: 'SP',
  descricaoServico: 'pintar um quarto',
  ambientes: [],
  catalogo: [],
  servicosAtuais: [],
  insumos: [],
  funcoes: [],
  lojas: [],
  extrasComUnidade: [],
  andaimes: [],
};

const resposta = JSON.stringify({
  servicos: [],
  embalagens: [
    { insumoId: 'i', tamanho: 18, precoReais: 111.11, loja: null, fonteUrl: URL_LOJA },
  ],
  funcoes: [],
  extras: [],
  avisos: [],
});

const busca = [
  { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'teste' } },
  {
    type: 'web_search_tool_result',
    tool_use_id: 's1',
    content: [
      { type: 'web_search_result', url: URL_LOJA, title: 'Teste', encrypted_content: 'x' },
    ],
  },
];
const texto = (t: string) => ({ type: 'text', text: t });

/** Resposta em SSE, no formato de streaming da Messages API. */
function sse(content: { type: string; text?: string }[], stopReason: string | null): Response {
  const eventos: { type: string }[] = [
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
    } as { type: string },
  ];
  content.forEach((bloco, index) => {
    const ehTexto = bloco.type === 'text';
    eventos.push({
      type: 'content_block_start',
      index,
      content_block: ehTexto ? { type: 'text', text: '' } : bloco,
    } as { type: string });
    if (ehTexto) {
      eventos.push({
        type: 'content_block_delta',
        index,
        delta: { type: 'text_delta', text: bloco.text },
      } as { type: string });
    }
    eventos.push({ type: 'content_block_stop', index } as { type: string });
  });
  eventos.push(
    {
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: 20, server_tool_use: { web_search_requests: 1 } },
    } as { type: string },
    { type: 'message_stop' },
  );
  const corpo = eventos.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  return new Response(corpo, { headers: { 'content-type': 'text/event-stream' } });
}

const erro = (status: number, type: string, extra: object = {}) =>
  new Response(
    JSON.stringify({ type: 'error', error: { type, message: `eco ${CHAVE}`, ...extra } }),
    { status, headers: { 'content-type': 'application/json' } },
  );

const pedir = (sinal = new AbortController().signal) =>
  pedirSugestao({
    provedor: 'anthropic',
    chave: CHAVE,
    modelo: 'claude-sonnet-5-6',
    pedido,
    sinal,
  });

const corpoEnviado = (chamada: number) =>
  JSON.parse(String(fetchFalso.mock.calls[chamada]?.[1]?.body));

async function falha(codigo: string) {
  const e: unknown = await pedir().then(
    () => null,
    (motivo: unknown) => motivo,
  );
  expect(e).toMatchObject({ name: 'ErroIA', codigo });
  const tudo = `${String(e)} ${JSON.stringify(e)} ${(e as Error).stack}`;
  expect(tudo).not.toContain(CHAVE);
}

beforeEach(() => {
  fetchFalso.mockReset();
  vi.stubGlobal('fetch', fetchFalso);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Anthropic', () => {
  it('devolve a sugestão e o consumo, com a chave só no cabeçalho da Anthropic', async () => {
    fetchFalso.mockResolvedValueOnce(sse([...busca, texto(resposta)], 'end_turn'));
    const r = await pedir();
    expect(r.sugestao.embalagens[0]?.fonteUrl).toBe(URL_LOJA);
    expect(r).toMatchObject({ buscas: 1, tokensEntrada: 100, tokensSaida: 20 });

    expect(fetchFalso).toHaveBeenCalledTimes(1);
    const [url, opcoes] = fetchFalso.mock.calls[0]!;
    expect(String(url)).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/);
    expect(String(url)).not.toContain(CHAVE);
    const cabecalhos = new Headers(opcoes?.headers);
    // O SDK envia a chave em `Authorization: Bearer`, o cabeçalho principal da
    // documentação da API (`x-api-key` é a alternativa legada).
    expect(cabecalhos.get('authorization')).toBe(`Bearer ${CHAVE}`);
    expect(cabecalhos.get('x-api-key')).toBeNull();
    const comChave = [...cabecalhos].filter(([, valor]) => valor.includes(CHAVE));
    expect(comChave.map(([nome]) => nome)).toEqual(['authorization']);
    // Exigido pela API para aceitar pedido feito pelo navegador (CORS).
    expect(cabecalhos.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    expect(String(opcoes?.body)).not.toContain(CHAVE);

    const corpo = corpoEnviado(0);
    expect(corpo).not.toHaveProperty('fallbacks');
    expect(corpo).toMatchObject({
      model: 'claude-sonnet-5-6',
      max_tokens: 32000,
      stream: true,
      output_config: { format: { type: 'json_schema' } },
      tools: [
        {
          type: 'web_search_20260318',
          max_uses: 6,
          allowed_callers: ['direct'],
          user_location: { country: 'BR', city: 'Cidade Fictícia', region: 'SP' },
        },
      ],
    });
  });

  it('URL que a busca não devolveu vira null', async () => {
    fetchFalso.mockResolvedValueOnce(sse([texto(resposta)], 'end_turn'));
    const r = await pedir();
    expect(r.sugestao.embalagens[0]?.fonteUrl).toBeNull();
  });

  it('retoma `pause_turn` e aproveita as URLs da primeira parte', async () => {
    fetchFalso
      .mockResolvedValueOnce(sse(busca, 'pause_turn'))
      .mockResolvedValueOnce(sse([texto(resposta)], 'end_turn'));
    const r = await pedir();
    expect(r.sugestao.embalagens[0]?.fonteUrl).toBe(URL_LOJA);
    expect(r.tokensEntrada).toBe(200);
    expect(corpoEnviado(1).messages.map((m: { role: string }) => m.role)).toEqual([
      'user',
      'assistant',
    ]);
  });

  it('desiste depois de duas retomadas', async () => {
    fetchFalso.mockImplementation(async () => sse(busca, 'pause_turn'));
    await falha('resposta_invalida');
    expect(fetchFalso).toHaveBeenCalledTimes(3);
  });

  it.each([
    [401, 'authentication_error', {}, 'chave'],
    [403, 'permission_error', {}, 'permissao'],
    [402, 'billing_error', {}, 'saldo'],
    [429, 'rate_limit_error', {}, 'limite'],
    [429, 'rate_limit_error', { details: { error_code: 'enforced_spend_limit_reached' } }, 'saldo'],
    [400, 'invalid_request_error', {}, 'indisponivel'],
    [500, 'api_error', {}, 'indisponivel'],
    [529, 'overloaded_error', {}, 'indisponivel'],
  ])('erro %i %s', async (status, tipo, extra, codigo) => {
    fetchFalso.mockImplementation(async () => erro(status, tipo, extra));
    await falha(codigo);
    expect(fetchFalso).toHaveBeenCalledTimes(1); // sem repetição automática
  });

  it('falha de conexão', async () => {
    fetchFalso.mockRejectedValue(new TypeError(`falhou ${CHAVE}`));
    await falha('rede');
  });

  it.each([
    ['refusal', 'recusa'],
    ['max_tokens', 'resposta_invalida'],
    ['schema_enforcement_failed', 'resposta_invalida'],
    [null, 'resposta_invalida'],
  ])('parada %s não usa o conteúdo', async (parada, codigo) => {
    fetchFalso.mockResolvedValueOnce(sse([texto(resposta)], parada));
    await falha(codigo);
  });

  it('JSON inválido', async () => {
    fetchFalso.mockResolvedValueOnce(sse([texto('{"servicos":[')], 'end_turn'));
    await falha('resposta_invalida');
  });

  it('cancelamento durante o pedido e antes dele', async () => {
    const controle = new AbortController();
    fetchFalso.mockImplementation(async () => {
      controle.abort();
      throw new DOMException('abortado', 'AbortError');
    });
    await expect(pedir(controle.signal)).rejects.toMatchObject({ codigo: 'cancelado' });

    fetchFalso.mockClear();
    await expect(pedir(controle.signal)).rejects.toMatchObject({ codigo: 'cancelado' });
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('chave com caractere inválido é recusada sem pedido', async () => {
    await expect(
      pedirSugestao({
        provedor: 'anthropic',
        chave: 'chave\ncom-quebra',
        modelo: 'm',
        pedido,
        sinal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ codigo: 'chave' });
    expect(fetchFalso).not.toHaveBeenCalled();
  });
});
