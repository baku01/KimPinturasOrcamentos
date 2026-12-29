# Viabilidade técnica

Data de todas as consultas e testes: **28/12/2026**. Testes com `curl`, sem chave, com
coordenadas do centro de São Paulo, `Origin: https://example.github.io` e User-Agent
genérico. "Não confirmado" marca o que não foi possível verificar.

## Resumo

| Pergunta | Resposta |
|---|---|
| Lojas próximas sem backend e sem chave | Sim, com OpenStreetMap (Overpass). Cobertura de site e telefone é baixa |
| Ler preços dos sites das lojas | Não. Só abrir o site ou uma busca para o usuário digitar |
| Anthropic do navegador | Sim, com um cabeçalho específico. O fornecedor desaconselha |
| OpenAI do navegador | Sim (CORS aberto). O fornecedor desaconselha |
| Modelos Codex | Não usar. Todos descontinuados; o último desliga em 01/04/2027 |
| PDF no navegador | `pdfmake` |
| GitHub Pages | Sim, com rotas por `#` e CSP em `<meta>` |

## 1. Região e lojas

### 1.1 Serviços

| Serviço | Uso | CORS | Limites e política | Atribuição | Se cair |
|---|---|---|---|---|---|
| `overpass.private.coffee` | lojas | `*` (testado, 200) | Sem limite de taxa; uso comercial permitido; não enviar dados pessoais; sem garantia; avisar antes de passar de 10 req/s [1] | OpenStreetMap | `ovp.dresel.systems` |
| `ovp.dresel.systems/api-sa` | lojas (reserva) | `*` (testado, 200) | Gratuito, sem chave; até 4 consultas paralelas por IP; exige User-Agent ou Referer [2] | OpenStreetMap | link para o mapa |
| `overpass-api.de` | **não usar** | não confirmado | A wiki diz que apps e sites são desencorajados e uso comercial é contra a política [2]. Não respondeu daqui (4 tentativas, timeout) | — | — |
| `nominatim.openstreetmap.org` | cidade → coordenadas e reverso | `*` (testado, 200) | Máx. 1 req/s **somando todos os usuários**; proibido autocompletar; exige Referer ou User-Agent; o app deve poder trocar de serviço [3] | OpenStreetMap (ODbL) | Photon (`photon.komoot.io`, CORS `*` testado; termos não confirmados) |
| `brasilapi.com.br/api/cep/v2` | CEP → cidade, UF e rua (as coordenadas são do centro da cidade) | `*` (testado, 200 e 400) | Termos de uso **não confirmados** (a página de documentação não carregou) | não confirmada | usuário digita a cidade; ViaCEP exigiria mudar código e CSP |
| `viacep.com.br` | alternativa de CEP | `*` (testado, 200) | Gratuito; uso em massa pode ser bloqueado; CEP inexistente devolve `erro` [4]. Não devolve coordenadas | — | — |

Observações dos testes:

- Correção de 28/12/2026: as coordenadas da BrasilAPI são as do centro da cidade, iguais para
  CEPs diferentes (01001-000 e 04094-050). Não servem como posição do CEP: ver a decisão 20.
- Nominatim, em 28/12/2026: a busca por rua achou 3 de 4 ruas testadas; a busca por código
  postal achou 8 de 10 CEPs, mas um deles (07010-000) caiu a cerca de 7 km do centro de
  Guarulhos, onde fica a rua.
- O navegador não permite definir User-Agent. A identificação é o `Referer`, então o
  site não pode usar `no-referrer`.
- Geolocalização por GPS exige HTTPS (o Pages fornece) e permissão. Negada, o fluxo
  segue por CEP ou cidade.

### 1.2 Tags do OpenStreetMap

| Tag | Significado | Categoria no app |
|---|---|---|
| `shop=paint` | loja de tintas [5] | tinta |
| `shop=hardware` | ferragens e insumos de construção, inclusive tintas [5] | material |
| `shop=doityourself` | ferramentas e material para reforma [5] | material |
| `shop=trade` + `trade=building_supplies\|building_materials\|paint` | atacado/varejo de material [6] | material |
| `shop=building_materials` | definição **não confirmada** na wiki; inofensiva na consulta | material |

`shop=trade` sem filtro traz madeireira, aço e água: filtrar por `trade`.

Contato: ler `website`, `contact:website`, `url`; `phone`, `contact:phone`,
`contact:whatsapp` [7]. Ausência é mostrada como "não informado".

```
[out:json][timeout:25];
(nwr["shop"~"^(paint|hardware|doityourself|building_materials)$"](around:R,LAT,LON);
 nwr["shop"="trade"]["trade"~"^(building_supplies|building_materials|paint)$"](around:R,LAT,LON););
out center tags;
```

