# Composição de custos de pintura (R3, R4, R6)

Consulta em 28/12/2026. Os dados estão em [`dados-referencia.json`](dados-referencia.json).

Marcas usadas: **[FONTE]** fato lido em fonte, **[PRÁTICA]** uso de mercado sem fonte
primária, **[REC]** recomendação desta pesquisa.

## 1. Modelo de cálculo

```
Custo direto = Materiais + Mão de obra + Extras
```
Sobre ele entram três percentuais editáveis: despesas, lucro e imposto.

### 1.1 Áreas (m²)

| Superfície | Fórmula |
|---|---|
| Paredes de um cômodo | `2 × (comprimento + largura) × pé-direito − Σ vãos` |
| Teto | `comprimento × largura` |
| Fachada | `Σ (largura do pano × altura) − Σ vãos` |
| Vão | `largura × altura × quantidade` |
| Porta ou janela pintada | `largura × altura × número de faces` (editável) |
| Metal, piso, outros | área digitada |

**Vãos.** [FONTE] Os cadernos técnicos do SINAPI mandam descontar todos os vãos
(portas, janelas etc.):
[Caderno de Pintura Interna](https://www.caixa.gov.br/Downloads/sinapi-cadernos-tecnicos/SINAPI-CT-PINTURA-INTERNA.pdf).
[PRÁTICA, não confirmada em fonte] Parte do mercado não desconta vãos pequenos
(em geral até 2 m²) para compensar recortes.

[REC] Descontar a área inteira de cada vão. É o critério da mesma fonte dos
coeficientes e é o mais fácil de explicar ao cliente. Se os vãos forem maiores que a
área bruta, mostrar erro (não zerar).

### 1.2 Materiais

Para cada insumo, somar todos os ambientes **antes** de converter em embalagens:

```
Q = Σ área × demãos × consumo_por_demão × (1 + perda)
```

- `consumo_por_demão` em L, kg ou unidade por m². Padrão: coeficiente SINAPI dividido
  pelas demãos da composição.
- [FONTE] O coeficiente SINAPI já inclui as perdas normais de obra (só não inclui
  furto ou roubo):
  [Metodologias e Conceitos, 11ª ed.](https://www.caixa.gov.br/Downloads/sinapi-metodologia/Livro_SINAPI_Metodologias_Conceitos.pdf).
  Por isso `perda` padrão é **0%** quando o consumo vem do SINAPI.
- [REC] Se o usuário informar o rendimento da lata (R, em m²/L por demão):
  `consumo_por_demão = 1 / R` e perda padrão de 10% (valor sem fonte, editável).
  Atenção: alguns fabricantes informam m² **acabado** (já com 2 a 3 demãos), e não por
  demão. A tela precisa perguntar qual dos dois é.

### 1.3 Embalagens inteiras

Escolher as quantidades inteiras `n` que cubram `Q` pelo **menor custo**:

```
minimizar Σ n_k × preço_k   sujeito a   Σ n_k × volume_k ≥ Q
```

- Empate: menor volume total; persistindo, menos embalagens.
- Implementação: trabalhar em inteiros (decilitros: 180, 36, 9). Com três tamanhos,
  basta testar todas as combinações até `ceil(Q / volume)`.
- [FONTE] 18 L, 3,6 L e 0,9 L (a loja lista também 20 L) para a
  [Suvinil Toque Fosco](https://loja.suvinil.com.br/produto/suvinil-toque-fosco).
  Tamanhos de massa, textura, selador, esmalte, verniz e argamassa não foram
  confirmados: o usuário informa.
- Sem embalagem definida: arredondar `Q` para cima, à unidade inteira (L, kg, un).
- O SINAPI publica preço por L ou kg, não por lata. Se só houver esse preço, usar
  `preço da embalagem = preço unitário × volume` e rotular como **estimativa**. No
  varejo, a lata pequena tende a custar mais por litro [PRÁTICA].

### 1.4 Mão de obra (um dos dois modos por serviço)

```
Por hora:  horas_função = Σ área × coef_h_m2 × (demãos / demãos_padrão)
           custo = Σ horas_função × valor_hora_função
Por m²:    custo = área × preço_m²
```

- [FONTE] O custo horário do SINAPI (composições 88310 pintor e 88316 servente) já
  contém encargos sociais e "encargos complementares" (EPI, transporte, alimentação,
  ferramentas, exames). Em SP, 11/2026, sem desoneração: pintor R$ 38,83/h, servente
  R$ 32,18/h; encargos sociais de horista 115,01%.
- [REC] Com o valor do SINAPI, não lançar EPI de novo nos extras. Se o usuário digitar o
  próprio valor por hora ou por m², avisar que ele deve já incluir encargos e EPI.
- O preço por m² é sempre digitado. Nenhum preço de mercado por m² foi confirmado.

### 1.5 Extras

Linhas `quantidade × preço unitário`: andaime (aluguel), montagem e desmontagem,
deslocamento, mobilização, outros.

[FONTE] SINAPI 11/2026, SP (os 27 estados estão no JSON):

| Código | Item | Unidade | R$ |
|---|---|---|---|
| 20193 (insumo) | Aluguel de andaime fachadeiro | m² × mês | 21,00 |
| 10527 (insumo) | Aluguel de andaime torre, sem montagem | m de torre × mês | 28,00 |
| 97063 (composição) | Montagem e desmontagem do fachadeiro | m² | 26,69 |
| 97064 (composição) | Montagem e desmontagem de torre | m | 37,65 |

[REC] Deslocamento é digitado. Trabalho em altura tem exigências de segurança
(treinamento e proteção contra quedas) que esta pesquisa não analisou.

### 1.6 Despesas, lucro e imposto

```
CD = M + MO + E
D  = CD × despesas%              (base: custo direto)
L  = (CD + D) × lucro%           (base: custo direto + despesas)
S  = CD + D + L
P  = S / (1 − imposto%)          (imposto por dentro; exigir imposto% < 100%)
I  = P − S                       (equivale a P × imposto%, a menos de 1 centavo)
```

- **Lucro sobre custo, não sobre o preço.** Com lucro `l` sobre o custo, a margem sobre
  o preço (antes do imposto) é `l / (1 + l)`: 20% sobre o custo dão 16,67% do preço.
  O rótulo na tela deve ser "Lucro (% sobre o custo)".
- **Padrões:** despesas 4,00% e lucro 7,40%. [FONTE] São os valores médios de
  administração central e lucro para construção de edifícios no Acórdão TCU 2622/2013,
  lidos em [anexo municipal que reproduz a tabela](https://riodoscedros.sc.gov.br/uploads/sites/444/2021/12/2151184_Anexo_III___Calculo_do_BDI.pdf)
  (a página do TCU não carregou). São referência de **obra pública**, não de pintor.
- **Imposto:** padrão 0%, sem fonte, com aviso para conferir. Regimes não foram
  pesquisados. [PRÁTICA] O MEI paga valor fixo mensal, que não é percentual por
  orçamento; Simples e autônomo devem informar a alíquota com o contador.
- Não há BDI separado: esses três percentuais cumprem o papel dele. Não somar um BDI por
  cima.

### 1.7 Arredondamento e consistência [REC]

"Arredondar" é sempre **meio para cima**, calculado em decimal ou inteiro, nunca com o
`float` direto (671,30 × 5% = 33,565 deve dar **33,57**; em ponto flutuante dá 33,56).

| Passo | Regra |
|---|---|
| Área líquida de cada superfície | 2 casas |
| Quantidade `Q` de cada insumo, já somada | 4 casas; é a usada para escolher embalagens |
| Horas por função, já somadas | 2 casas |
| Cada linha em R$ | centavos |
| M, MO, E, CD | soma das linhas já arredondadas |
| D, L, P | arredondar cada um; `I = P − S` |

- Dinheiro em centavos inteiros. Tela, PDF e orçamento salvo leem o mesmo resultado.
- O orçamento salvo guarda **os preços, coeficientes, percentuais e a referência usados**.
  Atualizar a tabela não pode mudar orçamento salvo.
- **Preço ausente** é `null`: a linha aparece como "pendente", o total vira "total
  parcial" e o PDF final fica bloqueado até preencher. Zero só se o usuário digitar.

## 2. Catálogo

[FONTE] Coeficientes do SINAPI 11/2026, relatório analítico. Consumo e horas são o
**total das demãos indicadas**, por m². A última coluna é o custo direto da composição em
SP (material + mão de obra, sem lucro nem imposto), só para conferência.

| id | SINAPI | Demãos | Consumo por m² (insumo) | Horas por m² | R$/m² SP |
|---|---|---|---|---|---|
| **Acabamentos (10)** | | | | | |
| `pintura-parede-interna` | 88489 | 2 | 0,2285 L (7356) | pintor 0,1631; servente 0,0544 | 15,38 |
| `pintura-teto` | 88488 | 2 | 0,2285 L (7356) | pintor 0,227; servente 0,0757 | 18,54 |
| `pintura-parede-externa` | 95626 | 2 | 0,20615 L (7356) | pintor 0,2866; servente 0,0468 | 19,20 |
| `textura-interna` | 95305 | 1 | 1,1074 kg (38877) | pintor 0,1541; servente 0,0514 | 16,07 |
| `textura-externa` | 88423 | 1 | 2,2609 kg (38877) | pintor 0,1525; servente 0,0249 | 23,97 |
| `esmalte-madeira` | 102219 | 2 | 0,1403 L (7311) + 0,014 L (5318) | pintor 0,3805 | 21,34 |
| `esmalte-metal` | 100758 | 2 | 0,32683 L (7311) + 0,032683 L (5318) | pintor 1,0049 | 54,34 |
| `verniz-madeira` | 102213 | 2 | 0,1804 L (10481) + 0,0271 L (5318) | pintor 0,4718 | 25,53 |
| `pintura-piso` | 102491 | 2 | 0,427 L (7348) + 0,16 L (6085) + 0,01 fita (12815) | pintor 0,275; servente 0,115 | 25,51 |
| `impermeabilizante` | 98555 | 3 | 3,4615 kg (135) | impermeabilizador 0,6039; ajudante 0,1362 | 38,35 |
| **Preparos (8)** | | | | | |
| `selador-interno` | 88485 | 1 | 0,1666 L (6085) | pintor 0,0666; servente 0,0222 | 5,21 |
| `selador-externo` | 88415 | 1 | 0,29472 L (6085) | pintor 0,0566; servente 0,0092 | 5,88 |
| `massa-corrida` | 88497 | 2 | 1,3389 kg (43626) + 0,0802 lixa (3767) | pintor 0,361; servente 0,1203 | 23,20 |
| `massa-acrilica` | 96135 | 2 | 1,3871 kg (43651) + 0,08287 lixa (3767) | pintor 0,6344; servente 0,1036 | 37,78 |
| `lixamento-madeira` | 102193 | 1 | 0,4 lixa (3767) | pintor 0,0541 | 2,62 |
| `fundo-madeira` | 102197 | 1 | 0,49608 L (43653) + 0,0276 L (5318) + 0,4 lixa (3767) | pintor 0,2806 | 31,18 |
| `lixamento-metal` | 100717 | 1 | 0,4 lixa (3768) | pintor 0,24289 | 11,00 |
| `fundo-metal` | 100722 | 1 | 0,15107 L (7307) + 0,015107 L (5318) | pintor 0,50244 | 26,88 |

Tintas standard: parede e teto internos podem usar o insumo 35692 (0,2367 L/m² em 2
demãos; composições 104642 e 104640), com a mesma mão de obra.

Conferência feita: coeficientes × preços de SP reproduzem o custo publicado das 18
composições com diferença de até R$ 0,03 (arredondamento).

**Parede nova e repintura** são combinações, não serviços novos [REC]:

| Caso | Itens |
|---|---|
| Parede nova interna | selador-interno + massa-corrida + pintura-parede-interna |
| Repintura interna | pintura-parede-interna (lixamento e correções como extra) |
| Parede nova externa | selador-externo + massa-acrilica (opcional) + pintura-parede-externa |
| Madeira | lixamento-madeira + fundo-madeira + esmalte-madeira |
| Metal | lixamento-metal + fundo-metal + esmalte-metal |

## 3. Regionalização (SINAPI)

- [FONTE] Último mês publicado em 28/12/2026: **novembro/2026**, emitido em 11/12/2026.
  O arquivo de dezembro respondeu 404.
- [FONTE] Pacote mensal nacional:
  [`SINAPI-2026-11-formato-xlsx.zip`](https://www.caixa.gov.br/Downloads/sinapi-relatorios-mensais/SINAPI-2026-11-formato-xlsx.zip)
  (cerca de 16 MB). O arquivo "Referência" traz preços de insumos e custos de composições
  para as 27 UFs, com e sem desoneração, e o relatório analítico. A localidade é a
  capital.
- [FONTE] O livro de metodologia permite reproduzir dados "desde que citada a fonte".
  A frase se refere ao livro; **não foi localizada licença específica dos relatórios
  mensais**.
- **Dá para embarcar um recorte?** Sim, tecnicamente: o JSON já traz os insumos de
  pintura e a mão de obra nas 27 UFs. [REC] Embarcar, citando "SINAPI/Caixa/IBGE,
  referência 11/2026, sem desoneração". A falta de licença específica é um risco que o
  responsável pelo projeto deve aceitar.
- [FONTE] Preço em branco significa que não houve coleta mínima na UF. No recorte há um
  caso (insumo 135, argamassa polimérica, no AM): fica `null`. `pct_as` indica custo
  obtido com preço de São Paulo.
- Localização (R4) [REC]: GPS ou CEP servem só para escolher a UF; a UF escolhe a coluna
  de preços.
- O SINAPI é referência de obra, não preço de loja. Exibir como "tabela de referência",
  com mês e UF, e deixar editar (R6).
- O download da Caixa exige cookie de sessão e não há indicação de API. [REC] Atualizar o
  recorte no repositório, não buscar pelo navegador do usuário.

## 4. Exemplos para os testes

**Todos os preços, consumos, produtividades e percentuais abaixo são FICTÍCIOS.** São
gabaritos de fórmula, não referências. As contas foram feitas à mão e conferidas com uma
calculadora avulsa (não com código da aplicação).

### Exemplo 1: cômodo simples (mão de obra por hora)

Entrada: 4,00 × 3,00 m, pé-direito 2,50 m; porta 0,80 × 2,10; janela 1,50 × 1,00.
Paredes e teto com a mesma tinta, 2 demãos, 0,1000 L/m² por demão, perda 10%.
Latas: 18 L R$ 300,00; 3,6 L R$ 80,00; 0,9 L R$ 30,00. Pintor 0,18 h/m² (total) a
R$ 40,00/h; servente 0,05 h/m² a R$ 30,00/h. Deslocamento 2 × R$ 25,00.
Despesas 5%, lucro 10%, imposto 0%.

1. Paredes: 2 × (4 + 3) × 2,50 = 35,00; vãos 1,68 + 1,50 = 3,18; líquida **31,82**.
2. Teto **12,00**. Total **43,82 m²**.
3. Q = 43,82 × 2 × 0,1 × 1,10 = **9,6404 L**.
4. Opções: 3×3,6 = 10,8 L por 240,00; 2×3,6 + 3×0,9 = 9,9 L por 250,00; 1×18 por 300,00.
   Escolha **3 × 3,6 L = M 240,00** (mesmo sobrando mais tinta).
5. Pintor: 43,82 × 0,18 = 7,8876 → 7,89 h × 40 = 315,60. Servente: 43,82 × 0,05 =
   2,191 → 2,19 h × 30 = 65,70. **MO 381,30**.
6. **E 50,00**. CD = **671,30**.
7. D = 671,30 × 5% = 33,565 → **33,57**. L = 704,87 × 10% = 70,487 → **70,49**.
8. I = 0,00. **Total R$ 775,36**.

### Exemplo 2: fachada com andaime (mão de obra por m²)

Entrada: fachada 10,00 × 6,00 m; 4 janelas 1,20 × 1,00; 1 porta 0,90 × 2,10. Selador 1
demão, 0,12 L/m²; tinta 2 demãos, 0,10 L/m²; perda 10% nos dois. Selador: 18 L R$ 180,00;
3,6 L R$ 45,00. Tinta: 18 L R$ 360,00; 3,6 L R$ 90,00; 0,9 L R$ 30,00. Mão de obra
R$ 20,00/m² (cobre as duas etapas). Andaime 60 m² × 1 mês × R$ 15,00; montagem 60 m² ×
R$ 12,00; deslocamento R$ 80,00. Despesas 4%, lucro 8%, imposto 0%.

1. Bruta 60,00; vãos 4,80 + 1,89 = 6,69; líquida **53,31 m²**.
2. Selador Q = 53,31 × 1 × 0,12 × 1,10 = 7,03692 → **7,0369 L** → 2 × 3,6 L = **90,00**.
3. Tinta Q = 53,31 × 2 × 0,10 × 1,10 = **11,7282 L**. Atenção: 3×3,6 + 1×0,9 = 11,7 L
   **não cobre**. Menor custo: 3×3,6 + 2×0,9 = 12,6 L = **330,00** (4×3,6 ou 1×18
   custam 360,00).
4. M = **420,00**. MO = 53,31 × 20 = **1.066,20**.
5. E = 900,00 + 720,00 + 80,00 = **1.700,00**. CD = **3.186,20**.
6. D = 127,448 → **127,45**. L = 3.313,65 × 8% = 265,092 → **265,09**.
7. **Total R$ 3.578,74**.

### Exemplo 3: embalagens mistas, imposto e preço pendente

Entrada: 187,00 m² de parede, 2 demãos, 0,10 L/m², perda 5%. 18 L R$ 350,00; 3,6 L
R$ 90,00; 0,9 L R$ 28,00. Pintor 0,20 h/m² a R$ 35,00/h. Deslocamento 4 × R$ 30,00.
Despesas 5%, lucro 12%, imposto 6%.

1. Q = 187 × 2 × 0,10 × 1,05 = **39,27 L**.
2. 2×18 + 1×3,6 = 39,6 L = **790,00** (2×18 + 4×0,9 = 812,00; 1×18 + 6×3,6 = 890,00;
   3×18 = 1.050,00).
3. Pintor 187 × 0,20 = 37,40 h × 35 = **1.309,00**. E = **120,00**. CD = **2.219,00**.
4. D = **110,95**. L = 2.329,95 × 12% = 279,594 → **279,59**. S = **2.609,54**.
5. P = 2.609,54 / 0,94 = 2.776,1064 → **R$ 2.776,11**. I = **166,57**.

**3b, preço pendente:** acrescentar "lixa, 10 un, preço `null`". Esperado: linha
"pendente"; total parcial R$ 2.776,11; orçamento marcado como incompleto; PDF final
bloqueado; a lixa **não** entra como R$ 0,00.

## 5. PDF e Código de Defesa do Consumidor

[FONTE] [CDC, Lei 8.078/1990](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm)
(lido em resumo automático da página oficial, não transcrito na íntegra):

- art. 39, VI: não executar serviço sem orçamento prévio e autorização expressa;
- art. 40: discriminar mão de obra, materiais e equipamentos, condições de pagamento e
  datas de início e término;
- art. 40, § 1º: validade de 10 dias do recebimento, salvo combinação em contrário;
- art. 40, § 2º: aprovado, só muda por negociação entre as partes;
- art. 40, § 3º: o cliente não responde por serviço de terceiro fora do orçamento.

O PDF deve ter [REC]:

1. Prestador (nome, CPF/CNPJ, contato), cliente, endereço da obra, número e data.
2. Ambientes, áreas, vãos descontados, serviços e demãos.
3. Materiais (quantidade, embalagens, marca se houver), mão de obra e equipamentos, cada
   um com preço unitário e subtotal.
4. Uma linha "Despesas, impostos e lucro" = `P − CD`, para a soma fechar no total.
5. Total, **condições de pagamento**, **início e término previstos**, **validade** (padrão
   10 dias) e espaço para aprovação.
6. O que está incluído e o que não está; quem fornece o material; regra para serviço
   extra.
7. Origem e data dos preços (R6); estimativas identificadas. Nunca incluir chave de API.

Condições de pagamento e datas devem ser campos obrigatórios antes de gerar o PDF.

Em 29/12/2026, o usuário decidiu deixar o campo de aprovação fora do PDF do orçamento.

## 6. O que não foi confirmado

- Licença específica para redistribuir os relatórios mensais do SINAPI.
- Preço de mercado por m² e preço de lata em loja.
- Tamanhos de embalagem fora o produto Suvinil citado; boletim técnico da Coral.
- Critério de mercado para vãos pequenos; perda de 10% para rendimento de fabricante.
- Tributação por regime (MEI, Simples, autônomo).
- Texto integral do art. 40 do CDC e página original do Acórdão TCU 2622/2013.
- Normas ABNT não foram consultadas.
- Fachada de prédio alto, balancim e trabalho em altura não foram tratados.
