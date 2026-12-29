# Conversa livre com IA: contrato

Só aparece para quem cadastrou a própria chave. Complementa `orcamento-guiado.md` e vale R7, R8 e
R15. Sem chave, nada muda.

## 1. Ideia

A IA **entende e conversa; o app calcula**. Ela transforma o que a pessoa escreve nas mesmas
respostas do guia (`RespostasGuia`), e daí em diante tudo é o que já existe: `montar`, `calcular`,
alertas, resultado, proposta. Assim as duas formas de usar convivem no mesmo orçamento: dá para
escrever, tocar nos botões e voltar a escrever.

- A pessoa fala em qualquer ordem, tudo de uma vez ou aos poucos, e corrige escrevendo.
- Nada obriga a seguir perguntas: o que falta vira sugestão ("Falta o tamanho da sala"), que se
  responde por texto ou por botão. "Gera o PDF" vale a qualquer momento; se faltar algo
  indispensável, o app diz o quê.
- O que a IA assumiu sem a pessoa dizer aparece como **"Suposto: …"**, com um toque para corrigir.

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
  acao: 'nenhuma' | 'gerar-pdf' | 'pesquisar-precos' | 'lista-de-compras' | 'desfazer';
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

- Uma chamada por mensagem, com saída estruturada, sem busca na web, esforço baixo, teto de 8 mil
  tokens. Sem repetição automática. Modelos e tratamento de erro: os de hoje.
- Falhou ou foi parada: o texto volta para o campo, o orçamento não muda, e os botões do guia
  continuam funcionando. Sem internet, o campo avisa e o guia segue.
- **Pesquisa de preços:** só quando a pessoa pede ou toca em "Pesquisar preços em <cidade>", com
  aviso de que usa a internet e a chave. Reusa a busca atual, com as **premissas do orçamento**:
  itens e quantidades calculados pelo app, cidade, linha do produto. O resultado chega como cartão
  "Preços pesquisados", com "Com base em: …", loja, link e data. Item sem fonte, muito longe da
  referência ou editado pela pessoa chega desmarcado. Nada entra sem "Usar os marcados"; dá para
  desfazer.
- Mostrar quantas mensagens foram enviadas e os tokens usados, sem estimar preço em reais.

## 5. Privacidade

- Vai para o provedor: o que a pessoa escreveu, a obra e, na pesquisa, a cidade. Não vão: cliente,
  prestador, endereço, contato, perfil, diária guardada, valor final, base de saída.
- Aviso curto na primeira vez, junto do campo: "O que você escrever aqui vai para <provedor>, com a
  sua chave. Não escreva dados do cliente." Telefone, CPF e e-mail digitados são trocados por
  "[removido]" antes do envio, e a tela avisa.
- A conversa fica no rascunho do orçamento, só neste aparelho; apaga junto com ele. A cópia de
  segurança **não** leva a conversa. A chave segue a regra R8.

## 6. Tela

- Com chave: a tela inicial abre com o campo "Conte a obra do seu jeito" e exemplos que se tocam;
  "Prefiro responder por botões" leva ao guia, no mesmo orçamento. Trocar de modo não perde nada.
- Rolinho pintando enquanto espera, com "Parar". Cartões "Anotei" com desenho e lápis.
- O resultado aparece assim que houver serviço, recolhido, e se atualiza a cada mensagem.
- Campo com 16 px, cresce até 5 linhas; Enter envia no computador e quebra linha no celular. Nova
  resposta anunciada ao leitor de tela.
