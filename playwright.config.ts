// Testes de ponta a ponta: rodam só no CI, sobre o build de `dist/`, servido sob subcaminho.
import { defineConfig, devices } from '@playwright/test';

// Segunda trava, que só o Chromium tem: nada além do servidor local resolve nome, mesmo que
// escape da simulação. No WebKit a trava são as simulações de apoio.ts e a CSP do site.
const travaChromium = {
  launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] },
};

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0, // repetir esconderia instabilidade
  maxFailures: process.env.CI ? 15 : 0, // com tantas falhas, a rodada para em vez de se arrastar
  timeout: 60_000,
  expect: { timeout: 15_000 }, // a primeira geração de PDF carrega um pedaço grande
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  webServer: {
    command: 'node e2e/servidor.ts',
    url: 'http://127.0.0.1:4173/subcaminho/',
    reuseExistingServer: false,
  },
  use: {
    baseURL: 'http://127.0.0.1:4173/subcaminho/',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    // Com service worker, parte dos pedidos foge das simulações: só pwa.spec.ts o libera.
    serviceWorkers: 'block',
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // O iPhone roda no WebKit (a compilação de Linux do Playwright, que não é o Safari do aparelho).
  projects: [
    {
      name: 'android-360',
      use: { ...devices['Pixel 7'], viewport: { width: 360, height: 740 }, ...travaChromium },
    },
    {
      name: 'iphone',
      // A captura automática em falha injeta um <style> que a CSP acusa no WebKit; o rastro
      // guardado já mostra a tela.
      use: { ...devices['iPhone 13'], screenshot: 'off' },
    },
    {
      name: 'computador',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        ...travaChromium,
      },
    },
  ],
});
