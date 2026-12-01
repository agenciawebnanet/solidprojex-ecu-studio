# Third-party notices

O `ecu-remap` não inclui código de terceiros. O driver Bosch M2.7 usa endereços e rótulos de eixo derivados de uma definição XDF comunitária, mas o arquivo XDF não é distribuído com o projeto.

## Código

Nenhum trecho de código de outro projeto foi copiado ou adaptado. A análise de licenças e o plano de reuso estão em [`docs/referencias.md`](docs/referencias.md).

Se código MIT for incorporado no futuro, o aviso original deverá ser preservado aqui, por exemplo:

```text
MacTuner — https://github.com/leonsuv/MacTuner
Copyright (c) 2026 leonsuv
Licenciado sob a MIT License.
```

## Definições e dados

Nenhum arquivo XDF, A2L, binário OEM ou tabela de calibração de terceiros é distribuído com este projeto. Os binários em `examples/` são gerados sinteticamente por `src/dev/demoBinary.ts`.

O driver `bosch-m27-fiat-punto-gt` referencia endereços e rótulos da definição comunitária **FiatPunto_099.xdf**, de HakenTT e Revlimit, publicada em [tunerpro.net](http://www.tunerpro.net/download/bindefs/Fiat/). O XDF não é copiado nem redistribuído; apenas os endereços e metadados necessários foram transcritos para o driver. A definição tem licença e proveniência próprias e não é uma definição OEM.

Nenhum binário real de ECU é distribuído. Os testes do M2.7 usam uma imagem sintética de 32 KiB gerada por `tests/helpers/m27.ts`.

Definições de terceiros têm licenças próprias e não devem ser adicionadas sem registro de proveniência e permissão.
