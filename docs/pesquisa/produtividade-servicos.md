# Produtividade e coeficientes dos serviços que faltam

Consulta de todas as fontes: **2026-12-28**. Decimais com ponto, para virar dado de código. `Fn` = fonte na seção 8.

**Classes:** `oficial` (publicação SINAPI ou CDHU) · `oficial*` (critério ou composição oficial lido em reprodução municipal) · `fabricante` · `estimativa` (conta ou analogia sobre valor de fonte) · `hipótese` (sem fonte) · `aberto` (sem número).

## 0. Regras para não contar duas vezes

| Regra | Trecho que sustenta |
|---|---|
| Pintura látex já traz a tinta do **retoque**: não somar material em "retoques finais" (sobre a mão de obra do retoque o caderno não fala) | F2: "considera-se a aplicação de uma camada de retoque, além das duas demãos" |
| Massa (parede, teto, fachada) já traz **lixamento** | F2: "Considerado o esforço de lixamento da massa" |
| Fundo nivelador de madeira (102197) já traz **lixamento antes e depois** | F4: "contempla tanto o lixamento antes da aplicação do produto quanto o lixamento após" |
| Pintura de piso 102491/102492 já traz **fundo preparador e fita** | F6: "Aplicar uma demão de fundo preparador"; "Delimitar a área de pintura com fita crepe" |
| Escada e plataforma simples já estão no coeficiente. **Andaime não** | F2/F3: "montagem de andaimes deve ter seu esforço adicionado" |
| Perdas de material já estão no consumo | F3: "Consideradas as perdas por resíduos e incorporadas" |
| Vãos descontados; requadro fora da área (o consumo dele já entra) | F3: "Todos os vãos devem ser descontados"; "o consumo para aplicação nestas foi considerado" |
| Selador, massa, preparo de metal ou madeira e limpeza **não** estão na pintura de acabamento | F2: "Não inclui a preparação da superfície com selador e massa corrida"; F5: "Não estão contemplados os esforços de preparo" |

**Risco no catálogo atual:** `lixamento-madeira` (102193) + `fundo-madeira` (102197) conta o lixamento duas vezes. O F4 diz que o 102193 "contempla tanto o lixamento antes da aplicação do fundo quanto o lixamento após o fundo". Usar o 102193 só quando não houver fundo.

## 1. Composições que faltam no catálogo

Todas desta seção: classe `oficial`, fonte **F1** (linha da composição na aba "Analítico"), h/m² ou L, kg e un por m². P = pintor 88310; A = ajudante 88316.

### 1.1 Parede e teto internos (fonte complementar F2)

| id sugerido | cód. | P | A | material por m² (insumo: qtd) | demãos |
|---|---|---|---|---|---|
| selador-teto | 88484 | 0.0927 | 0.0309 | 6085: 0.1666 L | 1 |
| massa-corrida-parede-1d | 88495 | 0.2459 | 0.082 | 43626: 0.7288 kg; lixa 3767: 0.0401 | 1 |
| massa-corrida-teto-1d | 88494 | 0.5054 | 0.1685 | 43626: 0.7288 kg; 3767: 0.0401 | 1 |
| massa-corrida-teto-2d | 88496 | 0.7419 | 0.2473 | 43626: 1.3389 kg; 3767: 0.0802 | 2 |
| textura-teto | 95306 | 0.2144 | 0.0715 | 38877: 1.1074 kg | 1 |
| tinta standard (parede / teto) | 104642 / 104640 | 0.1631 / 0.227 | 0.0544 / 0.0757 | 35692: 0.2367 L | 2 |
| tinta econômica (parede / teto) | 104641 / 104639 | 0.1631 / 0.227 | 0.0544 / 0.0757 | 35693: 0.2678 L | 2 |

### 1.2 Fachadas e muros (F3)

Fachada de edifício: balancim manual considerado, **sem** montagem nem equipamento. Balancim elétrico: P e A −5%.

| id sugerido | cód. | P | A | material por m² | demãos |
|---|---|---|---|---|---|
| fachada-com-vaos | 95622 | 0.2545 | 0.0416 | 7356: 0.2132 L | 2 |
| fachada-pano-cego | 95623 | 0.1349 | 0.022 | 7356: 0.199 L | 2 |
| sacada-externa | 95624 | 0.4927 | 0.0804 | 7356: 0.199 L | 2 |
| sacada-interna | 95625 | 0.5739 | 0.0937 | 7356: 0.24502 L | 2 |
| selador-fachada-com-vaos | 88411 | 0.0513 | 0.0084 | 6085: 0.30494 L | 1 |
| selador-fachada-pano-cego | 88412 | 0.0315 | 0.0051 | 6085: 0.2845 L | 1 |
| massa-acrilica-externa-1d | 96130 | 0.4322 | 0.0706 | 43651: 0.755 kg; 3767: 0.0414 | 1 |
| textura-externa-2-cores | 88431 | 0.2717 | 0.0444 | 38877: 2.26088 kg | 2 cores |

