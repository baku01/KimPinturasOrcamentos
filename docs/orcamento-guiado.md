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
  | { tipo: 'direto'; paredesM2: number | null; tetoM2: number | null; pisoM2?: number | null }; // já líquida: vãos não descontam; piso = pisoM2 ou tetoM2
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
  voce: Centavos | null;            // quanto quer ganhar por dia; null = pendência de preço, nunca 0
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

A conversa só abre com diária (ou renda) e jornada. `ajudantes` e o jeito de cobrar são de cada obra:
`RespostasGuia.modalidade` (`null` = ainda não respondida; ausente = guia de antes desta pergunta, que
não é reaberto se já estava completo). `diariaAjudante` guarda só o valor de costume.

Diária do perfil: `diaria ?? rendaMensal ÷ diasMes` (a digitada vence); nenhuma das duas, `null`.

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
área de trabalho = por ambiente com serviço: piso, se conhecido; senão paredes ou 'area'
nMax = max(2, teto(área de trabalho ÷ 20))
E(n) = 1 + rendimentoExtraPct/100 × (min(n, nMax) − 1)
dias = max(hP ÷ (jornada × E(nP)), (hP + hA) ÷ (jornada × E(nP + nA)))
       para cima, de meio em meio dia; diasInformados substitui
visitas = max(teto(dias), secagem)
secagem = maior soma entre as superfícies de cada ambiente (parede e teto secam juntos): massa 1; selador, fundo preparador e mofo 0,5 cada;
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
F  = equipe com despesasDia > 0 e dias > 0 ? despesasDia × dias : CD × despesasPct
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

Arredondamento ao centavo em cada passo, na ordem de hoje: despesas, reserva, lucro (sobre
CD + F + R) e preço final. `faixa.ate` aumenta as áreas de todos os serviços (material, horas e
dias); não mexe em `horasFixas`, extras nem `diasInformados`. A faixa vai de "sem reserva para
imprevistos" a "com reserva e com folga de medida": existe mesmo com medida exata, e a tela explica
assim.

`parcial` e `total` seguem sendo o único valor lido por tela, lista, PDF, WhatsApp e IA. Com
`valorFinal`, `despesas`, `reserva`, `lucro` e `imposto` continuam sendo os do recomendado; quem
mostra o efeito do valor é `preco.ts`. Orçamento antigo: reserva 0, logo `recomendado` = total
de hoje.

**Negociação** (`src/preco.ts`). Sem `equipe` não há diária: `remuneracaoDia` e `diferencaDiaria`
são `null` e não geram aviso. `dias` ou valor zero não dividem (margem 0). Campo vazio é
`valorFinal: null`, diferente de 0:

