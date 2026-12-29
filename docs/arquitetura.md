# Arquitetura

Base: `requisitos.md` (prioridade: simplicidade) e `pesquisa/viabilidade-tecnica.md`.
React + TypeScript + Vite, sem backend. Sem roteador, gerenciador de estado,
biblioteca de UI ou camadas para uso futuro.

## 1. Dependências (versões exatas)

Conferidas em `registry.npmjs.org` em 28/12/2026: versão mais recente publicada há pelo
menos 7 dias, salvo as limitações indicadas.

| Execução | Versão | Para quê |
|---|---|---|
| `react`, `react-dom` | 19.3.1 | telas |
| `zod` | 4.6.7 | validar resposta da IA e dados salvos; gerar o JSON Schema |
| `pdfmake` | 0.3.16 | PDF |
| `@anthropic-ai/sdk` | 1.24.0 | Anthropic (streaming) |

A OpenAI é chamada com `fetch` (um único POST, resposta em streaming): não usar o pacote `openai`.
O SDK da Anthropic e o `pdfmake` entram por `import()`, só quando usados.

| Desenvolvimento | Versão |
|---|---|
| `typescript` | 6.0.3 (a 7.x está fora do intervalo aceito pelo `typescript-eslint`) |
| `vite` | 8.4.5 |
| `@vitejs/plugin-react` | 6.3.1 |
| `vitest` | 5.1.2 |
| `@playwright/test` | 1.66.1 |
| `eslint` / `@eslint/js` | 10.17.0 / 10.0.1 |
| `typescript-eslint` | 8.77.0 |
| `eslint-plugin-react-hooks` | 7.1.1 |
| `@types/react` / `@types/react-dom` | 19.3.4 / 19.3.0 |
| `@types/node` | 24.19.5 |
| `@types/pdfmake` | 0.3.6 |

Node **24.24.0** (LTS) no CI. Ficam de fora: `jsx-a11y` (não declara suporte ao ESLint
10), jsdom, Testing Library, MSW e Prettier.

## 2. Estrutura

```
index.html                 CSP
package.json  package-lock.json (gerado no CI)
vite.config.ts  tsconfig.json  eslint.config.js  playwright.config.ts
.github/workflows/  ci.yml  lockfile.yml
src/
  main.tsx  App.tsx  styles.css
  tipos.ts                 tipos do domínio
  rede.ts                  única lista de destinos de rede
  calculo.ts               função pura
  padroes.ts               valores padrão com fonte
  armazenamento.ts         localStorage / sessionStorage
  pdf.ts
  regiao.ts  lojas.ts
  ia/  index.ts  esquema.ts  anthropic.ts  openai.ts
  telas/  Lista.tsx  Orcamento.tsx  Config.tsx  orcamento/*.tsx
e2e/
```

Testes unitários ficam ao lado do módulo (`*.test.ts`). `vite.config.ts` usa
`base: './'` e limita o Vitest a `src/**/*.test.ts`. `tsconfig.json` com `strict` e `types` explícito (`vite/client`, `node`).

## 3. Tipos do domínio (`tipos.ts`)

```ts
export type Centavos = number;            // inteiro >= 0
export type Provedor = 'anthropic' | 'openai';

export type Origem =                      // R6; `data` é ISO (AAAA-MM-DD)
  | { tipo: 'digitado'; data: string }
  | { tipo: 'referencia'; fonte: string; url: string | null; data: string }
  | { tipo: 'loja'; nome: string; url: string | null; data: string }
  | { tipo: 'ia'; provedor: Provedor; url: string | null; data: string };

export interface Preco { centavos: Centavos | null; origem: Origem | null } // null = pendente

export interface Ambiente { id: string; nome: string; areaM2: number; vaosM2: number }

export interface Material {
  id: string; nome: string;
  unidade: 'L' | 'kg' | 'un';
  tamanhoEmbalagem: number;               // um tamanho por material
  rendimentoM2PorUnidade: number;         // por demão
  demaos: number; perdaPct: number;
  areaM2: number | null;                  // null = área total dos ambientes
  preco: Preco;                           // por embalagem
}
export interface MaoDeObra { modo: 'm2' | 'diaria'; diarias: number; preco: Preco }
export interface Extra { id: string; descricao: string; quantidade: number; preco: Preco }
export interface Percentuais { despesasPct: number; impostoPct: number; lucroPct: number }

export interface Coordenadas { lat: number; lon: number }
export interface Regiao { cidade: string; uf: string; coords: Coordenadas | null }
export interface Loja {
  id: string;                             // "node/123"
  nome: string | null; categoria: 'tinta' | 'material'; distanciaM: number;
  site: string | null;                    // só http(s)
  telefone: string | null; endereco: string | null; osmUrl: string;
}

export interface EntradaCalculo {
  ambientes: Ambiente[]; materiais: Material[];
  maoDeObra: MaoDeObra; extras: Extra[]; percentuais: Percentuais;
}
export interface Orcamento extends EntradaCalculo {
  versao: 1; id: string; criadoEm: string; atualizadoEm: string;
  cliente: { nome: string; contato: string };
  regiao: Regiao | null;
  validadeDias: number; condicoes: string;
}
```