**Muro** (`estimativa`): não achei composição própria. Usar as de "paredes externas de casas" (95626 e 88415, já no catálogo), por analogia.

### 1.3 Portas e janelas de madeira (F4; só pintor)

| id sugerido | cód. | P | material por m² | observação |
|---|---|---|---|---|
| esmalte-madeira-1d | 102209 | 0.1903 | 7311: 0.0702 L; 5318: 0.007 L | acetinado |
| esmalte-madeira-3d | 102229 | 0.5708 | 7311: 0.2105 L; 5318: 0.021 L | |
| verniz-1d / verniz-3d | 102203 / 102223 | 0.2359 / 0.7076 | 10481: 0.0902 / 0.2706 L; 5318: 0.0135 / 0.0406 L | |
| massa-madeira-alquidica | 102200 | 0.3674 | 43652: 0.663984 kg; 3767: 0.5 | 1 demão; já lixa a massa |
| massa-madeira-acrilica | 102201 | 0.4519 | 43652: 0.3758 kg; 3767: 0.5 | 1 demão |
| lixamento-massa-madeira | 102194 | 0.2606 | 3767: 0.5 | só para massa antiga; não somar a 102200/102201 |

### 1.4 Grades e portões (F5; só pintor; 2026 traz **repintura** separada)

| id sugerido | cód. | P | material por m² | demãos |
|---|---|---|---|---|
| esmalte-metal-1d | 100742 | 0.502439 | 7311: 0.163417 L; 5318: 0.016342 L | 1 |
| repintura-esmalte-metal-2d | 107887 | 1.640119 | 7311: 0.326834 L; 5318: 0.032683 L | 2 |
| repintura-fundo-metal | 107871 | 0.82006 | 7307: 0.151066 L; 5318: 0.015107 L | 1 |
| repintura-fundo-acrilico-metal | 107875 | 0.82006 | 38122: 0.183142 L | 1 |

Metal não inclui lixamento (usar 100717, já no catálogo) nem fita. F5: "Não está contemplada a proteção da peça com fita. Para isso, utilizar composição específica" (não achei essa composição no pacote).

### 1.5 Pisos (F6)

| id sugerido | cód. | P | A | material por m² | inclui |
|---|---|---|---|---|---|
| piso-acrilico-3d | 102492 | 0.365 | 0.152 | 7348: 0.534 L; 6085: 0.16 L; 12815: 0.01 | fundo e fita |
| piso-epoxi-2d | 102494 | 0.275 | 0.115 | 44072: 0.2016 L; 7304: 0.322 L; 5330: 0.064 L; 12815: 0.01 | primer e fita |
| preparo-piso-cimentado | 102488 | pedreiro 88309: 0.096 | 0.04 | politriz | lavagem e lixamento |

## 2. Preparo, limpeza, proteção e andaime

