<div align="center">

<img src="public/icones/icone-192.png" alt="" width="88" height="88">

# Orçamentos de pintura

**Responda sobre a obra, veja quanto cobrar e mande a proposta do próprio celular.**

Um aplicativo no navegador para quem pinta: serviços, materiais, prazo, preço e PDF para o cliente.
Não tem cadastro nem servidor próprio: **tudo o que você salva fica só no seu aparelho.**

[Como usar](#como-usar) · [Fazer um orçamento](#fazer-um-orçamento) · [Preço](#preço-equipe-e-prazo) · [Proposta](#proposta-e-lista-de-compras) · [Edição avançada](#edição-avançada) · [IA](#inteligência-artificial-opcional) · [Oficial ou estimativa](#o-que-é-oficial-e-o-que-é-estimativa) · [Privacidade](#privacidade) · [Problemas comuns](#problemas-comuns) · [Desenvolvimento](#desenvolvimento)

</div>

## Como usar

Abra **<https://baku01.github.io/KimPinturasOrcamentos/>** no navegador. Instalar é opcional: o app vira um ícone, abre em tela própria e, depois do primeiro acesso, funciona sem internet.

| Onde | Como instalar |
| --- | --- |
| Android | Toque em **Instalar aplicativo**, no aviso no alto da tela. |
| iPhone e iPad | Abra o endereço no Safari, toque em **Compartilhar** e depois em **Adicionar à Tela de Início**. |
| Computador | Clique em **Instalar aplicativo**, no aviso no alto da tela. |

O aviso só aparece quando o navegador oferece a instalação. Sem ele, procure a opção no menu do navegador ou use o app pelo endereço.

Sem internet você orça, salva e gera PDF; a cidade se informa digitando. Lojas, CEP, GPS e IA precisam de conexão.

> [!WARNING]
> **Os orçamentos ficam só naquele navegador.** Limpar os dados do navegador ou trocar de aparelho apaga tudo.
> Exporte uma cópia de vez em quando em **Configurações → Exportar orçamentos**. Para restaurar, use **Importar orçamentos (arquivo .json)**.
> A cópia leva só os orçamentos **salvos**, com cliente, seus dados e diárias. Conversas, rascunhos, perfil, local de saída, veículo e chaves de IA ficam de fora.
>
> No iPhone sem o app instalado, o Safari pode apagar os dados após 7 dias sem uso.

## Fazer um orçamento

Toque em **Nova conversa** no menu ou no cabeçalho da conversa. No celular,
esse botão fica no cabeçalho de todas as telas. Para retomar um orçamento, abra
**Orçamentos recentes** no menu. Ali aparecem até 20 orçamentos, incluindo rascunhos que já
têm conteúdo. **Ver todos** abre **Orçamentos**.

Com a chave de IA guardada, um orçamento novo é uma conversa em que [a IA conduz](#inteligência-artificial-opcional). Sem chave, você faz todo o orçamento por botões.

Por botões, o app pergunta uma coisa por vez. Toque em **Mudar** ao lado de uma resposta para corrigi-la. O app refaz a conta.

1. **Só na primeira vez:** em **Configurações**, quanto quer ganhar por dia (ou por mês) e quantas horas trabalha. Os gastos com condução e comida são opcionais.
2. **A obra:** escolha o que vai pintar. O app pergunta o tipo de imóvel quando há paredes de dentro, tetos, paredes de fora ou fachada. Mede cômodos só quando são necessários.
3. **O estado:** como estão paredes e teto, como a cor muda e, se quiser, a cor nova.
4. **O serviço:** móveis, piso, dificuldade, andaime (quando há área externa ou pé-direito acima de 3 m), quantos ajudantes vão nesta obra e a diária deles, se vai cobrar por empreita ou por diária, quem compra o material e, se preciso, a cidade, para o preço da região.
5. **Resultado:** confira os avisos em **Antes da proposta**, escolha o valor, e gere o PDF. A conversa é guardada sozinha neste aparelho.

<p align="center">
  <img src="docs/imagens/paredes.png" alt="Conversa perguntando como estão as paredes, com opções ilustradas e o total parcial" width="210">
  <img src="docs/imagens/cor.png" alt="Escolha da cor nova, com o desenho da parede e as amostras, no tema escuro" width="210">
  <img src="docs/imagens/resultado.png" alt="Resultado com o total, os dias de obra, um aviso e a faixa de preço" width="210">
</p>

### Portões e outras peças

Para pintar só um portão, escolha **Portões** e informe a quantidade, medidas,
material, tipo, estado e acabamento. Depois diga como é o acesso, quem vai com você,
como vai cobrar e quem compra o material. O app pede a cidade se precisar de um preço da região.

Para pintar uma estrutura de telhado, um pergolado ou uma quadra, escolha
**Outra coisa**. Dê um nome curto e escolha alvenaria, ferro ou madeira. O nome
aparece no resumo, na lista de compras e no PDF.

### Três jeitos de medir

Cada cômodo pode ser medido de um jeito; troque no próprio cartão do tamanho.

| Jeito | Você informa | Precisão |
| --- | --- | --- |
| **No olho** | Pequeno, médio ou grande, com ajuste se quiser | Aproximada: o orçamento sai como **preliminar** |
| **Tenho as medidas** | Comprimento, largura e altura, portas e janelas | A que você medir |
| **Sei os m²** | A área a pintar, já sem portas e janelas | A que você informar |

### O que a parede pede

| Como está | O que entra, além da pintura |
| --- | --- |
| Pintada e boa | Nada |
| Com brilho | Lixamento |
| Quero bem lisa | Massa na parede toda |
| Parede nova | Selador |
| Poucos ou muitos defeitos, buracos | Massa; nos buracos, também o tempo que você informar |
| Descascando | Raspagem, fundo preparador e massa |
| Soltando pó | Raspagem e fundo preparador |
| Manchas | Limpeza |
| Mofo | Tratamento do mofo e fundo preparador |
| Umidade | **Nenhum serviço:** primeiro o conserto, que não entra no orçamento |

Correção em só uma parte cobra só essa parte. O teto pode estar diferente das paredes, e um cômodo, diferente dos outros. De cor escura para clara, ou para cor forte, as paredes levam 3 demãos em vez de 2. Também dá para orçar fachada, muro, paredes de fora, portas, janelas, grades, portões e piso.

## Preço, equipe e prazo

O preço parte da **sua diária**, ou de quanto quer ganhar por mês. Nos campos em reais, o valor se formata enquanto você digita, como em 1.500,50.

| Item | Conta |
| --- | --- |
| Dias de trabalho | horas dos serviços ÷ horas por dia da equipe, de meio em meio dia |
| Dias de obra | o maior entre os dias de trabalho e o tempo de secagem |
| Mão de obra | dias de trabalho × a diária de cada um |
| Gastos do dia | dias de obra × (transporte + alimentação) |
| Custo | mão de obra + gastos do dia + materiais que você compra + extras |

| Sobre o custo | Começa em |
| --- | --- |
| Despesas | as despesas do mês que você cadastrar, rateadas por dia; sem elas, 4% |
| Reserva para imprevistos | 10% |
| Lucro | 7,4%, sobre custo + despesas + reserva |
| Imposto | 0%, calculado por dentro do preço (pergunte ao contador) |

**Recomendado = (custo + despesas + reserva) × (1 + lucro) ÷ (1 − imposto).**

No resultado aparecem o **mínimo** (custo e despesas, sem reserva nem lucro), a **faixa** (do preço sem reserva ao preço com reserva e folga de medida) e o **recomendado**. O **valor final** é seu: o app diz se ele cobre os custos, quanto vira a sua diária se ficar abaixo e quanto um desconto tira do lucro. Com o − e o + de **Ajudante**, você compara prazo e preço sozinho e acompanhado.

## Proposta e lista de compras

O PDF explica o orçamento ao cliente com as cores do logo. Mostra os serviços por ambiente ou peça, a cor, os materiais, o valor e as informações da obra, como prazo, pagamento e validade. Os materiais indicam o que está incluído e o que o cliente compra. O PDF sai sem assinatura, campo de aprovação ou seção de responsabilidades. Diária, reserva e lucro ficam na tela do profissional.

Ligando **Mostrar detalhes dos custos**, o PDF leva também quantidades e preços, com a mão de obra numa linha só.

| Botão | O que acontece |
| --- | --- |
| **Enviar pelo WhatsApp** | Se o navegador compartilha arquivos, abre a lista do aparelho com o PDF anexado. Se não, baixa o PDF e mostra **Abrir conversa no WhatsApp**, para você anexar o arquivo. |
| **Baixar PDF** | Salva o arquivo no aparelho. |

A conversa abre no número do cliente quando **Contato do cliente** tem um único telefone brasileiro com DDD. Nada é enviado sem uma ação sua. O envio com o PDF anexado ainda não foi testado em celular de verdade: confira se o arquivo chegou.

A **lista de compras** separa **O cliente compra**, **Eu compro** e **Confira se já tem** (ferramentas). No guia, as latas de tinta de parede e teto são calculadas por cor. Sem embalagens cadastradas, o app sugere 18 L, 3,6 L e 0,9 L. A lista não leva preços e vai por texto no WhatsApp ou em PDF.

**Material do cliente:** se ele compra, o app calcula as quantidades e não soma o preço. Item que você já tem pode ser marcado como **Já tenho**.

## Edição avançada

Toque em **Abrir edição avançada**, no resultado. Ela abre numa janela por cima da conversa: o que você muda já aparece no total e na conversa, **Desfazer mudanças** volta ao que era antes de abrir e **Concluir** fecha. Em **Orçamentos → Novo orçamento** ela abre em tela cheia. Nela você mexe em ambientes, serviços e conjuntos prontos, demãos, horas, preços (inclusive o da lata), lojas próximas, extras, andaime, deslocamento, percentuais e condições.

- Um orçamento **começado ali**, sem a conversa, cobra a mão de obra por hora ou por m², como antes.
- O deslocamento é uma **estimativa**: distância em linha reta × 1,3 × 2. Confira em **Abrir a rota no mapa**. Num orçamento com diária, ele substitui o transporte por dia.

## Inteligência artificial (opcional)

Em **Configurações → IA (opcional)**, escolha o provedor, cole sua chave de API e toque em **Guardar chave**.

1. A conversa abre perguntando **O que vai pintar?**. Toque numa resposta pronta ou em **Não sei**, ou descreva a obra. Você pode escrever de uma vez “Quero orçar um portão de ferro de 3 por 2 com ferrugem”. **O app decide o que falta perguntar e faz a conta.**
2. Confira o que entrou no orçamento em **Anotei** e o que foi assumido em **Supus**. Para corrigir, escreva de novo ou toque em **Desfazer**. **Fechar com o que já tem** pula o resto; o que não tem valor comum, como a sua diária, fica pendente. No alto, **Conversa** e **Por botões** trocam o jeito de responder no mesmo orçamento.
3. No fim das perguntas, o app procura lojas da região e a IA pesquisa os preços na internet sozinha, uma vez por orçamento. Se não começar (por exemplo, sem internet, com medida faltando ou quando você termina pelos botões) ou para pesquisar de novo, toque em **Cotar materiais**. Confira a embalagem, o preço e a loja na página do produto. O total só muda quando você toca em **Usar estes preços**, a única confirmação. Mudar a cidade ou o estado retira os preços cotados.
4. Em **Ver detalhes**, confira os avisos e ajuste o valor. Peça o PDF na conversa ou toque em **Gerar PDF**. A conversa é guardada automaticamente neste aparelho. Para incluir a versão atual na cópia de segurança, abra **Versão para exportar** nos detalhes.

Na edição avançada, informe a região e um ambiente. Preencha **Descrição do serviço para a IA** e toque em **Pedir sugestão à IA**. Confira serviços, extras e preços na **Prévia da sugestão** antes de tocar em **Aplicar sugestão**.

Antes de abrir a conversa, informe a diária ou a renda mensal e confira a jornada em **Configurações**. Quantos ajudantes vão e se a cobrança é por empreita ou por diária a conversa pergunta em cada obra, porque depende do serviço. Cada ajudante pode ter sua própria diária; a de costume pode ficar guardada em **Configurações**. Em alimentação, some apenas as refeições que paga. Em branco vale zero.

O app escolhe o modelo pela etapa, sem chamada extra de IA. A cotação pode continuar enquanto você navega em outras telas do app ou troca de aba. Mantenha a aba aberta. A pesquisa compara a estimativa de prazo e consumo com o cálculo local, sem substituir quantidades automaticamente. O botão de notificação depende do suporte e da permissão do navegador.

| Provedor | Modelo | Esforço |
| --- | --- | --- |
| Anthropic | Sonnet 5.6 (`claude-sonnet-5-6`) | alto |
| OpenAI (conversa) | GPT-5.4 mini (`gpt-5.4-mini`) | baixo |
| OpenAI (cotação e sugestão) | GPT-6.2 Sol (`gpt-6.2-sol`) | médio |

- Cada mensagem, cotação (inclusive a que começa sozinha) ou sugestão usa sua chave e pode gerar cobrança na sua conta do provedor.
- **Chave:** por padrão dura até fechar a aba; com **Lembrar neste aparelho**, fica no navegador.
- **Risco:** os provedores desaconselham usar chave no navegador, e outros sites publicados em `https://baku01.github.io` conseguem ler a chave e os orçamentos. Crie uma chave só para este app, com limite de gasto e validade. Na Anthropic, ela precisa estar ligada a um único workspace.

**A conversa e a cotação só foram testadas com respostas simuladas, nunca com uma chave real.** Confira os preços lidos na internet antes de usá-los, inclusive os marcados **sem fonte verificada**.

### Enquanto a IA trabalha

| Se você | O que acontece |
| --- | --- |
| Toca em **Parar** ou **Cancelar pedido** | O app fecha a conexão com o provedor e nada muda no orçamento. Na conversa, sua mensagem volta ao campo. |
| Sai da conversa ou recarrega a página no meio de uma resposta | O pedido é encerrado e a mensagem volta ao campo, para enviar de novo. |
| Muda de tela ou de aba durante a cotação | Ela continua. No fim, o título da aba avisa e, com permissão, chega uma notificação. |
| Recarrega a página durante a cotação | O pedido se perde e o app avisa. Ele não repete sozinho: toque em **Cotar materiais**. |
| Recarrega a página com a cotação pronta | Ela continua ali até você usar ou descartar os preços, ou fechar a aba. |
| Fica sem internet | Depois de 15 segundos sem voltar, o app encerra o pedido. |
| Exclui o orçamento | A cotação em andamento para na hora. |

Nenhum pedido fica aberto para sempre: ele acaba com 5 minutos sem receber nada do provedor ou 20 minutos no total. O app nunca repete sozinho um pedido que falhou, com uma exceção: se o provedor recusar o formato da resposta, tenta mais uma vez em formato simples. Onde o navegador permite, a tela do celular não apaga enquanto a IA trabalha.

O que o provedor já tinha gerado até a parada pode ser cobrado.

## O que é oficial e o que é estimativa

**Os preços iniciais vêm de tabelas de referência.** Você pode trocá-los. Preço que falta aparece como **pendente**, nunca como zero.

| Classe | O que |
| --- | --- |
| **Oficial** | SINAPI 11/2026, sem desoneração: preços por estado, consumos e horas da maior parte dos serviços. CDHU-SP 11/2025: raspagem e remoção de tinta em madeira e metal. |
| **Oficial, de outro contexto** | Despesas de 4% e lucro de 7,4%: referência do TCU para obra pública, não pesquisa com pintores. |
| **Fabricante** | Tamanhos de lata de tinta (confirmados para um produto), consumo do fundo preparador e base dos tempos de secagem. |
| **Estimativa** | Área dos cômodos **no olho** (apartamentos novos de 2013–2014, CB3E/UFSC; banheiro, corredor e garagem são hipótese); horas de lixamento, tratamento de mofo e fundo preparador, por analogia; limpeza e proteção. |
| **Hipótese** (sem fonte) | Reserva de 10%; cada pessoa a mais rende 80%; 20 dias de trabalho por mês, 8 horas por dia; pé-direito de 2,60 m; "só alguns pontos" = 5%; acesso difícil = 1,3× e muito difícil = 1,6× as horas; correção em parte da parede rende menos (até 1,5× as horas); o 1,3 do deslocamento. |

Reserva, lucro, rendimento da equipe, dias e horas de trabalho se ajustam em **Configurações → Quanto custa o seu dia → Mais ajustes** (valem para os próximos orçamentos); tamanho e pé-direito, no cartão do cômodo; horas e demãos de cada serviço, na edição avançada.

Detalhes e fontes: [contrato do orçamento guiado](docs/orcamento-guiado.md) e [pesquisa](docs/pesquisa/).

## Privacidade

**Os dados são salvos só no navegador do seu aparelho.** Não há conta, nuvem nem cópia em servidor.

| O que | Até quando fica no aparelho |
| --- | --- |
| Orçamentos, rascunhos, conversas, perfil, local de saída e veículo | Até você excluir ou limpar os dados do navegador |
| Chave de IA | Até fechar a aba; com **Lembrar neste aparelho**, até você apagar |
| Mensagem ainda não enviada ou sem resposta, e cotação que você ainda não usou | Até fechar a aba |

No app, abra **Privacidade e fontes** no menu para ver onde os dados são
enviados, as fontes dos preços e as licenças. Nas buscas por localização,
CEP ou cidade, o app informa o destino perto do controle. O crédito do
OpenStreetMap fica junto das lojas que vierem do mapa.

O app não tem servidor próprio, análise de uso nem telemetria. Os arquivos dele vêm do GitHub Pages, e os dados abaixo só saem do aparelho quando você usa o recurso.

| Recurso | O que sai | Para onde |
| --- | --- | --- |
| **Usar minha localização** | Posição arredondada (cerca de 100 m) | Nominatim (OpenStreetMap) |
| **Buscar CEP** | O CEP | BrasilAPI |
| | Para achar a posição: a rua desse CEP com cidade e estado, o próprio CEP e, se preciso, só cidade e estado | Nominatim |
| **Usar cidade** | Cidade e estado | Nominatim |
| **Buscar lojas** | Posição arredondada e raio da busca | Overpass (`overpass.private.coffee`, reserva `ovp.dresel.systems`) |
| **Buscar preço**, **Ver no mapa** | Loja, cidade e material pesquisado | DuckDuckGo ou OpenStreetMap, ao abrir o link |
| **Abrir a rota no mapa** | Os pontos de saída e da obra | OpenStreetMap, ao abrir o link |
| Conversa com IA | Até 12 mensagens, incluindo a nova, respostas sobre a obra (inclusive nomes dos cômodos e medidas), perguntas em aberto, tamanhos de referência e cores disponíveis | Anthropic ou OpenAI, sem pesquisa na internet |
| Cotação no mapa | Cidade e estado se faltar a posição, depois posição arredondada e raio da busca | Nominatim para localizar a cidade e Overpass para achar lojas |
| Cotação de preços | Cidade, estado, áreas, demãos, prazo, jornada, tamanho da equipe, materiais que não ficam por conta do cliente, consumos, unidades, cores, tamanhos comuns e nomes e sites de até 15 lojas | Anthropic ou OpenAI, com pesquisa na internet |
| Sugestão na edição avançada | Cidade, estado, descrição, áreas sem os nomes dos ambientes, serviços, catálogo, materiais, funções, descrições de alguns extras e nomes e sites de até 15 lojas | Anthropic ou OpenAI, com pesquisa na internet |
| **Enviar pelo WhatsApp** | O PDF que você compartilhar, ou o telefone do cliente e a mensagem no link | WhatsApp ou o app que você escolher |
| Lista de compras | A lista, sem preços | WhatsApp ou o app que você escolher |

A posição que a BrasilAPI devolve não é usada, e o endereço da obra que você digita não é pesquisado no mapa.

A chave vai ao provedor escolhido. Na conversa, a cotação começa sem novo toque no fim das perguntas, e não leva a conversa. O app tenta retirar dados do cliente dos textos, mas pode falhar. **Não escreva dados do cliente na conversa nem na descrição.** Valores que você escrever também podem seguir nas mensagens.

A conversa fica neste navegador com o rascunho e o orçamento salvo. Ao excluir o orçamento, você apaga também a conversa. Ela não vai na exportação.

## Problemas comuns

| O que aparece | O que fazer |
| --- | --- |
| Respondi errado | Escreva a correção na conversa ou, no guia por botões, toque em **Mudar**. |
| A localização foi negada ou não respondeu | Use o CEP, ou digite cidade e estado e toque em **Usar cidade**. |
| **Total parcial** ou **Gerar PDF** desativado | Complete a medida da superfície indicada. Se faltar preço, veja **Antes da proposta**. Informe o preço ou toque em **O cliente compra** ou **Já tenho**. Na edição avançada, use **Resolver** no **Resumo**. |
| Nenhuma loja encontrada | Aumente o **Raio da busca**. O resultado depende do que está no OpenStreetMap. |
| **A IA demorou demais para responder** | O provedor parou de mandar dados e o app encerrou o pedido. Sua mensagem voltou ao campo: envie de novo. |
| **Rascunho não guardado** | O aparelho está sem espaço ou bloqueou o armazenamento. Salve ou gere o PDF antes de sair. |
| Não foi possível carregar o gerador de PDF | Recarregue o aplicativo e tente de novo. |
| O WhatsApp abre sem número | Deixe em **Contato do cliente** um só telefone, com DDD. |
| O app recarregou sozinho | Uma versão nova entrou automaticamente. Se você já interagiu com a tela, a atualização espera você trocar de tela ou reabrir o app. |
| **Há uma versão nova** ainda aparece | Quem ainda usa a versão publicada antes desta vê esse aviso uma última vez. Toque em **Atualizar agora**. |

## Desenvolvimento

Feito com React, TypeScript e Vite, sem backend. Usa pdfmake para o PDF, Zod para validar os dados, o SDK da Anthropic e um service worker próprio. Os testes usam Vitest e Playwright.

| Pasta | O que tem |
| --- | --- |
| [src](src) | Cálculo, equipe, preço, lista de compras, PDF, armazenamento, região, lojas, rede e instalação |
| [src/guia](src/guia) | Orçamento guiado: perguntas, medidas, diagnóstico, montagem e avisos |
| [src/ia](src/ia) | Pedido, validação da resposta e chamadas aos provedores |
| [src/telas](src/telas) | Conversa, edição avançada e componentes |
| [public](public) | Manifesto, ícones e service worker |
| [e2e](e2e) | Testes de ponta a ponta |
| [docs](docs) | [Requisitos](docs/requisitos.md), [decisões](docs/decisoes.md), [orçamento guiado](docs/orcamento-guiado.md) e pesquisa |

É preciso ter Node.js 24 ou posterior.

| Comando | O que faz |
| --- | --- |
| `npm ci` | Instala as dependências |
| `npm run lint` | Roda o ESLint |
| `npm run typecheck` | Confere os tipos |
| `npm test` | Roda os testes unitários |
| `npm run build` | Confere os tipos e gera o site em `dist` |
| `npm run preview` | Serve o build localmente |
| `npm run e2e` | Roda os testes de ponta a ponta (precisa do build e dos navegadores do Playwright) |

### GitHub Actions

- [CI](.github/workflows/ci.yml): em todo push e sob demanda, roda lint, tipos, testes, build e os testes de ponta a ponta. Só a `main` publica no GitHub Pages.
- [Gerar package-lock.json](.github/workflows/lockfile.yml): em push que altere o `package.json` e sob demanda, gera o arquivo para download. Não altera o repositório.

## Fontes e créditos

| Fonte | Uso |
| --- | --- |
| SINAPI/Caixa/IBGE, referência 11/2026, sem desoneração | Preços, consumos e horas ([recorte usado](docs/pesquisa/dados-referencia.json)) |
| CDHU-SP, serviços especiais, 11/2025 | Composições que o SINAPI não tem |
| Acórdão TCU 2622/2013-Plenário | Despesas e lucro iniciais ([pesquisa](docs/pesquisa/composicao-custos.md)) |
| Boletins e lojas de fabricantes; CB3E/UFSC | Latas, secagem, consumos e tamanhos de cômodo ([pesquisa](docs/pesquisa/estimativas-e-preco.md)) |
| [© colaboradores do OpenStreetMap](https://www.openstreetmap.org/copyright) | Mapa, cidades e lojas, por Nominatim e Overpass |
| [BrasilAPI](https://brasilapi.com.br) | Consulta de CEP |
| Ícones do Apps SDK UI e outras bibliotecas | [Licenças de terceiros](public/licencas-de-terceiros.txt) |

Este aplicativo não é ligado a nenhuma dessas fontes nem endossado por elas.