**Cobertura medida** (uma amostra: raio de 5 km, centro de São Paulo, sem o filtro de
`trade`): 125 resultados; 17 `paint`, 55 `hardware`, 29 `doityourself`, 24 `trade`;
nome em 94 (75%), rua em 110, telefone em 23 (18%), **site em 9 (7%)**. Portanto
"site não informado" será o caso comum, e cidades menores podem ter poucos ou nenhum
resultado (não medido).

Atribuição: exibir "© colaboradores do OpenStreetMap", com link para
`openstreetmap.org/copyright` (ODbL) [8], junto à lista de lojas. Se o PDF trouxer
lojas, incluir a URL por extenso.

Privacidade: arredondar coordenadas para 3 casas (cerca de 100 m) antes de enviar.

## 2. Preços direto dos sites das lojas

Não é viável num site estático. O navegador só deixa a página ler a resposta de outra
origem se ela enviar `Access-Control-Allow-Origin` (CORS). Teste na página inicial:
`telhanorte.com.br` e `suvinil.com.br` responderam 200 **sem** esse cabeçalho;
`leroymerlin.com.br` respondeu 403 ao `curl` (indício de proteção contra robôs).

- `fetch` com `mode: 'no-cors'` devolve resposta opaca, ilegível.
- `iframe` de outra origem não pode ser lido, e há sites que o bloqueiam (`X-Frame-Options`).
- Proxies CORS públicos colocariam um terceiro no caminho: não usar.

Viável sem IA: link "Abrir site" (quando houver) e "Buscar preço neste site", uma busca
comum `https://duckduckgo.com/?q=site:DOMINIO+termo`, sem inventar o padrão de busca de
cada loja (formato não conferido em documentação). Sem site, buscar por nome da loja e
cidade. O usuário digita o preço, que fica com origem = loja, URL (se informar) e data.

## 3. API da Anthropic no navegador

**CORS.** É obrigatório o cabeçalho `anthropic-dangerous-direct-browser-access: true`;
o SDK TypeScript o envia com `dangerouslyAllowBrowser: true` [9][10] (conferido no
código do SDK). Testado: sem o cabeçalho, o 401 vem sem `Access-Control-Allow-Origin`;
com ele, vem `*`; o preflight aceita os cabeçalhos do SDK. Resposta de sucesso não foi
testada (sem chave).

**Restrições.** Organizações com ZDR legado ou HIPAA recebem 401
`CORS requests are not allowed for this Organization` [10]. A documentação manda chamar
a API pelo backend [9][10]; este projeto não tem backend, então o risco é assumido e
mitigado (ver `arquitetura.md`).

**29/12/2026:** a pedido do usuário, a escolha de modelos (dos dois provedores) mudou; vale `docs/decisoes.md`, item 9.

**Modelos** (preço por milhão de tokens, entrada/saída) [11]:

| Modelo | Preço | Uso no app |
|---|---|---|
| `claude-opus-5-6` | US$ 4 / 20 | padrão (recomendação da skill `claude-api`) |
| `claude-sonnet-5-6` | US$ 2 / 10 | opção mais barata, escolhida pelo usuário |

Ambos [12]: raciocínio sempre ligado (não enviar `thinking: disabled`); `effort` padrão
`medium`; `tool_choice` forçado dá 400; podem parar com `refusal` ou
`schema_enforcement_failed`. A skill informa que o Opus 5.6 exige retenção de dados de
30 dias.

**Busca na web** [13]: `web_search_20260318`, com `max_uses`, `allowed_callers:
["direct"]` (resultados diretos, para conferir URLs) e `user_location`
(`type: "approximate"`, `city`, `region`, `country`, `timezone`). Código de país não
suportado dá 400; aceitação de `BR` não testada. A busca pode estar desativada pelo
administrador (400). Erros da busca vêm dentro de um 200
(`web_search_tool_result_error`: `too_many_requests`, `max_uses_exceeded`,
`unavailable` etc.). Turnos longos podem parar com `pause_turn`: reenviar a resposta.
Citações exibidas a usuários finais devem mostrar a fonte.

**Saída estruturada** [12][14]: `output_config.format` com `type: "json_schema"`.
Funciona junto com a busca (sem citações dentro do JSON). Exige
`additionalProperties: false`; não aceita `minimum`, `maximum`, `minLength`,
`maxLength` nem recursão. Ler o **último** bloco `text`, após conferir `stop_reason`.
Os auxiliares `parse()` leem o primeiro bloco e não servem com ferramentas de servidor.

**Recusas.** A skill recomenda `betas: ["server-side-fallback-2026-07-01"]` com
`fallbacks: "default"`: numa recusa, outro modelo atende e a cobrança é a dele.

