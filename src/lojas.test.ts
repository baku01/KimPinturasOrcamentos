import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { limparCacheDeLojas, buscarLojas, linkBuscaPreco } from './lojas';
import type { Loja } from './tipos';

// Lojas e coordenadas fictícias.
const fetchFalso = vi.fn<typeof fetch>();
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status });
const urlDe = (chamada: number) => String(fetchFalso.mock.calls[chamada]?.[0]);
const centro = { lat: -10, lon: -40 };

const elementos = [
  {
    type: 'way',
    id: 2,
    center: { lat: -10.02, lon: -40 },
    tags: { shop: 'hardware', website: 'javascript:alert(1)' },
  },
  {
    type: 'node',
    id: 1,
    lat: -10.01,
    lon: -40,
    tags: {
      shop: 'paint',
      name: 'Tintas Fictícias',
      'contact:website': 'www.loja-ficticia.example',
      'addr:street': 'Rua Inventada',
      'addr:housenumber': '0',
    },
  },
  { type: 'node', id: 3, tags: { shop: 'paint' } },
];

beforeEach(() => {
  limparCacheDeLojas();
  fetchFalso.mockReset();
  vi.stubGlobal('fetch', fetchFalso);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buscarLojas', () => {
  it('ordena por distância e não inventa site', async () => {
    fetchFalso.mockResolvedValueOnce(json({ elements: elementos }));
    const lojas = await buscarLojas(centro, 5000);

    expect(lojas.map((l) => l.id)).toEqual(['node/1', 'way/2']);
    expect(lojas[0]).toMatchObject({
      nome: 'Tintas Fictícias',
      categoria: 'tinta',
      site: 'https://www.loja-ficticia.example/',
      telefone: null,
      endereco: 'Rua Inventada, 0',
      osmUrl: 'https://www.openstreetmap.org/node/1',
    });
    expect(lojas[1]).toMatchObject({ nome: null, categoria: 'material', site: null });
    // 0,01 grau de latitude é cerca de 1,11 km.
    expect(lojas[0]?.distanciaM).toBe(1112);
  });

  it('envia a consulta com o raio e as coordenadas arredondadas', async () => {
    fetchFalso.mockResolvedValueOnce(json({ elements: [] }));
    await buscarLojas({ lat: -10.123456, lon: -40.987654 }, 10_000);
    const corpo = fetchFalso.mock.calls[0]?.[1]?.body as URLSearchParams;
    expect(corpo.get('data')).toContain('(around:10000,-10.123,-40.988)');
  });

  it.each([429, 500])('tenta o servidor reserva uma vez após %i', async (status) => {
    fetchFalso
      .mockResolvedValueOnce(json({}, status))
      .mockResolvedValueOnce(json({ elements: [] }));
    await expect(buscarLojas(centro, 5000)).resolves.toEqual([]);
    expect(fetchFalso).toHaveBeenCalledTimes(2);
    expect(urlDe(1)).toContain('/api-sa/interpreter');
  });

  it('tenta a reserva em erro de rede e desiste depois dela', async () => {
    fetchFalso.mockRejectedValue(new TypeError('sem rede'));
    await expect(buscarLojas(centro, 5000)).rejects.toMatchObject({ codigo: 'sem_rede' });
    expect(fetchFalso).toHaveBeenCalledTimes(2);
  });

  it('não usa a reserva em erro 4xx', async () => {
    fetchFalso.mockResolvedValueOnce(json({}, 403));
    await expect(buscarLojas(centro, 5000)).rejects.toMatchObject({ codigo: 'indisponivel' });
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it('não trata consulta estourada como lista vazia', async () => {
    fetchFalso.mockImplementation(() =>
      Promise.resolve(json({ elements: [], remark: 'runtime error: Query timed out' })),
    );
    await expect(buscarLojas(centro, 5000)).rejects.toMatchObject({ codigo: 'indisponivel' });
  });
});

describe('linkBuscaPreco', () => {
  const loja: Loja = {
    id: 'node/1',
    nome: 'Tintas Fictícias',
    categoria: 'tinta',
    distanciaM: 100,
    site: 'https://www.loja-ficticia.example/contato',
    telefone: null,
    endereco: null,
    osmUrl: 'https://www.openstreetmap.org/node/1',
  };
  const busca = (l: Loja) => new URL(linkBuscaPreco(l, 'tinta 18 L', 'Cidade Fictícia'));

  it('busca no domínio da loja quando há site', () => {
    expect(busca(loja).searchParams.get('q')).toBe('site:loja-ficticia.example tinta 18 L');
  });

  it('busca por nome e cidade quando não há site', () => {
    expect(busca({ ...loja, site: null }).searchParams.get('q')).toBe(
      'Tintas Fictícias Cidade Fictícia tinta 18 L',
    );
  });
});

it('reaproveita lojas por 10 minutos sem compartilhar edições, respeitando o raio menor', async () => {
  fetchFalso.mockResolvedValueOnce(json({ elements: elementos }));
  const lojas = await buscarLojas(centro, 10000);
  lojas[0]!.nome = 'Editado';
  const menores = await buscarLojas(centro, 1500);
  expect(menores.map(l => l.nome)).toEqual(['Tintas Fictícias']);
  expect(fetchFalso).toHaveBeenCalledTimes(1);
});

it('preserva o WhatsApp indicado pela loja, separado do telefone', async () => {
  fetchFalso.mockResolvedValueOnce(json({ elements: [{
    type: 'node', id: 4, ...centro, tags: { phone: '1234-1234', 'contact:whatsapp': '11999990000' },
  }] }));
  expect((await buscarLojas(centro, 1000))[0]).toMatchObject({ telefone: '1234-1234', whatsapp: '11999990000' });
});