```ts
interface Efeito {
  liquido: Centavos;            // valor − imposto sobre o valor
  sobra: Centavos;              // liquido − CD − F; negativa = falta
  cobreCustos: boolean;         // paga tudo menos a sua diária
  remuneracaoDia: Centavos | null; // sobra >= 0: a desejada; senão (sua diária × dias + sobra) ÷ dias, no mínimo 0
  prejuizo: Centavos;           // o que sai do bolso, mesmo sem receber nada pelo trabalho
  reserva: Centavos; lucro: Centavos;   // a sobra enche primeiro a reserva, depois vira lucro
  margemPct: number;            // lucro ÷ valor
  diferencaDiaria: Centavos | null; // remuneracaoDia − desejada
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
| Remendo espalhado | `fatorHoras` = min(1,5; 1 ÷ parte) | com acesso difícil vale **o maior** dos dois, nunca o produto |
| Material do cliente | só quantidade | não soma, não gera pendência de preço, não recebe reserva |
| Material que o profissional já tem (`jatem`) | continua no preço, porque foi comprado; sai da lista de compras | sem preço, conta 0 e não gera pendência |

## 5. Catálogo novo (`dados-referencia.json`, `padroes.ts`)

Cada serviço novo tem `classe` (`oficial`, `fabricante`, `estimativa`, `hipotese`), fonte e URL.

| id | base | superfícies |
|---|---|---|
| `selador-teto`, `massa-corrida-teto`, `textura-teto` | 88484, 88496, 95306 | teto |
| `limpeza-parede` | 99806 (é de revestimento cerâmico: `estimativa` na parede pintada) | paredes, teto, area |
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
type Teto = 'bom' | 'igual' | 'mofo' | 'descascando' | 'umidade';   // 'igual' = mesmo diagnóstico das paredes
interface Diagnostico { condicoes: { condicao: Condicao; parte: Parte }[]; brilho: boolean; liso: boolean; cor: Cor; corNova?: string }
type TipoComodo = 'quarto' | 'sala' | 'cozinha' | 'banheiro' | 'corredor' | 'garagem' | 'outro';
type Tamanho =
  | { modo: 'medidas'; comprimentoM: number | null; larguraM: number | null; alturaM: number | null;
      alturaSuposta?: true }                            // a altura comum que ninguém mediu
  | { modo: 'direto'; paredesM2: number | null; tetoM2: number | null }
  | { modo: 'olho'; referencia: string; ajuste?: { comprimentoM: number; larguraM: number; alturaM: number;
      alturaSuposta?: true } };
interface Vaos { quantidade: number; larguraM: number; alturaM: number }
interface Comodo { id: string; tipo: TipoComodo; nome: string; tamanho: Tamanho | null;
  portas: Vaos; janelas: Vaos; azulejoAteM: number | null; diagnostico?: Diagnostico;  // diagnostico só se diferente do geral
  teto?: Teto; tetoParte?: Parte;                                                       // idem
  corNova?: string }   // só deste cômodo, sem separar o diagnóstico; '' = definir depois
interface AreaExterna { id: string; elemento: 'paredes-externas' | 'fachada' | 'muro' | 'outros'; nome: string;
  larguraM: number | null; alturaM: number | null; areaM2: number | null; diagnostico: Diagnostico | null }
interface Peca { id: string; elemento: 'portas' | 'janelas' | 'grades' | 'portoes'; quantidade: number;
  larguraM: number; alturaM: number; material: 'madeira' | 'ferro';
  forma: 'com-batente' | 'sem-batente' | 'veneziana' | 'vazada' | 'chapa';   // multiplicador do vão
  estado: 'nova' | 'boa' | 'ruim' | 'ferrugem'; acabamento: 'esmalte' | 'verniz' }
interface RespostasGuia {
  teto: Teto | null; tetoParte?: Parte;                 // parte: com mofo ou descascando
  imovel: Imovel | null;
  elementos: Elemento[];
  jeitoDeMedir: 'medidas' | 'direto' | 'olho' | null;   // o último usado, de lembrança
  comodos: Comodo[]; paredes: Diagnostico | null;       // geral, para os cômodos
  externas: AreaExterna[]; pecas: Peca[];
  pisoM2: number | null;                                // sem cômodos
  moveis: 'vazio' | 'poucos' | 'muitos' | null; horasMoveis: number | null;   // informada pelo pintor
  consertoAntes: boolean;                               // umidade: tudo será consertado antes
  consertos?: string[];                                 // ou só estas superfícies: 'cômodo:superfície'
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
  tipo: 'uma' | 'varias' | 'contadores' | 'tamanho' | 'vaos' | 'partes' | 'dinheiro' | 'horas' | 'numero' | 'regiao' | 'peca' | 'area' | 'cor';
  opcoes: Opcao[]; opcional: boolean; alvo?: string /* id do cômodo, área ou peça */ }
function perguntas(r: RespostasGuia, c: { perfil: PerfilProfissional | null; temRegiao: boolean }): Pergunta[]; // só as relevantes, na ordem
function proxima(...mesmos): Pergunta | null;                      // primeira sem resposta
function responder(r: RespostasGuia, id: string, valor: unknown): RespostasGuia; // apaga o que deixou de valer
function respostaEmTexto(r: RespostasGuia, p: Pergunta): string;   // para a bolha da conversa
function marcadasDoEstado(d: Diagnostico | null | undefined): string[];  // condições, 'brilho' e 'liso'

// medidas.ts, diagnostico.ts, montar.ts, consistencia.ts
const REFERENCIAS: { id; nome; tipo; comprimentoM; larguraM; paredesPct; tetoPct; classe; fonte }[];
function servicosDaParede(d: Diagnostico, onde: 'parede' | 'teto' | 'externa'): { catalogoId; parteArea; fatorHoras; demaos?; motivo }[];
function corDoComodo(r: RespostasGuia, c: Comodo): string | undefined;   // c.corNova ?? o do diagnóstico que vale
function pinturaDoComodo(o: Orcamento, ambienteId: string): { paredes: string | null; teto: string | null };
function montar(o: Orcamento, r: RespostasGuia, perfil: PerfilProfissional): Orcamento;
interface Alerta { id: string; nivel: 'indispensavel' | 'sugestao'; texto: string;
  acao?: { rotulo: string; tipo: 'incluir-servico' | 'abrir-pergunta' | 'abrir-item'; alvo: string } }
function verificar(o: Orcamento, r: Resultado): Alerta[];          // menos os descartados; indispensável não se descarta
```

