// Leitura de `text/event-stream` com `getReader`: o Safari não tem `for await` em ReadableStream.

/**
 * Entrega a `tratar` os dados de cada evento, até ele devolver algo; se o stream acabar antes,
 * devolve `undefined`. Como no padrão, só vale o evento fechado por uma linha em branco.
 * `aoReceber` é chamado a cada pedaço, mesmo que ele só traga um sinal de vida do servidor.
 */
export async function lerSSE<T>(
  corpo: ReadableStream<Uint8Array>,
  tratar: (dados: string) => T | undefined,
  aoReceber?: () => void,
): Promise<T | undefined> {
  const leitor = corpo.getReader();
  const decodificador = new TextDecoder(); // guarda o caractere partido entre dois pedaços
  let resto = '';
  let dados: string[] = [];
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (!done) aoReceber?.();
      resto += done ? decodificador.decode() : decodificador.decode(value, { stream: true });
      // Um `\r` no fim do pedaço espera o próximo: pode ser a primeira metade de `\r\n`.
      const linhas = resto.split(done ? /\r\n|\r|\n/ : /\r\n|\r(?!$)|\n/);
      resto = linhas.pop() ?? '';
      for (const linha of linhas) {
        if (linha === '') {
          const achado = dados.length ? tratar(dados.join('\n')) : undefined;
          if (achado !== undefined) return achado;
          dados = [];
        } else if (linha === 'data' || linha.startsWith('data:')) {
          dados.push(linha.slice(5).replace(/^ /, ''));
        } // comentários, `event:`, `id:` e o resto não importam
      }
      if (done) return undefined;
    }
  } finally {
    // Fecha a conexão se o que se queria veio antes do fim, e solta o leitor.
    void leitor.cancel().catch(() => undefined);
    leitor.releaseLock();
  }
}
