# SolidProjex ECU Studio

Plataforma **local-first** para inspecionar e editar binários de ECU — carro e moto — no navegador, com o núcleo TypeScript também disponível como biblioteca e CLI. O fluxo lê um binário, identifica o driver, decodifica mapas, permite editar células, recalcula o checksum do driver, valida e baixa o tune com backup do original. Nenhum byte sai do dispositivo.

**Produção:** [solidprojex-ecu-studio.vercel.app](https://solidprojex-ecu-studio.vercel.app)  
**Código:** [github.com/agenciawebnanet/solidprojex-ecu-studio](https://github.com/agenciawebnanet/solidprojex-ecu-studio)

> **Aviso:** as demos são **sintéticas**. O driver Bosch Motronic M2.7 (Fiat Punto GT 1.4 Turbo) usa uma **definição comunitária** do TunerPro, não uma definição OEM. Confira endereços, checksum e o binário antes de gravar em uma ECU. Uma calibração errada pode danificar motor, câmbio ou ECU.

## Plataforma web

Aplicativo estático/PWA em TypeScript puro, sem framework e sem backend:

- **Desktop e smartphone:** layout responsivo, tabela com rolagem e células editáveis por toque/teclado, superfície 3D em SVG.
- **Privacidade:** o binário é lido pela API de arquivos do navegador e processado em memória; não há upload, conta, telemetria ou banco remoto.
- **Projetos recentes:** até 12 binários no IndexedDB do próprio navegador, com remoção manual.
- **Offline:** service worker cacheia o app depois da primeira visita.
- **Fluxo seguro:** editar → validar checksum → baixar tune; o backup original fica sempre disponível. Driver sem algoritmo de checksum bloqueia o download.
- **Demo integrada:** três binários sintéticos gerados no cliente (`Demo Car A`, `Demo Car B` e `Demo Moto`).
- **M2.7 experimental:** identifica o binário real de 32 KiB do Fiat Punto GT 1.4 Turbo (Bosch 0 261 203 099) pelo marcador `0000000M2.7` e abre 12 mapas do XDF comunitário, com checksum `sum16` em `0x7EE5`. O checksum em branco (`FF FF`) do dump é recalculado na validação.

![SolidProjex ECU Studio no desktop](docs/preview-desktop.jpg)

```bash
npm install        # instala o esbuild usado somente no build web
npm run build:web   # gera web/app.js com esbuild
npm run serve:web   # http://127.0.0.1:4173
npm start           # build + servidor local
```

Para publicar, o repositório inclui `vercel.json`: a Vercel executa `npm run build:web` e serve a pasta `web/` como site estático.

## Escopo

| Dentro | Fora |
| --- | --- |
| Ler arquivo `.bin` | Comunicação com hardware/flasher |
| Identificar ECU por assinatura | Controle em tempo real |
| Decodificar mapas via driver | Decisão automática de calibração |
| Editar células de mapas | Dyno/sonda lambda |
| Recalcular checksum do driver | Qualquer chamada de rede |
| Salvar binário com backup | Aprender/ajustar calibração sozinho |
| Emitir log estruturado | Interface desktop nativa |
| Editor web/PWA responsivo | Upload de binários para servidor |

## Requisitos e execução

- Node.js **>= 22.6** para a biblioteca/CLI (o núcleo usa o type stripping nativo do Node).
- Navegador moderno com ES2022, `<dialog>`, IndexedDB e service worker para o PWA.
- O núcleo não tem dependência de runtime. O build web usa `esbuild` como dependência de desenvolvimento.

```bash
npm test          # executa a suíte com node:test
node src/cli.ts help
```

Fluxo de demonstração:

```bash
node src/cli.ts demo examples/demo-car.bin
node src/cli.ts inspect examples/demo-car.bin
node src/cli.ts dump examples/demo-car.bin injection --svg examples/injection.svg
node src/cli.ts edit examples/demo-car.bin examples/tuned.bin \
  --map injection --row 0 --col 0 --value 99.9 \
  --log examples/run.jsonl

node src/cli.ts demo examples/demo-moto.bin --kind moto
node src/cli.ts inspect examples/demo-moto.bin
```

O comando `demo` cria o arquivo; se o destino já existir, ele é preservado em um `.bak` antes da escrita. O comando `edit` executa o ciclo completo `load -> identify -> edit -> validate -> save` e sempre cria backup antes de gravar (do destino existente ou, quando o destino é novo, do binário de origem).

## Arquitetura

```text
src/
  bin/
    reader.ts        # leitura do .bin, fingerprint e erros de I/O
    writer.ts        # escrita atômica + backup antes de sobrescrever
    hex.ts           # visão hexadecimal (offset, hex, ASCII)
  ecu/
    identity.ts      # assinatura do header -> driver
    driver.ts        # contrato Driver (ECU, mapas, checksum)
    drivers/
      demo.ts        # drivers sintéticos de carro e moto
      bosch-m27.ts   # driver real/experimental do Fiat Punto GT 1.4 Turbo
      index.ts       # registro: driver real primeiro, depois as demos
    checksum/
      algorithms.ts  # sum8, sum16, sum32, crc32
      index.ts       # ChecksumSpec, compute/verify/apply
  maps/
    types.ts         # MapDef, MapTable, DType, Endian, AxisDef
    decoder.ts       # bytes -> tabela, com limites e escala
    encoder.ts       # tabela -> bytes, com range check
    edit.ts          # setCell / replaceTableData (marca dirty)
  session/
    stateMachine.ts  # RemapSession e transições de estado
  log/
    logger.ts        # log estruturado em memória e JSONL
  ui/
    table.ts         # tabela ASCII com eixos e escala
    graph3d.ts       # superfície isométrica em SVG puro
  web/
    session.ts       # sessão browser pura (sem node:fs/node:path)
    storage.ts       # projetos recentes em IndexedDB
    dom.ts           # utilidades de DOM, download e toast
    main.ts          # controlador da interface
  dev/
    demoBinary.ts    # gerador determinístico dos binários de demo
  index.ts           # API pública
  cli.ts             # CLI offline
web/                 # index.html, styles.css, manifest, service worker, ícones
scripts/
  serve.mjs          # servidor estático local
  make-icons.ps1     # geração dos ícones PNG do PWA
tests/               # 58 testes com node:test
```

## Máquina de estados

```text
IDLE
  └─ load(file) ───────────────► LOADED
LOADED
  └─ identify() ───────────────► IDENTIFIED   (driver encontrado)
                              └► RAW          (sem driver, read-only)
IDENTIFIED
  └─ editCell()/editMap() ─────► EDITED
EDITED
  └─ validateChecksum() ───────► VALIDATED
                              └► ERROR
VALIDATED
  └─ save() ───────────────────► SAVED

Recuperação:
  ERROR     ─ editCell()/editMap() ─► EDITED
  VALIDATED ─ editCell()/editMap() ─► EDITED  (invalida a validação)
  qualquer estado ─ load() ─────────► LOADED
```

- `RAW` nunca permite edição: `getTable()` e `editCell()` falham com `DRIVER_NOT_FOUND`.
- `save()` só é permitido em `VALIDATED`; qualquer outro estado falha com `INVALID_STATE`.
- Depois de `SAVED`, carregue outro arquivo para continuar. O binário gravado não é reaberto automaticamente.

## Uso como biblioteca

```ts
import {
  RemapSession,
  verifyChecksum,
  isEcuError,
} from "./src/index.ts";

const session = new RemapSession();

try {
  await session.load("entrada.bin");          // LOADED
  const ecu = await session.identify();       // IDENTIFIED | RAW
  if (ecu.driverId === null) {
    console.log("ECU desconhecida: modo RAW read-only");
    process.exit(1);
  }

  session.editCell("injection", 0, 0, 99.9);  // EDITED, table.dirty = true

  const validation = await session.validateChecksum();
  if (!validation.ok) {
    throw new Error(validation.code);          // UNSUPPORTED_CHECKSUM, ...
  }

  const report = await session.save("saida.bin"); // SAVED + backup .bak
  console.log(report.path, report.backupPath);
  console.log(
    "checksum ok:",
    verifyChecksum(session.file!.bytes, session.driver!.checksum!).ok,
  );

  console.log(session.toJSONL());              // log estruturado
} catch (error) {
  if (isEcuError(error)) {
    console.error(error.code, error.message, error.details);
  } else {
    throw error;
  }
}
```

Para uma ECU real, injete seus próprios drivers:

```ts
const session = new RemapSession({ drivers: [meuDriver] });
```

## Contratos implementados

| Regra | Onde é garantida |
| --- | --- |
| Nunca editar bytes sem driver identificado | `RemapSession.requireEditable`; estado `RAW` é read-only |
| Sempre fazer backup antes de qualquer escrita de ECU | `RemapSession.save` fornece os bytes originais; `writeBinary` grava `.bak`/`.bak.N` antes do destino |
| Toda alteração de `MapTable` marca `dirty = true` | `maps/edit.ts` (`setCell`, `replaceTableData`) |
| `save()` só com mapas sem edições pendentes e checksum válido | estado `VALIDATED` + varredura de `dirty` + `verifyChecksum` |
| Checksum é responsabilidade do driver | `Driver.checksum`; sem algoritmo, validação retorna `UNSUPPORTED_CHECKSUM` e o save fica bloqueado |
| Log estruturado de cada etapa | `log/logger.ts`: `{ step, ecuId, mapId, timestamp, ... }`; `session.toJSONL()` |
| Operação offline e determinística | apenas `node:fs`/`node:path`; nenhuma chamada de rede ou hardware; clock injetável nos testes |
| Erros tipados | `EcuError.code` com os códigos abaixo |

Códigos principais: `EMPTY_FILE`, `CHECKSUM_MISMATCH`, `DRIVER_NOT_FOUND`, `MAP_OUT_OF_BOUNDS`, `UNSUPPORTED_DTYPE`, `UNSUPPORTED_CHECKSUM`, `INVALID_STATE`, `MAP_NOT_FOUND`, `VALUE_OUT_OF_RANGE`, `INVALID_MAP_DEFINITION`, `SAVE_BLOCKED`, `FILE_NOT_FOUND`, `IO_ERROR`.

## Modelo de checksum

Há dois conceitos separados:

1. **`ECUFile.checksumOriginal`** — fingerprint FNV-1a de 32 bits calculado no `load()`. Serve como referência de integridade do artefato original, não como checksum da ECU. `isUnchanged(file)` compara o fingerprint atual com o original.
2. **Checksum do driver** — descrito por `ChecksumSpec`:

```ts
type ChecksumSpec = {
  algorithm: "sum8" | "sum16" | "sum32" | "crc32";
  offset: number;       // onde o valor fica armazenado
  width: 1 | 2 | 4;
  endian: "be" | "le";
  start: number;        // início da região coberta (inclusivo)
  end: number;          // fim da região coberta (exclusivo)
};
```

O campo armazenado é **excluído** do cálculo. `validateChecksum()`:

1. codifica todas as tabelas em cache (as sujas geram log `ENCODE`);
2. calcula o checksum do driver;
3. se o valor armazenado estiver errado, grava o valor correto (`corrected: true`);
4. verifica novamente e só então muda para `VALIDATED`.

Se o driver não define `checksum`, a validação retorna `UNSUPPORTED_CHECKSUM`, o estado vira `ERROR` e `save()` é bloqueado.

## Drivers de demonstração

| Driver | Arquivo | Mapas | Checksum |
| --- | --- | --- | --- |
| `demo-car-a` | `DEMO-A01` | Injection 8x8 u16, Ignition 8x8 i16, Boost 6x6 u8 | sum16 |
| `demo-car-b` | `DEMO-B01` | mesmos mapas | **sem algoritmo** (bloqueia save) |
| `demo-moto` | `DEMO-M01` | Fuel 6x6 u8, Ignition 6x6 u16, Rev Limit 1x1 u16 | sum16 |

Formato sintético (não é protocolo OEM):

| Offset | Tamanho | Campo |
| --- | --- | --- |
| `0x00` | 8 | magic ASCII (`DEMO-A01`, `DEMO-B01`, `DEMO-M01`) |
| `0x08` | 2 | versão do formato (u16 BE) |
| `0x0a` | 2 | tamanho do header (u16 BE, `0x40`) |
| `0x1c` | 2 | checksum sum16 BE |
| `0x100` | ... | mapas do carro ou da moto |

- Carro: arquivo de `0x400` bytes; mapas em `0x100`, `0x180`, `0x200`.
- Moto: arquivo de `0x300` bytes; mapas em `0x100`, `0x140`, `0x200`.
- Checksum: `sum16` sobre o arquivo inteiro, exceto os dois bytes em `0x1c`.

## Driver real: Bosch M2.7 (Fiat Punto GT)

Driver `bosch-m27-fiat-punto-gt`, marcado como **experimental**. Identificação:

- imagem de exatamente `0x8000` bytes (32 KiB);
- marcador ASCII `0000000M2.7` na área de código, procurado entre `0x3E00` e `0x4000` (nos dumps conhecidos fica em `0x3EA4`/`0x3EA7`).

Metadados exibidos: Fiat · Punto GT 1.4 Turbo · Bosch 0 261 203 099 · SW 1267358100.

Mapas (`u8`, escala 1, offset 0), transcritos do XDF comunitário `FiatPunto_099.xdf`:

| id | endereço | linhas × colunas |
| --- | --- | --- |
| `ignition-idle` | `0x6969` | 8 × 2 |
| `ignition-wot` | `0x6994` | 16 × 7 |
| `ignition-pt` | `0x6A28` | 16 × 16 |
| `coil-dwell` | `0x6F6D` | 12 × 7 |
| `fuel-idle` | `0x6B4C` | 8 × 4 |
| `fuel-wot` | `0x6B93` | 16 × 7 |
| `fuel-pt` | `0x6C27` | 16 × 16 |
| `temp-enrichment` | `0x688E` | 6 × 1 |
| `idle-neutral` | `0x7014` | 5 × 6 |
| `idle-gear` | `0x7041` | 5 × 6 |
| `unknown-6871` | `0x6871` | 5 × 1 |
| `boost-possible` | `0x71B9` | 6 × 6 |

Checksum:

- algoritmo `sum16` (soma dos bytes em acumulador de 16 bits);
- região `0x0000..0x7EE4`;
- valor big-endian em `0x7EE5`;
- conferido no dump de referência 099: soma `0x2DBA`, armazenado `0x2DBA`;
- no dump do usuário (`1267358100`), o campo vem `FF FF` (em branco); ao editar e validar, o app grava a soma calculada (`0x05CD` no arquivo original, antes da edição).

O XDF não é distribuído. Endereços e rótulos foram transcritos; a definição é de HakenTT/Revlimit (TunerPro) e não é OEM. Use em bancada e compare com um dump conhecido antes de gravar.

## Testes e critérios de aceite

```bash
node --test
# 58 testes, 0 falhas
```

| Critério | Teste |
| --- | --- |
| `load()` de arquivo vazio → `EMPTY_FILE` | `tests/bin.test.ts` |
| `identify()` de binário desconhecido → `driverId: null`, `RAW` | `tests/identity.test.ts`, `tests/session.test.ts` |
| `decodeMap()` + `encodeMap()` sem alteração → bytes idênticos | `tests/maps.test.ts` |
| Alterar célula → `dirty = true`; save sem validar → erro | `tests/maps.test.ts`, `tests/session.test.ts` |
| Checksum recalculado corretamente após edição válida | `tests/checksum.test.ts`, `tests/session.test.ts` |
| Editar fora dos limites → `MAP_OUT_OF_BOUNDS` | `tests/maps.test.ts` |
| `dtype` inválido → `UNSUPPORTED_DTYPE` | `tests/maps.test.ts` |
| Driver sem checksum → save bloqueado | `tests/session.test.ts` |
| Backup antes da escrita | `tests/bin.test.ts`, `tests/session.test.ts` |
| Tabela ASCII e superfície SVG | `tests/ui.test.ts` |
| Fluxo web completo (editar, validar, salvar, reabrir) | `tests/webSession.test.ts` |
| Identificação do M2.7 pelo marcador em `0x3EA4`, com imagem completa | `tests/boschM27.test.ts` |
| 12 mapas do M2.7 com endereços e dimensões do XDF | `tests/boschM27.test.ts` |
| Checksum M2.7 em branco corrigido após edição | `tests/boschM27.test.ts` |
| Round-trip de mapa M2.7 e reabertura do tune salvo | `tests/boschM27.test.ts` |

## Adicionando um driver real

1. Obtenha um dump **legalmente**, com HW/SW confirmados, e registre a origem.
2. Implemente `matches(bytes)` com verificação de tamanho e bytes mágicos em offsets reais do dump (não confie na extensão do arquivo nem apenas nos 64 primeiros bytes).
3. Declare cada mapa com `address`, `rows`, `cols`, `dtype`, `scale`, `offset`, `endian` e eixos (`axisX`/`axisY`).
4. Declare `checksum` com algoritmo, região, offset, largura e endianness. Se não houver algoritmo conhecido, omita: o save será bloqueado.
5. Adicione testes de round-trip, limites e checksum usando um dump de referência.

Nunca derive endereços ou valores de calibração automaticamente. O módulo não toma decisões de tuning.

## Limitações atuais

- A única definição real é o Bosch M2.7 do Punto GT, marcada como experimental; ela vem de um XDF comunitário, não OEM. As demais são sintéticas.
- Checksums implementados: `sum8`, `sum16`, `sum32` e `crc32`. ECUs reais podem exigir múltiplas regiões, checksums encadeados, RSA/assinatura, contadores ou correções proprietárias.
- Não há descoberta automática de mapas: endereços e eixos precisam estar no driver.
- Sem hardware, flasher, tempo real, dyno, sonda ou calibração automática.
- O editor web cobre tabela e superfície 3D; não há gráficos 2D com curvas nem comparação entre arquivos.
- Endianness é definida por mapa; bitfields e tabelas de eixos separadas ainda não são modelados.
- Undo/redo existe apenas na sessão web (memória); o CLI não mantém histórico.
- Projetos recentes ficam no IndexedDB e podem ser apagados pelo usuário ou pelo navegador; não há sincronização entre dispositivos.
- Não há importação de definições XDF ou A2L; os mapas vêm do driver.
- O service worker usa stale-while-revalidate: a versão em cache abre rápido e a próxima carga recebe a versão nova; a primeira visita após um deploy pode exibir a versão anterior.

## Referências e licenças

A análise dos projetos open-source candidatos (MacTuner, HyperTuner, TheFlashBold, GuzziOnBoard e MapForge), com verificação de licença e plano de integração, está em [`docs/referencias.md`](docs/referencias.md).

Resumo: apenas **MacTuner** (MIT) e **HyperTuner Cloud** (MIT) permitem reuso de código neste projeto. TheFlashBold (GPL-3.0), GuzziOnBoard (AGPL-3.0) e MapForge (AGPL-3.0) servem somente como referência de comportamento e UX. Nenhum código de terceiro foi copiado até agora.

## Licença

MIT. Use por sua conta e risco: uma calibração incorreta pode danificar motor, câmbio ou ECU e pode violar normas ambientais e de trânsito.