**Ordem das perguntas.** A diária, a jornada e os gastos vêm de Configurações.
Quantos ajudantes vão (`perfil-ajudante`) e se a cobrança é por empreita ou por
diária (`modalidade`) se perguntam em toda obra, depois do acesso e antes de quem
compra o material. A primeira pergunta da obra é **O que vai pintar?** (`elementos`), com todas as superfícies. Em
seguida, **Qual o tipo de imóvel?** (`imovel`) só aparece se houver paredes
de dentro, tetos, paredes de fora ou fachada.

Para paredes internas e tetos, o guia pede os cômodos e, conforme a superfície,
tamanho, vãos, azulejos, estado, parte afetada e cor. O que vem depois depende
da seleção: medidas e estado de áreas externas e peças, piso, móveis e proteção,
acesso, andaime quando indicado, responsável pelos materiais e cidade quando
for preciso um preço regional. O nome do cliente só é pedido na proposta.

Um portão avulso, com perfil já salvo, passa pela seleção inicial, pela
descrição da peça (quantidade, medidas, material, tipo, estado e acabamento),
pelo acesso e pela compra de materiais. A cidade aparece se for necessária.
A regra de altura que já existe decide se cabe perguntar pelo andaime.

**Tamanho:** não há pergunta "como quer medir". `tamanho:<id>` existe sempre, com as referências
em `opcoes`; responder grava `jeitoDeMedir` = o `modo` usado. Cada cômodo pode ser medido de um
jeito: trocar não apaga os outros. Só o cômodo com tamanho `direto` dispensa portas, janelas e
azulejo (a área digitada já é a líquida). Na conversa, com um só lado medido, o cômodo fica
no modo `olho` com `ajuste`. O outro lado aparece em "Supus" e a folga vale até a segunda medida.

**Medida em falta.** Cada superfície pedida sem medida fica no orçamento. Em área externa, só a
largura não basta. `calcular` aponta a superfície e o ambiente na pendência e deixa `total` nulo.
Isso bloqueia a proposta simples e a detalhada, tanto na conversa quanto na edição avançada.
Também bloqueia o PDF e o envio da lista de compras.

**Cor por cômodo.** `Comodo.corNova` dá a cor sem separar o diagnóstico. Responder `cor-nova` do
cômodo (ou a geral, se só há um) apaga essa escolha. A resposta mais nova vale.
`pinturaDoComodo` indica o que se pinta e de que cor para a conta, a proposta e o desenho.
`null` indica superfície sem pintura e `''`, cor a definir. Se só o teto é pintado, recebe a cor
do cômodo. Se as paredes também são pintadas, elas recebem essa cor e o teto fica branco.

**Tipo de imóvel.** Paredes de fora, fachada, muro ou portão tornam
**Apartamento** indisponível. Se a pessoa acrescentar um desses a um
apartamento, o elemento entra. O guia pede o imóvel novamente quando a
seleção ainda requer essa pergunta. Só portão, grade, porta, janela, muro,
piso ou outra coisa dispensa a pergunta e usa uma descrição da obra sem
atribuir casa ou cômodo à peça.

**Outra coisa.** A pessoa informa um nome curto e escolhe alvenaria, ferro ou
madeira. A alvenaria usa o diagnóstico existente de área externa. Ferro e
madeira usam os preparos e acabamentos das peças, como remoção de ferrugem,
esmalte ou verniz, com a área em m² e as referências que já estão no catálogo.
O que falta de referência segue pendente e aparece no orçamento. O nome da
peça acompanha o resumo, a lista de compras e a proposta.

**Orçamentos anteriores.** O esquema aceita os dados sem os campos novos.
`outros` sem material vale como alvenaria. Reabrir rascunhos e salvos preserva
o total e as respostas gravadas, inclusive o imóvel quando foi informado.

**Respostas que mudam outras:** se sobra um cômodo só e ele era diferente (e já descrito), o
diagnóstico dele vira o geral; se a fachada entra ou sai, o andaime é perguntado de novo (o tipo
de andaime é outro).

