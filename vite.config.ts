import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Escreve no topo de dist/sw.js a lista de arquivos do build e a versão do cache. */
function preCarregamento(): Plugin {
  let saida = '';
  return {
    name: 'pre-carregamento',
    apply: 'build',
    configResolved(config) {
      saida = resolve(config.root, config.build.outDir);
    },
    closeBundle(erro?: Error) {
      const sw = join(saida, 'sw.js');
      if (erro || !existsSync(sw)) return;
      const arquivos = readdirSync(saida, { recursive: true, withFileTypes: true })
        .filter((item) => item.isFile())
        .map((item) => relative(saida, join(item.parentPath, item.name)).split(sep).join('/'))
        .filter((nome) => !nome.endsWith('.map'))
        .sort();
      // A versão muda se qualquer arquivo mudar, inclusive o próprio sw.js.
      const resumo = createHash('sha256');
      for (const nome of arquivos) resumo.update(nome).update(readFileSync(join(saida, nome)));
      const dados = {
        versao: resumo.digest('hex').slice(0, 12),
        arquivos: arquivos.filter((nome) => nome !== 'sw.js'),
      };
      writeFileSync(sw, `self.__PRECACHE = ${JSON.stringify(dados)};\n${readFileSync(sw, 'utf8')}`);
    },
  };
}

export default defineConfig({
  base: './', // funciona sob qualquer subcaminho do GitHub Pages
  plugins: [react(), preCarregamento()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
