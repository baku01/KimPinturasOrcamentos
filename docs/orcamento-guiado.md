# Orçamento guiado: contrato

O pintor diz o que vê e o que o cliente quer; o app descobre serviços, materiais, prazo e
preço. Prevalece sobre os outros documentos onde houver diferença. Números e fontes:
`pesquisa/{produtividade-servicos,diagnostico-superficies,estimativas-e-preco}.md`. Hipótese
nunca aparece na tela como dado oficial e sempre pode ser editada.

## 1. Regras que não mudam

1. Os cálculos são determinísticos e não dependem de IA.
2. Orçamento já salvo abre e dá **o mesmo total**. Sem os campos novos, `calcular` se comporta
   exatamente como antes.
3. Campos novos são opcionais. Orçamento que usa algum deles é gravado com `versao: 2`; o app lê
   1 e 2. Assim uma versão antiga recusa o arquivo em vez de mostrar outro preço.
4. O esquema de `armazenamento.ts` conhece todo campo novo (o zod descarta em silêncio o que não
   conhece): teste de ida e volta com todos os campos preenchidos.
5. Valor calculado não é gravado.
6. Um gasto entra por um caminho só (seção 4).

## 2. Tipos novos (`src/tipos.ts`)

```ts
type Superficie = 'paredes' | 'teto' | 'area' | 'piso';     // piso = comprimento × largura
type Medidas = ...                                            // as duas atuais, mais:
  | { tipo: 'direto'; paredesM2: number | null; tetoM2: number | null }; // já líquida: vãos não descontam; piso = tetoM2
interface Ambiente { ...; incerteza?: { paredesPct: number; tetoPct: number } } // só na estimativa visual; 'area' usa paredesPct; piso usa tetoPct
interface Servico { ...;
  parteArea?: number;      // 0 < x <= 1; ausente = 1. Multiplica a área (material e horas)
  fatorHoras?: number;     // 1 a 2; ausente = 1. Multiplica SÓ as horas
  motivo?: string;         // frase simples de por que entrou
  guia?: string;           // chave estável do que o guia criou; ausente = incluído pela pessoa
}
type Fornecedor = 'profissional' | 'cliente' | 'jatem';
interface Insumo { ...; fornecedor?: Fornecedor }             // ausente = 'profissional'
interface Extra { ...; porVisita?: true; guia?: string }      // porVisita: quantidade = visitas calculadas
interface HorasFixas { id: string; descricao: string; horasPintor: number; horasAjudante: number; motivo?: string; guia?: string }
interface Pessoa { id: string; funcao: 'pintor' | 'ajudante'; quantidade: number; diaria: Centavos | null }
interface Equipe {
  voce: Centavos | null;            // quanto o profissional quer ganhar por dia
  outros: Pessoa[];
  transporteDia: Centavos; alimentacaoDia: Centavos;   // gasto do dia, da equipe toda
  despesasDia: Centavos;            // despesas mensais ÷ dias do mês; 0 = não cadastrou
  jornadaH: number;                 // 8
  rendimentoExtraPct: number;       // 80 (hipótese): quanto rende cada pessoa a mais
  diasInformados: number | null;    // a pessoa corrigiu os dias
}
interface EntradaCalculo { ...; horasFixas?: HorasFixas[]; equipe?: Equipe; valorFinal?: Centavos | null }
interface Percentuais { ...; reservaPct?: number }            // ausente = 0
interface Orcamento { versao: 1 | 2; ...; materiaisPor?: 'profissional' | 'cliente'; guia?: RespostasGuia }

interface Resultado { ...;
  reserva: Centavos;
  minimo: Centavos; recomendado: Centavos; faixa: { de: Centavos; ate: Centavos };
  incertezaPct: number;             // 0 = medidas exatas
  horasPorServico: { servicoId: string; pintor: number; ajudante: number }[];
  prazo: { horasPintor: number; horasAjudante: number; dias: number; visitas: number; pessoas: number; pessoasUteis: number } | null; // null sem equipe
}
interface LinhaMaterial { ...; fornecedor: Fornecedor }
```

`src/armazenamento.ts`, `Config` ganha `perfil: PerfilProfissional | null` (padrão `null`):

```ts
interface PerfilProfissional {
  diaria: Centavos | null; rendaMensal: Centavos | null; diasMes: number;       // 20 (hipótese)
  transporteDia: Centavos; alimentacaoDia: Centavos;
  ajudantes: number; diariaAjudante: Centavos | null;
  jornadaH: number;                                                              // 8
  despesasMes: { ferramentas: Centavos; equipamentos: Centavos; outras: Centavos };
  reservaPct: number; lucroPct: number; impostoPct: number; rendimentoExtraPct: number; // 10, 7.4, 0, 80
}
```