**`montar`** é repetível: aplicar duas vezes dá o mesmo orçamento (mesmos ids). Recria só o que
tem `guia`; mantém o que a pessoa incluiu e o que ela editou num item do guia (demãos, preço,
fornecedor, parte da área). Medidas e vãos são comparados campo a campo. Mudar a largura preserva
o comprimento editado à mão. Se o cliente compra só as tintas, `montar` mantém a exceção por
insumo, inclusive para vernizes e esmaltes. Item removido não volta (fica em `descartados`).

**Regras de serviço:** tabela da seção 8 de `diagnostico-superficies.md`, com estas decisões:

- A pintura cobre a área toda; correção cobre a parte afetada, com `fatorHoras` =
  min(1,5; 1 ÷ parte) (hipótese), para corrigir uma parte nunca custar mais que corrigir tudo.
- Teto `bom`: só pintura, 2 demãos. `igual`: os preparos das paredes. `mofo`, `descascando` e
  `umidade`: como a mesma condição na parede, na parte informada do teto. A cor das paredes não
  muda as demãos do teto.
- `conservada`: só pintura. Com brilho, entra `lixamento-parede` só na parte da área que a massa
  não cobre: a massa já inclui o lixamento, e a mesma parede não é lixada duas vezes no preço.
- `manchas`: `limpeza-parede` na parte afetada, e sugestão de bloqueador de manchas se não sair.
  É a única condição que gera limpeza: `textura`, como `conservada`, não gera (encareceria sem
  haver sujeira).
- `muitas`: massa na área toda. `liso` pedido: massa na área toda. Várias condições que pedem o
  mesmo serviço: uma vez só, com a maior parte.
- `buracos`: massa na parte afetada e `horasFixas` "Fechar buracos" com o tempo que o pintor
  informar. Não há serviço de reparo com argamassa no catálogo (sem coeficiente).
- Móveis: `horasFixas` "Arrastar e cobrir os móveis" com o tempo informado.
- `execucao` vale para pintura, massa, selador, fundo, textura, lixamento e raspagem; não para
  limpeza, proteção, `horasFixas` nem andaime.
- `descascando`, `po`: raspagem + fundo preparador (descascando também massa).
- `nova`: selador na área toda. Selador e fundo preparador nunca juntos na mesma área: fundo.
- `umidade` gera alerta indispensável e impede serviços automáticos na superfície afetada.
  Trocar o que pintar mantém a umidade no diagnóstico que passa a valer. Só pelos botões a pessoa
  pode corrigir o estado ou confirmar que o conserto será feito antes da pintura.
  A proposta avisa que o conserto não está incluído. Com mais de uma superfície úmida, a pessoa
  marca quais serão consertadas; só essas recebem pintura. Umidade nova volta a perguntar.
- Altura: sem **Medi a altura**, vale o pé-direito comum de 2,6 m, com sugestão para conferir e
  orçamento preliminar. Mudar a altura conta como medida.
- Área externa separada (`separada`): não soma com a outra do mesmo tipo, porque o estado ou a cor
  é outra. Tem diagnóstico, serviços e nome próprios.
- Proteção de piso pedida num cômodo medido só pelas paredes: o guia pergunta a área do chão
  (`piso:<cômodo>`). Até responder, a proteção fica pendente; pular tira a proteção daquele cômodo.
- `nao-sei`: como conservada, orçamento preliminar.
- Demãos: 2; `escura-clara` e `viva` 3; `clara-escura` 2.
- Externa usa massa acrílica, selador e pintura externos. Altura acima de 6 m (hipótese):
  alerta de que o app não calcula balancim.
- Andaime: em `fachada`, fachadeiro (aluguel = área × meses; montagem = área); no resto, torre
  (aluguel = altura × meses; montagem = altura).
- Azulejo até a altura `z`: parede = pé-direito − z; altura do vão = min(altura, max(0, 2,10 − z)).
  Azulejo até o teto: nenhum serviço de parede naquele cômodo.
- Peça: área = quantidade × largura × altura × multiplicador (com batente 3, sem batente 2,
  veneziana 5, vazada 1, chapa 2,5). Madeira com esmalte, nova ou ruim: `fundo-madeira` (+
  `remocao-madeira` se ruim); boa: `lixamento-madeira`. Com verniz não há fundo, que esconderia a
  madeira: `lixamento-madeira` (+ `remocao-madeira` se ruim). Ferro novo: `lixamento-metal` + `fundo-metal` +
  `esmalte-metal`; ruim ou com ferrugem: `remocao-metal` + `repintura-fundo-metal` +
  `repintura-metal`; bom: `lixamento-metal` + `repintura-metal`. Verniz: 3 demãos em madeira nova.