A lista de lojas não é salva no orçamento: é consultada de novo.

## 4. Módulos

### 4.1 Cálculo (`calculo.ts`)

Só a interface; as fórmulas, o arredondamento e a composição dos três percentuais vêm da
pesquisa de custos.

```ts
export interface Linha {
  id: string; descricao: string; quantidade: number; unidade: string;
  precoUnitario: Centavos | null; subtotal: Centavos | null;
}
export interface Resultado {
  areaM2: number;
  materiais: (Linha & { consumo: number })[];   // quantidade = embalagens inteiras
  maoDeObra: Linha;
  extras: Linha[];
  subtotalMateriais: Centavos; subtotalMaoDeObra: Centavos; subtotalExtras: Centavos; // só o conhecido
  despesas: Centavos | null; imposto: Centavos | null; lucro: Centavos | null;
  total: Centavos | null;                       // null se houver pendência
  pendencias: { itemId: string; motivo: 'preco' | 'dado' }[];
}
export function calcular(entrada: EntradaCalculo): Resultado;
```

Regras: pura (sem data, rede ou armazenamento); dinheiro em centavos inteiros; preço
`null` gera pendência, nunca zero; entrada inválida (rendimento 0, negativo, `NaN`) vira
pendência `dado`, sem exceção. **Totais nunca são salvos**: tela, PDF e orçamento
reaberto chamam `calcular`. Consequência: mudar a fórmula muda o total de orçamentos
antigos; se isso ocorrer, incrementar `versao` e avisar.

`padroes.ts` exporta `novoOrcamento(hoje: string): Orcamento`. Valores técnicos padrão
só com fonte; **preços nascem `null`**.

### 4.2 Armazenamento (`armazenamento.ts`)

```ts
export function listar(): Orcamento[];
export function obter(id: string): Orcamento | null;
export function salvar(o: Orcamento): void;          // lança ErroArmazenamento se cheio
export function excluir(id: string): void;
export function lerRascunho(): Orcamento | null;     // sessionStorage
export function gravarRascunho(o: Orcamento | null): void;

export interface Config { provedor: Provedor | null }   // modelo fixo, fora do tipo
export function lerConfig(): Config;
export function salvarConfig(c: Config): void;

export function lerChave(p: Provedor): string | null;
export function guardarChave(p: Provedor, chave: string, lembrar: boolean): void;
export function apagarChave(p: Provedor): void;      // apaga dos dois armazenamentos
export function chaveLembrada(p: Provedor): boolean;
```

Chaves com prefixo `orc:v1:`. Leitura validada com zod; item corrompido é ignorado e
avisado, não apagado. Chave em `sessionStorage`; `localStorage` só com "lembrar neste
aparelho". A chave nunca faz parte de `Orcamento` nem de `Config`.
A configuração gravada mantém o campo `modelos`, com os dois ids fixos, para uma aba ainda na
versão anterior conseguir ler.

### 4.3 Região e lojas

```ts
// regiao.ts
export function posicaoGps(): Promise<Coordenadas>;
export function regiaoPorCoordenadas(c: Coordenadas, sinal?: AbortSignal): Promise<Regiao>;
export function regiaoPorCep(cep: string, sinal?: AbortSignal): Promise<Regiao>;
export function regiaoPorCidade(cidade: string, uf: string, sinal?: AbortSignal): Promise<Regiao>;

// lojas.ts
export function buscarLojas(centro: Coordenadas, raioM: number, sinal?: AbortSignal): Promise<Loja[]>;
export function linkBuscaPreco(loja: Loja, termo: string, cidade: string): string;
```

