# Decisões e contrato entre módulos

Prevalece sobre `arquitetura.md` e `pesquisa/composicao-custos.md` onde houver diferença.
O resto daqueles documentos continua valendo.

## Decisões

1. **Preços iniciais:** ao definir a UF, insumos e mão de obra recebem o preço SINAPI
   como origem `referencia`, rotulado "tabela de referência" (estimativa). Sem UF ou sem
   preço publicado, ficam pendentes. O uso do recorte SINAPI foi aceito pelo usuário.
2. **Dados:** `padroes.ts` importa `docs/pesquisa/dados-referencia.json`. Não copiar.
3. **Embalagem de referência:** tamanho 1 (L, kg ou un) ao preço unitário SINAPI. Se o
   insumo tiver alguma embalagem com preço de outra origem, as de referência são ignoradas.
   Embalagens sem preço são ignoradas se houver outra com preço; se nenhuma tiver, pendência.
   No guia, a conta das latas de tinta de parede e teto é por insumo e cor. Ambientes da mesma
   cor compartilham as latas. Cada cor tem seu consumo, suas embalagens e seu subtotal.
4. **Mão de obra:** por serviço, por hora (padrão, SINAPI) ou por m² (digitada). Sem diária.
5. **Percentuais:** seção 1.6 da pesquisa. Padrões 4%, 7,4% e 0%, com aviso para conferir.
6. **Pendência:** `total` é `null` e `parcial` traz o valor com o que é conhecido, já com
   percentuais. Se faltar medida, a pendência identifica ambiente e superfície. O PDF fica
   bloqueado tanto na conversa quanto na edição avançada. Pagamento e datas em branco só geram aviso.
7. **PDF:** despesas, lucro e imposto aparecem numa linha só, "Despesas, impostos e
   lucro" = total − custo direto. A tela mostra os três separados.
8. **Sugestão da IA na edição avançada:** a partir da descrição e dos ambientes, escolhe serviços do
   catálogo e procura preços. Nada é aplicado sem o usuário aceitar.
9. **Modelos:** fixos, um por provedor. Anthropic Sonnet 5.6
   (`claude-sonnet-5-6`) e OpenAI GPT-6.2 Sol (`gpt-6.2-sol`), os dois com esforço alto em
   toda chamada (conversa, cotação e sugestão). Um modelo gravado antes na configuração é
   ignorado. O gravado mantém o campo `modelos`, com os dois ids fixos, para uma aba ainda na
   versão anterior conseguir ler. Sem `fallbacks`, para não cobrar outro modelo. Rótulo: "OpenAI".
   Limite de saída: 32.000 tokens na conversa e 64.000 na cotação e na sugestão, porque o
   raciocínio no esforço alto gasta mais e uma resposta cortada é paga e perdida.
   Por milhão de tokens, o Sol custa US$ 2 na entrada e US$ 10 na saída, contra US$ 8 e US$ 40
   do `gpt-6.3-astra` usado antes. O Sonnet 5.6 segue com US$ 2 na entrada e US$ 10 na saída.
   O esforço alto gasta mais tokens de saída e demora mais (não medido).
10. **Cópia de segurança:** exportar e importar orçamentos em JSON, sem chaves nem conversas.
11. **CI:** `ci.yml` em `push` de qualquer branch e `workflow_dispatch`; publicação só na
    `main`. `lockfile.yml` em `push` que altere `package.json` e em `workflow_dispatch`.
12. **PWA (R12):** service worker próprio e pequeno, sem depender de plugin. Pré-carrega
    todos os arquivos do build, inclusive os pedaços do PDF; ignora qualquer pedido de
    outra origem. Caminhos relativos, por causa do subcaminho do Pages. Nome do cache com
    prefixo próprio e limpeza só dos caches com esse prefixo, porque a origem
    `usuario.github.io` é compartilhada com outros sites. CSP com `manifest-src 'self'` e
    `worker-src 'self'`.
13. **PDF no celular:** gerar primeiro e depois oferecer Compartilhar e Baixar, porque o
    compartilhamento exige um toque recente.
14. **Rascunho:** um por orçamento, no `localStorage`, gravado a cada mudança, para
    sobreviver a aba fechada ou app encerrado no celular. Salvar, descartar ou excluir só
    apaga o rascunho do mesmo id. Substitui a seção 4.2 da arquitetura.
15. **Sugestão da IA vale para a região do pedido:** se a região mudar antes de aplicar, a
    aplicação é bloqueada, com aviso. Trocar a cidade ou a UF também remove os preços de origem
    `ia` já aplicados. Volta a referência da UF quando disponível. Preços digitados ou de origem
    `loja` são mantidos.