O perfil não vai na cópia de segurança nem para a IA. Mudar o perfil não altera orçamento salvo.

## 3. Conta

**Horas** de cada serviço = área × `parteArea` × demãos ÷ demãos padrão × h/m² × `fatorHoras`.
Material não recebe `fatorHoras`. Somam-se as `horasFixas`.

**Sem `equipe`:** igual a hoje, por hora ou m² (`horasFixas` usam o preço/hora de `sinapi:88310`
e `sinapi:88316`; sem essas funções no orçamento, pendência).

**Com `equipe`** (`src/equipe.ts`, puro). O preço por hora das funções é ignorado e não gera
pendência; serviço com `maoDeObra.modo = 'm2'` continua somando à parte e não entra nas horas.

```
hP = horas de 88310, 88270 e funções próprias     hA = horas de 88316 e 88243
nP = 1 + outros pintores     nA = ajudantes     nA = 0: hP += hA, hA = 0
área de trabalho = piso dos cômodos + área dos ambientes 'area' com serviço
nMax = max(2, teto(área de trabalho ÷ 20))
E(n) = 1 + rendimentoExtraPct/100 × (min(n, nMax) − 1)
dias = max(hP ÷ (jornada × E(nP)), (hP + hA) ÷ (jornada × E(nP + nA)))
       para cima, de meio em meio dia; diasInformados substitui
visitas = max(teto(dias), secagem)
secagem = maior soma entre os ambientes: massa 1; selador, fundo preparador e mofo 0,5 cada;
          látex e textura 0,5 por demão; esmalte, verniz e fundo de madeira ou metal 1 por demão;
          para cima
mão de obra = dias × (você + outros)              uma linha por pessoa, unidade 'dia'
gastos do dia = visitas × (transporte + alimentação)
```

Quem passa de `nMax` é pago e não adianta o prazo: o app avisa. `dias` é trabalho; `visitas` é o
prazo em dias de obra. Cura de reboco novo (30 dias) é aviso, não entra na conta.

**Preço** (`calculo.ts`; imposto "por dentro", como hoje):

```
CD = mão de obra + gastos do dia + materiais do profissional + extras
F  = equipe com despesasDia > 0 ? despesasDia × dias : CD × despesasPct
R  = CD × reservaPct
mínimo      = (CD + F) ÷ (1 − imposto)
semReserva  = (CD + F) × (1 + lucro) ÷ (1 − imposto)
recomendado = (CD + R + F) × (1 + lucro) ÷ (1 − imposto)
incerteza   = Σ(área × pct) ÷ Σ área, sobre as áreas dos serviços
faixa.de    = semReserva
faixa.ate   = recomendado refeito com as áreas × (1 + incerteza)
parcial     = valorFinal ?? recomendado
total       = pendências ? null : parcial
```

`parcial` e `total` seguem sendo o único valor lido por tela, lista, PDF, WhatsApp e IA. Com
`valorFinal`, `despesas`, `reserva`, `lucro` e `imposto` continuam sendo os do recomendado; quem
mostra o efeito do valor é `preco.ts`. Orçamento antigo: reserva 0, logo `recomendado` = total
de hoje.

**Negociação** (`src/preco.ts`):

```ts
interface Efeito {
  liquido: Centavos;            // valor − imposto sobre o valor
  sobra: Centavos;              // liquido − CD − F; negativa = falta
  cobreCustos: boolean;         // paga tudo menos a sua diária
  remuneracaoDia: Centavos;     // sobra >= 0: a desejada; senão (sua diária × dias + sobra) ÷ dias, no mínimo 0
  prejuizo: Centavos;           // o que sai do bolso, mesmo sem receber nada pelo trabalho
  reserva: Centavos; lucro: Centavos;   // a sobra enche primeiro a reserva, depois vira lucro
  margemPct: number;            // lucro ÷ valor
  diferencaDiaria: Centavos;    // remuneracaoDia − desejada
  desconto: Centavos;           // recomendado − valor (negativo = acima)
}
function efeitoDoValor(o: Orcamento, r: Resultado, valor: Centavos): Efeito;
function avisosDoValor(e: Efeito): { nivel: 'bom' | 'atencao' | 'ruim'; texto: string }[];  // frases do pedido, seção 10
```

## 4. Um gasto, um caminho