**Erros HTTP** [15]: 400 requisição; 401 chave ou CORS bloqueado; 402 cobrança; 403
permissão; 404 modelo; 413 tamanho; 429 limite ou teto de gasto; 500; 504; 529
sobrecarga.

**Custo da busca:** US$ 10 por 1.000 buscas, mais tokens; o conteúdo encontrado conta
como entrada [11][13].

## 4. API da OpenAI no navegador

**CORS.** Testado em `/v1/responses`: preflight 200 com `Access-Control-Allow-Origin: *`
e os cabeçalhos pedidos; 401 sem chave também com `*`. Resposta de sucesso não testada.
O SDK oficial exige `dangerouslyAllowBrowser` [16]; a OpenAI desaconselha chave no
cliente [17].

### 4.1 Os modelos Codex servem?

**Não.** A lista de descontinuações [18] mostra `gpt-5-codex`, `gpt-5.1-codex*` e
`gpt-5.2-codex` desligados em 23/07/2026. Resta `gpt-5.3-codex`, **descontinuado**, com
desligamento em **01/04/2027** (cerca de 3 meses) e substituto `gpt-6.2-sol`. Ele ainda
aceita busca na web e saída estruturada (só Responses API, US$ 1,75 / 14) [19], mas é um
modelo de programação, mais caro na saída e prestes a sair.

**Recomendação:** a mesma chave de API, com `gpt-6.2-sol`. No app, o provedor aparece
como "OpenAI (a mesma chave de API usada no Codex)". Entrar no Codex com a conta do
ChatGPT não é o mesmo que ter chave de API [20]; o app precisa da chave (inferência:
assinatura do ChatGPT não pode ser usada por um site estático).

**Mudou em 29/12/2026:** a pedido do usuário, o app usa `gpt-6.3-astra` com esforço alto, e o
provedor aparece só como "OpenAI" (`docs/decisoes.md`, item 9). A recomendação acima e o
"(padrão)" da tabela abaixo ficam como registro do que se pesquisou antes.

| Modelo | US$/1M (entrada/saída) | Busca na web | Saída estruturada |
|---|---|---|---|
| `gpt-6.2-sol` (padrão) | 2 / 10 | sim [21] | sim |
| `gpt-6-luna` (econômico) | 0,10 / 0,50 | sim [22] | sim |
| `gpt-6.1-terra` | 1 / 5 | sim [23] | sim |
| `gpt-6.3-astra` | 8 / 40 | sim (exemplos do guia [24]) | recomendado para projetos novos [25] |
| `gpt-5.3-codex` | 1,75 / 14 | sim [19] | sim |

A disponibilidade depende da organização e do projeto da chave.

**Responses API** [24][25]: ferramenta `{"type": "web_search"}` com `user_location`
(`type: "approximate"`, `country`, `city`, `region`, `timezone`); `max_tool_calls` no
topo; `include: ["web_search_call.action.sources"]` devolve as URLs consultadas;
citações mostradas ao usuário precisam ser links clicáveis. Saída estruturada em
`text.format` (`type: "json_schema"`, `name`, `schema`, `strict: true`), com todas as
propriedades em `required`, `additionalProperties: false` e nulos como união. Tratar
parte `refusal` e `status: "incomplete"`. Enviar `store: false`: o estado da resposta é
guardado 30 dias por padrão [26] (logs de abuso: até 30 dias, à parte). A combinação
busca + JSON estrito não foi testada de ponta a ponta.

**Erros** [27]: 401 chave; 403 país não suportado; 429 limite de taxa **ou**
`insufficient_quota` (não adianta repetir); 500; 503.

**Custo da busca:** US$ 10 por 1.000 chamadas (modelos de raciocínio), mais tokens [28].

### 4.2 Custo por orçamento com IA (exemplo aritmético, **não medido**)

Supondo 60 mil tokens de entrada, 4 mil de saída e 6 buscas: Opus 5.6 ≈ US$ 0,38;
Sonnet 5.6 ou `gpt-6.2-sol` ≈ US$ 0,22; `gpt-6-luna` ≈ US$ 0,07. O consumo real de
tokens com busca pode ser bem diferente.

## 5. PDF no navegador

| Biblioteca (npm) | Acentos | Tabelas longas | Observações |
|---|---|---|---|
| **`pdfmake` 0.3.16** (04/12/2026) | Roboto embutida [29] | `headerRows` repete o cabeçalho; `dontBreakRows` [30] | Declarativo: o documento é um objeto testável. `pdfmake.min.js` 896 KB + fontes 855 KB sem compressão |
| `jspdf` 4.2.1 + `jspdf-autotable` 5.0.9 | O README diz que as fontes padrão só cobrem ASCII; exige converter e embutir fonte [31] | Boas, via plugin | Dois pacotes, API imperativa |
| `@react-pdf/renderer` 4.9.2 | Exige registrar fonte (não conferido) | Montadas à mão (não conferido) | Pesada para uma tabela |
| `pdf-lib` 1.17.1 (2021) | Exige `fontkit` | Não tem | Sem versão nova desde 2021 |