- CEP: BrasilAPI; sem coordenadas, geocodifica a cidade no Nominatim.
- Nominatim só por ação explícita do usuário (sem autocompletar), 1 req/s, com cache em memória.
- Lojas: `overpass.private.coffee`; em erro de rede, 429 ou 5xx, **uma** tentativa em
  `ovp.dresel.systems/api-sa`. Ordenar por distância em linha reta (informar isso na tela).
- Coordenadas com 3 casas decimais. Raio inicial de 5 km, ampliável.
- Erros em `ErroRede { codigo: 'sem_rede' | 'limite' | 'indisponivel' | 'nao_encontrado' | 'gps_negado' }`.

### 4.4 IA (`ia/`)

```ts
export interface PedidoIA {
  cidade: string; uf: string; descricaoServico: string; areaTotalM2: number;
  lojas: { nome: string; site: string | null }[];       // no máximo 15
  materiais: { id: string; nome: string; unidade: string; tamanhoEmbalagem: number }[];
  modoMaoDeObra: 'm2' | 'diaria';
  extras: { id: string; descricao: string }[];
}
export interface Sugestao {                              // JSON devolvido pelo modelo
  materiais: { id: string | null; nome: string; unidade: 'L' | 'kg' | 'un';
    tamanhoEmbalagem: number; rendimentoM2PorUnidade: number; demaos: number;
    precoReais: number | null; fonteUrl: string | null }[];
  maoDeObra: { precoReais: number | null; fonteUrl: string | null };
  extras: { id: string | null; descricao: string; quantidade: number;
    precoReais: number | null; fonteUrl: string | null }[];
  avisos: string[];
}
export interface RespostaIA { sugestao: Sugestao; buscas: number; tokensEntrada: number; tokensSaida: number }

export function montarPedido(o: Orcamento, lojas: Loja[], descricaoServico: string): PedidoIA;
export function pedirSugestao(a: { provedor: Provedor; chave: string; modelo: string;
  pedido: PedidoIA; sinal: AbortSignal }): Promise<RespostaIA>;
export function aplicarSugestao(o: Orcamento, s: Sugestao, p: Provedor, hoje: string): Orcamento; // pura
export class ErroIA extends Error { codigo: 'chave' | 'permissao' | 'saldo' | 'limite' |
  'indisponivel' | 'rede' | 'recusa' | 'resposta_invalida' | 'cancelado' }
export const MODELO: Record<Provedor, { id: string; nome: string }>; // fixo por provedor
```

- `montarPedido` **não** inclui nome ou contato do cliente nem nomes de ambientes.
- `aplicarSugestao` preserva preços `digitado` e `loja`; itens sem preço continuam
  pendentes; a sugestão não altera os percentuais. Material novo recebe a perda padrão
  de `padroes.ts` e `areaM2: null`.
- A tela mostra a sugestão e o usuário escolhe **Aplicar** ou **Descartar**.
- Esquema: um só objeto zod → `z.toJSONSchema`, sem `$schema`, sem `.int()`, `.url()`,
  mínimos ou máximos (não aceitos pelos provedores). Os limites são conferidos depois:
  números finitos e positivos com teto, textos curtos, listas com no máximo 30 itens.
- `fonteUrl` só é mantida se for `https` e estiver entre as URLs que a busca devolveu;
  senão vira `null` e a tela mostra "preço da IA sem fonte verificada".
- `z.config({ jitless: true })` para o zod não usar `Function` sob a CSP.

**Anthropic** (`anthropic.ts`):

```ts
new Anthropic({ apiKey, authToken: null, baseURL: ORIGENS.anthropic,
  dangerouslyAllowBrowser: true, maxRetries: 0, logLevel: 'off',
  fetch: buscarVigiado(vigia) })                          // conta os dados recebidos
client.messages.stream({
  model, max_tokens: 64000,
  output_config: { effort: 'high', format: { type: 'json_schema', schema } },
  tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 6,
    allowed_callers: ['direct'],
    user_location: { type: 'approximate', city, region, country: 'BR' } }],
  system: [{ type: 'text', text, cache_control: { type: 'ephemeral' } }], messages,
}, { signal: vigia.sinal })
```

