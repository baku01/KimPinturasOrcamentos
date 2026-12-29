# Estimativa visual, custo do dia, prazo, reserva, compras e preço

Consulta em **28/12/2026** (vale para todas as fontes). Complementa
[`composicao-custos.md`](composicao-custos.md) e não o repete.

Classes: **oficial** (lei, norma, SINAPI, órgão público), **fabricante**, **estimativa**
(cálculo meu sobre fonte, fonte comercial ou estudo de outro contexto), **hipótese** (sem
fonte; raciocínio dito). "F1…" aponta para a seção 8. Toda hipótese deve ser editável.

## 1. Tamanhos para estimativa visual

### 1.1 Cômodos (m, pé-direito na tabela 1.2)

P, M e G são o meio de cada terço da distribuição de áreas do CB3E (percentis 17, 50 e
83, interpolados nas tabelas 12, 15 e 16 de F1). **Área: estimativa. Comprimento × largura:
hipótese** (proporção escolhida, respeitando as larguras mínimas de F2).

| id | Nome | C × L | Área piso | Área na fonte | ± paredes | ± teto/piso | Classe |
|---|---|---|---|---|---|---|---|
| `quarto-p` | Quarto pequeno | 2,90 × 2,40 | 6,96 | 7,1 | 15% | 20% | estimativa |
| `quarto-m` | Quarto médio | 3,35 × 2,80 | 9,38 | 9,4 | 15% | 20% | estimativa |
| `quarto-g` | Quarto grande | 3,95 × 3,20 | 12,64 | 12,6 | 15% | 20% | estimativa |
| `sala-p` | Sala pequena | 4,80 × 2,85 | 13,68 | 13,6 | 20% | 30% | estimativa |
| `sala-m` | Sala média | 5,45 × 3,40 | 18,53 | 18,5 | 20% | 30% | estimativa |
| `sala-g` | Sala grande | 6,65 × 4,10 | 27,27 | 27,3 | 20% | 30% | estimativa |
| `cozinha-p` | Cozinha pequena | 3,20 × 2,00 | 6,40 | 6,4 | 15% | 25% | estimativa |
| `cozinha-m` | Cozinha média | 3,60 × 2,25 | 8,10 | 8,1 | 15% | 25% | estimativa |
| `cozinha-g` | Cozinha grande | 4,25 × 2,70 | 11,48 | 11,5 | 15% | 25% | estimativa |
| `banheiro-p` | Banheiro pequeno | 2,20 × 1,10 | 2,42 | — | 25% | 35% | hipótese |
| `banheiro-m` | Banheiro médio | 2,40 × 1,40 | 3,36 | — | 25% | 35% | hipótese |
| `banheiro-g` | Banheiro grande | 3,00 × 1,80 | 5,40 | — | 25% | 35% | hipótese |
| `corredor` | Corredor | 3,00 × 0,90 | 2,70 | — | 30% | 35% | hipótese |
| `garagem-1` | Garagem, 1 carro | 5,00 × 3,00 | 15,00 | vaga 2,20 × 4,50 (F6) | 30% | 35% | hipótese |
| `garagem-2` | Garagem, 2 carros | 5,00 × 5,50 | 27,50 | idem | 30% | 35% | hipótese |

- **Viés do CB3E:** apartamentos novos à venda em 2013–2014. Casas antigas tendem a ser
  maiores.
- **Divergência dentro de F1:** o texto diz que mais de 70% dos quartos têm 8 a 12 m²; a
  tabela 12 soma 52% (15.545 de 29.748). Usei a tabela.
- **Banheiro, corredor e garagem:** nenhuma área típica encontrada. Banheiro parte da
  largura mínima de 1,10 m (F2).
- **Banheiro e cozinha costumam ter azulejo:** perguntar "até que altura é azulejo?" e
  usar `altura pintada = pé-direito − altura do azulejo`. Sem esse dado, a área de parede
  sai muito maior que a real.

### 1.2 Pé-direito

| id | Valor | Classe | Base |
|---|---|---|---|
| `pe-direito` | **2,60 m** (±5%) | hipótese | Mínimos: 2,50 m na NBR 15575 (não reaberta aqui) e 2,55 m no Minha Casa Minha Vida (F3). Construção real costuma ficar no mínimo ou pouco acima |

### 1.3 Portas, janelas, portões e grades (largura × altura, m)

