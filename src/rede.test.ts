import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ORIGENS_DE_REDE } from './rede';

const html = readFileSync('index.html', 'utf8');
const politica = /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(html)?.[1] ?? '';
const diretivas = new Map(
  politica
    .split(';')
    .map((parte) => parte.trim().split(/\s+/))
    .map(([nome = '', ...fontes]): [string, string[]] => [nome, fontes]),
);

describe('política de segurança do index.html', () => {
  it('libera na rede exatamente o próprio site e a lista de rede.ts', () => {
    expect([...(diretivas.get('connect-src') ?? [])].sort()).toEqual(
      ["'self'", ...ORIGENS_DE_REDE].sort(),
    );
    for (const origem of ORIGENS_DE_REDE) expect(new URL(origem).origin).toBe(origem);
    expect(ORIGENS_DE_REDE.every((origem) => origem.startsWith('https://'))).toBe(true);
  });

  it('nega o resto por padrão e não libera código embutido', () => {
    expect(diretivas.get('default-src')).toEqual(["'none'"]);
    for (const diretiva of ['script-src', 'style-src', 'manifest-src', 'worker-src']) {
      expect(diretivas.get(diretiva)).toEqual(["'self'"]);
    }
    expect(politica).not.toContain('unsafe-');
  });

  it('não impede o zoom e respeita as áreas seguras', () => {
    const viewport = /name="viewport"\s+content="([^"]*)"/.exec(html)?.[1];
    expect(viewport).toContain('viewport-fit=cover');
    expect(viewport).not.toMatch(/user-scalable|maximum-scale/);
  });
});
