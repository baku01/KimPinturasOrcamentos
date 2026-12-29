# Conversa livre com IA: contrato

Só aparece para quem cadastrou a própria chave. Complementa `orcamento-guiado.md` e vale R7, R8 e
R15. Sem chave, nada muda.

## 1. Ideia

A IA **entende e conversa; o app calcula**. Ela transforma o que a pessoa escreve nas mesmas
respostas do guia (`RespostasGuia`), e daí em diante tudo é o que já existe: `montar`, `calcular`,
alertas, resultado, proposta. Assim as duas formas de usar convivem no mesmo orçamento: dá para
escrever, tocar nos botões e voltar a escrever.

- A pessoa fala em qualquer ordem, tudo de uma vez ou aos poucos, e corrige escrevendo.
- Nada obriga a seguir perguntas: o que falta aparece numa linha ("Ainda falta: tamanho da sala").
  "Gera o PDF" vale a qualquer momento; se faltar algo indispensável, o app diz o quê.
- O que a IA assumiu sem a pessoa dizer aparece em "Supus: …", e corrige-se escrevendo.
- Com o material calculado, a IA **cota em lojas da região** (seção 4).

## 2. O que a IA nunca faz

1. Não dá total, área, litros, horas, dias nem preço. Se perguntarem, o app responde com o que
   calculou. Frase da IA com valor em reais que a pessoa não escreveu é descartada.
2. Não inventa medida: sem medida, usa os tamanhos de referência "no olho" e marca como suposto.
3. Não muda nada que a pessoa editou à mão sem ela pedir.
4. Não libera pintura sobre umidade: só a pessoa confirma o conserto.
5. Fora do assunto, responde em uma frase e volta para a obra.

## 3. Uma mensagem

```ts
// src/ia/conversa.ts
interface PedidoConversa {
  historico: { de: 'pessoa' | 'ia'; texto: string }[];   // últimas 12 mensagens
  obra: ObraParaIA;       // respostas do guia, sem perfil, cliente, valores, cidade da base nem ids internos
  faltam: string[];       // textos das perguntas sem resposta
  opcoes: { referencias: { id: string; nome: string }[]; cores: string[] };
}
interface RespostaConversa {
  texto: string;                        // até 400 caracteres, linguagem de pintor
  mudancas: Mudanca[];                  // só o que mudou nesta mensagem
  suposicoes: string[];                 // "altura de 2,60 m"
  acao: 'nenhuma' | 'gerar-pdf' | 'cotar' | 'lista-de-compras' | 'desfazer';
}
function conversar(c: { provedor; modelo; chave; pedido: PedidoConversa; sinal: AbortSignal }): Promise<RespostaConversa & Uso>;
function aplicarMudancas(o: Orcamento, m: Mudanca[], perfil): { orcamento: Orcamento; feitas: string[]; recusadas: string[] };
```

`Mudanca` é uma união pequena e validada por zod, item a item (item inválido cai sozinho e é
contado em `recusadas`): imóvel; elementos; cômodo (incluir, mudar, tirar; por nome, nunca por id);
estado das paredes, do teto ou de um cômodo; cor; área externa; peça; móveis; piso; execução;
andaime; quem compra; cidade e UF; equipe (diária, ajudantes, gastos do dia); valor final; demãos
de uma superfície. `aplicarMudancas` é pura, usa `responder` e `montar`, e uma mensagem vira **um**
passo que "Desfazer" reverte inteiro. `feitas` são frases do app ("Sala: 5 × 4 m"), que aparecem no
cartão "Anotei". A pessoa vê sempre o que o app gravou, não o que a IA disse que fez.

## 4. Pedido ao provedor

- Uma chamada por mensagem, com saída estruturada, sem busca na web, esforço baixo, teto de 25 mil
  tokens (é teto, não gasto). Modelos e tratamento de erro: os de hoje. Sem repetição automática,
  com uma exceção: se o provedor recusar o formato (HTTP 400), o app tenta uma vez sem a saída
  estruturada, com o formato descrito em texto. Modelos até a versão 5.5 da Anthropic têm teto de
  16 campos que aceitam nulo, e o nosso formato passa disso. A resposta é conferida do mesmo jeito.
- Falhou ou foi parada: o texto volta para o campo, o orçamento não muda, e os botões do guia
  continuam funcionando. Sem internet, o campo avisa e o guia segue.

### Cotação dos materiais em lojas da região

Pedido do usuário em 28/12/2026: a IA faz o mesmo orçamento e, além disso, cota os materiais em
lojas da região. É a ação principal depois que há material calculado.

1. A pessoa toca em **"Cotar materiais em <cidade>"** ou escreve "cota aí". O pedido já é a
   confirmação: não há outra tela perguntando. Sem cidade, o app pede a cidade.
2. O app acha as lojas de tinta e de material pelo mapa (`buscarLojas`, 10 km; menos de 3 lojas,
   20 km). Falha do mapa não impede a cotação: segue só com a cidade.
3. A IA pesquisa na internet o preço de cada material calculado, primeiro nessas lojas e depois em
   outras que atendam a cidade. Só vale preço lido numa página, com o link. Nunca estimado.
4. O cartão **"Cotação"** mostra, por material, as opções da mais barata para a mais cara: preço,
   embalagem, loja, distância (se for do mapa) e link. Vem marcada a mais barata que tenha página,
   não esteja longe demais da referência e não troque preço digitado pela pessoa. Loja fora do mapa
   aparece como "Confirme se atende <cidade>".
5. Loja do mapa sem preço na internet é o caso comum em cidade pequena. O cartão lista até 5, da
   mais perto, com telefone e site, em "Sem preço na internet: ligue e pergunte". O app não inventa
   preço para elas.
6. **"Usar estes preços"** grava os marcados e refaz o total; "Desfazer" volta. Sem esse toque nada
   muda. O PDF do cliente não cita a pesquisa.

## 5. Privacidade

- Vai para o provedor: o que a pessoa escreveu, a obra e, na cotação, a cidade, os materiais e os nomes e sites das lojas. Não vão: cliente,
  prestador, endereço, contato, perfil, diária guardada, valor final, base de saída.
- Aviso curto na primeira vez, junto do campo: "O que você escrever aqui vai para <provedor>, com a
  sua chave. Não escreva dados do cliente." Telefone, CPF e e-mail digitados são trocados por
  "[removido]" antes do envio, e a tela avisa.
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