| id | Padrão | Outras opções | Classe | Base |
|---|---|---|---|---|
| `porta-interna` | 0,80 × 2,10 | 0,60; 0,70; 0,90 | oficial (0,80) / estimativa | F3, F4 |
| `porta-banheiro` | 0,60 × 2,10 | 0,70 | estimativa | F4 |
| `janela-quarto` | 1,50 × 1,00 | 1,20 × 1,00 | estimativa | largura mediana de 1,46 m calculada da tabela 14 de F1; tamanho em F4 |
| `janela-sala` | 2,00 × 1,20 | 1,50 × 1,20 | estimativa | F4; F1 aponta 1,4 a 2,2 m em quatro de cinco regiões |
| `janela-cozinha` | 1,20 × 1,00 | 1,00 × 1,00 | hipótese | tamanho comercial (F4) |
| `janela-banheiro` | 0,60 × 0,60 | 0,80 × 0,80 | hipótese | tamanho comercial |
| `portao-garagem-1` | 2,50 × 2,10 | 3,00 × 2,40 | estimativa | F5 (site comercial) |
| `portao-garagem-2` | 4,50 × 2,30 | 4,00 a 5,00 | estimativa | F5 |
| `portao-pedestre` | 1,00 × 2,10 | — | hipótese | porta um pouco mais larga |
| `grade-janela` | igual à janela | — | hipótese | grade cobre o vão |

**Em aberto:** quanto multiplicar o vão para pintar porta com batente, grade e portão
vazado (faces e cheios/vazios). Até haver fonte, usar o "número de faces" editável que o
app já tem (porta: 2; grade: 1).

### 1.4 Como a incerteza se soma

```
u_total = Σ(área_i × u_i) / Σ(área_i)      (ambiente medido: u_i = 0)
```

Média ponderada pela área, **hipótese conservadora**: o mesmo profissional, olhando o mesmo
imóvel, tende a errar para o mesmo lado. A soma quadrática (`√Σ(área_i·u_i)² / Σárea_i`)
estreitaria a faixa supondo erros independentes, o que não se sustenta aqui.

## 2. Custo do dia

### 2.1 Dias e horas

| id | Padrão | Faixa | Classe | Base |
|---|---|---|---|---|
| `jornada-h` | **8 h/dia** | 6–10 | oficial | F7. Desde 16/12/2026 o teto do empregado é 42 h/semana com 2 folgas; 40 h a partir de 16/12/2027 |
| `dias-remunerados-mes` | **20** | 16–22 | hipótese | 2027 tem 261 dias de semana e 6 feriados nacionais neles = 255, ou 21,2/mês (cálculo; F8). Sobra margem para visitas e dias sem serviço |

**Horas produtivas, sem contar duas vezes.** Os coeficientes de hora do SINAPI já incluem
esperas, pausas, atrasos de início e fim e almoço esticado (F9). Portanto
`dias = horas SINAPI ÷ 8`, **sem** descontar "tempo produtivo" de novo. Chuva e paradas
longas não estão incluídas (F9).

### 2.2 Três coisas diferentes

| Componente | O que é | Como entra |
|---|---|---|
| Remuneração | pagamento pelo trabalho (pró-labore, F19) | `remuneração mensal ÷ dias` ou diária digitada |
| Despesas operacionais | o que se paga mesmo sem obra: DAS, ferramentas, reposição, telefone | `soma mensal ÷ dias` |
| Lucro | o que sobra para o negócio, além da remuneração | percentual sobre o custo (padrão atual 7,4%) |

```
dia_pintor  = remuneração_mês / dias_mês          (ou diária digitada)
custo_dia   = dia_pintor + Σ diárias_ajudantes + transporte + alimentação
fixas_dia   = despesas_mensais / dias_mês
```

A diária do ajudante não tem padrão: o pintor digita. O SINAPI (servente) é referência de
obra com encargos, não diária de mercado.

### 2.3 Imposto do MEI, Simples e autônomo

Pintor de parede independente (CNAE 4330-4/04) pode ser MEI, com ISS (F18).

| DAS-MEI (serviços) | 2026 | 2027 | Classe |
|---|---|---|---|
| INSS (5% do salário mínimo) | R$ 81,05 | R$ 87,15 | oficial (cálculo: 5% × R$ 1.743, F15) |
| ISS | R$ 5,00 | R$ 5,00 | oficial (F16, F17) |
| CBS + IBS | — | R$ 1,00 | oficial (F17) |
| **Total por mês** | **R$ 86,05** (F16) | **R$ 93,15** (soma minha) | estimativa |

