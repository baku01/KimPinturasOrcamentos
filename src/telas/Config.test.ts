import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TelaConfig } from './Config';

afterEach(() => vi.unstubAllGlobals());

/** A tela com o provedor gravado, e com os modelos que uma versão anterior deixava escolher. */
function tela(provedor: 'anthropic' | 'openai'): string {
  const gravado = JSON.stringify({
    provedor,
    modelos: { anthropic: 'claude-opus-5-6', openai: 'gpt-6.3-astra' },
    prestador: { nome: '', documento: '', contato: '' },
  });
  vi.stubGlobal('localStorage', {
    getItem: (chave: string) => (chave === 'orc:v1:config' ? gravado : null),
  });
  return renderToStaticMarkup(createElement(TelaConfig, { voltar: null }));
}

describe('seletor de modelo', () => {
  it.each([
    ['openai', 'GPT-6.2 Sol, esforço médio'],
    ['anthropic', 'Sonnet 5.6, esforço alto'],
  ] as const)('%s: travado em uma opção, seja qual for o gravado', (provedor, opcao) => {
    const html = tela(provedor);
    const seletor = /<select[^>]*disabled=""[^>]*>(.*?)<\/select>/.exec(html);
    expect(seletor?.[1]).toBe(`<option>${opcao}</option>`);
    expect(html).toContain(provedor === 'openai' ? 'GPT-5.4 mini com esforço baixo' : 'O aplicativo usa sempre este modelo.');
    expect(html).not.toContain('gpt-6.3-astra');
    expect(html).not.toContain('claude-opus-5-6');
    expect(html).not.toContain('Codex');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Provedor de IA"');
    expect(html).toContain('Sem IA');
  });
});
