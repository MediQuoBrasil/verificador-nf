# Verificador de NF · MediQuo

Webapp 100% front-end que confere se as notas fiscais de serviço (NFS-e) foram emitidas para o **tomador correto** — MEDIQUO SAUDE CONECTADA LTDA, CNPJ 38.545.772/0001-81, Rua Santa Rita Durão, 20, Sala 801, Funcionários, Belo Horizonte/MG, CEP 30140-110 — e se a **competência** está no mesmo mês da emissão da NFS-e.

O profissional arrasta vários PDFs de uma vez e recebe, para cada arquivo, o status **Sem erro**, **Erro encontrado em …**, **Revisar** ou **Falha**, com o detalhe campo a campo (esperado × encontrado). Os PDFs **nunca saem do navegador**.

---

## Deploy (GitHub + Vercel)

1. Suba o conteúdo desta pasta para um repositório no GitHub.
2. Na Vercel: **Add New → Project → Import** o repositório.
3. Framework Preset: **Other**. Sem build command, sem output directory (raiz).
4. Deploy. Os cabeçalhos de segurança (CSP etc.) vêm do `vercel.json`.

Para testar localmente: `npx serve .` (ou qualquer servidor estático) e abra `http://localhost:3000`. Abrir o `index.html` direto pelo `file://` não funciona (módulos ES exigem HTTP).

Diagnóstico: acrescente `?debug=1` à URL para logs detalhados no console (dados numéricos sensíveis são mascarados).

---

## Como funciona

```
PDF ──► file-guard (extensão, tamanho, assinatura %PDF-)
    ──► pdf.js: texto digital por página, reconstruído em linhas (x/y)
         └─ página sem texto (escaneada)? ──► render em canvas ──► Tesseract.js (por)
    ──► recorte da seção do TOMADOR (cabeçalho de início/fim)
    ──► verificações por campo + competência × emissão ──► veredito
```

| Campo | Obrigatório | Como é verificado |
|---|---|---|
| Razão social | sim | Busca aproximada (Levenshtein) por "MEDIQUO SAUDE CONECTADA" |
| CNPJ | sim | Sequência de dígitos da seção (imune a máscara/espaços); detecta CPF e CNPJ alfanumérico |
| Endereço | sim | Busca aproximada por "SANTA RITA DURAO" (expande "R.", "Sta") |
| Município | sim | "BELO HORIZONTE" ou código IBGE 3106200 |
| Número | se existir | Número logo após o logradouro ou após o rótulo "Número" |
| Complemento | se existir | Token "801" (Sala 801, SL 801…) |
| Bairro | se existir | "Funcionários" / "Funcionarios" |
| UF | se existir | Token "MG"; acusa outra UF junto ao rótulo ou município |
| CEP | se existir | 30140-110, 30.140-110 ou 30140110 |
| Competência | sim | Mesmo mês/ano da data de emissão da NFS-e (o dia pode diferir) — ver abaixo |

**Status por campo:** `ok`, `erro` (divergente), `alerta` (grafia diferente ou leitura OCR inconclusiva → "Revisar") e `ausente` (campo opcional não informado — neutro).

### Competência × emissão

| Competência da NFS-e | Data e hora da emissão da NFS-e | Resultado |
|---|---|---|
| 21/09/2026 | 21/09/2026 16:22:09 | Sem erro |
| 20/09/2026 | 21/09/2026 12:21:05 | Sem erro |
| 21/08/2026 | 21/09/2026 16:22:09 | **Erro** |

Metodologia (`validation/date-fields.js`): reconhece todas as datas do documento (`dd/mm/aaaa`, `mm/aaaa`, `aaaa-mm-dd`, `setembro/2026`) e classifica cada uma pelas palavras que a antecedem — na mesma coluna, na coluna vizinha ou, em layouts em grade (DANFSe), na linha de cima (mesma coluna ou mesma ordem). Rótulos reconhecidos: "Competência da NFS-e", "Competência", "Data do fato gerador", "Data e Hora da emissão da NFS-e", "Emissão da NFS-e", "Data de emissão", "Emitida em" e variações. A emissão da DPS/RPS e o "Local de emissão" são descartados.

