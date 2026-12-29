# Conversa livre com IA: contrato

Só aparece para quem cadastrou a própria chave. Complementa `orcamento-guiado.md` e vale R7, R8 e
R15. Sem chave, nada muda.

## 1. Ideia

A IA **entende e conversa; o app calcula**. Ela transforma o que a pessoa escreve nas mesmas
respostas do guia (`RespostasGuia`), e daí em diante tudo é o que já existe: `montar`, `calcular`,
alertas, resultado, proposta. Assim as duas formas de usar convivem no mesmo orçamento: dá para
escrever, tocar nos botões e voltar a escrever.

- **A IA conduz.** Ela faz uma pergunta por vez, a pessoa responde, e no fim a própria IA pesquisa os
  preços (seção 1.1).
- A pessoa pode responder do jeito dela, contar tudo de uma vez, fora de ordem, ou corrigir
  escrevendo. A IA anota e pergunta só o que ainda falta. "Gera o PDF" vale a qualquer momento; se
  faltar algo indispensável, o app diz o quê.
- O que a IA assumiu sem a pessoa dizer aparece em "Supus: …", e corrige-se escrevendo.
- Com o material calculado, a IA **cota em lojas da região** (seção 4).

## 1.1 A entrevista

**Quem decide o que falta é o app; quem fala é a IA.** O app monta a fila de perguntas a partir do guia
e a IA escolhe as palavras. Assim ela nunca esquece uma pergunta nem repete a que já foi respondida.

1. **Começo.** A tela já abre com a primeira pergunta, escrita pelo app, sem gastar a chave.
2. **Fila** (`src/guia/entrevista.ts`, pura): as perguntas do guia sem resposta, sem as opcionais e
   sem as puladas. Primeiro a obra (imóvel, o que pintar, cômodos, tamanhos, estado, cor), depois
   móveis e acesso, depois quantos ajudantes vão (num formulário do app, sem gastar a chave) e a
   diária deles, por fim empreita ou diária, quem compra o material e a cidade. Ajudantes e
   cobrança são de cada obra e não vêm do perfil. O conserto da umidade fica fora da fila: só se confirma pelo botão.
   Uma pergunta só sai quando foi mesmo respondida: citar cômodos não responde "O que vai pintar?",
   só o pé-direito não responde o tamanho, e ajudante sem diária continua em aberto. Transporte e
   alimentação são perguntados um de cada vez, para um número só ter um destino.