16. **Item inválido da IA** é descartado sozinho e contado nos avisos; o resto da resposta,
    já cobrada, é aproveitado.
    A IA não altera preço de extra com unidade própria nem do deslocamento.
17. **Extras:** `Extra` tem `catalogoId?` e `unidade?`, opcionais.
18. **Deslocamento (R13):** km de ida e volta = distância em linha reta × 1,3 × 2,
    arredondado ao km. O 1,3 é aproximação sem fonte: mostrar "estimativa, confira a rota",
    com campo editável e link para abrir a rota no mapa. Sem coordenadas dos dois lados, ou
    com distância zero, a pessoa digita os km. Sem serviço de rotas, para não criar destino
    de rede novo. Custo diário = km ÷ consumo × preço do litro + outros gastos do dia,
    arredondado ao centavo. Dias sugeridos = maior quantidade de horas entre as funções ÷ 8,
    para cima; sem horas, a pessoa digita. É um único extra, unidade "dia", que não muda
    sozinho quando as configurações mudam: a tela oferece recalcular. Avisar que a hora da
    tabela SINAPI já inclui um valor básico de transporte do trabalhador.
19. **WhatsApp (R14):** o link `https://wa.me/` só leva texto, não anexa arquivo. Por isso o
    caminho principal é o compartilhamento nativo com o PDF. Sem ele, baixar o PDF e
    oferecer o link `wa.me` com o telefone do cliente e a mensagem. Se a pessoa fechar a
    lista de compartilhar ou ela falhar, o link também aparece, sem baixar nada sozinho.
    Telefone: um único trecho contíguo do contato com cara de telefone brasileiro com DDD
    (10 ou 11 dígitos, com ou sem 55 na frente). Número com `+` de outro país, CPF, dígitos
    soltos somados ou mais de um telefone: abre sem número. O número usado aparece na tela
    antes do toque. A mensagem traz nome do prestador, total e validade, sem endereço da
    obra. O nome do PDF leva data e hora com segundos, para uma versão nova não se
    confundir com a antiga na pasta de downloads.
    É link clicado pela pessoa, não destino de rede do app: a CSP não muda.

20. **Posição do CEP:** a BrasilAPI devolve o centro da cidade como se fosse a posição do CEP
    (visto em 28/12/2026 nos quatro CEPs consultados), então as coordenadas dela não são
    usadas. A posição vem do Nominatim, nesta ordem: rua do CEP com cidade e estado; o próprio
    CEP, só se a cidade e a UF conferirem; centro da cidade. No último caso a tela diz que a
    posição é aproximada, e o deslocamento pede os km digitados se saída e obra coincidirem.
    A rua vem do CEP, nunca do endereço da obra digitado, e o aviso de privacidade cita isso.

21. **Orçamento guiado (R16 a R20):** contrato em `orcamento-guiado.md`, que prevalece sobre este
    documento. Substitui a decisão 4 ("sem diária") quando o orçamento tem equipe, e a decisão 7:
    o PDF padrão vira proposta, sem custos internos e sem origem dos preços.

22. **Conversa livre com IA:** contrato em `conversa-ia.md`. A IA preenche as respostas do guia; o
    app calcula. A busca de preços da decisão 8 continua, agora também a partir da conversa.
    Em 28/12/2026 o usuário pediu um módulo mais simples, que faça o mesmo e também **cote os
    materiais em lojas da região**: a cotação virou a ação principal da conversa, usa as lojas do
    mapa e só aceita preço com página.

23. **OpenAI em streaming (29/12/2026, aprovado pelo usuário):** com esforço alto e busca, o
    navegador pode desistir por falta de dados (o Firefox, em 5 min) e a resposta paga se perde;
    todo pedido vai com `stream: true`, sem mudar a tela (`arquitetura.md`, seção 4.4).

24. **Atualização automática (29/12/2026, a pedido do usuário).** A versão entra sem perguntar.
    A recarga segue a mesma regra em todas as abas. Se houve interação com a tela, a atualização
    espera a troca de tela ou a reabertura do app. O cache prioriza a última versão que esteve ativa.
    As regras e os limites estão na seção 5 de `arquitetura.md`.

25. **PDF do orçamento (29/12/2026).** Por decisão do usuário, o PDF explica os serviços e os
    valores ao cliente, usa as cores do logo e sai sem assinatura, campo de aprovação ou seção
    de responsabilidades. Os materiais indicam o que está incluído e o que o cliente compra.

## Tipos (`src/tipos.ts`)

`Centavos`, `Provedor`, `Origem`, `Preco`, `Extra`, `Percentuais`, `Coordenadas`, `Regiao`
e `Loja` são os da seção 3 da arquitetura. `Material` e `MaoDeObra` de lá deixam de existir.