O exemplo é o da sugestão (até 6 buscas); a cotação é igual, com até 12 (`max_uses`). A conversa
usa `max_tokens: 32000` e não leva `tools`. Com `cache_control` no texto fixo, a API também guarda
os resultados de cada busca do mesmo pedido, que de outro modo seriam cobrados inteiros a cada
volta. No modo simples não vão `format` nem `cache_control`.
Passar o esquema cru (não `zodOutputFormat`/`parse()`). Depois de `finalMessage()`:
`pause_turn` → reenviar (no máximo 2 vezes, só com busca); `refusal` → `recusa`; outro motivo
que não seja `end_turn` → `resposta_invalida`, sem usar o conteúdo; `end_turn` → último bloco
`text` (na busca sem esquema, os blocos de texto seguidos do fim). URLs vêm de
`web_search_tool_result`. Modelo fixo: `claude-sonnet-5-6`, esforço alto. Sem `betas` nem
`fallbacks`, para não cobrar outro modelo.

**OpenAI** (`openai.ts`): `POST https://api.openai.com/v1/responses` com
`Authorization: Bearer`:

```json
{ "model": "gpt-6.2-sol", "stream": true, "store": false, "max_output_tokens": 64000,
  "max_tool_calls": 6, "reasoning": { "effort": "medium" },
  "tools": [{ "type": "web_search", "user_location": { "type": "approximate", "country": "BR", "city": "…", "region": "…" } }],
  "include": ["web_search_call.action.sources"],
  "text": { "format": { "type": "json_schema", "name": "orcamento", "strict": true, "schema": {} } },
  "input": [{ "role": "developer", "content": "…" }, { "role": "user", "content": "…" }] }
```

O texto fixo abre a entrada porque `instructions` não entra no cache da OpenAI.

O exemplo é o da sugestão (`max_tool_calls: 6`). A cotação usa `max_tool_calls: 12`. A conversa
usa `max_output_tokens: 32000`, sem `tools`, `max_tool_calls` nem `include`.

**Fim do pedido** (`vigia.ts`), igual nos dois: parar, 5 min sem dados, 15 s sem internet ou 20 min
no total abortam o `fetch`, e a conexão fechada interrompe a geração. Na OpenAI isso está
documentado; na Anthropic não há documento oficial. Prazo que vence com o celular suspenso ganha
30 s, para ler o que já chegou. Enquanto há pedido, `telaAcesa.ts` pede ao navegador para não apagar
a tela.

Todo pedido (conversa, cotação e sugestão, com e sem esquema) vai com `stream: true` e a resposta é
`text/event-stream`, lida com `fetch`. Vale o objeto `response` do evento final
(`response.completed`, `response.incomplete` ou `response.failed`), com a conferência de sempre:
parte `refusal` ou `content_filter` → `recusa`; `failed` → `saldo` ou `limite` conforme
`response.error.code`, senão `indisponivel`; incompleta ou sem texto → `resposta_invalida`. Uso e
fontes da busca saem desse objeto. O texto não aparece aos poucos na tela.

Erros:

- Status fora de 2xx vem em JSON, inclusive o 400 que aciona o modo simples.
- Evento `error`: `saldo` ou `limite` conforme o código; o resto, `indisponivel`. A referência
  oficial mostra `code` no topo, mas o serviço manda aninhado, em `error.type` e `error.code`
  (não confirmado com chave real). O app aceita os dois. O texto do provedor não é repassado.
- Conexão que acaba sem evento final: `rede`.
- Cancelar aborta a leitura na hora: `cancelado`.
- Os 20 min cobrem a leitura inteira; estourado o prazo, `indisponivel`.

A pesquisa e a sugestão usam `gpt-6.2-sol` com esforço médio. A conversa usa `gpt-5.4-mini` com esforço baixo.

Sem repetição automática em nenhum provedor: o botão "Tentar de novo" evita cobrança dupla.

### 4.5 PDF (`pdf.ts`)

`montarDocumento` usa o resultado do cálculo. Se houver nome do profissional, ele fica em
destaque e **Orçamento de pintura** vira subtítulo. O resumo no topo mostra total, prazo
estimado quando houver e validade. Prazo e validade aparecem só ali. Na proposta simples,
o resumo também separa **Mão de obra** e **Materiais** quando o custo dos materiais for
positivo e menor que o total. O quadro **Valor** no fim, as medidas dos ambientes, as
quantidades e os preços aparecem só no PDF detalhado.