**Recomendação: `pdfmake`**, carregado só ao gerar o PDF (`import()`). Gera texto real.
O `.min.js` contém `Function("return this")` apenas como último recurso de detecção do
objeto global; o teste de ponta a ponta deve confirmar que não há violação de CSP.

## 6. GitHub Pages

- **Caminho base:** `base: './'` no Vite funciona em qualquer subcaminho, sem fixar o
  nome do repositório [32][37].
- **Rotas:** o Pages não reescreve URLs. Usar rotas no fragmento (`#/...`): recarregar
  nunca dá 404.
- **Publicação:** Actions com `upload-pages-artifact` e `deploy-pages`; permissões
  `pages: write` e `id-token: write`; ambiente `github-pages`; em Settings → Pages,
  Source = GitHub Actions [32][33]. Versões mais recentes em 28/12: `checkout` v7.0.1,
  `setup-node` v7.2.0, `upload-artifact` v7.0.2, `upload-pages-artifact` v5.0.1,
  `deploy-pages` v5.0.1 (a documentação ainda mostra anteriores).
- **CSP:** só por `<meta>`. Nele são ignorados `frame-ancestors`, `report-uri` e
  `sandbox` [34]; não encontramos opção do Pages para definir cabeçalhos HTTP (não
  confirmado). Portanto não há proteção contra o site ser posto em `iframe`.
- **Público x privado:** no plano Free o repositório precisa ser público; privado exige
  plano pago; **o site publicado é público nos dois casos** [35]. Recomendação:
  repositório público no Free (não há segredo no código).
- **Limites** [36]: site até 1 GB, 100 GB/mês (flexível). O Pages não se destina a SaaS
  comercial e diz que sites não devem tratar transações sensíveis como coleta de senhas.
  Se o campo de chave de API se enquadra nisso: **não confirmado**.
- **Origem compartilhada:** todos os sites de projeto de uma conta ficam em
  `usuario.github.io`, a **mesma origem**: outra página publicada ali pode ler o
  `localStorage` deste app. Usar domínio próprio, ou uma conta/organização sem outros
  sites.

## Fontes

1. https://overpass.private.coffee/
2. https://wiki.openstreetmap.org/wiki/Overpass_API
3. https://operations.osmfoundation.org/policies/nominatim/
4. https://viacep.com.br/
5. https://wiki.openstreetmap.org/wiki/Key:shop
6. https://wiki.openstreetmap.org/wiki/Tag:shop%3Dtrade
7. https://wiki.openstreetmap.org/wiki/Key:contact
8. https://www.openstreetmap.org/copyright
9. https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript
10. https://platform.claude.com/docs/en/manage-claude/authentication
11. https://platform.claude.com/docs/en/about-claude/pricing
12. Skill `claude-api` (cópia datada de 10/12/2026): modelos, raciocínio, saída estruturada, recusas
13. https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool
14. https://platform.claude.com/docs/en/build-with-claude/structured-outputs (indicada pela skill; não aberta)
15. https://platform.claude.com/docs/en/api/errors (via skill)
16. https://github.com/openai/openai-node
17. https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety
18. https://developers.openai.com/api/docs/deprecations
19. https://developers.openai.com/api/docs/models/gpt-5.3-codex
20. https://learn.chatgpt.com/docs/models
21. https://developers.openai.com/api/docs/models/gpt-6.2-sol
22. https://developers.openai.com/api/docs/models/gpt-6-luna
23. https://developers.openai.com/api/docs/models/gpt-6.1-terra
24. https://developers.openai.com/api/docs/guides/tools-web-search
25. https://developers.openai.com/api/docs/guides/structured-outputs
26. https://developers.openai.com/api/docs/guides/your-data
27. https://developers.openai.com/api/docs/guides/error-codes
28. https://developers.openai.com/api/docs/pricing
29. https://pdfmake.github.io/docs/0.3/getting-started/client-side/
30. https://pdfmake.github.io/docs/0.3/document-definition-object/tables/
31. https://github.com/parallax/jsPDF
32. https://vite.dev/guide/static-deploy.html
33. https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
34. https://www.w3.org/TR/CSP3/ (seção do elemento `meta`)
35. https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site
36. https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
37. https://vite.dev/guide/build.html (base relativa)