| serviço | código | h por unidade | consumo | un. | classe / fonte | cuidado |
|---|---|---|---|---|---|---|
| Lavagem com jato | SINAPI 99814 | A 0.068329 | lavadora | m² | oficial F1,F7 | só até 2 m de altura |
| Lavagem de mofo com jato e hipoclorito | CDHU 410136 | A 0.11 | hipoclorito 0.33 L; lavadora 0.22 h | m² | oficial F9 | |
| Lavagem de mofo manual | — | A 0.10 | água e água sanitária 1:1 (litros: `aberto`) | m² | estimativa (99806 = 0.101385); mistura: fabricante F13 | esperar 6 h e enxaguar |
| Pano úmido: parede / porta madeira / janela / porta aço / gradil | 99806 / 99822 / 99821 / 99824 / 106170 | A 0.101385 / 0.043406 / 0.18057 / 0.091153 / 0.286481 | pano, detergente | m² | oficial F1,F7 | |
| Remoção de látex (raspar/lixar) | CDHU 407406 | A 0.40 | lixa 0.3 un | m² | oficial F9; igual em ORSE 07725 (A 0.40, `oficial*` F12) | |
| Remoção de massa/pintura com lixamento | CDHU 03.10.140 | P 0.2 | — | m² | oficial* F11 | ver divergência D1 |
| Remoção em esquadria: madeira / ferro (lixando) | CDHU 403484 / 403485 | P 0.30 / 0.25 | lixa 0.5 un | m² | oficial F9 | |
| Remoção com removedor | CDHU 400012 | A 0.50 | removedor 0.1 L | m² | oficial F9 | |
| Lixamento leve de parede antes de repintar | — (análogo a 102193) | P 0.054 | lixa 0.4 un | m² | estimativa F1 | ver D2; não somar quando houver massa |
| Fundo preparador (superfície soltando pó, cal) | horas de 88485 / 88484 | P 0.0666 / 0.0927; A 0.0222 / 0.0309 | 38122: 0.0655 L (3.6 L ÷ 55 m²) | m² | horas estimativa; consumo fabricante F13 ("até 55 m²", logo é o consumo mínimo) | 1 demão |
| Trinca com mastique acrílico | CDHU 003314 | pedreiro 0.1 + A 0.1 | mastique 0.15 kg | **m** | oficial F10 | medir comprimento |
| Cobrir piso com lona | CDHU 404318 | A 0.08 (0.04 + 0.04 no original) | lona 1.15 m² | m² | estimativa (CDHU usa pedreiro + servente) F9 | ver D3 |
| Proteger piso com papelão ondulado | CDHU 417196 | A 0.25 | 1.0 m² | m² | oficial F9 | |
| Fita crepe em esquadrias e rodapés | — | `aberto` | referência: 12815 0.01 un/m² nas pinturas de piso | m | sem composição | |
| Mover e recolocar móveis | — | `aberto` (usuário informa horas) | — | h | sem fonte | |
| Limpeza final: varrer / pano úmido | 99802 / 99803 | A 0.023218 / 0.149625 | — | m² piso | oficial F1,F7 | |
| Andaime fachadeiro, montar e desmontar | 97063 | montador 88278: 0.5546; A 0.1058 | locação 20193 (já no catálogo) | m² fachada | oficial F1,F8 | |
| Andaime torre, montar e desmontar | 97064 | montador 0.6977; A 0.1331 | locação 10527 (já no catálogo) | m de altura | oficial F1,F8 | |
| Balancim (montagem e locação) | — | `aberto` | — | — | F3: não incluídos | |

## 3. Portas, janelas, grades: de vão para área pintada

O SINAPI manda medir a área real de todas as faces (F5: "não a área do vão"). Quando só houver a medida do vão, usar os multiplicadores dos critérios CDHU (`oficial*`, F11):

| peça | × área do vão |
|---|---|
| Porta ou portão de madeira **com** batente | 3 |
| Porta de madeira **sem** batente | 2 |
| Janela ou porta de madeira com veneziana ou persiana | 5 |
| Cerca ou gradil de madeira | 1 |
| Caixilho vazado, grade ou gradil de ferro (+ a área vedada que passar de 15%) | 1 |
| Porta de enrolar, chapeada ou pantográfica de ferro | 2.5 |
| Caixilho metálico com veneziana ou persiana | 5 |

Janela de madeira ou vidro **sem** veneziana: `aberto`.

## 4. Dificuldade

### 4.1 Razões entre composições irmãs (`estimativa`: conta sobre F1, hora de pintor)

| comparação | composições | razão |
|---|---|---|
| teto ÷ parede: tinta, selador, textura | 88488/88489; 88484/88485; 95306/95305 | **1.39** |
| teto ÷ parede: massa 1d e 2d | 88494/88495; 88496/88497 | **2.06** |
| fachada com vãos ÷ pano cego: tinta, massa | 95622/95623; 96131/96132 | **1.89** |
| idem: selador / textura | 88411/88412; 88416/88417 | 1.63 / 1.86 |
| sacada externa / interna ÷ pano com vãos | 95624, 95625 / 95622 | 1.94 / 2.25 |
| textura duas cores ÷ uma cor | 88431/88423 e irmãs | 1.78 |
| repintura ÷ pintura nova em metal | 107871/100722 | 1.63 |
| massa 2 demãos ÷ 1 demão | 88497/88495 | 1.47 (material 1.84) |
| piso 3 demãos ÷ 2 | 102492/102491 | 1.33 |
| esmalte madeira fosco, acetinado, brilhante | 102218/102219/102220 | **1.00** (0.3805 nas três) |

### 4.2 Cada fator pedido: tempo **ou** serviço, nunca os dois