**Informações** aparece apenas se houver pagamento, início, término ou observações. O texto
sai como digitado, inclusive “A combinar”. Datas em `AAAA-MM-DD` aparecem em `DD/MM/AAAA`.
Chaves Pix, e-mails e links saem sem espaços inseridos. O PDF informa serviços por ambiente,
demãos, cores e materiais incluídos ou comprados pelo cliente. Mantém o aviso de orçamento
preliminar e as exclusões por umidade quando se aplicam. Sai sem assinatura, aprovação, seção
de responsabilidades, custos internos ou origem dos preços.

As cores do logo são azul-marinho `#0E1F42` nos títulos, laranjas `#FB7A04` e `#FD9002`
nos detalhes e quase branco `#FAF7F6` nos fundos. `gerarPdf` chama `calcular`, gera o arquivo
no navegador e bloqueia a geração se faltar algo para fechar o total.

## 5. Telas e fluxo

As rotas usam fragmentos. `rotas.ts` trata o `hashchange` e `App.tsx` monta a tela correspondente.

| Rota | Tela | Conteúdo |
|---|---|---|
| `#/` | Conversa | Abre a conversa atual da aba e adota o endereço `#/conversa/:id`. Se a aba não tiver conversa atual, mostra a abertura vazia. |
| `#/nova` | Nova conversa | Abre uma conversa vazia e mantém o endereço até a primeira resposta ou mensagem. |
| `#/conversa/:id` | Retomar conversa | Abre o rascunho ou o orçamento salvo e mantém o endereço da conversa aberta. Um id inexistente ou ilegível abre a conversa vazia e preserva os orçamentos do histórico. |
| `#/orcamentos` | Orçamentos | Lista salvos e rascunhos, permite abrir, descartar ou excluir |
| `#/orcamento/novo`, `#/orcamento/:id` | Orçamento | Edição avançada em tela cheia. A partir da conversa, as mesmas seções (`orcamento/Edicao.tsx`) abrem numa janela, sem trocar de rota, sobre o mesmo estado |
| `#/config` | Configurações | Perfil, provedor, modelo fixo, chave e cópias de segurança |
| `#/privacidade` | Privacidade e fontes | Avisos de envio de dados, preços de referência, créditos e licenças |

A gaveta no celular e o menu aberto a partir de 64 rem mostram **Nova conversa** e
**Orçamentos**, o histórico e os links de privacidade e configurações no pé. O
histórico rola quando fica longo. A faixa recolhida inclui **Conversa** e dá o
nome dos cinco ícones ao focar ou passar o mouse.

O histórico usa o mesmo critério de conteúdo da lista de orçamentos
(`rascunhoTemConteudo`). Para cada id, o rascunho prevalece sobre o salvo. Ordena
por `atualizadoEm` decrescente, com ordem estável nos empates. Mostra até 20 e
oferece **Ver todos** quando houver mais. O nome vem do cliente, do início da
primeira mensagem da pessoa (uma linha, espaços normalizados, até 40 caracteres
com reticências se cortada) ou de **Orçamento de DD/MM/AAAA** com cidade e UF
quando informadas. O item
atual usa `aria-current="true"`. Tocá-lo só fecha a gaveta. Guias e conversas
abrem em `#/conversa/:id`. Os demais itens abrem na edição avançada. Trocas de
tela seguem a proteção de saída existente, inclusive ao usar Voltar ou
Avançar no navegador. A primeira resposta ou mensagem na abertura adota o
endereço da conversa com `replaceState`. A tela aberta, o foco e o que está
em andamento na conversa são preservados.

A leitura e a validação do histórico ocorrem com o menu aberto ou com a gaveta
visível. Mudanças no armazenamento, inclusive eventos `storage` de outra aba,
atualizam o menu. Gravações seguidas geram uma atualização após cerca de 300 ms.