```ts
export type Unidade = 'L' | 'kg' | 'un';
export type Superficie = 'paredes' | 'teto' | 'area';

export interface Vao { id: string; larguraM: number; alturaM: number; quantidade: number }
export type Medidas =
  | { tipo: 'comodo'; comprimentoM: number; larguraM: number; peDireitoM: number }
  | { tipo: 'area'; areaM2: number };                 // fachada, porta, piso, metal...
export interface Ambiente { id: string; nome: string; medidas: Medidas; vaos: Vao[] }
// comodo: superfícies 'paredes' (menos vãos) e 'teto'. area: só 'area' (menos vãos).

export interface Consumo { insumoId: string; porDemaoM2: number }
export interface HoraServico { funcaoId: string; horasPorM2: number }  // para demaosPadrao
export interface Servico {
  id: string; catalogoId: string | null; nome: string;
  ambienteId: string; superficie: Superficie;
  demaos: number; demaosPadrao: number;
  consumos: Consumo[]; horas: HoraServico[];
  maoDeObra: { modo: 'hora' } | { modo: 'm2'; preco: Preco };
}
export interface Embalagem { id: string; tamanho: number; preco: Preco }
export interface Insumo {
  id: string;                                         // 'sinapi:7356' ou uuid
  nome: string; unidade: Unidade; perdaPct: number; embalagens: Embalagem[];
}
export interface Funcao { id: string; nome: string; precoHora: Preco }   // 'sinapi:88310'

export interface EntradaCalculo {
  ambientes: Ambiente[]; servicos: Servico[]; insumos: Insumo[]; funcoes: Funcao[];
  extras: Extra[]; percentuais: Percentuais;
}
export interface Prestador { nome: string; documento: string; contato: string }
export interface Orcamento extends EntradaCalculo {
  versao: 1; id: string; criadoEm: string; atualizadoEm: string;
  prestador: Prestador;
  cliente: { nome: string; contato: string; enderecoObra: string };
  regiao: Regiao | null;
  validadeDias: number;                               // padrão 10
  condicoesPagamento: string; inicioPrevisto: string; terminoPrevisto: string;
  observacoes: string;
}

export interface Linha {
  id: string; descricao: string; quantidade: number; unidade: string;
  precoUnitario: Centavos | null; subtotal: Centavos | null;
}
export interface LinhaMaterial {
  insumoId: string; descricao: string; unidade: Unidade; consumo: number;
  embalagens: { tamanho: number; quantidade: number; precoUnitario: Centavos;
    subtotal: Centavos; origem: Origem }[];
  subtotal: Centavos | null; estimativa: boolean;     // true se usa preço de referência
}
export interface Resultado {
  areas: { servicoId: string; areaM2: number }[];
  materiais: LinhaMaterial[]; maoDeObra: Linha[]; extras: Linha[];
  subtotalMateriais: Centavos; subtotalMaoDeObra: Centavos; subtotalExtras: Centavos;
  custoDireto: Centavos; despesas: Centavos; lucro: Centavos; imposto: Centavos;
  parcial: Centavos; total: Centavos | null;
  pendencias: { itemId: string; descricao: string; motivo: 'preco' | 'dado' }[];
}
```

`imposto` = `parcial` − (custo direto + despesas + lucro). Orçamento sem serviço nem
extra gera pendência `dado`.

## Funções públicas