- Há sites que publicam R$ 92,15 para 2027 (sem CBS/IBS; vistos só no resumo de busca).
  Recomendo R$ 93,15, pelo anexo da LC 214 (F17), e **conferir na guia emitida**.
- O pagamento de janeiro/2027 ainda é o de dezembro/2026 (R$ 86,05).
- **MEI:** DAS vai em despesas mensais; `imposto% = 0`.
- **Simples e autônomo:** não fixar alíquota no código; o usuário informa a do contador.
  Se pintura avulsa cai no Anexo III ou IV do Simples **não foi confirmado**. INSS e IR do
  autônomo pessoa física não foram pesquisados.

## 3. Reserva para imprevistos

**Padrão: 10% (faixa 0–20%), sobre o custo direto. Classe: hipótese apoiada em fonte de
reforma.** Nenhuma fonte encontrada trata de pintura.

| Referência | Valor | Contexto | O que diz sobre 10–15% |
|---|---|---|---|
| TCU 2622/2013, parcela "risco" (F20) | 0,97 / 1,27 / 1,27% | obra pública nova, com projeto | **Não confirma.** Não serve de base para 10–15% |
| HUD 203(k), EUA (F21) | 10% a 20% (imóvel com 30 anos ou mais) | reforma de casa existente | Compatível |
| AACE 18R-97 (F22) | precisão classe 5: −20 a −50% / +30 a +100% | indústria de processo | Faixa de erro da estimativa é outra coisa que a reserva |

### Para não somar três vezes

| Incerteza | Onde fica | Onde **não** fica |
|---|---|---|
| Perda e sobra de tinta, retoque | no coeficiente SINAPI (F11 inclui uma camada de retoque) | nem em `perda%`, nem na reserva |
| Medida aproximada | na **faixa** de preço (±u) | nem na reserva |
| Problema já visto (mofo, descascando) | serviço próprio na lista | nem na reserva, nem em multiplicador |
| Problema escondido, retrabalho, viagem extra | **reserva** | — |
| Umidade ativa | alerta e exclusão escrita na proposta | a reserva não cobre |

A reserva não incide sobre material comprado pelo cliente. Não aparece na proposta.

## 4. Equipe e prazo

| Evidência | Classe | Fonte |
|---|---|---|
| Eficiência máxima pede 250–300 ft² (23–28 m²) por profissional | estimativa (obra nos EUA) | F23 |
| 200–300 ft² (19–28 m²) quase não afeta; abaixo disso cai a produção | estimativa | F24 |
| Equipe acima do previsto pode antecipar o fim, mas o custo extra pode não se pagar | estimativa | F24 |

Não achei curva de perda aplicável a pintura residencial. **Regra proposta (hipótese):**

```
n_max = max(2, teto(área de piso em obra / 20 m²))
E(n)  = 1 + 0,8 × (min(n, n_max) − 1)          1 → 1,0 · 2 → 1,8 · 3 → 2,6
dias  = max( h_pintor / (8 × E(nº pintores)),
             (h_pintor + h_ajudante) / (8 × E(nº total)) )
arredondar para cima a cada 0,5 dia
custo = Σ diárias × dias                        (quem passa de n_max também é pago)
```

- Os 20 m² arredondam o piso de F24. O mínimo de 2 permite pintor + ajudante em um cômodo.
- A primeira parcela do `max` impede que o ajudante "faça o trabalho" do pintor.
- Sem ajudante, as horas de servente vão para o pintor (hipótese).
- Exemplo, 100 m² de parede (h_pintor 16,31; h_ajudante 5,44), com `n_max` ≥ 3: 1 pintor =
  3 dias; 1 pintor + 1 ajudante = 2,5; 2 pintores + 1 ajudante = 1,5.

### Prazo ≠ trabalho

| Regra | Valor | Classe |
|---|---|---|
| Tinta acrílica: toque 2 h, entre demãos 4 h, final 12 h | 2 demãos cabem no mesmo dia; ambiente libera no dia seguinte | fabricante (F14) |
| Com massa: somar 1 dia ao prazo (secar e lixar) | `prazo = dias + 1` | hipótese |
| Massa, selador, esmalte: tempos de secagem | **em aberto** (ler o produto) | — |
| Chuva em serviço externo | avisar; não calcular | — |

