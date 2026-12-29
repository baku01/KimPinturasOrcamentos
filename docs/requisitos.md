# Requisitos e critérios de aceite

Aplicação web de orçamentos de pintura por região. Site estático em React,
publicado no GitHub Pages, sem backend próprio.

## Prioridade

Simplicidade. O essencial é formar um orçamento com custos consistentes. Na dúvida
entre completo e simples, escolher o simples.

## Requisitos

| ID | Requisito | Critério de aceite |
|---|---|---|
| R1 | Site estático no GitHub Pages | Build gera só arquivos estáticos; funciona sob o subcaminho `/<repositório>/`; recarregar qualquer tela não dá 404 |
| R2 | Nenhum dado salvo no site | Orçamentos, clientes e configurações ficam só no navegador do usuário; sem analytics, telemetria ou backend; os destinos de rede são uma lista explícita e verificada por teste |
| R3 | Custos simples e consistentes | Total = materiais + mão de obra + extras (andaime, deslocamento), mais três percentuais editáveis: despesas, imposto e lucro; materiais calculados por área, demãos, rendimento, perda e embalagens inteiras; valores padrão com fonte; a mesma entrada gera sempre o mesmo total na tela, no PDF e no orçamento salvo; preço ausente aparece como pendente, nunca como zero; fórmulas cobertas por testes com valores conferidos à mão |
| R4 | Orçamento por região | Localização por GPS (com permissão) ou por CEP/cidade digitados; negar o GPS não bloqueia o uso |
| R5 | Lojas da região | Lista lojas de tinta e material de construção próximas, com distância e site quando a fonte informar; ausência de site é mostrada como tal, nunca inventada |
| R6 | Preços com procedência | Na tela, todo preço exibe origem (loja/URL, tabela de referência, IA ou digitado) e data; no PDF, não; nenhum preço de exemplo é apresentado como real; o usuário pode editar qualquer preço |
| R7 | IA opcional, Anthropic e OpenAI | O usuário escolhe o provedor e informa a própria chave; a IA monta o orçamento a partir da região, das lojas e dos preços achados; a resposta é validada por esquema e os totais são recalculados pela aplicação; sem chave, o app continua útil |
| R8 | Segurança da chave | A chave só é enviada ao provedor escolhido; não vai para PDF, exportação, URL ou logs; por padrão dura só a sessão, guardar no aparelho é opção explícita; há botão de apagar e aviso de risco |
| R9 | Salvar ou excluir | Depois de gerado, o orçamento pode ser salvo ou descartado; os salvos podem ser reabertos, editados e excluídos com confirmação |
| R10 | PDF com detalhamento | PDF gerado no navegador com cliente, ambientes, serviços e resumo com total, prazo quando houver e validade. Medidas, quantidades e preços só no detalhado. Pagamento, início, término e observações aparecem quando preenchidos. O total é o mesmo da tela e os acentos saem corretos. |
| R11 | Uso fluido e simples, primeiro no celular | Desenhado para celular e adaptado a tablet e computador; sem rolagem horizontal de 320 px a 1440 px; alvos de toque de pelo menos 44 px; campos não provocam zoom no iOS; respeita as áreas seguras da tela; fluxo em poucas etapas; carregamento e erros visíveis; navegável por teclado e leitor de tela; contraste AA nos dois temas; respeita a preferência por movimento reduzido; textos em português do Brasil |
| R12 | PWA | Instalável no Android e no iOS, com ícones e tela cheia. Após o primeiro acesso, abre e permite criar, editar, salvar e gerar PDF offline. Lojas, CEP e IA avisam quando falta conexão. A atualização é automática. Se houve interação com a tela, espera a troca de tela ou a reabertura do app. Veja a [arquitetura, seção 5](arquitetura.md#5-telas-e-fluxo). O cache do site não guarda respostas de API nem chaves. |
| R13 | Custo de deslocamento diário | Nas configurações, o usuário informa de onde sai (GPS, CEP ou cidade), consumo do veículo, preço do combustível e outros gastos por dia; no orçamento, o app estima os km de ida e volta até a obra, sugere os dias e lança dias × custo diário; todos os valores são editáveis; estimativa aparece como estimativa; nenhum valor padrão inventado; a base não aparece no PDF, na exportação nem no pedido à IA |
| R14 | Enviar pelo WhatsApp | Depois de gerar o PDF, há um botão "Enviar pelo WhatsApp"; onde o aparelho permite compartilhar arquivo, o PDF vai anexado e a pessoa escolhe o WhatsApp e o contato; onde não permite, o PDF é baixado e o WhatsApp abre na conversa do cliente, com mensagem pronta e instrução para anexar; nada é enviado sem ação da pessoa |
| R15 | Conversa como tela principal | O app abre em um assistente de pintura em forma de conversa, que monta o orçamento perguntando uma coisa por vez; sem chave de IA, funciona por perguntas e botões, sem custo e sem internet no que não depende de rede; com chave, também entende texto livre; o que foi entendido aparece em cartões que podem ser corrigidos; total e pendências ficam sempre à vista; os valores são sempre calculados pelo app, nunca pelo modelo; orçamentos já salvos continuam abrindo |
| R16 | Orçamento guiado | Uma pessoa sem conhecimento de custos chega à proposta só respondendo perguntas sobre a obra; aparecem só as perguntas relevantes; dá para voltar e mudar qualquer resposta e o orçamento se refaz sem duplicar nem perder edição; três jeitos de medir, com estimativa marcada como preliminar |
| R17 | Serviços e alertas automáticos | As respostas geram serviços, materiais, demãos e horas por regra com fonte, cada um com o motivo; correção localizada cobra só a parte afetada; umidade ativa é sinalizada; antes da proposta o app aponta o que parece esquecido, separando indispensável de sugestão |
| R18 | Preço pela diária | O profissional informa quanto quer ganhar por dia, gastos do dia e ajudante, uma vez; o app calcula horas, dias, equipe, custo, reserva, mínimo e faixa recomendada; o valor final é livre e o app mostra o que ele significa por dia, em lucro ou prejuízo; nenhum gasto é contado duas vezes |
| R19 | Materiais do cliente | Quando o cliente compra, as quantidades são calculadas e o preço não soma; lista de compras por responsável, por WhatsApp ou PDF |
| R20 | Orçamento explicativo para o cliente | O PDF usa as cores do logo e mostra serviços, materiais, valor, validade e informações da obra. Sai sem assinatura, aprovação ou seção de responsabilidades. Custos internos, remuneração, lucro e reserva ficam na tela do profissional. |
| R21 | Histórico no menu | Mostra até 20 orçamentos recentes, do mais atualizado ao mais antigo, com ordem estável em empate e ao abrir um item. Inclui salvos e rascunhos com conteúdo, uma vez por orçamento, dando preferência ao rascunho. A lista vazia fica oculta. Se houver mais de 20, **Ver todos** abre Orçamentos. Cada item mostra o cliente, o início da primeira mensagem da pessoa ou a data e, quando houver, cidade e UF. Mostra a amostra da última cor, quando disponível. O item atual é indicado e pode ser tocado sem recarregar. O pé do menu permanece visível enquanto o histórico rola quando a altura permite. |
| R22 | Cabeçalho e campo da conversa | **Nova conversa** fica no cabeçalho do celular e no da conversa no computador. O cabeçalho da conversa usa o mesmo nome do histórico, ou **Kim Pinturas** quando vazia. O campo de texto e o botão Enviar ficam dentro da mesma pílula com anel de foco, texto de pelo menos 16 px, botão de 44 px e crescimento até cinco linhas. A abertura fica centrada com IA e por botões. Por botões, o espaço livre vai do cabeçalho à barra de andamento fixa no pé. Quando falta altura, o conteúdo começa no alto e rola sem ficar atrás da barra. Depois da primeira resposta, o campo fica no pé da tela. |
| R23 | Privacidade e fontes | O menu leva à tela **Privacidade e fontes**, com os avisos, as fontes e as licenças antes no rodapé. A conversa vazia mostra um aviso curto com link para essa tela. Ao pedir localização, CEP ou cidade, a tela informa o destino dos dados. O crédito do OpenStreetMap acompanha as lojas que vierem do mapa. |
| R24 | Retomar com ou sem chave | O histórico, o cabeçalho, a privacidade e a retomada funcionam nos dois modos. Sem chave, uma conversa iniciada com IA reaproveita as respostas da obra e segue por botões até o PDF, mesmo após apagar a chave ou importar uma cópia com o orçamento salvo. Uma conversa iniciada por botões pode continuar com IA depois de guardar a chave. Sem chave, a conversa dispensa referências à IA e pedidos aos provedores. |

## Restrições de desenvolvimento

- Compilação, testes, lint e verificação de tipos só no CI remoto.
- Só o Maestro altera o estado do Git.
- Dependências com versão exata.
