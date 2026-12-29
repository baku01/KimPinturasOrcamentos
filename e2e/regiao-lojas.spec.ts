// Região (GPS, CEP, cidade) e lojas próximas, com os serviços simulados.
import {
  ORIGEM,
  RUA_DO_CEP,
  adicionarComodo,
  adicionarServico,
  barra,
  botao,
  campo,
  expect,
  foto,
  json,
  novoOrcamento,
  secao,
  test,
  usarCidade,
} from './apoio';

test('GPS negado não bloqueia: o CEP define a região e os preços', async ({
  page,
  context,
  rede,
}) => {
  await context.grantPermissions([]); // nenhuma permissão: a localização é recusada
  await novoOrcamento(page);
  const regiao = secao(page, 'Região da obra');
  await expect(regiao.getByText(/Nominatim|OpenStreetMap/).first()).toBeVisible();
  await expect(regiao.getByText(/BrasilAPI/).first()).toBeVisible();
  await botao(regiao, 'Usar minha localização').click();
  await expect(regiao).toContainText(
    'A permissão de localização foi negada. Use o CEP ou a cidade.',
  );
  expect(rede.pedidos).toEqual([]);

  await campo(regiao, 'CEP').fill('00000-000');
  await botao(regiao, 'Buscar CEP').click();
  await expect(regiao).toContainText('Região: Cidade de Teste - SP.');
  // A BrasilAPI dá a cidade e a rua; a posição vem do mapa, pela rua.
  expect(rede.pedidos.map((p) => `${p.origem}${p.url.pathname}`)).toEqual([
    `${ORIGEM.brasilapi}/api/cep/v2/00000000`,
    `${ORIGEM.nominatim}/search`,
  ]);
  expect(Object.fromEntries(rede.pedidos[1]?.url.searchParams ?? [])).toMatchObject({
    street: RUA_DO_CEP,
    city: 'Cidade de Teste',
    state: 'São Paulo',
  });
  await expect(regiao.getByText('Posição aproximada, pelo centro da cidade.')).toHaveCount(0);

  await adicionarComodo(page);
  await adicionarServico(page);
  await expect(barra(page)).toContainText('R$ 584,48');
});

test('GPS permitido envia a posição arredondada', async ({ page, context, rede }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -23.5505199, longitude: -46.6333094 });
  await novoOrcamento(page);
  const regiao = secao(page, 'Região da obra');
  await botao(regiao, 'Usar minha localização').click();
  await expect(regiao).toContainText('Região: Cidade de Teste - SP.');

  const [pedido] = rede.pedidos;
  expect(pedido?.url.pathname).toBe('/reverse');
  expect(pedido?.url.searchParams.get('lat')).toBe('-23.551');
  expect(pedido?.url.searchParams.get('lon')).toBe('-46.633');
});

test('erros do CEP aparecem e a cidade digitada continua valendo', async ({ page, rede }) => {
  await novoOrcamento(page);
  const regiao = secao(page, 'Região da obra');
  await campo(regiao, 'CEP').fill('00000000');
  for (const [status, mensagem] of [
    [404, 'Não encontramos esse local.'],
    [429, 'Muitas consultas seguidas. Espere um pouco e tente de novo.'],
    [500, 'O serviço não respondeu. Tente de novo mais tarde.'],
  ] as const) {
    rede.simular(ORIGEM.brasilapi, () => json({}, status));
    await botao(regiao, 'Buscar CEP').click();
    await expect(regiao).toContainText(mensagem);
  }

  rede.simular(ORIGEM.nominatim, () => json({}, 500));
  await usarCidade(page);
  await expect(regiao).toContainText('a busca de lojas fica indisponível');
  await expect(botao(secao(page, 'Lojas próximas'), 'Buscar lojas')).toBeDisabled();
  await adicionarComodo(page);
  await adicionarServico(page);
  await expect(barra(page)).toContainText('R$ 584,48');
});

test('lojas com e sem site, sem inventar endereço', async ({ page, rede }, info) => {
  await novoOrcamento(page);
  await usarCidade(page);
  const lojas = secao(page, 'Lojas próximas');
  await botao(lojas, 'Buscar lojas').click();
  await expect(lojas).toContainText('Lojas encontradas: 3.');
  await expect(lojas.getByRole('link', { name: /OpenStreetMap/ })).toHaveAttribute(
    'href', 'https://www.openstreetmap.org/copyright',
  );

  const cartao = (nome: string) =>
    lojas.getByRole('listitem').filter({ has: page.getByRole('heading', { name: nome }) });
  await expect(lojas.getByRole('listitem').first()).toContainText('Tintas Fictícias');

  const comSite = cartao('Tintas Fictícias');
  await expect(comSite).toContainText('Loja de tintas');
  await expect(comSite).toContainText(/\d+(,\d)? km/);
  await expect(comSite).toContainText('Site');
  const site = comSite.getByRole('link', { name: 'Site', exact: true });
  await expect(site).toHaveAttribute('title', 'tintas.exemplo.invalid');
  await expect(site).toHaveAttribute('href', 'https://tintas.exemplo.invalid/');
  await expect(site).toHaveAttribute('target', '_blank');
  await expect(site).toHaveAttribute('rel', /noopener/);

  for (const nome of ['Depósito Fictício', 'Loja Maliciosa Fictícia']) {
    await expect(cartao(nome).getByRole('link', { name: 'Site', exact: true })).toHaveCount(0);
    await expect(
      cartao(nome).getByRole('link', { name: `Buscar preço em ${nome}` }),
    ).toHaveAttribute('href', /^https:\/\/duckduckgo\.com\/\?q=/);
  }
  await expect(page.locator('a[href^="javascript:" i]')).toHaveCount(0);

  const consulta = rede.pedidos.find((p) => p.origem === ORIGEM.overpass);
  expect(consulta?.metodo).toBe('POST');
  expect(consulta?.url.pathname).toBe('/api/interpreter');
  expect(new URLSearchParams(consulta?.corpo).get('data')).toContain(
    '(around:5000,-23.500,-46.600)',
  );
  await foto(page, info, 'lojas');
});

test('lojas: servidor reserva quando o primeiro falha e aviso quando não há loja', async ({
  page,
  rede,
}) => {
  rede.simular(ORIGEM.overpass, () => json({}, 504));
  await novoOrcamento(page);
  await usarCidade(page);
  const lojas = secao(page, 'Lojas próximas');
  await botao(lojas, 'Buscar lojas').click();
  await expect(lojas).toContainText('Lojas encontradas: 3.');
  expect(rede.pedidos.find((p) => p.origem === ORIGEM.overpassReserva)?.url.pathname).toBe(
    '/api-sa/interpreter',
  );

  // O raio maior não cabe na busca que o app guardou, então consulta de novo.
  rede.simular(ORIGEM.overpass, () => json({ elements: [] }));
  await campo(lojas, 'Raio da busca').selectOption('20');
  await botao(lojas, 'Buscar lojas').click();
  await expect(lojas).toContainText('Nenhuma loja no mapa dentro desse raio.');
});