## 5. Lista de compras e consumíveis

### 5.1 O que o SINAPI já embute (não somar de novo)

| Já está em | Itens |
|---|---|
| Hora do pintor (88310), kit de ferramentas, R$ 2,08/h em SP (F10) | rolos de lã e espuma, trinchas 1" e 2", bandeja, extensor, fita crepe, lona plástica, estopa, aguarrás, espátulas, desempenadeiras, suporte de lixa, lixadeira, escadas, balancim, balde |
| Hora com encargos complementares (ver `composicao-custos.md` 1.4) | EPI, transporte, alimentação, exames |
| Composições de massa e de preparo de madeira/metal | lixa (folha) |
| Composição de pintura 88489 (F11) | só tinta (com retoque) e mão de obra: **não** tem selador nem massa |

**Regra por modo:**

| Modo de mão de obra | Consumíveis e ferramentas | Transporte e alimentação |
|---|---|---|
| Preço-hora SINAPI | já dentro: não cobrar; a lista mostra só quantidades | já dentro (básico) |
| Diária do pintor (novo) | cobrar a lista abaixo, se o pintor fornece | cobrar pelo perfil; se houver o extra "deslocamento" (R13), ele substitui o transporte |

Nos dois modos o **coeficiente de horas** do SINAPI continua válido; muda só o preço.

### 5.2 Quantidades (arredondar para cima; preço sempre digitado ou pesquisado)

| id | Item | Fórmula | Classe | Base |
|---|---|---|---|---|
| `lixa-massa` | lixa 120 (un) | `área × 0,0401 × demãos de massa` | oficial | F11 |
| `lixa-madeira-metal` | lixa (un) | `área × 0,4` | oficial | `dados-referencia.json` |
| `lixa-repintura` | lixa 120 (un) | `área × 0,04` | hipótese | uma passada leve, como uma demão de massa |
| `fita` | rolo 50 m (F13) | `metros × 1,10 / 50`; metros = rodapé + contorno de portas e janelas + encontro parede–teto se as cores diferem | hipótese (10% de sobra) | geometria das medidas |
| `lona` | lona ou papel (m²) | `piso × 1,08 + móveis`; reaproveitável | estimativa | F12 (lona em pavimento de concreto) |
| `rolo` | rolo de lã (un) | 1 por pintor e por tipo de tinta; mais 1 a cada 166 h | estimativa | F10: reposição do kit |
| `trincha` | trincha (un) | 1 de 1" e 1 de 2" por pintor por obra | hipótese | idem |
| `rolo-espuma` | rolo de espuma (un) | 1 por pintor quando houver esmalte ou verniz | hipótese | idem |
| `bandeja` | bandeja (un) | ferramenta do pintor, não compra por obra | estimativa | F10: troca a cada 3 meses, para 2 pessoas |
| `solvente` | aguarrás (L) | já no consumo das composições de esmalte, verniz e fundo | oficial | `composicao-custos.md` 2 |

O kit do SINAPI é média contábil de canteiro (por exemplo, pouca fita para casa habitada):
serve de base para custo, não de lista exata.

## 6. Preço: mínimo, recomendado e faixa

Segue a ordem de `composicao-custos.md` 1.6, com a reserva antes do lucro.

```
CD  = Σ custo_dia × dias + materiais inclusos + consumíveis + andaime + deslocamento
F   = fixas_dia × dias        (se não houver despesas cadastradas: F = CD × 4%)
R   = CD × reserva%

mínimo      = (CD + F) / (1 − imposto%)
recomendado = (CD + R + F) × (1 + lucro%) / (1 − imposto%)
faixa       = [ max(mínimo, recomendado com horas e quantidades × (1 − u_total)),
                recomendado com horas e quantidades × (1 + u_total) ]
```

| Regra | Motivo |
|---|---|
| Mínimo = cobre custos e a remuneração desejada, sem reserva nem lucro | abaixo disso o pintor paga para trabalhar ou ganha menos que quer |
| Medidas exatas (`u = 0`): mostrar só mínimo e recomendado | faixa sem incerteza seria inventada |
| Usar os 4% de despesas **ou** as despesas cadastradas, nunca os dois | dupla contagem |
| Sobre o preço digitado: `lucro = preço × (1 − imposto%) − CD − F` | alerta de prejuízo |
| Remuneração efetiva por dia: `dia_pintor + min(0, lucro) / (dias × nº de pintores)` | alerta "nesse valor você recebe R$ X por dia" |