| fator | base em fonte | tratar como | faixa |
|---|---|---|---|
| Estado da superfície | cadernos separam o preparo | **serviço** (seção 2 e massas). Metal já pintado: trocar pela composição de repintura | sem multiplicador |
| Teto x parede | 4.1 | **composição** de teto | sem multiplicador |
| Acesso | só indireta (sacada 1.9 a 2.3) | **tempo** (fator único abaixo); se exigir andaime, o andaime é serviço | hipótese |
| Recortes / muitos vãos | fachada 1.6 a 1.9 | **tempo** (fator único) | 1.0 a 1.89 |
| Altura | escada e plataforma já incluídas | **serviço** (andaime) | sem multiplicador |
| Móveis | nenhuma | **serviço** (mover, proteger) | sem multiplicador |
| Acabamento: brilho | 4.1 | nada | 1.0 |
| Acabamento: textura / duas cores | composições próprias | **composição** | 1.78 só em textura externa |
| Preparo | composições próprias | **serviço** | sem multiplicador |
| Mudança forte de cor | composição prevê 2 demãos | **serviço**: demão extra (4.3) | sem multiplicador |

**Fator único "condições de execução"** (acesso + recortes, sem multiplicar entre si; `hipótese`): normal **1.00** · difícil **1.30** · muito difícil **1.60**. São os valores do exemplo do pedido. As razões de 1.39 a 2.06 mostram que essa ordem de grandeza é plausível, mas nenhuma fonte mede esse fator. Aplicar só às horas de execução (não a andaime, proteção ou limpeza), deixar editável e não passar de 1.89.

O SINAPI aferiu pintura interna em obras de edificações (F2), não em imóvel ocupado. Nenhum fator de "reforma ocupada" foi encontrado: `aberto`.

### 4.3 Demão extra (mudança de cor)

| superfície | P por demão | A por demão | material | classe |
|---|---|---|---|---|
| Látex parede | 0.0816 | 0.0272 | tinta 0.1143 L | estimativa (metade do 88489) |
| Látex teto | 0.1135 | 0.0379 | tinta 0.1143 L | estimativa (metade do 88488) |
| Látex externo (casas) | 0.1433 | 0.0234 | tinta 0.1031 L | estimativa (metade do 95626) |
| Esmalte madeira | 0.1903 | — | 102209 | oficial F1 |
| Esmalte metal | 0.502439 | — | 100742 | oficial F1,F5 |

A metade tende a ser teto: no piso, a 3ª demão somou só 33% (4.1).

## 5. Correção localizada (ex.: 20 m² em 100 m²)

| pergunta | resposta |
|---|---|
| Há composição de reparo ou retoque de parede no SINAPI? | Não encontrei no pacote 11/2026. A repintura existe só para metal |
| O coeficiente vale para área parcial? | O SINAPI mede "a área efetivamente executada" (F2), então **quantidade = 20 m²** para massa e material. A produtividade, porém, não foi declarada para remendos espalhados |
| Fator sugerido para as horas da correção | **1.5** (faixa 1.0 a 2.0), `hipótese`: remendos somam preparo de ferramenta, deslocamento e espera que a área contínua dilui. Editável |
| Sequência sem contar em dobro | remoção (20 m²) → massa (20 m², lixamento incluso) → selador nos remendos (20 m², `hipótese`) → pintura (100 m²). Sem "lixamento" nem "retoque" à parte |

## 6. Divergências

| id | o que diverge | valores | recomendação |
|---|---|---|---|
| D1 | remover pintura lixando/raspando | CDHU 03.10.140: P 0.2 (massa) · CDHU 407406: A 0.40 (látex) | 407406 para látex descascando (bate com ORSE); 03.10.140 para massa antiga |
| D2 | lixamento manual antes de pintar | SINAPI 102193 (madeira): P 0.054 · SINAPI 100717 (metal): P 0.243 · CDHU 404731: A 0.50 | parede: 0.054; o 404731 usa lixa de ferro |
| D3 | estender lona | SINAPI 97113 (pavimento de concreto): 0.0054 + 0.0054 h · CDHU 404318: 0.04 + 0.04 h | CDHU; o 97113 é cobertura de solo em obra pesada |
| D4 | desconto de vãos | SINAPI: descontar todos · CDHU 33.10.020: não descontar até 2 m² | SINAPI, que é a base dos coeficientes |
| D5 | área de esquadria | SINAPI: área real · CDHU: vão × multiplicador | real se medida; senão CDHU |

## 7. Não coberto ou não consultado

- TCPO: publicação paga, não consultada.
- SEINFRA-CE (C4913): o site respondeu 403; nada dele foi usado.
- Artigos de RUP de pintura (Ubiraci Souza e outros): a busca não achou valores de pintura. O F2 registra que Souza coordenou a aferição do SINAPI.
- CDHU "serviços especiais" são composições de projetos específicos; valem menos que o SINAPI.
- Sem fonte: móveis, fita crepe, balancim, remoção de textura ou papel de parede, buracos grandes, infiltração (só alertar: F13 "resolva o que está causando o problema").