O cabeçalho fixo mostra **Nova conversa** no celular e, no computador, na tela
da conversa. Na conversa ele usa o mesmo nome do histórico. Se ela estiver
vazia, mostra **Kim Pinturas**, como nas outras telas do celular. O espaço
reservado em `--topo` e o `scroll-padding-top` deixam o conteúdo focado visível
abaixo do cabeçalho. Na abertura com IA, a pergunta e o campo ficam centrados
na altura disponível. Sem chave ou ao escolher **Responder por botões**, o
conteúdo fica centrado entre o cabeçalho e a barra de andamento fixa. Em tela
baixa, o conteúdo começa no alto e rola, com espaço para alcançar o fim acima
da barra. Depois da primeira resposta, o campo de IA volta ao pé da tela.
O campo e o botão Enviar compartilham a borda e o anel de foco. O campo cresce
até cinco linhas.

O guia preserva as respostas da obra nos dois modos. Ao abrir o orçamento sem
chave, o app monta a conversa por botões e segue até o PDF. Uma cópia
importada traz o guia de orçamentos salvos. Mensagens da conversa e chaves
ficam fora da cópia. Guardar uma chave permite continuar por texto a partir
das respostas já dadas por botões.

O roteiro de `src/guia` serve à conversa por botões e à IA. `elementos` vem
antes de `imovel`. A seleção determina se o imóvel e os cômodos são relevantes
e quais imóveis podem ser escolhidos. Acrescentar uma superfície incompatível
com apartamento mantém a seleção e volta a pedir o imóvel quando necessário.
As instruções da IA seguem essa fila. Por exemplo, uma mensagem com o material,
as medidas e a ferrugem do portão alimenta a resposta da peça e segue para o
que ainda falta.

Em **Outra coisa**, o nome acompanha a superfície no resultado, nas compras
e na proposta. O cálculo usa as regras existentes de alvenaria ou de peças
de ferro e madeira, em m². O armazenamento aceita os campos novos ausentes e
trata as áreas antigas sem material como alvenaria. A leitura mantém a conta
e as respostas gravadas.

Blocos do orçamento:

1. **Cliente e região:** GPS ou CEP/cidade; negar o GPS mostra os campos.
2. **Ambientes:** nome, área, vãos.
3. **Custos:** materiais, mão de obra, extras, percentuais; lojas próximas (distância,
   site ou "não informado", busca de preço); botão de IA, só com chave.
4. **Resumo:** total ou "pendente", PDF, Salvar, Descartar (ou Excluir).

Rascunho em `localStorage` (`decisoes.md`, 14), para recarregar sem perder. Carregamento, cancelamento e
erros visíveis (`aria-live`); controles HTML nativos; a partir de 360 px, itens empilhados.

**Atualização do app.** A versão nova entra sozinha, sem faixa nem pergunta. O app tenta
atualizar ao abrir, ao trocar de tela e ao voltar do segundo plano. `atualizarSePuder` adia a
atualização se já houve interação com a tela, se o foco está em um campo de digitação que não
seja o campo da conversa ou se há pedido à IA em andamento, rascunho sem gravar, texto não
enviado na conversa, chave digitada e não guardada ou cotação pronta ainda sem aplicar nem descartar.
Essas proteções funcionam sem novas perguntas nem novos gatilhos de `beforeunload`.

Ao voltar do segundo plano, o app chama `registration.update()` para procurar uma versão nova.
A cada volta e troca de tela, se houver um service worker em `registration.waiting` e nenhuma
ação de atualização armada, o app prepara uma nova tentativa de `ATIVAR`.

`pointerdown`, `click`, `keydown` e `input` marcam a tela como tocada. O toque no menu que abriu
a tela não conta. Em `controllerchange`, a mesma função decide se pode recarregar, tanto na aba
que pediu `ATIVAR` quanto nas outras. Interações entre `ATIVAR` e `controllerchange` também adiam
a recarga até o próximo momento seguro. Há no máximo uma recarga por página. A primeira
instalação nunca recarrega.

Voltar do segundo plano conserva a marca de toque. Se você ficar dias na mesma tela em que já
interagiu, a versão nova só pode entrar quando você trocar de tela ou reabrir o app.

**Cache entre versões.** Ao ativar, `sw.js` grava a data e a hora da ativação no próprio cache.
Mantém o cache atual e o outro cache do app com a marca de ativação mais recente. Se nenhum
outro cache tiver marca, como na migração de versões publicadas antes desta, mantém o último
criado antes do atual. A sequência de ativações A → B → A → C mantém C e A. A limpeza apaga os
demais caches do app, preservando também os de versões em instalação ou em espera naquele
momento. Se a instalação falhar, só apaga o cache da tentativa se ele ainda não existia quando
ela começou.

