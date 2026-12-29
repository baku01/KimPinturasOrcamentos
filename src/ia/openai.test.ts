import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pedirSugestao, type PedidoIA } from './index';
import { sseDeEventos, sseOpenAI } from './sseDeTeste';

// Todos os dados são fictícios; `fetch` é simulado.
const CHAVE = 'chave-ficticia-openai';
const URL_LOJA = 'https://loja-ficticia.example/lata';
const fetchFalso = vi.fn<typeof fetch>();

const pedido: PedidoIA = {
  cidade: '',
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

const buscaCom = (action: object) => ({ type: 'web_search_call', status: 'completed', action });
const busca = buscaCom({
  type: 'search',
  sources: [{ type: 'url', url: `${URL_LOJA}?utm_source=openai` }],
});
const mensagem = (...content: object[]) => ({ type: 'message', role: 'assistant', content });
const texto = (t: string) => ({ type: 'output_text', text: t, annotations: [] });

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const ok = (output: object[], resto: object = {}) =>
  sseOpenAI({
    status: 'completed',
    output: [{ type: 'reasoning', summary: [] }, ...output],
    usage: { input_tokens: 100, output_tokens: 20 },
    ...resto,
  });

const pedir = (sinal = new AbortController().signal) =>
  pedirSugestao({ provedor: 'openai', chave: CHAVE, modelo: 'gpt-6.2-sol', pedido, sinal });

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
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('OpenAI', () => {
  it('devolve a sugestão e o consumo, com a chave só no cabeçalho da OpenAI', async () => {
    fetchFalso.mockResolvedValueOnce(ok([busca, mensagem(texto(resposta))]));
    const r = await pedir();
    expect(r.sugestao.embalagens[0]?.fonteUrl).toBe(URL_LOJA);
    expect(r).toMatchObject({ buscas: 1, tokensEntrada: 100, tokensSaida: 20 });

    expect(fetchFalso).toHaveBeenCalledTimes(1);
    const [url, opcoes] = fetchFalso.mock.calls[0]!;
    expect(url).toBe('https://api.openai.com/v1/responses');
    const cabecalhos = new Headers(opcoes?.headers);
    expect(cabecalhos.get('authorization')).toBe(`Bearer ${CHAVE}`);
    expect(cabecalhos.get('x-api-key')).toBeNull();
    expect(String(opcoes?.body)).not.toContain(CHAVE);
    const corpo = JSON.parse(String(opcoes?.body));
    expect(corpo).toMatchObject({
      model: 'gpt-6.2-sol',
      reasoning: { effort: 'medium' },
      stream: true,
      store: false,
      max_output_tokens: 64000,
      max_tool_calls: 6,
      include: ['web_search_call.action.sources'],
      tools: [{ type: 'web_search', user_location: { country: 'BR', region: 'SP' } }],
      text: { format: { type: 'json_schema', strict: true } },
    });
    expect(corpo.tools[0].user_location).not.toHaveProperty('city');
    // `instructions` não entra no cache da OpenAI: o texto fixo abre a entrada.
    expect(corpo).not.toHaveProperty('instructions');
    expect(corpo.input.map((m: { role: string }) => m.role)).toEqual(['developer', 'user']);
  });

  it('aceita URL de página aberta e rejeita URL não consultada', async () => {
    fetchFalso.mockResolvedValueOnce(
      ok([buscaCom({ type: 'open_page', url: URL_LOJA }), mensagem(texto(resposta))]),
    );
    expect((await pedir()).sugestao.embalagens[0]?.fonteUrl).toBe(URL_LOJA);

    fetchFalso.mockResolvedValueOnce(ok([mensagem(texto(resposta))]));
    expect((await pedir()).sugestao.embalagens[0]?.fonteUrl).toBeNull();
  });

  it('lê a última mensagem', async () => {
    fetchFalso.mockResolvedValueOnce(
      ok([mensagem(texto('Vou pesquisar.')), busca, mensagem(texto(resposta))]),
    );
    await expect(pedir()).resolves.toMatchObject({ buscas: 1 });
  });

  it.each([
    [401, {}, 'chave'],
    [403, {}, 'permissao'],
    [429, { type: 'rate_limit_error', code: 'rate_limit_exceeded' }, 'limite'],
    [429, { type: 'insufficient_quota' }, 'saldo'],
    [429, { code: 'credit_balance_exhausted' }, 'saldo'],
    [429, { code: 'project_spend_limit_exceeded' }, 'saldo'],
    [400, { type: 'invalid_request_error' }, 'indisponivel'],
    [500, {}, 'indisponivel'],
    [503, {}, 'indisponivel'],
  ])('erro %i %o', async (status, detalhes, codigo) => {
    fetchFalso.mockImplementation(async () =>
      json({ error: { message: `eco ${CHAVE}`, ...detalhes } }, status),
    );
    await falha(codigo);
    expect(fetchFalso).toHaveBeenCalledTimes(1); // sem repetição automática
  });

  it('erro que não é JSON', async () => {
    fetchFalso.mockResolvedValueOnce(new Response('<html>erro</html>', { status: 502 }));
    await falha('indisponivel');
  });

  it('falha de conexão não repassa o erro original', async () => {
    fetchFalso.mockRejectedValue(new TypeError(`cabeçalho Bearer ${CHAVE}`));
    await falha('rede');
  });

  it.each([
    ['recusa', ok([mensagem({ type: 'refusal', refusal: 'não' })]), 'recusa'],
    [
      'truncada',
      ok([mensagem(texto(resposta))], {
        status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
      }),
      'resposta_invalida',
    ],
    ['com falha', ok([], { status: 'failed' }), 'indisponivel'],
    [
      'barrada pelo filtro',
      ok([], { status: 'incomplete', incomplete_details: { reason: 'content_filter' } }),
      'recusa',
    ],
    ['sem mensagem', ok([busca]), 'resposta_invalida'],
    ['com JSON inválido', ok([mensagem(texto('{'))]), 'resposta_invalida'],
    ['fora do formato', sseOpenAI({ inesperado: true }), 'resposta_invalida'],
  ])('resposta %s', async (_nome, simulada, codigo) => {
    fetchFalso.mockResolvedValueOnce(simulada);
    await falha(codigo);
  });

  const eco = `eco ${CHAVE}`;

  it.each([
    // Plano, como na documentação.
    [{ code: 'insufficient_quota' }, 'saldo'],
    [{ code: 'project_spend_limit_exceeded' }, 'saldo'],
    [{ code: 'rate_limit_exceeded' }, 'limite'],
    [{ code: 'too_many_requests' }, 'limite'],
    [{ code: 'server_error' }, 'indisponivel'],
    [{ code: null }, 'indisponivel'],
    // Aninhado, como o serviço manda.
    [{ error: { type: 'insufficient_quota', code: 'credit_balance_exhausted' } }, 'saldo'],
    [{ error: { type: 'insufficient_quota', code: null } }, 'saldo'],
    [{ error: { type: 'invalid_request_error', code: 'rate_limit_exceeded' } }, 'limite'],
    [{ error: { type: 'rate_limit_error' } }, 'limite'],
    [{ error: { type: 'server_error', code: 'codigo_novo', message: eco } }, 'indisponivel'],
    [{ error: null }, 'indisponivel'],
  ])('evento `error` %o, sem repassar o texto do provedor', async (campos, codigo) => {
    fetchFalso.mockResolvedValueOnce(
      sseDeEventos([{ type: 'error', message: eco, sequence_number: 1, ...campos }]),
    );
    await falha(codigo);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ error: { code: 'insufficient_quota', message: eco } }, 'saldo'],
    [{ error: { code: 'rate_limit_exceeded', message: eco } }, 'limite'],
    [{ error: { code: 'server_error', message: eco } }, 'indisponivel'],
    [{ error: { message: eco } }, 'indisponivel'],
    [{ error: null }, 'indisponivel'],
    [{}, 'indisponivel'],
  ])('`response.failed` com %o', async (campos, codigo) => {
    fetchFalso.mockResolvedValueOnce(ok([], { status: 'failed', ...campos }));
    await falha(codigo);
  });

  it('reconhece o evento pelo `type` dos dados, sem a linha `event:`', async () => {
    const fim = {
      type: 'response.completed',
      response: { status: 'completed', output: [mensagem(texto(resposta))] },
    };
    fetchFalso.mockResolvedValueOnce(new Response(`data: ${JSON.stringify(fim)}\n\n`));
    await expect(pedir()).resolves.toMatchObject({ buscas: 0 });
  });

  const comeco = new TextEncoder().encode(
    'data: {"type":"response.output_text.delta","delta":"a"}\n\n',
  );

  it.each([
    ['fecha', (c: ReadableStreamDefaultController) => c.close()],
    ['falha', (c: ReadableStreamDefaultController) => c.error(new TypeError(`caiu ${CHAVE}`))],
  ])('conexão que %s no meio, sem evento final, é erro de rede', async (_nome, acabar) => {
    let lidos = 0;
    fetchFalso.mockResolvedValueOnce(
      new Response(
        new ReadableStream<Uint8Array>({
          pull: (c) => (lidos++ === 0 ? c.enqueue(comeco) : acabar(c)),
        }),
      ),
    );
    await falha('rede');
  });

  const sinalEnviado = () => fetchFalso.mock.calls[0]?.[1]?.signal;

  /** Começa a responder e para. Abortar o sinal derruba a leitura, como no navegador. */
  function pararNoMeio() {
    const parado: { corpo?: ReadableStream<Uint8Array> } = {};
    fetchFalso.mockImplementation(async (_url, opcoes) => {
      parado.corpo = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(comeco);
          opcoes?.signal?.addEventListener('abort', () =>
            c.error(new DOMException('abortado', 'AbortError')),
          );
        },
      });
      return new Response(parado.corpo);
    });
    return parado;
  }

  it('cancelamento durante a leitura dá `cancelado` e solta o leitor', async () => {
    const parado = pararNoMeio();
    const controle = new AbortController();
    const espera = expect(pedir(controle.signal)).rejects.toMatchObject({ codigo: 'cancelado' });
    await vi.waitFor(() => expect(parado.corpo?.locked).toBe(true));
    controle.abort();
    await espera;
    expect(parado.corpo?.locked).toBe(false);
  });

  const demorou = { codigo: 'indisponivel', message: 'A IA demorou demais para responder.' };
  const MINUTO = 60 * 1000;

  it('desiste se o provedor parar de mandar dados por 5 minutos', async () => {
    vi.useFakeTimers();
    const parado = pararNoMeio();
    const espera = expect(pedir()).rejects.toMatchObject(demorou);
    await vi.advanceTimersByTimeAsync(5 * MINUTO - 1);
    expect(parado.corpo?.locked).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    await espera;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('com dados chegando, o limite é de 20 minutos no total', async () => {
    vi.useFakeTimers();
    let mandar: ReadableStreamDefaultController<Uint8Array> | undefined;
    fetchFalso.mockImplementation(async (_url, opcoes) =>
      new Response(new ReadableStream<Uint8Array>({
        start(c) {
          mandar = c;
          opcoes?.signal?.addEventListener('abort', () =>
            c.error(new DOMException('abortado', 'AbortError')),
          );
        },
      })),
    );
    const espera = expect(pedir()).rejects.toMatchObject(demorou);
    for (let minuto = 0; minuto < 19; minuto++) {
      await vi.advanceTimersByTimeAsync(MINUTO);
      mandar?.enqueue(comeco);
    }
    await vi.advanceTimersByTimeAsync(MINUTO - 1);
    expect(sinalEnviado()?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await espera;
    expect(sinalEnviado()?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sem internet por 15 segundos, encerra a conexão; uma queda curta não atrapalha', async () => {
    vi.useFakeTimers();
    const janela = new EventTarget();
    vi.stubGlobal('window', janela);
    pararNoMeio();
    const espera = expect(pedir()).rejects.toMatchObject({ codigo: 'rede' });
    await vi.advanceTimersByTimeAsync(1000);
    janela.dispatchEvent(new Event('offline'));
    await vi.advanceTimersByTimeAsync(14_000);
    janela.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(MINUTO);
    expect(sinalEnviado()?.aborted).toBe(false);
    janela.dispatchEvent(new Event('offline'));
    await vi.advanceTimersByTimeAsync(15_000);
    await espera;
    expect(sinalEnviado()?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  /** `fetch` que só termina quando o sinal recebido é abortado. */
  const pendurar = () =>
    fetchFalso.mockImplementation(
      (_url, opcoes) =>
        new Promise<Response>((_resolve, reject) => {
          opcoes?.signal?.addEventListener('abort', () =>
            reject(new DOMException('abortado', 'AbortError')),
          );
        }),
    );

  it('cancelamento aborta o pedido em andamento', async () => {
    pendurar();
    const controle = new AbortController();
    const espera = expect(pedir(controle.signal)).rejects.toMatchObject({ codigo: 'cancelado' });
    controle.abort();
    await espera;
    expect(sinalEnviado()?.aborted).toBe(true);
  });

  it('desiste se o provedor nem começar a responder em 5 minutos', async () => {
    vi.useFakeTimers();
    pendurar();
    const espera = expect(pedir()).rejects.toMatchObject(demorou);
    await vi.advanceTimersByTimeAsync(5 * MINUTO - 1);
    expect(sinalEnviado()?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await espera;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('limpa o temporizador e o ouvinte, sem usar AbortSignal.any', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const combinar = vi.spyOn(AbortSignal, 'any');
    const controle = new AbortController();
    const por = vi.spyOn(controle.signal, 'addEventListener');
    const tirar = vi.spyOn(controle.signal, 'removeEventListener');

    fetchFalso.mockResolvedValueOnce(ok([mensagem(texto(resposta))]));
    await pedir(controle.signal);
    fetchFalso.mockRejectedValueOnce(new TypeError('sem rede'));
    await expect(pedir(controle.signal)).rejects.toMatchObject({ codigo: 'rede' });

    expect(por).toHaveBeenCalledTimes(2);
    expect(tirar.mock.calls.map((c) => c[1])).toEqual(por.mock.calls.map((c) => c[1]));
    expect(vi.getTimerCount()).toBe(0);
    expect(combinar).not.toHaveBeenCalled();
  });

  it('transmite os pensamentos e etapas do modelo durante o streaming', async () => {
    const pensamentos: string[] = [];
    const etapas: string[] = [];
    fetchFalso.mockResolvedValueOnce(
      sseDeEventos([
        { type: 'response.output_item.added', item: { type: 'reasoning' } },
        { type: 'response.reasoning_summary_text.delta', delta: 'Calculando ' },
        { type: 'response.reasoning_summary_text.delta', delta: 'a tinta.' },
        { type: 'response.output_item.added', item: { type: 'web_search_call' } },
        { type: 'response.output_item.added', item: { type: 'message' } },
        {
          type: 'response.completed',
          response: {
            status: 'completed',
            output: [{ type: 'reasoning', summary: [] }, mensagem(texto(resposta))],
            usage: { input_tokens: 100, output_tokens: 20 },
          },
        },
      ]),
    );
    const r = await pedirSugestao({
      provedor: 'openai',
      chave: CHAVE,
      modelo: 'gpt-6.2-sol',
      pedido,
      sinal: new AbortController().signal,
      aoPensar: (t) => pensamentos.push(t),
      aoEtapa: (e) => etapas.push(e),
    });
    expect(pensamentos).toEqual(['Calculando ', 'Calculando a tinta.']);
    expect(etapas).toEqual([
      'Analisando detalhes da obra…',
      'Pesquisando preços na internet…',
      'Organizando a resposta…',
    ]);
    expect(r.pensamento).toBe('Calculando a tinta.');
  });
});
