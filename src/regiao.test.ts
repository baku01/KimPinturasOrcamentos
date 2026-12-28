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

describe('regiaoPorCep', () => {
  it('usa as coordenadas do CEP com 3 casas', async () => {
    fetchFalso.mockResolvedValueOnce(json(cepFicticio));
    await expect(regiao.regiaoPorCep('00000-000')).resolves.toEqual({
      cidade: 'Cidade Fictícia',
      uf: 'SP',
      coords: { lat: -10.123, lon: -40.988 },
    });
    expect(urlDe(0)).toContain('/api/cep/v2/00000000');
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it('sem coordenadas, geocodifica a cidade', async () => {
    fetchFalso
      .mockResolvedValueOnce(json({ ...cepFicticio, location: { coordinates: {} } }))
      .mockResolvedValueOnce(json([{ lat: '-1.5', lon: '-2.5', address: {} }]));
    await expect(regiao.regiaoPorCep('00000000')).resolves.toMatchObject({
      coords: { lat: -1.5, lon: -2.5 },
    });
    expect(urlDe(1)).toContain('/search?');
  });

  it('mantém cidade e UF se a geocodificação falhar', async () => {
    fetchFalso
      .mockResolvedValueOnce(json({ ...cepFicticio, location: {} }))
      .mockRejectedValueOnce(new TypeError('sem rede'));
    await expect(regiao.regiaoPorCep('00000000')).resolves.toEqual({
      cidade: 'Cidade Fictícia',
      uf: 'SP',
      coords: null,
    });
  });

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