- **Emissão não localizada:** a competência é comparada com o **mês atual** (em outubro, precisa ser `xx/10`).
- **Competência não localizada:** "Revisar".
- **Leitura por OCR com mês divergente:** "Revisar" (o OCR pode trocar dígitos), não "Erro".

Layouts testados: DANFSe do Padrão Nacional (rótulos em grade, valor na linha de baixo) e NFS-e da Prefeitura de BH (rótulo e valor na mesma linha). A pasta `exemplos/` traz PDFs sintéticos (dados fictícios) cobrindo acertos, erros e notas escaneadas.

---

## Manutenção

| Quero… | Arquivo |
|---|---|
| Alterar os dados oficiais do tomador | `assets/js/config/tomador.js` |
| Suportar um novo layout/rótulo de prefeitura | `assets/js/config/layout-terms.js` |
| Reconhecer um novo rótulo de competência/emissão | `DATE_LABEL_TERMS` em `assets/js/config/layout-terms.js` |
| Ajustar limites (nº de arquivos, tamanho, páginas de OCR, tolerância) | `assets/js/config/app.js` |

### Atualizar a versão do pdf.js ou do Tesseract.js

1. Altere a URL no import map do `index.html` **e** os recursos auxiliares em `config/app.js`.
2. Recalcule o hash SRI da biblioteca:
   `curl -s <URL> | openssl dgst -sha384 -binary | openssl base64 -A`
   e atualize o campo `integrity` do import map.
3. Recalcule o hash CSP do import map: `node tools/import-map-hash.mjs` e substitua o `sha256-…` em `script-src` no `vercel.json`.

Se o passo 3 for esquecido, a página não carrega (a CSP bloqueia o import map) — falha segura.

---

## Estrutura

```
index.html                     Página + import map (versões fixas + SRI)
vercel.json                    CSP e cabeçalhos de segurança
assets/css/style.css           Design system (base: style.css de referência)
assets/js/
  main.js                      Inicialização e ligação dos componentes
  app/store.js                 Estado em memória dos arquivos
  app/processor.js             Fila sequencial de análise
  config/                      Dados do tomador, vocabulário dos layouts, limites
  core/                        Leitura de PDF, OCR, normalização, datas, logs, retry, erros
  validation/                  Seção do tomador, regras por campo, competência, veredito
  ui/                          Tema, toast, upload, resumo, cartões, dados de referência
  export/csv-export.js         Relatório CSV (Excel pt-BR)
tools/import-map-hash.mjs      Gera o hash CSP do import map
exemplos/                      PDFs de teste (não vão para o deploy)
```

---

## Segurança

- **Processamento local:** nenhum PDF ou dado extraído é enviado ou armazenado; ao fechar a aba, tudo some.
- **Sem XSS:** nome de arquivo e texto do PDF entram no DOM apenas via `textContent`.
- **CSP restritiva** (`default-src 'none'`), apenas `self`, jsDelivr e Google Fonts; `frame-ancestors 'none'`.
- **Supply chain:** versões fixas e SRI (import map `integrity`) para pdf.js e Tesseract.js.
- **pdf.js endurecido:** `isEvalSupported: false` (mitiga CVE-2024-4367), XFA desativado.
- **CSV seguro:** células iniciadas por `= + - @` são neutralizadas (CSV injection).
- **Logs** sem conteúdo das notas; sequências numéricas longas mascaradas.

> Esta é uma ferramenta de **autoconferência** para o profissional. Por rodar no navegador, ela não é um controle fiscal: se a verificação precisar **bloquear** o envio de notas (ex.: no fluxo de pagamento), a mesma regra deve ser executada também no servidor (ex.: Apps Script recebendo o PDF), pois validações no cliente podem ser contornadas.

## Limitações conhecidas

- Lê até 5 páginas por PDF e aplica OCR em no máximo 2 (configurável).
- Um PDF com várias notas é avaliado pela primeira seção de tomador encontrada (e pela primeira competência/emissão).
- OCR depende da qualidade do escaneamento; leituras duvidosas viram "Revisar", não "Sem erro".
- O fallback "mês atual" usa o relógio do computador do profissional: uma nota de setembro conferida em outubro **sem data de emissão legível** aparece como erro.
- Primeira nota escaneada da sessão baixa o modelo de OCR (~1,4 MB, depois fica em cache no navegador).
