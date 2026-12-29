import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

/** O primeiro render do app, na tela de orçamentos, com o que já estava no aparelho. */
async function primeiraPintura(guardado: Record<string, string>): Promise<string> {
  vi.resetModules();
  vi.stubGlobal('window', {
    location: { hash: '#/orcamentos' },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal('navigator', { userAgent: '', maxTouchPoints: 0, onLine: true });
  vi.stubGlobal('localStorage', {
    length: 0,
    key: () => null,
    getItem: (chave: string) => guardado[chave] ?? null,
  });
  const { App } = await import('./App');
  return renderToStaticMarkup(createElement(App));
}

const botaoDoMenu = (html: string) => /<button[^>]*class="icone recolher"[^>]*>/.exec(html)?.[0];

const nomesDoMenu = (html: string) =>
  Array.from(html.matchAll(/<span class="nome">([^<]+)<\/span>/g), ([, nome]) => nome);

describe('menu lateral', () => {
  it('abre com o botão de recolher', async () => {
    const html = await primeiraPintura({});
    expect(html).toContain('<div class="app">');
    expect(botaoDoMenu(html)).toContain('aria-label="Recolher menu"');
    expect(botaoDoMenu(html)).toContain('aria-expanded="true"');
    expect(botaoDoMenu(html)).toContain('aria-controls="menu-lateral"');
    expect(nomesDoMenu(html)).toEqual([
      'Nova conversa',
      'Orçamentos',
      'Privacidade e fontes',
      'Configurações',
    ]);
  });

  it('recolhido já na primeira pintura, com os nomes dos itens no lugar', async () => {
    const html = await primeiraPintura({ 'orc:v1:menu': 'recolhido' });
    expect(html).toContain('<div class="app recolhido">');
    expect(botaoDoMenu(html)).toContain('aria-label="Expandir menu"');
    expect(botaoDoMenu(html)).toContain('aria-expanded="false"');
    expect(nomesDoMenu(html)).toEqual([
      'Nova conversa',
      'Conversa',
      'Orçamentos',
      'Privacidade e fontes',
      'Configurações',
    ]);
  });
});
