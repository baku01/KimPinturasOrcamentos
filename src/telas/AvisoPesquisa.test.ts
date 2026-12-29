import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { notificarFim } from './AvisoPesquisa';

let documento: EventTarget & { hidden: boolean; title: string };
const mostrar = vi.fn();

beforeEach(() => {
  mostrar.mockReset();
  documento = Object.assign(new EventTarget(), { hidden: true, title: 'Kim Pinturas' });
  vi.stubGlobal('document', documento);
  vi.stubGlobal('location', { href: 'https://app.exemplo/#/' });
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.stubGlobal('navigator', {
    serviceWorker: { getRegistration: async () => ({ active: {}, showNotification: mostrar }) },
  });
});

afterEach(() => {
  documento.hidden = false;
  documento.dispatchEvent(new Event('visibilitychange'));
  vi.unstubAllGlobals();
});

it('dois avisos com a aba escondida devolvem o título de antes', async () => {
  await notificarFim('Cotação pronta.', 'https://app.exemplo/#/conversa/a');
  await notificarFim('Não foi possível concluir.');
  expect(documento.title).toBe('Não foi possível concluir.');
  documento.dispatchEvent(new Event('visibilitychange')); // ainda escondida
  expect(documento.title).toBe('Não foi possível concluir.');
  documento.hidden = false;
  documento.dispatchEvent(new Event('visibilitychange'));
  expect(documento.title).toBe('Kim Pinturas');
  expect(mostrar.mock.calls.map((c) => (c[1] as { data: object }).data)).toEqual([
    { pagina: 'https://app.exemplo/#/conversa/a' },
    { pagina: 'https://app.exemplo/#/' },
  ]);
});

it('com a página à vista, não avisa', async () => {
  documento.hidden = false;
  await notificarFim('Cotação pronta.');
  expect(documento.title).toBe('Kim Pinturas');
  expect(mostrar).not.toHaveBeenCalled();
});