O método é de custo (o markup do Sebrae, F19, embute os percentuais sobre o preço; o app
mantém lucro sobre custo). **Não há preço de mercado por m² confirmado**; não apresentar a
faixa como "preço da região".

### Caso de teste (valores de dinheiro FICTÍCIOS)

Quarto médio (2,80 × 3,35 × 2,60), porta 0,80 × 2,10, janela 1,50 × 1,00, paredes e teto,
1 pintor. Remuneração R$ 4.000/mês em 20 dias; transporte e alimentação R$ 40/dia;
despesas R$ 200/mês; reserva 10%; lucro 7,4%; imposto 0; u = 15%; só mão de obra, material
por conta do cliente.

| Passo | Resultado |
|---|---|
| Paredes líquidas; teto | 28,80 m²; 9,38 m² |
| Horas (88489 e 88488): pintor; total | 6,83 h; 9,10 h |
| Dias: 9,10 / 8 = 1,14 | 1,5 |
| CD; F; R | 360,00; 15,00; 36,00 |
| Mínimo | R$ 375,00 |
| Recomendado: 411,00 × 1,074 | R$ 441,41 |
| Baixo: horas × 0,85 = 1 dia → 294,28 → sobe ao mínimo | R$ 375,00 |
| Alto: horas × 1,15 = 1,5 dia | R$ 441,41 |

O arredondamento em meio dia pesa em serviço pequeno: mostrar os dias junto do preço.

## 7. Em aberto

- Área típica de banheiro, corredor e garagem; proporção dos cômodos.
- Fator de porta com batente, grade e portão vazado.
- Secagem de massa, selador e esmalte.
- Produtividade de pintor autônomo em casa habitada (o SINAPI mede canteiro).
- Anexo do Simples para pintura; tributos do autônomo; lei do feriado de 12/10 não aberta.
- Página oficial do HUD não respondeu; F21 é reprodução de terceiro.
- Valor da NBR 15575 para pé-direito não reaberto; F2 é cópia do anexo publicada por
  terceiro, não a norma vigente comprada.

## 8. Fontes abertas