- Fita crepe: `(perímetro + contorno dos vãos) × 1,10 ÷ 50` rolos, somada aos consumos da
  pintura de parede daquele cômodo, com ou sem proteção de piso.
- `limpeza-final` entra só no cômodo que tem algum serviço do guia e piso conhecido.

**Alertas:** os doze exemplos da seção 11 do pedido, mais os desta página. Móveis ou buracos sem
o tempo informado ("Não sei agora") geram sugestão: o tempo não pode valer zero calado. Quem
respondeu que não protege o piso não recebe aviso de proteção. "Prazo incompatível" =
`diasInformados` menor que o calculado, com o botão "Usar N dias" (sugestão: ele pode ser mais
rápido). "Mobiliado sem proteção" = há móveis, sem as horas de móveis e sem `protecao-piso`.
"Consumíveis" = pintura interna sem fita ou sem proteção de piso (não conta o que o guia não
consegue incluir: a fita em cômodo medido só pela área, sem perímetro, e a proteção onde a área do
piso não é conhecida, a não ser que a pessoa tenha pedido a proteção). "Distante sem
deslocamento" só com posição da base e da obra, acima de 30 km em linha reta (hipótese).

## 7. Telas

- `#/` conversa · `#/orcamentos` lista · `#/orcamento/novo` e `#/orcamento/:id` edição avançada
  (a tela de hoje) · `#/config` como hoje. Menu lateral no celular e no computador.
- Visual: o do protótipo da conversa (fora do repositório). Os números dele são fictícios e não
  entram no código.
- Com chave, o orçamento novo abre na conversa livre de `conversa-ia.md`.
  Por botões, o guia pergunta uma coisa por vez. Cada resposta vira bolha com
  "Mudar". Preço e pendências sempre à vista. Voltar nunca perde o que já foi respondido.
- Equipe: ao lado do − e +, mostrar dias e preço de sozinho e com ajudante, para a pessoa ver
  quando o ajudante não compensa. Imposto aceita de 0 a 50.
- Resultado: prazo, equipe (com − e +), valor mínimo, faixa, valor final editável com avisos.
  Composição recolhida. Alertas antes de gerar a proposta.
- CSP não muda. Animações respeitam `prefers-reduced-motion`.

## 8. Proposta e lista de compras (`src/pdf.ts`, `src/compras.ts`)

- **PDF padrão para o cliente.** Explica o valor com serviços por ambiente, preparos,
  acabamentos, cor, demãos e materiais incluídos ou comprados pelo cliente. Usa as cores do
  logo e sai sem assinatura, campo de aprovação ou seção de responsabilidades. O resumo no topo
  mostra total, prazo quando houver e validade, sem repetir prazo e validade no restante do PDF.
  Na proposta simples, o resumo separa **Mão de obra** e **Materiais** se o custo dos materiais
  for positivo e menor que o total.
- **PDF detalhado.** Inclui medidas dos ambientes, quantidades, preços e o quadro **Valor** no fim.
  Disponível ao ligar **Mostrar detalhes dos custos** se o valor de mão de obra, calculado como
  total menos materiais e extras, for positivo. Se o detalhamento ficar indisponível, o app explica
  e gera a proposta simples. Remuneração, reserva, despesas e lucro ficam fora.
- **Informações** só aparece se houver pagamento, início, término ou observações. O texto de
  pagamento e observações sai como digitado, inclusive “A combinar”. Chaves Pix, e-mails e links
  saem sem espaços inseridos.
- Em nenhum PDF aparece a origem do preço nem "Pesquisado por IA".
- Com incerteza ou `nao-sei`: "Orçamento preliminar, sujeito à confirmação das medidas no local."
- Se houver nome do profissional, ele fica em destaque e **Orçamento de pintura** vira subtítulo.
  O cabeçalho indica o tipo de imóvel quando ele se aplica: casa, apartamento ou comércio. As exclusões
  por umidade valem em qualquer superfície pintada, teto inclusive.
- **Lista de compras:** "O cliente compra", "Eu compro", "Confira se já tem", com quantidade e
  embalagem por cor nas tintas de parede e teto. Vai por texto no WhatsApp ou em PDF, sem preços.