3. **Cada resposta da IA** traz uma frase curta sobre o que entendeu e **uma** pergunta sobre o começo
   da fila. O mesmo assunto em vários cômodos vira uma pergunta só ("Quantas portas e janelas tem
   cada um?"). Se a IA não perguntar e a fila não estiver vazia, o app faz a pergunta do guia.
   A fala guarda de qual pergunta da fila tratava. Se ela for respondida por outro caminho (botões),
   o app troca pela próxima. Valor recusado repete a mesma pergunta, com o texto do app,
   e nunca passa adiante.
4. **Respostas prontas:** até 4 botões curtos sugeridos pela IA, mais **"Não sei"**. Tocar envia. Nunca
   trazem dinheiro. Só os da última pergunta ficam ativos. Quando é o app que pergunta, só há botão
   se tocar nele responde a pergunta inteira.
5. **"Não sei", "tanto faz", "pula":** a pergunta sai da fila e não volta. O app usa o valor comum e
   mostra em "Supus" tudo o que assumiu e que mexe no preço. Sem medida nenhuma vale o tamanho médio, no olho. Quem compra o material, sem
   resposta, é o profissional. Diária e cidade puladas ficam pendentes, e o app diz o que falta.
6. **"Fechar com o que já tem"** pula o resto da fila de uma vez.
7. **Fim.** Quando a fila esvazia, a IA pesquisa sozinha, sem toque: "Já tenho tudo. Vou pesquisar
   os preços em <cidade>." **Parar** continua à mão. Isso acontece uma vez por orçamento; depois,
   só a pedido ou pelo botão. Não pesquisa se a mensagem teve recusa, se falta a cidade ou se não há
   material a comprar pelo profissional. Neste caso, segue direto para o PDF. Só diz "Já tenho tudo"
   se nada além dos preços impede o PDF; senão diz o que falta, e com medida em aberto não pesquisa.
   Mensagem que não muda a obra nem esvazia a fila ("quanto deu?") não dispara a pesquisa.
   Se a fila fechou sem pesquisar (pelos botões ou com recusa), a conversa convida: "Toque em Cotar
   materiais para eu pesquisar os preços."
8. **Depois da pesquisa** a pessoa confere e toca em "Usar estes preços". É a única confirmação: preço
   lido na internet pode estar errado. Em seguida o app oferece o PDF.

Orçamento feito na edição avançada, com serviços e sem guia, não tem entrevista nem pesquisa
automática: a conversa ajusta o que existe e "Cotar" segue por toque. Marcar a pesquisa nunca cria
um guia num orçamento que já tem serviços. A pesquisa pedida por toque ou por escrito também conta como a do orçamento.

## 2. O que a IA nunca faz

1. Não dá total, área, litros, horas, dias nem preço. Se perguntarem, o app responde com o que
   calculou. O app descarta frases e suposições da IA com valores em reais, m², litros,
   horas ou dias que não reconhece nas falas da pessoa. Para mudar diárias, transporte, alimentação
   ou valor final, o número precisa estar na última fala da pessoa, fora de uma medida como
   "5 m" ou "5 por 4". Se a fala for só "sim", "isso", "pode", "ok" ou "confirmo", o número
   só vale para o campo identificado na pergunta imediatamente anterior do app. Sem um campo
   claro, o app pede o valor de novo. Só apaga o valor final a pedido expresso na última mensagem.
2. A IA deve deixar medidas desconhecidas em branco. Se devolver uma medida que o app não
   reconhece nas falas, ela pode entrar na conta, mas aparece em "Supus". Sem medidas, o cômodo
   novo usa uma referência "no olho". Com só um lado medido, o outro continua estimado, com folga.
3. Não muda nada que a pessoa editou à mão sem ela pedir. As medidas são comparadas campo a campo.
4. A conversa não tira umidade nem confirma o conserto. Tirar mofo não tira umidade. Só a pessoa
   pode confirmar o conserto ou corrigir o estado pelos botões.
5. Fora do assunto, responde em uma frase e volta para a obra.

## 3. Uma mensagem

```ts
// src/ia/conversa.ts
interface PedidoConversa {
  historico: { de: 'pessoa' | 'ia'; texto: string }[];   // últimas 12 mensagens
  obra: ObraParaIA;       // respostas do guia, sem perfil, cliente, valores, cidade da base nem ids internos
  faltam: { n: number; pergunta: string }[]; // a fila da entrevista, na ordem
  ultima: { id: string; texto: string } | null; // a pergunta que a pessoa responde; o id não sai do app
  opcoes: { referencias: { id: string; nome: string }[]; cores: string[] }; // vai no texto fixo
}
interface RespostaConversa {
  texto: string;                        // até 400 caracteres, linguagem de pintor
  mudancas: Mudanca[];                  // só o que mudou nesta mensagem
  suposicoes: string[];                 // "altura de 2,60 m"
  pergunta: string;                     // a próxima pergunta; '' = nenhuma
  sobre: number;                        // o `n` de "faltam" de que ela trata; 0 = nenhuma
  respostas: string[];                  // até 4 respostas prontas, até 40 caracteres cada
  puladas: number[];                    // `n` das perguntas que a pessoa não sabe ou não quer responder
  acao: 'nenhuma' | 'gerar-pdf' | 'cotar' | 'lista-de-compras' | 'desfazer';
  ignoradas: number;                    // o app conta as mudanças descartadas
  valorRecusado: boolean;               // um valor em reais não entrou: o app repete a pergunta dele
}
function conversar(c: { cliente; provedor; modelo; chave; pedido: PedidoConversa; sinal: AbortSignal }): Promise<RespostaConversa & Uso & { removidos: number }>;
function aplicarMudancas(o: Orcamento, m: Mudanca[], perfil): { orcamento: Orcamento; feitas: string[]; recusadas: string[]; supostas: string[] };
```

`Mudanca` é uma união pequena e validada por zod, item a item (item inválido cai sozinho e é
contado em `ignoradas`): imóvel; elementos; cômodo (incluir, mudar, tirar; por nome, nunca por id);
estado das paredes, do teto ou de um cômodo; cor; área externa; peça; móveis; piso; execução;
andaime; quem compra; cidade e UF; equipe (diária, ajudantes, gastos do dia); modalidade (empreita ou diária); valor final; demãos
de uma superfície. `aplicarMudancas` é pura, usa `responder` e `montar`, e uma mensagem vira **um**
passo que "Desfazer" reverte inteiro. `feitas` são frases do app ("Sala: 5 × 4 m"), que aparecem no
cartão "Anotei". A pessoa vê sempre o que o app gravou, não o que a IA disse que fez.

- `peca` e `area-externa` recebem `acao` com `incluir`, `mudar` ou `tirar`. Em peças, incluir cria
  outro lote com a quantidade pedida, sem herdar material nem acabamento. Para mudar ou tirar,
  o material distingue os lotes. Se ainda houver dúvida, o app pergunta qual.
- Em áreas externas, incluir soma as áreas do mesmo tipo assim que as medidas estiverem completas.
  Dois muros de 24 m² e 10 m² aparecem em "Anotei" como 34 m². Mudar corrige a medida e tirar
  remove toda a área daquele tipo. Com estado ou cor próprios, a segunda área entra separada, com
  nome próprio ("Muro 2"): não soma, tem o próprio preparo e pode ser mudada ou tirada pelo nome.
- `estado` recebe `horasBuracos`: o tempo de fechar os buracos entra sem repetir o estado, e só
  onde há buraco. `comodo` recebe `pisoM2`, a área do chão a proteger quando só se sabe a das paredes.
- Altura que ninguém disse volta como `null`: o app usa 2,6 m, avisa e deixa o orçamento preliminar.
- `material` recebe `quem` e `itens`. Com `tudo`, a escolha vale para todo o material. Com `tinta`,
  o cliente pode assumir só tintas, vernizes e esmaltes. Fundo, massa, lixa e fita ficam de fora.
- `elementos` recebe `comodo` e `nome` além de `incluir` e `tirar`. Com `comodo` e `nome` nulos,
  a escolha vale para todos. O guia usa a mesma escolha de paredes e tetos em todos os cômodos.
  Se o pedido exigir escolhas diferentes, o app recusa a mensagem inteira e indica a edição avançada,
  com um botão que a abre ali mesmo.
- O app identifica os cômodos antes de renumerá-los, inclusive para as demãos. Um problema
  informado para um cômodo se soma ao diagnóstico que vale ali e continua local ao entrar outro.

## 4. Pedido ao provedor

- Uma chamada por mensagem, com saída estruturada, sem busca na web e teto de 32 mil tokens.
  A OpenAI usa GPT-5.4 mini com esforço baixo nessa etapa e GPT-6.2 Sol com esforço médio
  na cotação. A Anthropic usa Sonnet 5.6 com esforço alto. A cotação tem teto de 64 mil
  tokens. Se o provedor recusar o formato (HTTP 400), o app tenta uma vez sem o esquema,
  com o formato descrito em texto e o mesmo esforço. A resposta passa pelas mesmas verificações.
- O texto fixo leva também as `opcoes`, iguais em toda mensagem. Assim entram no cache do provedor:
  `cache_control` na Anthropic; na OpenAI, a primeira mensagem (`developer`) da entrada.
- Todo pedido passa por `src/ia/vigia.ts`: acaba ao ser parado, com 5 min sem dados, 15 s sem
  internet ou 20 min no total. Acabar é fechar a conexão, e relógios e ouvintes são soltos.
- A mensagem enviada fica guardada na aba até ser aplicada. Sair da tela ou recarregar com o
  pedido no meio a devolve ao campo.
- Falhou ou foi parada: o texto volta para o campo, o orçamento não muda, e os botões do guia
  continuam funcionando. Sem internet, o campo avisa e o guia segue.

### Cotação em andamento

A cotação é uma tarefa da página, não da tela (`src/telas/conversa/pesquisas.ts`): continua ao
trocar de tela ou de aba. Há uma por orçamento, e excluir ou descartar o orçamento a encerra. O
resultado fica no `sessionStorage`, sem a chave, até ser usado ou descartado. Recarregar no meio
avisa que ela se perdeu e não repete o pedido, que seria cobrado de novo. Mudou o formato de
`Cotacao`? Aumente `FORMATO`, para o que outra versão guardou ser descartado.

### Cotação dos materiais em lojas da região

Pedido do usuário em 28/12/2026: a IA faz o mesmo orçamento e, além disso, cota os materiais em
lojas da região. Começa sozinha no fim da entrevista e também atende ao botão e ao pedido escrito.

1. A pessoa toca em **"Cotar materiais em <cidade>"** ou escreve "cota aí". O pedido já é a
   confirmação: não há outra tela perguntando. Sem cidade, o app pede a cidade.
2. O app acha as lojas de tinta e de material pelo mapa (`buscarLojas`, 10 km; menos de 3 lojas,
   20 km). Falha do mapa não impede a cotação: segue só com a cidade.
3. A IA pesquisa os materiais com consumo positivo que não ficam por conta do cliente. Procura
   primeiro nessas lojas e depois em outras que atendam a cidade. Pede-se um preço por tamanho
   que sirva para todas as cores, e a IA diz quais cores a página confirma. A oferta que não confirma
   todas aparece desmarcada, com o motivo. Só vale preço lido na página, sem estimativa. O link precisa
   constar da busca. A finalidade precisa bater com a do material. Tinta de parede, tinta de piso,
   esmalte, verniz, selador e fundo não se substituem. A pessoa confere o preço na página.
4. O app compara preços por litro, quilo ou unidade. Marca a oferta mais barata de cada tamanho.
   Quando há referência, só marca preços entre a metade e o dobro dela. Se já há preço digitado
   ou de loja, nada vem marcado para aquele material. Sem tamanho no título, a oferta aparece
   desmarcada. Também fica desmarcada se o app reconhece a finalidade do material pedido,
   mas não a identifica no título da oferta. Se já há preço da IA para o
   mesmo material e tamanho, só marca um preço menor.
   O cartão **"Cotação"** mostra as marcadas primeiro, com embalagem, loja, distância e link.
   Só usa o nome e a distância do mapa se o nome da oferta e o site da página corresponderem à
   loja do id informado. Caso contrário, mantém o nome da oferta e pede para confirmar se a loja
   atende a cidade.
5. Loja do mapa sem preço na internet é o caso comum em cidade pequena. O cartão lista até 5, da
   mais perto, com telefone e site, em "Sem preço na internet: ligue e pergunte". O app não inventa
   preço para elas.
6. **"Usar estes preços"** grava os marcados e refaz o total; "Desfazer" volta. Sem esse toque nada
   muda. O PDF do cliente não cita a pesquisa.
7. Trocar a cidade ou a UF retira os preços de origem `ia`. Se havia algum, "Anotei" avisa
   "Os preços cotados saíram: cote de novo."

## 5. Privacidade

- A conversa envia ao provedor escolhido até 12 mensagens, a obra, as perguntas em aberto e
  as opções de tamanho e cor. Os cadastros, a base de saída e os valores guardados não fazem
  parte do pedido. Valores escritos nas mensagens podem seguir no histórico.
- A cotação envia cidade, UF, materiais, consumos, unidades, cores, tamanhos comuns e nomes e
  sites de até 15 lojas, sem o histórico.
- Aviso curto na primeira vez, junto do campo: "O que você escrever aqui vai para <provedor>, com a
  sua chave. Não escreva dados do cliente." O app troca dados pessoais que reconhece por
  "[removido]" antes do envio e avisa. Após um indicador de contato ou documento (zap, whats,
  telefone, celular, fone, contato, CPF, CNPJ ou RG), os dígitos saem mesmo com pontuação ou
  agrupamento incomum. A remoção para antes de vírgula, ponto e vírgula ou quebra de linha
  seguida de outra medida ou quantia com unidade ou moeda própria. Mesmo sem indicador,
  telefones com DDD, CPF e CNPJ têm prioridade sobre as medidas. Para preservar os demais
  números da obra, a unidade, a moeda ou a indicação de diária precisa estar na mesma linha.
  O filtro pode falhar.
- A conversa fica com o orçamento (rascunho e salvo), só neste aparelho; apaga junto com ele. A cópia de
  segurança **não** leva a conversa. A chave segue a regra R8.

## 6. Tela

Simples: um campo, a conversa e, quando há conta, duas ações. O que não ajuda a chegar ao preço sai.

- **Início:** título, campo "Conte a obra do seu jeito", 3 exemplos e o link "Responder por botões".
- **Resposta da IA:** o texto, o cartão "Anotei" (frases do app e o desenho da parede com a cor) e,
  se houver, uma linha "Supus: …. Se não for assim, é só escrever." "Desfazer" só na última. Sem
  lápis por item: corrige-se escrevendo, ou em "Responder por botões".
- **O que falta:** uma linha de texto ("Ainda falta: tamanho da sala, sua diária"), sem botões.
- **Com conta feita:** o total e dois botões, "Cotar materiais em <cidade>" e "Gerar PDF".
  "Ver detalhes" abre o mesmo resultado do guia, recolhido.
- Um modo por vez: nos botões não há campo de texto, só "Voltar à conversa". É o mesmo orçamento.
- Rolinho pintando enquanto espera, com "Parar". Na cotação, o texto diz a etapa: "Procurando lojas
  perto…", "Pesquisando preços…".
- Sem contador de mensagens e tokens na conversa. Uma nota em Configurações diz que cada mensagem e
  cada cotação são cobradas na conta da pessoa no provedor.
- Campo com 16 px, cresce até 5 linhas; Enter envia no computador e quebra linha no celular. Nova
  resposta anunciada ao leitor de tela.