Para carregar arquivos, `sw.js` procura no cache atual, depois nos demais caches com o mesmo
`PREFIXO` e por fim na rede. A marca interna de ativação nunca é servida como arquivo do site.
A navegação para o início usa apenas o `index.html` atual. Uma aba na versão anteriormente
ativa pode carregar offline arquivos que ainda não pediu, como PDF e SDK. Com mais de uma
versão de atraso, esses arquivos podem já ter sido removidos.

**Conversa por aba.** Cada aba grava a conversa aberta em `sessionStorage`, inclusive quando
está vazia. A recarga mantém o endereço e, quando o registro está disponível, relê o rascunho da
conversa escolhida nessa aba. Ao abrir sem registro, o app usa `localStorage` como reserva.
Se o navegador bloquear `sessionStorage`, a reserva é compartilhada e a recarga pode reabrir a
conversa escolhida em outra aba. Duas abas com o mesmo orçamento compartilham o rascunho. A última
gravação pode sobrescrever a anterior.

Quem ainda usa a versão publicada antes desta vê o aviso antigo uma última vez.

A conversa vazia tem um aviso curto com link para **Privacidade e fontes**.
Ações que enviam localização, CEP ou cidade informam o destino perto do
controle. O crédito do OpenStreetMap continua junto dos resultados do mapa,
inclusive quando a cotação com IA mostra essas lojas.

## 6. Modelo de ameaças

| Ameaça | Mitigação | Risco que sobra |
|---|---|---|
| Script injetado lê a chave | sem `dangerouslySetInnerHTML`/`innerHTML`; CSP sem `unsafe-inline` e `unsafe-eval`; poucas dependências; chave só na sessão por padrão | script que rodar na origem lê a chave |
| Dependência maliciosa | versões exatas, lockfile, `npm ci --ignore-scripts`, CSP `connect-src` | a CSP não impede fuga por navegação |
| Outro site na mesma origem `usuario.github.io` | domínio próprio ou conta sem outros sites; avisar | `sessionStorage` também é legível se a mesma aba navegar para outra página da origem |
| Aparelho compartilhado ou extensão | padrão de sessão, botão apagar, aviso | extensões não são controláveis |
| Chave vazando em log, erro, PDF ou URL | chave fora dos tipos; sem `console` com objetos de requisição; SDK sem `logLevel: 'debug'`; só no cabeçalho | ferramentas do navegador a mostram |
| Página pesquisada manda instruções à IA | o prompt diz que resultados são dados; a chave não está no prompt; a única ferramenta é busca; sem dados do cliente | a busca pode vazar o que está no pedido (cidade, itens) e devolver preço falso |
| Resposta maliciosa ou absurda | esquema + limites; texto renderizado como texto; só URL `https` consultada; link com `rel="noopener noreferrer"` e domínio visível; nada é buscado automaticamente; revisão antes de aplicar; totais recalculados; percentuais fora da IA | preço plausível porém errado: o usuário confere a fonte |
| Dados do OpenStreetMap editados por terceiros | mesmo tratamento de texto e URL | site falso pode ser listado |
| Custo inesperado | só por clique; limites de buscas e tokens; sem repetição; cancelar; recomendar chave exclusiva com teto de gasto e validade | cancelar pode não evitar a cobrança |
| Clickjacking | nenhuma possível via `<meta>` | aceito |

Aviso na tela: a Anthropic e a OpenAI desaconselham usar chave no navegador; use uma
chave exclusiva, com limite de gasto, e apague-a se suspeitar de vazamento.

## 7. CSP e rede

`index.html`:

```html
<meta http-equiv="Content-Security-Policy" content="
  default-src 'none'; script-src 'self'; style-src 'self';
  img-src 'self' data:; font-src 'self';
  connect-src 'self'
    https://nominatim.openstreetmap.org
    https://overpass.private.coffee
    https://ovp.dresel.systems
    https://brasilapi.com.br
    https://api.anthropic.com
    https://api.openai.com;
  object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
```

Sem fontes, scripts, imagens ou analytics externos. Links que o usuário clica (site da
loja, busca, OpenStreetMap) são navegação, não `connect-src`. `rede.ts` exporta as seis
origens; `regiao`, `lojas` e `ia` montam URLs a partir dele (no SDK, `baseURL`).