| id | Fonte e URL | Trecho |
|---|---|---|
| F1 | [CB3E/UFSC, tipologias residenciais, 2015](https://cb3e.ufsc.br/sites/default/files/Relatorio_TipologiasResidenciais.pdf) | "167 empreendimentos […] 11.499 apartamentos divulgados para venda entre 2013 e 2014" |
| F2 | [NBR 15575-1, anexo informativo (cópia)](https://autogestao.unmp.org.br/wp-content/uploads/2014/09/Anexo-G_NBR-15575_1_Requisitos-Gerais.pdf) | "Largura mínima do banheiro: 1,10 m, exceto no box"; "não estabelece dimensões mínimas de cômodos" |
| F3 | [Portaria MCID 725/2023 compilada](https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/portarias/20250805_Portaria_MCID_725_Especificacoes_MCMV_FAReFDS_COMPILADA_rev.pdf) | "Pé-direito: mínimo de 2,55 m"; "Vão livre entre batentes de 0,80 m x 2,10 m" |
| F4 | [Guia de medidas, loja de esquadrias](https://portasejanelasmarilandia.com.br/guias/medidas-padrao-portas-janelas.html) | "Confirme em cada produto qual número é a altura e qual é a largura" |
| F5 | [Magis, portão de garagem](https://solucoesmagis.com/blog/portao-de-garagem/) | "Não há norma que fixe medida de portão residencial" |
| F6 | [SP, Decreto 57.776/2017](https://www.saopaulo.sp.leg.br/iah/fulltext/decretos/D57776.pdf) | "Automóvel 2,20 4,50" |
| F7 | [EC 141/2026](https://www2.camara.leg.br/legin/fed/emecon/2026/emendaconstitucional-141-16-outubro-2026-800062-publicacaooriginal-181622-pl.html) | "não superior a 8 (oito) horas diárias e 40 (quarenta) horas semanais" (transição no art. 6º) |
| F8 | [Lei 10.607/2002](https://www.planalto.gov.br/ccivil_03/leis/2002/l10607.htm) | "1o de janeiro, 21 de abril, 1o de maio, 7 de setembro, 2 de novembro, 15 de novembro e 25 de dezembro" |
| F9 | [SINAPI Metodologias e Conceitos](https://www.caixa.gov.br/Downloads/sinapi-metodologia/Livro_SINAPI_Metodologias_Conceitos.pdf) | "estão considerados […] os esforços de execução dos serviços e as ociosidades inerentes ao trabalho" |
| F10 | [SINAPI Cálculos e Parâmetros, tabela 2.27](https://www.caixa.gov.br/Downloads/sinapi-metodologia/Livro_SINAPI_Calculos_Parametros.pdf) | "Kit de Ferramentas - Família de Pintor […] Total 346,31 2,08" |
| F11 | [SINAPI, Caderno de Pintura Interna](https://www.caixa.gov.br/Downloads/sinapi-cadernos-tecnicos/SINAPI-CT-PINTURA-INTERNA.pdf) | "Não inclui a preparação da superfície com selador e massa corrida"; "uma camada de retoque, além das duas demãos" |
| F12 | [SINAPI 97113, 10/2026 (espelho)](https://orcamentor.com/composicao/97113/) | lona 200 micra, coeficiente 1,08 m² |
| F13 | [SINAPI 102491 (espelho)](https://orcamentor.com/composicao/102491/) | "FITA CREPE ROLO DE *25* MM X 50 M" |
| F14 | [Boletim Suvinil Fosco Completo (cópia em catálogo)](https://api.aecweb.com.br/cls/catalogos/11831/22888/22catalogo-fosco-completo-suvinil.pdf) | "Ao toque: 2 horas / Entre demãos: 4 horas / Final: 12 horas" |
| F15 | [Decreto 13.219/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d13219.htm) | "o valor mensal do salário mínimo será de R$ 1.743,00" |
| F16 | [Agência Sebrae RS, DAS 2026](https://rs.agenciasebrae.com.br/cultura-empreendedora/contribuicao-mensal-do-mei-aumenta-em-2026-e-exige-atencao-dos-empreendedores/) | serviços R$ 86,05; "5% do salário-mínimo" |
| F17 | [LC 214/2025, anexo XXIII](https://www2.camara.leg.br/legin/fed/leicom/2025/leicomplementar-214-16-janeiro-2025-796905-republicacao-anexo-pl.pdf) | 2027–2028: ICMS 1,00; ISS 5,00; CBS 0,994; IBS 0,006 |
| F18 | [Prefeitura de Taubaté, ocupações do MEI](https://taubate.sp.gov.br/secretarias/desenvolvimento-inovacao-e-turismo/sala-do-empreendedor-digital/conteudos/sala-do-empreendedor-digital-ocupacoes-permitidas-ao-mei-tabelas-a-e-b) | "PINTOR(A) DE PAREDE INDEPENDENTE 4330-4/04" |
| F19 | [Sebrae-PR, e-book de precificação](https://api.pr.sebrae.com.br/storage/comunidade/anexos/35656/E-book%20Precifica%C3%A7%C3%A3o%20-%20L%C3%ADvia%20Hubner.pdf) | "o empreendedor receba o pró-labore com valor fixo e mensal" |
| F20 | [Tabela do Acórdão TCU 2622/2013 (anexo municipal)](https://riodoscedros.sc.gov.br/uploads/sites/444/2021/12/2151184_Anexo_III___Calculo_do_BDI.pdf) | "Risco (R) […] 0,97 1,27 1,27" |
| F21 | [HUD Handbook 4000.1, 203(k) (reprodução)](https://claudeforcompliance.com/regs/hud-4000-1-ii-a-8-203k/) | "funds that are set aside to cover unforeseen project costs" |
| F22 | [AACE 18R-97 (cópia)](http://www.anvari.net/Risk%20Analysis/18r-97.pdf) | "-20% to -50% on the low side, and +30% to +100% on the high" |
| F23 | [Watkins et al., IGLC-15, 2007](https://iglcstorage.blob.core.windows.net/papers/attachment-f00025f2-a5ce-4a8e-bf2c-a8dfbd02f33e.pdf) | "craftsmen need between 250-300 ft2" (citando Thomas e Horman, 2006) |
| F24 | [Barnard, Assessing Lost Productivity](https://www.interface-consulting.com/wp-content/uploads/assessing-lost-productivity-final.pdf) | "between 200-300 square feet/worker was acceptable" |