| Gasto | Onde entra | Onde não entra |
|---|---|---|
| Transporte, alimentação, EPI, ferramentas (sem `equipe`) | já na hora SINAPI | |
| Transporte (com `equipe`) | `transporteDia` | se houver extra de deslocamento, `transporteDia` conta 0 |
| Alimentação (com `equipe`) | `alimentacaoDia` | `outrosPorDia` do deslocamento (só pedágio e estacionamento: mudar o rótulo) |
| Ferramentas, rolos, trinchas | despesas mensais do perfil | não viram custo da obra; na lista de compras, "confira se já tem" |
| Despesas do negócio | valor cadastrado **ou** 4% | nunca os dois |
| Lixa | dentro da composição (massa, lixamento, raspagem, fundo) | |
| Lixamento | dentro de massa e de fundo de madeira | nunca junto com eles |
| Retoque | dentro da pintura | |
| Teto | composição de teto | sem fator de teto |
| Perda de material | coeficiente | nem reserva, nem perda extra |
| Medida incerta | faixa | nem reserva |
| Problema visto na parede | serviço próprio | nem fator, nem reserva |
| Acesso difícil e recortes | `fatorHoras` | |
| Remendo espalhado | `fatorHoras` | com acesso difícil vale **o maior** dos dois, nunca o produto |
| Material do cliente ou que já tem | só quantidade | não soma, não gera pendência de preço, não recebe reserva |

## 5. Catálogo novo (`dados-referencia.json`, `padroes.ts`)

Cada serviço novo tem `classe` (`oficial`, `fabricante`, `estimativa`, `hipotese`), fonte e URL.

| id | base | superfícies |
|---|---|---|
| `selador-teto`, `massa-corrida-teto`, `textura-teto` | 88484, 88496, 95306 | teto |
| `limpeza-parede` | 99806 | paredes, teto, area |
| `lixamento-parede` | P 0,054 h; lixa 0,04 un/m² | paredes, teto, area |
| `raspagem` | CDHU 407406 | paredes, teto, area |
| `tratamento-mofo` | A 0,10 h; água sanitária 0,33 L/m² (consumo da CDHU 410136, estimativa) | paredes, teto, area |
| `fundo-preparador` / `fundo-preparador-teto` | horas 88485 / 88484; insumo 38122 0,0655 L/m² | paredes, area / teto |
| `remocao-madeira`, `remocao-metal` | CDHU 403484, 403485 | area |
| `repintura-metal`, `repintura-fundo-metal` | 107887, 107871 | area |
| `protecao-piso` | CDHU 404318: A 0,08 h; lona 1,15 m²/m² | piso, area |
| `limpeza-final` | 99802 | piso, area |

- `pintura-teto` e os de parede não mudam. `massa-corrida`, `selador-interno` e `textura-interna` deixam de ser
  **oferecidos** para teto (as horas são de parede); os já salvos continuam valendo.
- `pintura-piso` passa a aceitar `piso`.
- Conjunto "madeira" perde `lixamento-madeira`: o fundo já inclui o lixamento (caderno SINAPI).
- Insumos novos (38122, lona, água sanitária) levam preço SINAPI por UF, se publicado; senão, sem
  preço: pendência, resolvida com preço, "o cliente compra" ou "já tenho".
- `fundo-madeira`: manter o coeficiente do SINAPI (divergência com fabricantes registrada na nota).

## 6. Guia (`src/guia/`, tudo puro)

