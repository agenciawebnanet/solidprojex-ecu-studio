# Referências externas e licenças

Este documento registra a análise dos projetos open-source candidatos a referência ou reuso no `ecu-remap`. A regra do projeto é manter o núcleo **MIT, sem dependências e offline**. Nenhum código de terceiro foi copiado até agora.

## Resumo verificado

Dados consultados na API do GitHub em **2026-11-30**.

| Projeto | Licença real | Linguagem | Escopo | Pode copiar para este projeto? |
| --- | --- | --- | --- | --- |
| [MacTuner](https://github.com/leonsuv/MacTuner) | **MIT** | TypeScript + Swift | Workbench completo: XDF, BIN, mapas, checksums OEM, 3D, diff | **Sim**, com aviso de copyright |
| [HyperTuner Cloud](https://github.com/hyper-tuner/hypertuner-cloud) | **MIT** | TypeScript | Compartilhamento de tunes/logs FOME, Speeduino e rusEFI | **Sim**, com aviso |
| [HyperTuner (app)](https://github.com/hyper-tuner/hypertuner) | **GPL-3.0** | Shell/app | Aplicativo principal de tuning | **Não**; apenas referência |
| [TheFlashBold Tune Editor](https://github.com/TheFlashBold/tune-editor) | **GPL-3.0** | TypeScript | Editor web Simos/DQ250, XDF/A2L/JSON, 3D, compare | **Não**; apenas referência |
| [GuzziOnBoard](https://github.com/ahardkore/GuzziOnBoard) | **AGPL-3.0** | Python | Diagnóstico e calibração de motos, catálogo, XDFs | **Não**; apenas referência |
| [MapForge](https://github.com/mapforger/mapforge) | **AGPL-3.0** | Python + React | Editor XDF v5, tabelas 2D/3D, XDFCHECKSUM | **Não**; apenas referência |

### Correções à tabela original

- **HyperTuner Cloud**: o repositório inteiro é MIT, e o backend `cloud-backend` (Go/PocketBase) também é MIT. Porém o aplicativo principal `hypertuner` é **GPL-3.0**. O que é MIT é a plataforma de compartilhamento, não o editor de binários.
- **MacTuner**: o núcleo TypeScript é MIT e tem `xdfParser.ts`, `binCodec.ts`, `expr.ts` e `checksumEngine.ts`. O suporte a **A2L/DAMOS existe apenas no app Swift** (`Sources/MacTuner/DefinitionImporter.swift`), não no pacote TypeScript. A descrição do README sugere A2L no produto, mas o núcleo web não o implementa.
- **GuzziOnBoard**: é AGPL-3.0, mas os 121 XDFs empacotados têm licenças e proveniência próprias (`guzzionboard/xdfs/PROVENANCE.json`). Não trate o catálogo como AGPL nem como domínio público.
- **TheFlashBold**: tem `src/lib/a2lParser.ts` e `src/lib/xdfParser.ts` em TypeScript, mas sob GPL-3.0. Servem para estudar formato e UX; não para copiar.

## O que cada projeto ensina

### MacTuner — melhor candidato a reuso (MIT)

- `web/packages/core/src/xdfParser.ts` (~500 linhas): parser TunerPro XDF com tabelas, constantes, eixos, scaling e patches.
- `web/packages/core/src/binCodec.ts` (~260 linhas): codec de 8/16/32/64 bits, inteiros e floats, LE/BE, row/column major.
- `web/packages/core/src/expr.ts`: avaliador de equações de scaling.
- `web/packages/core/src/checksumEngine.ts` (~2.000 linhas): 11 plugins OEM (Bosch ME7/MED17/MG1, Simos18, SID, MS4x, DQ250 etc.), CVN e TPROT.
- `Sources/MacTuner/DefinitionImporter.swift`: parser A2L/DAMOS e WinOLS, **somente Swift**.

**Riscos:** projeto criado em 2026-10-20, com 2 estrelas na data da consulta; é jovem e precisa de auditoria. O motor de checksum OEM é grande, específico e pode gravar bytes perigosos se usado sem validação em bancada. Não importe os plugins OEM em bloco.

**Uso recomendado:** portar/adaptar `xdfParser`, `binCodec` e `expr` com aviso MIT; usar o `checksumEngine` apenas como referência de arquitetura de plugins.

### HyperTuner Cloud — compartilhamento, não edição (MIT)

- Frontend TypeScript e backend Go/PocketBase, ambos MIT.
- Foco em tunes/logs de FOME, Speeduino e rusEFI (definições INI), não em BIN/XDF de ECU OEM.
- Útil se o projeto ganhar uma camada de compartilhamento de calibrações e logs.

**Uso recomendado:** referência de UX de upload, navegação e comparação; possível reuso de componentes MIT no futuro.

### TheFlashBold Tune Editor — referência de UX (GPL-3.0)

- Editor web com BIN + XDF/A2L/JSON, mapas 2D/3D e comparação lado a lado.
- Foco em Simos12/18 e DQ250; 69 estrelas e desenvolvimento ativo.
- Código GPL-3.0: copiar qualquer trecho obriga o projeto inteiro a adotar GPL-3.0.

**Uso recomendado:** estudar fluxo de telas, compare mode e visualização 3D; reimplementar.

### GuzziOnBoard — referência de domínio para motos (AGPL-3.0)

- Catálogo multi-marca (Moto Guzzi, Ducati, Aprilia, Honda, Kawasaki, Triumph etc.).
- Workbench de checksum, mapa de entropia, biblioteca de 121 XDFs com proveniência.
- Escrita física de ECU bloqueada; testes sintéticos. Alinhado ao nosso princípio de segurança.
- AGPL-3.0: obrigações fortes, inclusive para uso em rede.

**Uso recomendado:** referência para modelagem de catálogo de ECUs de moto, nomenclatura e critérios de evidência. Não copiar código nem XDFs.

### MapForge — referência de XDFCHECKSUM (AGPL-3.0)

- Backend Python/FastAPI + frontend React.
- XDF v5: `XDFTABLE`, `XDFCONSTANT`, `XDFCHECKSUM`, `XDFHEADER`.
- Checksums: sum8, sum16, CRC16/32 e Bosch EDC16.
- AGPL-3.0.

**Uso recomendado:** referência para semântica de `XDFCHECKSUM` e validação na exportação. Reimplementar.

## Proveniência do driver Bosch M2.7

- **Definição:** `FiatPunto_099.xdf` (HakenTT / Revlimit), TunerPro, ECU `0 261 203 099`.
- **Origem:** [tunerpro.net/download/bindefs/Fiat](http://www.tunerpro.net/download/bindefs/Fiat/).
- **Uso:** endereços, dimensões e rótulos de eixo foram transcritos manualmente para `src/ecu/drivers/bosch-m27.ts`.
- **Distribuição:** o XDF não é incluído no repositório nem no site.
- **Checksum:** `XDFCHECKSUM` com `DataStart = 0x0000`, `DataEnd = 0x7EE4`, `StoreAddr = 0x7EE5`, `CalcMethod = 0` (soma de bytes em 16 bits, BE). Confirmado em um dump 099 de referência: soma `0x2DBA` = valor armazenado.
- **Binários reais:** usados apenas para análise local; não são distribuídos. Os testes usam uma fixture sintética de 32 KiB (`tests/helpers/m27.ts`).
- **Limite:** a definição é comunitária, não OEM; endereços podem não valer para outras versões/ECUs M2.7.

## Regras de licenciamento

1. **MIT → MIT:** pode copiar, modificar e distribuir, mantendo o aviso de copyright e a licença original. Registrar em `THIRD_PARTY_NOTICES.md`.
2. **GPL-3.0 → MIT:** não pode. A combinação é derivada e deve ser distribuída sob GPL-3.0. Use apenas ideias, formatos e comportamento.
3. **AGPL-3.0 → MIT:** não pode. Além do copyleft, o uso em serviço de rede exige oferta do código-fonte. Use apenas como referência.
4. **Definições XDF/A2L:** são obras separadas, com licenças próprias. Não empacote definições sem proveniência e permissão explícita.
5. **Algoritmos e formatos:** a implementação é protegida, a ideia não. Reimplementação limpa é o caminho para GPL/AGPL.
6. **Checksums OEM:** mesmo com código MIT, validar em bancada antes de qualquer uso real. O projeto não deve prometer segurança de flash.

## Roadmap de integração sugerido

### Fase 1 — Importação XDF somente leitura

- Novo módulo `src/definitions/xdf.ts`.
- Ler `XDFTABLE`, `XDFCONSTANT`, `XDFHEADER` e `XDFCHECKSUM`.
- Converter equações lineares (`X*scale+offset`) para o `MapDef` atual; rejeitar equações não lineares com erro tipado.
- Mapear eixos XDF para `AxisDef` (valores explícitos ou endereço).
- Testes com XDF sintético, sem dados OEM.

### Fase 2 — Escrita e checksums múltiplos

- Estender `ChecksumSpec` para múltiplas regiões/blocos.
- Adicionar `crc16` e variantes usadas em XDF.
- `save()` continua exigindo validação explícita e backup.

### Fase 3 — A2L

- Portar o parser A2L do MacTuner Swift (MIT) ou implementar a partir da especificação ASAM ASAP2.
- Não usar o `a2lParser.ts` do TheFlashBold (GPL-3.0).
- A2L lida com `MEASUREMENT`, `CHARACTERISTIC`, `COMPU_METHOD`, `RECORD_LAYOUT`; o modelo interno precisa de mais tipos além de `u8/u16/i16`.

### Fase 4 — Comparação e 3D

- Diff célula a célula e por constante.
- Superfície 3D interativa; a versão atual é SVG determinístico.
- Referência de UX: TheFlashBold e GuzziOnBoard; implementação própria.

### Fase 5 — Catálogo de motos

- Modelo de catálogo com marca, modelo, ECU, HW/SW, evidência e confiança.
- Proveniência obrigatória por definição.
- Referência: GuzziOnBoard; dados próprios.

## Decisão atual

- **Não adicionar** código GPL/AGPL ao `ecu-remap`.
- **Não empacotar** XDFs de terceiros.
- **Avaliar** MacTuner como origem de código MIT para XDF/BinCodec, com auditoria e aviso.
- Manter o núcleo sem dependências e sem rede.