## 8. Fontes

| id | documento e URL | trecho |
|---|---|---|
| F1 | SINAPI 11/2026, sem desoneração: https://www.caixa.gov.br/Downloads/sinapi-relatorios-mensais/SINAPI-2026-11-formato-xlsx.zip (mesmo sha256 do catálogo) | "RELATÓRIO ANALÍTICO DE COMPOSIÇÕES", "Mês de Referência: 11/2026" |
| F2 | Caderno Pintura Interna (04/2023): https://www.caixa.gov.br/Downloads/sinapi-cadernos-tecnicos/SINAPI-CT-PINTURA-INTERNA.pdf | "dados obtidos em obras de edificações residenciais" |
| F3 | Caderno Pintura Externa: https://www.caixa.gov.br/Downloads/sinapi-cadernos-tecnicos/SINAPI-CT-PINTURA-EXTERNA.pdf | "balancim elétrico, reduzir apenas os coeficientes da mão de obra [...] em 5%" |
| F4 | Caderno Pintura em Madeira: https://www.caixa.gov.br/Downloads/sinapi-cadernos-tecnicos/SINAPI-CT-PINTURA-EM-MADEIRA.pdf | "não contemplam os preparos da superfície" |
| F5 | Caderno Superfícies Metálicas: https://www.caixa.gov.br/Downloads/sinapi-cadernos-tecnicos/SINAPI-CT-PINTURA-EM-SUPERFICIES-METALICAS.pdf | "Para o caso de gradis e esquadrias [...] não a área do vão" |
| F6 | Caderno Pintura para Pisos: https://www.caixa.gov.br/Downloads/sinapi-cadernos-tecnicos/SINAPI-CT-PINTURA-PARA-PISOS.pdf | 102488: "Lavar bem o piso com água e sabão"; "Lixar todo o piso" |
| F7 | Caderno Limpeza de Obra: https://www.caixa.gov.br/Downloads/sinapi-cadernos-tecnicos/SINAPI-CT-LIMPEZA-DE-OBRA.pdf | "não é válida para a limpeza de fachadas em altura (serviço executado acima de 2 metros" |
| F8 | Caderno Proteção Coletiva: https://www.caixa.gov.br/Downloads/sinapi-cadernos-tecnicos/SINAPI-CT-EQUIPAMENTOS-DE-PROTECAO-COLETIVA.pdf | 97064: "Utilizar o comprimento, ou seja, a altura necessária" |
| F9 | CDHU, composições de serviços especiais, data-base 11/2025: https://stor.cdhu.sp.gov.br/sites-portais/publico/DOCUMENTOS/transparencia/licitacoes/tabelas-composicao/tabela-de-composicao-analitica-de-servicos-especiais/Composicao%20analitica%20de%20servicos%20especiais-11-25.pdf | "407406 REMOCAO DE PINTURA LATEX M2 [...] Servente H 0,4000" |
| F10 | CDHU, composições padrão, data-base 05/2026: https://stor.cdhu.sp.gov.br/sites-portais/publico/DOCUMENTOS/transparencia/licitacoes/tabelas-composicao/tabela-de-composicao-analitica-de-servicos-padrao/tabela-de-composicao-analitica-de-servicos-padrao-05-26.pdf | "003314 TRATAMENTO DE TRINCAS-JUNTA DE MASTIQUE ACRILICO" |
| F11 | Memorial de Leme-SP (reproduz critérios e tempos CDHU): https://www.leme.sp.gov.br/assets/files/licitacoesarquivos/2f3029112c715c108f814215ecde1fb3.pdf | "com batente, pela área da peça multiplicada por 3 (três)"; "(03.10.140) [...] pintor para 1 metro quadrado: 0,2 hora" |
| F12 | Anexo de Maceió-AL (composição a partir da ORSE 7725): https://www.licitacao.maceio.al.gov.br/baixar/anexo/1195/3927 | "Remoção de pintura látex (raspagem e/ou lixamento e/ou escovação) [...] SERVENTE H 0,40" |
| F13 | Coral, boletim Fundo Preparador Base Água: https://prdakzodecodocumentssa.blob.core.windows.net/public/tds/cr/br/pt/bt__fundo_preparador_base_agua.pdf | "Até 55 m²/demão/galão 3,6 L"; "água e água sanitária em partes iguais [...] Espere 6 horas" |
