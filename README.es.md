# SyncProof

SyncProof es un banco local y determinista de fiabilidad de pedidos. Compara dos clientes ficticios de comercio contra un único servidor HTTP local bajo conectividad intermitente y respuestas ambiguas.

## Inicio rápido

Requisitos: Node.js 20 o superior; Chromium para la suite de navegador (ejecutable predeterminado `/usr/bin/chromium`).

```sh
npm install
npm start
```

El servidor escucha solo en `127.0.0.1:3000` por defecto. Abre `http://localhost:3000`. Para aceptar conexiones de otras interfaces, configura explícitamente `HOST=0.0.0.0 npm start`. Las rutas estáticas se validan con rutas normalizadas y reales antes de servir archivos. Elige una falla y ejecuta cualquiera de los clientes o compara ambos. La demo no se conecta a pagos ni a servicios externos. Los pedidos y fallos quedan en el servidor local.

Ejecuta verificaciones:

```sh
npm test
npm run test:browser
npm run demo
```

`npm test` levanta un servidor local aislado y ejecuta siete pruebas de API y contención. `npm run test:browser` inicia Chromium con Playwright (con el servidor ya iniciado), recorre los ocho escenarios, recarga realmente la página conservando una entrada de outbox IndexedDB y guarda `artifacts/syncproof-demo.png`. `npm run demo` inicia su propio servidor local si hace falta y ejecuta la misma demo, generando también `artifacts/results.json`.

## CLI y API

- `npm start` inicia el servidor local solo en loopback; cambia el puerto con `PORT=3001 npm start`. `HOST=0.0.0.0 npm start` es una apertura explícita a otras interfaces.
- `GET /api/state` devuelve escenarios, pedidos y el timeline del servidor.
- `POST /api/reset` limpia el libro de pedidos en memoria.
- `POST /api/order` acepta JSON `{ "client": "naive|resilient", "scenario": "...", "idempotencyKey": "...", "replayIndex": 0, "conflict": false }`.
- `node test/browser.js` ejecuta las pruebas end-to-end directamente (requiere `npm start` en otra terminal).
- `npm run demo` inicia el servidor local si está apagado, ejecuta Chromium y actualiza la captura y los resultados.

## Matriz de fallos

| Escenario | Comportamiento inyectado | Qué revela |
| --- | --- | --- |
| Sin red antes de enviar | No se puede enviar | Intención durable local frente a pérdida |
| Timeout antes del commit | 504 sin mutación | Falla pre-commit reintentable |
| Timeout después del commit | Commit y luego 504 | Ambigüedad por acuse perdido |
| 503 antes del commit | 503 sin mutación | Falla transitoria |
| 503 después del commit | Commit y luego 503 | Un error HTTP puede seguir a una escritura durable |
| Conflicto de negocio | 409 sin commit | Idempotencia no resuelve conflictos |
| Doble replay | Se pierde la primera respuesta y se reintenta | La clave estable suprime la mutación duplicada |
| Recuperación tras reload | La entrada de outbox sobrevive a la recarga | Persistencia de IndexedDB |

El cliente resiliente guarda primero la intención en IndexedDB y reutiliza su clave al reintentar. El endpoint mantiene las claves junto al libro de pedidos, ambos en memoria. El cliente ingenuo descarta pedidos sin red y reintenta fallos ambiguos posteriores al commit sin clave. Las fallas de red son respuestas deterministas del servidor, no pérdida de paquetes ni un emulador completo de red.

## Alcance e interpretación

Es un benchmark educativo, no un sistema comercial de producción. El libro y el mapa de idempotencia se reinician al reiniciar el servidor; no hay transacción de base de datos entre ambos, política de expiración, replicación multirregión, autenticación, reserva de inventario ni integración de pagos. Una clave local puede evitar efectos duplicados solo dentro del alcance y período de retención de su endpoint. Esta demo no prueba entrega universal exactamente-una-vez. No usa Background Sync: la repetición la dispara el usuario y requiere la página abierta.

La arquitectura distingue persistencia local de trabajo oportunista en segundo plano, como explica la [guía de operación offline y en segundo plano de MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation). Playwright aporta un contexto de navegador aislado para reproducir el estado ([API BrowserContext](https://playwright.dev/docs/api/class-browsercontext)).

## Licencias y fixtures

El código original SyncProof usa MIT (`LICENSE`). `fixtures/README.md` documenta por separado la procedencia y dedicación CC0 de los datos de prueba. La captura demo es un artefacto generado por este proyecto. La interfaz usa fuentes instaladas en el sistema, sin recursos externos.

## Atribución

- Colaboradores de MDN, “Offline and background operation”, MDN Web Docs (enlace anterior).
- Colaboradores de Playwright, “BrowserContext”, API Playwright (enlace anterior).