```ts
// calculo.ts
export interface MaterialPorCor extends LinhaMaterial { cor: string | null; rotulo: string }
export interface ResultadoCalculo extends Resultado {
  materiais: (LinhaMaterial & { cores?: MaterialPorCor[] })[];
}
export function calcular(e: EntradaCalculo | Orcamento): ResultadoCalculo;
export function materiaisPorCor(r: Resultado): MaterialPorCor[];

// padroes.ts (puras; ids por crypto.randomUUID)
export interface ServicoCatalogo { id: string; nome: string; categoria: 'acabamento' | 'preparo'; demaosPadrao: number }
export const CATALOGO: ServicoCatalogo[];
export const PRESETS: { id: string; nome: string; servicos: string[] }[];
export const REFERENCIA: { fonte: string; mes: string; url: string };
export function novoOrcamento(hoje: string, prestador?: Prestador): Orcamento;
export function adicionarServico(o: Orcamento, catalogoId: string, ambienteId: string, superficie: Superficie): Orcamento;
export function removerServico(o: Orcamento, servicoId: string): Orcamento; // tira insumos e funções sem uso
export const EXTRAS_SUGERIDOS: { id: string; nome: string; unidade: string }[];
export function novoExtra(extraId: string, uf: string | null): Extra;       // quantidade 0: pendente até informar
export function superficiesDoServico(catalogoId: string): { superficies: Superficie[]; ambiente: 'interno' | 'externo' | 'qualquer' };
export function aplicarRegiao(o: Orcamento, r: Regiao): Orcamento;          // preços nulos, referências e cotações da região anterior

// armazenamento.ts: seção 4.2 da arquitetura, com Config acrescida de `prestador: Prestador`, e
export function exportarDados(): string;
export function importarDados(json: string): { importados: number; ignorados: number };

// rascunhos (decisão 14), no lugar de lerRascunho() e gravarRascunho(o | null)
export function listarRascunhos(): Orcamento[];
export function lerRascunho(id: string): Orcamento | null;
export function gravarRascunho(o: Orcamento): boolean;                       // false = não gravou: a tela avisa
export function apagarRascunho(id: string): void;

// regiao.ts, lojas.ts: seção 4.3 da arquitetura

// tipos.ts: Extra ganha `deslocamento?: Deslocamento`
export interface Deslocamento {
  kmIdaVolta: number; kmEstimado: boolean;
  consumoKmPorL: number; precoLitro: Centavos; outrosPorDia: Centavos;
}
// armazenamento.ts: Config ganha os dois campos, nulos por padrão
//   base: Regiao | null;
//   veiculo: { consumoKmPorL: number; precoLitro: Centavos; outrosPorDia: Centavos } | null;

// deslocamento.ts (puro)
export function estimarKmIdaVolta(base: Coordenadas, obra: Coordenadas): number | null;
export function custoDiario(d: Deslocamento): Centavos | null;              // null se faltar dado
export function sugerirDias(r: Resultado): number | null;
export function aplicarDeslocamento(o: Orcamento, d: Deslocamento, dias: number, hoje: string): Orcamento;

// pdf.ts
export function montarDocumento(o: Orcamento, r: Resultado, hoje: string): TDocumentDefinitions;
export function gerarPdf(o: Orcamento, hoje: string): Promise<File>;        // recusa se total for null
export function baixarArquivo(f: File): void;
export function podeCompartilhar(f: File): boolean;                         // navigator.canShare
export function compartilhar(f: File): Promise<void>;                       // cancelar não é erro

// pwa.ts
export function registrarPwa(): void;                                       // aplica sozinho as versões novas
export function abrirTela(): void;                                          // troca aceita: tela intocada
export function atualizarSePuder(): void;                                   // recarrega se o momento for seguro
export function observarInstalacao(avisar: (instalar: (() => Promise<void>) | null) => void): () => void;
export function ehIosNaoInstalado(): boolean;                               // mostrar "Adicionar à Tela de Início"

// ia/index.ts: seção 4.4 da arquitetura, com estes formatos
export interface PedidoIA {
  cidade: string; uf: string; descricaoServico: string;
  ambientes: { id: string; tipo: 'comodo' | 'area'; areasM2: Partial<Record<Superficie, number>> }[]; // sem nomes
  catalogo: { id: string; nome: string; superficies: Superficie[]; ambiente: 'interno' | 'externo' | 'qualquer' }[];
  servicosAtuais: { catalogoId: string | null; ambienteId: string; superficie: Superficie }[];
  insumos: { id: string; nome: string; unidade: Unidade }[];
  funcoes: { id: string; nome: string }[];
  lojas: { nome: string; site: string | null }[];     // no máximo 15
  andaimes: string[];                                 // andaimes já no orçamento: a IA não cria outro
  extrasComUnidade: string[];                         // descrições que a IA não pode mudar, sem dados do cliente
}
export interface Sugestao {
  servicos: { catalogoId: string; ambienteId: string; superficie: Superficie; demaos: number }[];
  embalagens: { insumoId: string; tamanho: number; precoReais: number | null; loja: string | null; fonteUrl: string | null }[];
  funcoes: { funcaoId: string; precoHoraReais: number | null; fonteUrl: string | null }[];
  extras: { descricao: string; quantidade: number; precoReais: number | null; fonteUrl: string | null }[];
  avisos: string[];
}
```

`aplicarSugestao` usa `adicionarServico`, não duplica serviço já existente, ignora ids
desconhecidos, preserva preços `digitado` e `loja` e só troca preço de referência ou nulo.

## Divisão do trabalho

| Frente | Arquivos exclusivos |
|---|---|
| Base | `package.json`, configurações, `index.html`, `.github/**`, `public/**`, `src/{tipos,rede,armazenamento,pwa}.ts` e testes; depois `playwright.config.ts` e `e2e/**` |
| Custos | `src/{calculo,padroes}.ts` e testes; depois `src/pdf.ts` e teste |
| Região e telas | `src/{regiao,lojas}.ts` e testes; depois `src/{main,App}.tsx`, `src/styles.css`, `src/telas/**` |
| IA | `src/ia/**` |