```ts
// tipos.ts
type Imovel = 'casa' | 'apartamento' | 'comercio' | 'outro';
type Elemento = 'paredes-internas' | 'tetos' | 'paredes-externas' | 'fachada' | 'muro'
  | 'portas' | 'janelas' | 'grades' | 'portoes' | 'pisos' | 'outros';
type Condicao = 'nova' | 'conservada' | 'pequenas' | 'muitas' | 'descascando' | 'buracos'
  | 'manchas' | 'mofo' | 'umidade' | 'po' | 'textura' | 'nao-sei';
type Parte = 'pontos' | 25 | 50 | 75 | 100;            // pontos = 5% (hipótese)
type Cor = 'parecida' | 'escura-clara' | 'clara-escura' | 'viva';
interface Diagnostico { condicoes: { condicao: Condicao; parte: Parte }[]; brilho: boolean; liso: boolean; cor: Cor; corNova?: string }
type TipoComodo = 'quarto' | 'sala' | 'cozinha' | 'banheiro' | 'corredor' | 'garagem' | 'outro';
type Tamanho =
  | { modo: 'medidas'; comprimentoM: number | null; larguraM: number | null; alturaM: number | null }
  | { modo: 'direto'; paredesM2: number | null; tetoM2: number | null }
  | { modo: 'olho'; referencia: string; ajuste?: { comprimentoM: number; larguraM: number; alturaM: number } };
interface Vaos { quantidade: number; larguraM: number; alturaM: number }
interface Comodo { id: string; tipo: TipoComodo; nome: string; tamanho: Tamanho | null;
  portas: Vaos; janelas: Vaos; azulejoAteM: number | null; diagnostico?: Diagnostico }  // diagnostico só se diferente do geral
interface AreaExterna { id: string; elemento: 'paredes-externas' | 'fachada' | 'muro' | 'outros'; nome: string;
  larguraM: number | null; alturaM: number | null; areaM2: number | null; diagnostico: Diagnostico | null }
interface Peca { id: string; elemento: 'portas' | 'janelas' | 'grades' | 'portoes'; quantidade: number;
  larguraM: number; alturaM: number; material: 'madeira' | 'ferro';
  forma: 'com-batente' | 'sem-batente' | 'veneziana' | 'vazada' | 'chapa';   // multiplicador do vão
  estado: 'nova' | 'boa' | 'ruim' | 'ferrugem'; acabamento: 'esmalte' | 'verniz' }
interface RespostasGuia {
  imovel: Imovel | null; elementos: Elemento[];
  jeitoDeMedir: 'medidas' | 'direto' | 'olho' | null;
  comodos: Comodo[]; paredes: Diagnostico | null;       // geral, para os cômodos
  externas: AreaExterna[]; pecas: Peca[];
  pisoM2: number | null;                                // sem cômodos
  moveis: 'vazio' | 'poucos' | 'muitos' | null; horasMoveis: number | null;   // informada pelo pintor
  horasBuracos: number | null;                          // idem, só com 'buracos'
  protegerPiso: boolean | null;
  execucao: 'normal' | 'dificil' | 'muito-dificil' | null;                    // 1 / 1,3 / 1,6 (hipótese)
  andaime: { alturaM: number | null; meses: number } | null | 'nao';
  materiais: 'profissional' | 'cliente' | null;
  respondidas: string[]; descartados: string[];
}

// perguntas.ts
interface Opcao { valor: string; rotulo: string; ajuda?: string; icone: string }
interface Pergunta { id: string; grupo: 'voce' | 'obra' | 'tamanho' | 'estado' | 'execucao' | 'final';
  texto: string; ajuda?: string;
  tipo: 'uma' | 'varias' | 'contadores' | 'tamanho' | 'vaos' | 'partes' | 'dinheiro' | 'horas' | 'numero' | 'regiao' | 'peca' | 'area';
  opcoes: Opcao[]; opcional: boolean; alvo?: string /* id do cômodo, área ou peça */ }
function perguntas(r: RespostasGuia, c: { perfil: PerfilProfissional | null; temRegiao: boolean }): Pergunta[]; // só as relevantes, na ordem
function proxima(...mesmos): Pergunta | null;                      // primeira sem resposta
function responder(r: RespostasGuia, id: string, valor: unknown): RespostasGuia; // apaga o que deixou de valer
function respostaEmTexto(r: RespostasGuia, p: Pergunta): string;   // para a bolha da conversa

// medidas.ts, diagnostico.ts, montar.ts, consistencia.ts
const REFERENCIAS: { id; nome; tipo; comprimentoM; larguraM; paredesPct; tetoPct; classe; fonte }[];
function servicosDaParede(d: Diagnostico, onde: 'parede' | 'teto' | 'externa'): { catalogoId; parteArea; fatorHoras; demaos?; motivo }[];
function montar(o: Orcamento, r: RespostasGuia, perfil: PerfilProfissional): Orcamento;
interface Alerta { id: string; nivel: 'indispensavel' | 'sugestao'; texto: string;
  acao?: { rotulo: string; tipo: 'incluir-servico' | 'abrir-pergunta' | 'abrir-item'; alvo: string } }
function verificar(o: Orcamento, r: Resultado): Alerta[];          // menos os descartados; indispensável não se descarta
```