## 8. Testes

Nenhuma chamada externa real, nenhuma chave real.

| Nível | Cobre |
|---|---|
| Vitest (Node) | `calcular` com valores conferidos à mão; determinismo; pendências; `armazenamento` com Storage falso; `regiao`, `lojas` e `ia` com `fetch` simulado (sucesso, 401, 429, 5xx, recusa, truncado, JSON inválido, URL não consultada, injeção); `montarPedido` sem dados do cliente; `montarDocumento` com os mesmos totais e acentos; `connect-src` igual a `rede.ts` |
| Playwright (Android e computador em Chromium, iPhone em WebKit, sobre o build) | `context.route('**/*')` responde as seis origens com dados fictícios e **falha** em qualquer outra; chave só no provedor certo; salvar, reabrir, excluir; GPS negado; 360 px; teclado; recarregar rotas sob subcaminho; histórico, cabeçalho, campo de escrever e abertura da conversa; privacidade; baixar o PDF; nenhum `securitypolicyviolation` |

O CI guarda o PDF para conferência visual dos acentos e as fotos da interface
nos temas claro e escuro para revisão.

## 9. CI, publicação e lockfile

`ci.yml` (`push` e `pull_request`):

1. `verificar`: checkout v7, setup-node v7 (24.24.0, cache npm),
   `npm ci --ignore-scripts`, `lint`, `typecheck`, `test`, `build`.
2. `e2e`: `npx playwright install --with-deps chromium`, `npm run e2e` contra
   `vite preview` sob um subcaminho; `upload-artifact` v7 (relatório e PDF).
3. `publicar` (só `main`, depende dos dois): refaz o build,
   `upload-pages-artifact` v5, `deploy-pages` v5; `pages: write`, `id-token: write`,
   ambiente `github-pages`, `concurrency: pages`.

Permissão padrão `contents: read`. Scripts: `build` (`tsc --noEmit && vite build`),
`lint`, `typecheck`, `test` (`vitest run`), `e2e`.

`lockfile.yml` (`workflow_dispatch`): `npm install --package-lock-only --ignore-scripts
--no-audit --no-fund` e envia `package-lock.json` como artefato. O Maestro baixa e faz o
commit; o workflow não altera o repositório. O disparo manual exige o arquivo na branch
padrão. Repetir quando `package.json` mudar.

Configuração manual única no GitHub: Settings → Pages → Source = GitHub Actions.

## 10. Tarefas

| # | Tarefa | Arquivos (exclusivos) | Depende de | Requisitos |
|---|---|---|---|---|
| T1 | Base, domínio, cálculo, armazenamento e PDF | `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`, `eslint.config.js`, `index.html`, `.github/workflows/*`, `src/{tipos,rede,calculo,padroes,armazenamento,pdf}.ts`, `src/{calculo,armazenamento,pdf,rede}.test.ts` | pesquisa de custos (só `calculo` e `padroes`) | R1–R3, R6, R8–R10 |
| T2 | Região e lojas | `src/{regiao,lojas}.ts` e testes | T1: `tipos`, `rede`, `package.json` | R4, R5 |
| T3 | IA | `src/ia/**` | T1: `tipos`, `rede`, `package.json` | R6–R8 |
| T4 | Telas e ponta a ponta | `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `src/telas/**`, `playwright.config.ts`, `e2e/**` | T1, T2, T3 | R1, R2, R4–R11 |

Ordem: T1 (primeiro `tipos`, `rede`, configurações e workflows, depois o lockfile) →
T2 e T3 em paralelo → T4. O `build` e o `e2e` só passam depois que T4 entregar
`main.tsx`; até lá, valem `lint`, `typecheck` e `test`.

## 11. A confirmar no primeiro CI ou com chave real

- `npm ci --ignore-scripts` basta para o build (não confirmado).
- `vite preview --base /subcaminho/` com `base: './'` (não confirmado).
- Busca na web + saída estruturada em cada provedor, com `user_location` em `BR`.
- CORS nas respostas de sucesso das duas APIs.
- Streaming da Responses API no navegador com chave real, e quanto demora uma resposta.
- Tamanho final dos pedaços carregados sob demanda.
