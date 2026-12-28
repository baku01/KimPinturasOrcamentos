import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Dados fictícios. O módulo é recarregado em cada teste para zerar cache e fila.
let regiao: typeof import('./regiao');
const fetchFalso = vi.fn<typeof fetch>();

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status });

const urlDe = (chamada: number) => String(fetchFalso.mock.calls[chamada]?.[0]);

const cepFicticio = {
  city: 'Cidade Fictícia',
  state: 'SP',
  street: 'Rua Inventada',
  // Centro da cidade, como a BrasilAPI devolve: não pode ser usado.
  location: { coordinates: { latitude: '-10.123456', longitude: '-40.987654' } },
};

beforeEach(async () => {
  vi.resetModules();
  fetchFalso.mockReset();
  vi.stubGlobal('fetch', fetchFalso);
  regiao = await import('./regiao');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('siglaUf', () => {
  it('aceita sigla, código ISO e nome, com ou sem acento', () => {
    expect(regiao.siglaUf('sp')).toBe('SP');
    expect(regiao.siglaUf('BR-RJ')).toBe('RJ');
    expect(regiao.siglaUf('São Paulo')).toBe('SP');
    expect(regiao.siglaUf('para')).toBe('PA');
    expect(regiao.siglaUf('Lugar Nenhum')).toBeNull();
    expect(regiao.UFS).toHaveLength(27);
  });
});

/** Resposta sem stream, para depender só dos temporizadores falsos. */
const resposta = (corpo: unknown, status = 200) =>
  ({ ok: status < 300, status, json: () => Promise.resolve(corpo) }) as Response;

const noMapa = (lat: number, cidade = 'Cidade Fictícia', uf = 'SP') =>
  resposta([
    { lat: String(lat), lon: '-40', address: { city: cidade, 'ISO3166-2-lvl4': `BR-${uf}` } },
  ]);
const nada = () => resposta([]);
const semRede = () => new TypeError('sem rede');

/** Cada item responde a um pedido, na ordem; um erro faz o pedido falhar. */
function respostas(...itens: (Response | Error)[]) {
  for (const item of itens) {
    if (item instanceof Error) fetchFalso.mockRejectedValueOnce(item);
    else fetchFalso.mockResolvedValueOnce(item);
  }
}

/** Parâmetros próprios da busca de cada pedido ao mapa. */
const buscaDe = (chamada: number) => {
  const p = new URL(urlDe(chamada)).searchParams;
  expect(p.get('countrycodes')).toBe('br');
  return ['street', 'postalcode', 'city', 'state'].flatMap((k) =>
    p.has(k) ? [`${k}=${p.get(k)}`] : [],
  );
};

const RUA = ['street=Rua Inventada', 'city=Cidade Fictícia', 'state=São Paulo'];
const CODIGO = ['postalcode=00000-000'];
const CIDADE = ['city=Cidade Fictícia', 'state=São Paulo'];
const base = { cidade: 'Cidade Fictícia', uf: 'SP' };
const centro = { ...base, coords: { lat: -3, lon: -40 }, centroDaCidade: true };

describe('regiaoPorCep: posição', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function porCep() {
    const pedido = regiao.regiaoPorCep('00000000');
    await vi.runAllTimersAsync();
    return pedido;
  }
  const buscas = () => fetchFalso.mock.calls.slice(1).map((_, i) => buscaDe(i + 1));

  it('usa a rua e não pede mais nada', async () => {
    respostas(resposta(cepFicticio), noMapa(-1.23456));
    await expect(porCep()).resolves.toEqual({ ...base, coords: { lat: -1.235, lon: -40 } });
    expect(urlDe(0)).toContain('/api/cep/v2/00000000');
    expect(buscas()).toEqual([RUA]);
  });

  it('confere a cidade sem exigir acento nem caixa', async () => {
    respostas(resposta(cepFicticio), noMapa(-1, 'CIDADE FICTICIA'));
    await expect(porCep()).resolves.toEqual({ ...base, coords: { lat: -1, lon: -40 } });
  });

  it.each([
    ['não é achada', nada()],
    ['cai em outra cidade', noMapa(-1, 'Outra Cidade')],
    ['cai em outra UF', noMapa(-1, 'Cidade Fictícia', 'RJ')],
    ['falha', semRede()],
  ])('rua que %s passa ao CEP', async (_caso, rua) => {
    respostas(resposta(cepFicticio), rua, noMapa(-2));
    await expect(porCep()).resolves.toEqual({ ...base, coords: { lat: -2, lon: -40 } });
    expect(buscas()).toEqual([RUA, CODIGO]);
  });

  it('CEP sem rua vai direto ao código postal', async () => {
    respostas(resposta({ ...cepFicticio, street: null }), noMapa(-2));
    await expect(porCep()).resolves.toEqual({ ...base, coords: { lat: -2, lon: -40 } });
    expect(buscas()).toEqual([CODIGO]);
  });

  it.each([
    ['não é achado', nada()],
    ['cai em outra cidade', noMapa(-2, 'Outra Cidade')],
    ['falha', semRede()],
  ])('CEP que %s cai no centro da cidade, marcado como aproximado', async (_caso, codigo) => {
    respostas(resposta(cepFicticio), nada(), codigo, noMapa(-3));
    await expect(porCep()).resolves.toEqual(centro);
    expect(buscas()).toEqual([RUA, CODIGO, CIDADE]);
  });

  it.each([
    ['não é achada', nada()],
    ['falha', semRede()],
  ])('se a cidade também %s, fica sem posição', async (_caso, cidade) => {
    respostas(resposta(cepFicticio), nada(), nada(), cidade);
    await expect(porCep()).resolves.toEqual({ ...base, coords: null });
    expect(fetchFalso).toHaveBeenCalledTimes(4);
  });

  it('para de consultar o mapa quando ele pede menos consultas', async () => {
    respostas(resposta(cepFicticio), resposta({}, 429));
    await expect(porCep()).resolves.toEqual({ ...base, coords: null });
    expect(fetchFalso).toHaveBeenCalledTimes(2);
  });

  it('cancelar entre uma busca e outra interrompe a sequência', async () => {
    const controle = new AbortController();
    respostas(resposta(cepFicticio), nada());
    const nome = regiao.regiaoPorCep('00000000', controle.signal).catch((e: Error) => e.name);
    // Cancela durante a espera de 1 segundo pelo segundo pedido ao mapa.
    await vi.advanceTimersByTimeAsync(500);
    controle.abort();
    await vi.runAllTimersAsync();
    await expect(nome).resolves.toBe('AbortError');
    expect(fetchFalso).toHaveBeenCalledTimes(2);
  });
});

describe('regiaoPorCep', () => {
  it('recusa CEP mal formado sem chamar a rede', async () => {
    await expect(regiao.regiaoPorCep('123')).rejects.toMatchObject({ codigo: 'nao_encontrado' });
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it.each([
    [404, 'nao_encontrado'],
    [429, 'limite'],
    [500, 'indisponivel'],
  ])('traduz o status %i', async (status, codigo) => {
    fetchFalso.mockResolvedValueOnce(json({}, status));
    await expect(regiao.regiaoPorCep('00000000')).rejects.toMatchObject({ codigo });
  });

  it('traduz falha de rede', async () => {
    fetchFalso.mockRejectedValueOnce(new TypeError('sem rede'));
    await expect(regiao.regiaoPorCep('00000000')).rejects.toMatchObject({ codigo: 'sem_rede' });
  });

  it('cancelar não vira erro de rede', async () => {
    const controle = new AbortController();
    controle.abort();
    const nome = regiao.regiaoPorCep('00000000', controle.signal).catch((e: Error) => e.name);
    await expect(nome).resolves.toBe('AbortError');
    expect(fetchFalso).not.toHaveBeenCalled();
  });
});

describe('Nominatim', () => {
  const reverso = {
    address: {
      town: 'Vila Fictícia',
      state: 'Minas Gerais',
      'ISO3166-2-lvl4': 'BR-MG',
      country_code: 'br',
    },
  };

  it('devolve a UF como sigla e reaproveita o cache', async () => {
    fetchFalso.mockResolvedValueOnce(json(reverso));
    const coords = { lat: -5.55555, lon: -45.44444 };
    const primeira = await regiao.regiaoPorCoordenadas(coords);
    const segunda = await regiao.regiaoPorCoordenadas(coords);
    expect(primeira).toEqual({
      cidade: 'Vila Fictícia',
      uf: 'MG',
      coords: { lat: -5.556, lon: -45.444 },
    });
    expect(segunda).toEqual(primeira);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it('recusa posição fora do Brasil', async () => {
    fetchFalso.mockResolvedValueOnce(
      json({ address: { ...reverso.address, country_code: 'xx' } }),
    );
    await expect(regiao.regiaoPorCoordenadas({ lat: 1, lon: 1 })).rejects.toMatchObject({
      codigo: 'nao_encontrado',
    });
  });

  it('espera 1 segundo entre pedidos', async () => {
    vi.useFakeTimers();
    try {
      // Resposta sem stream, para depender só dos temporizadores falsos.
      const resposta = {
        ok: true,
        status: 200,
        json: () => Promise.resolve([{ lat: '1', lon: '2' }]),
      } as Response;
      fetchFalso.mockResolvedValue(resposta);
      const a = regiao.regiaoPorCidade('Cidade A', 'SP');
      const b = regiao.regiaoPorCidade('Cidade B', 'SP');
      await vi.advanceTimersByTimeAsync(999);
      expect(fetchFalso).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchFalso).toHaveBeenCalledTimes(2);
      await Promise.all([a, b]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a busca por cidade marca a posição como centro da cidade', async () => {
    fetchFalso.mockResolvedValueOnce(json([{ lat: '-3', lon: '-40', address: {} }]));
    await expect(regiao.regiaoPorCidade('Cidade Fictícia', 'SP')).resolves.toEqual(centro);
  });

  it('cidade sem resultado é erro', async () => {
    fetchFalso.mockResolvedValueOnce(json([]));
    await expect(regiao.regiaoPorCidade('Cidade Vazia', 'SP')).rejects.toMatchObject({
      codigo: 'nao_encontrado',
    });
  });
});

describe('posicaoGps', () => {
  it('arredonda a posição', async () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({ coords: { latitude: -1.23456, longitude: -6.54321 } } as GeolocationPosition),
      },
    });
    await expect(regiao.posicaoGps()).resolves.toEqual({ lat: -1.235, lon: -6.543 });
  });

  it('avisa quando a permissão é negada', async () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (_ok: PositionCallback, falha: PositionErrorCallback) =>
          falha({ code: 1 } as GeolocationPositionError),
      },
    });
    await expect(regiao.posicaoGps()).rejects.toMatchObject({ codigo: 'gps_negado' });
  });
});