**Ordem das perguntas:** perfil (só na primeira vez: quanto quer ganhar por dia; transporte e
alimentação; ajudante) → imóvel → o que pintar → quais cômodos → jeito de medir → por cômodo:
tamanho, portas e janelas, azulejo (cozinha e banheiro) → estado das paredes (geral, com "um
cômodo está diferente") → parte afetada → cor → áreas externas → peças → piso → móveis → proteger
piso → execução → andaime (só externo ou pé-direito > 3 m) → quem compra o material → cidade (só
se o profissional compra). Nome do cliente só na proposta.

**`montar`** é repetível: aplicar duas vezes dá o mesmo orçamento (mesmos ids). Recria só o que
tem `guia`; mantém o que a pessoa incluiu e o que ela editou num item do guia (demãos, preço,
fornecedor, parte da área). Item do guia que a pessoa removeu não volta (fica em `descartados`).

**Regras de serviço:** tabela da seção 8 de `diagnostico-superficies.md`, com estas decisões:

- Parede e teto: a pintura cobre a área toda; correção cobre a parte afetada, `fatorHoras` 1,5
  (hipótese) quando a parte for menor que 100%.
- `conservada`: limpeza; `lixamento-parede` só se tiver brilho e não houver massa na área toda.
- `muitas`: massa na área toda. `liso` pedido: massa na área toda. Várias condições que pedem o
  mesmo serviço: uma vez só, com a maior parte.
- `buracos`: massa na parte afetada e `horasFixas` com o tempo que o pintor informar.
- `descascando`, `po`: raspagem + fundo preparador (descascando também massa).
- `nova`: selador na área toda. Selador e fundo preparador nunca juntos na mesma área: fundo.
- `umidade`: nenhum serviço automático; alerta indispensável, até a pessoa confirmar que o
  conserto será feito antes; a proposta diz que ele não está incluso.
- `nao-sei`: como conservada, orçamento preliminar.
- Demãos: 2; `escura-clara` e `viva` 3; `clara-escura` 2.
- Externa usa massa acrílica, selador e pintura externos. `fachada` acima de 2 pavimentos: alerta
  de que o app não calcula balancim.
- Azulejo até a altura `z`: parede = pé-direito − z; altura do vão = min(altura, max(0, 2,10 − z)).
- Peça: área = quantidade × largura × altura × multiplicador (com batente 3, sem batente 2,
  veneziana 5, vazada 1, chapa 2,5). Madeira nova ou ruim: `fundo-madeira` (+ `remocao-madeira`
  se ruim); boa: `lixamento-madeira`. Ferro novo: `lixamento-metal` + `fundo-metal` +
  `esmalte-metal`; ruim ou com ferrugem: `remocao-metal` + `repintura-fundo-metal` +
  `repintura-metal`; bom: `lixamento-metal` + `repintura-metal`. Verniz: 3 demãos em madeira nova.
- Fita crepe: `(perímetro + contorno dos vãos) × 1,10 ÷ 50` rolos, lançada como consumo de
  `protecao-piso`.
- `limpeza-final` entra sempre que houver piso conhecido.

**Alertas:** os doze exemplos da seção 11 do pedido, mais os desta página. "Distante sem
deslocamento" só com posição da base e da obra, acima de 30 km em linha reta (hipótese).

## 7. Telas

- `#/` conversa · `#/orcamentos` lista · `#/orcamento/novo` e `#/orcamento/:id` edição avançada
  (a tela de hoje) · `#/config` como hoje. Menu lateral no celular e no computador.
- Visual: o do protótipo da conversa (fora do repositório). Os números dele são fictícios e não
  entram no código.
- A conversa pergunta uma coisa por vez, com botões grandes. Cada resposta vira bolha com
  "Mudar". Preço e pendências sempre à vista. Voltar nunca perde o que já foi respondido.
- Resultado: prazo, equipe (com − e +), valor mínimo, faixa, valor final editável com avisos.
  Composição recolhida. Alertas antes de gerar a proposta.
- CSP não muda. Animações respeitam `prefers-reduced-motion`.

## 8. Proposta e lista de compras (`src/pdf.ts`, `src/compras.ts`)

- **Proposta ao cliente é o PDF padrão, para todo orçamento:** serviços por ambiente em linguagem
  simples, preparos e acabamentos, cor, materiais inclusos ou não, responsabilidade de cada
  parte, prazo estimado, pagamento, validade e valor. Dois valores, "Mão de obra" e "Materiais",
  cuja soma é o total: materiais = total × materiais do profissional ÷ CD, arredondado; o resto
  é mão de obra. Atende ao CDC (art. 40) sem mostrar custo, margem ou reserva. Sem material do
  profissional, só o total.
- **PDF detalhado** (o de hoje, com quantidades e preços) só se a pessoa ligar "Mostrar detalhes
  dos custos"; nunca com remuneração, reserva ou lucro separados.
- Em nenhum PDF aparece a origem do preço nem "Pesquisado por IA".
- Com incerteza ou `nao-sei`: "Orçamento preliminar, sujeito à confirmação das medidas no local."
- **Lista de compras:** "O cliente compra", "Eu compro", "Confira se já tem", com quantidade e
  embalagem; por texto no WhatsApp ou em PDF. Sem preços na lista do cliente.
