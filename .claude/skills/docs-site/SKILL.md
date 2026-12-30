---
name: docs-site
description: Convention for the user-facing documentation site at /docs (app/(website)/docs) — its own layout, the single source of truth for the sidebar (nav-config.ts), and which dashboard feature each guide page documents. Use when adding a new /docs guide page, and whenever you change a dashboard flow that already has a guide here (routes, labels, wizard steps, field names) — the guide can silently go stale.
---

# Sitio de documentación de usuario (`/docs`)

Documentación pública para que los organizadores aprendan a usar el dashboard. Vive en `app/(website)/docs/` (route group `(website)`, pero la URL es simplemente `/docs` — los route groups no afectan la URL).

## Layout propio, no el de marketing

`/docs` **no** usa el `NavBar`/`Footer`/`PreFooter` de marketing. Esos tres componentes ocultan su render con un check de `pathname` (`components/nav-bar/nav-bar.tsx`, `components/footer/footer.tsx`, `components/pre-footer/pre-footer.tsx`): ya excluían `/validar` y `/dashboard`, y ahora también excluyen `/docs`. `app/(website)/docs/layout.tsx` define su propio header minimalista (logo + link a `/dashboard`) y el shell de sidebar + contenido.

Si en el futuro se agrega otra ruta que tampoco deba llevar el chrome de marketing, el patrón es el mismo: sumarla al `pathname.startsWith(...)` de esos tres archivos.

## `nav-config.ts` es la única fuente de la navegación

`app/(website)/docs/nav-config.ts` exporta `DOCS_NAV: DocsNavSection[]` — el sidebar (`components/docs-sidebar.tsx`) y las páginas de índice (`page.tsx` de cada categoría) se generan a partir de esto, **no** escaneando el filesystem. Agregar una guía nueva siempre son dos pasos:

1. Crear `app/(website)/docs/<categoria>/<slug>/page.tsx`.
2. Agregar la entrada `{ title, href }` correspondiente en `DOCS_NAV` (y, si aplica, en la página de índice de la categoría, ej. `eventos/page.tsx`, que además marca `ready: true/false`).

## Piezas compartidas (`components/docs-ui.tsx`)

- `DocsPageHeader` — título + descripción al tope de cada página.
- `GuideStep` — paso numerado con título + contenido (así se armó la guía de "Crear un evento").
- `GuideScreenshot` — captura real (usa `next/image`, requiere `src`/`width`/`height`/`alt`; `width`/`height` deben ser las dimensiones reales del PNG, si no la imagen sale distorsionada).
- `ScreenshotPlaceholder` — caja con borde punteado para cuando todavía NO hay captura real (ej. el diálogo "¡Evento creado!" en `eventos/crear`, pendiente porque conseguirlo requiere crear un segundo evento de prueba).
- `DocsNote` — callout informativo (usa `components/ui/alert.tsx`).
- `ComingSoonNotice` — para las páginas que ya están en el sidebar pero sin contenido todavía.

Contenido siempre en español (regla del proyecto: UI en español, código/negocio en inglés — esto es contenido de cara al usuario, no código).

## Capturas reales: Cloudinary, no el repo

Las capturas van a **Cloudinary** (mismas credenciales que `lib/cloudinary-upload.ts`, `.env`: `CLOUDINARY_CLOUD_NAME`/`CLOUDINARY_API_KEY`/`CLOUDINARY_API_SECRET`), **nunca** como archivo en `public/` — pedido explícito del usuario para no meter binarios al repo. Convención de `public_id`: `docs/<guía>/<NN-paso>` (ej. `docs/eventos-crear/01-datos`). El código de la página referencia la URL completa (`https://res.cloudinary.com/<cloud_name>/image/upload/<public_id>.png`) vía una constante `CLOUD` al tope del archivo — ver `eventos/crear/page.tsx` como plantilla.

Flujo que funcionó para generarlas (todo corrido como scripts sueltos en el scratchpad, Playwright ya instalado — ver [[project_no_browser_automation]]):

1. **Login manual, una sola vez.** El login es por Google OAuth o Credentials (`app/api/auth/[...nextauth]/options.ts`) — no se puede automatizar sin credenciales. Lanzar Chromium **headed** (`headless: false`), navegar a `/ingresar`, hacer polling de `page.url()` hasta que contenga `/dashboard`, y guardar la sesión con `context.storageState({ path: ... })`. Las corridas siguientes reusan ese `storageState` en un `newContext()` headless — no hace falta volver a loguear.
2. **Rellenar el wizard real con datos de ejemplo** (no pantallas vacías) y capturar cada paso con `page.screenshot()` antes de avanzar. Selects de Radix: `page.getByText(placeholder).click()` + `page.getByRole("option", { name }).click()`. El editor de descripción es Tiptap (`.ProseMirror`, contenteditable). Subir imagen real: `page.locator('input[type=file]').setInputFiles(...)` (se usó `public/og.jpg` del propio repo como imagen de prueba).
3. **Si el flujo termina en una mutación real** (acá, crear el evento) — confirmar con el usuario antes de someter el formulario, no asumir que una base remota (Neon en este proyecto) es descartable. Si además una captura expone datos reales de la cuenta del usuario que no son presentables para un sitio público sin login (pasó con un método de pago llamado como una palabrota) — avisar y esperar a que el usuario lo arregle en vez de publicarlo o editarlo a mano.
4. **Subir con el mismo pipeline que ya usa la app**: no reinventar la compresión — llamar al mismo `cloudinary.uploader.upload_stream` que `lib/cloudinary-upload.ts`, pasando `overwrite: true` (y `invalidate: true` si se está reemplazando una captura ya publicada) para poder re-subir sin cambiar la URL.
5. **Capturas del wizard: sin el sidebar.** Usar `locator.screenshot()`, no `page.screenshot({ fullPage: true })`. El layout del dashboard (`app/(dashboard)/dashboard/layout.tsx`) tiene una estructura fija: `<div class="flex min-h-svh ..."><div class="bg-neutral-900 ...">` (sidebar) `<div class="flex flex-col md:ml-55 ...">` (contenido, con `{children}`). El selector `div.flex.min-h-svh > div` matchea ambos hijos directos — `.nth(1)` da el contenido sin sidebar. Excepción: la captura del paso 1 ("Iniciar el asistente") es un recorte de **solo el botón** "Crear evento" (`locator.screenshot()` sobre `page.getByRole("link", { name: "Crear evento" })`, `fit="natural"` en `GuideScreenshot` para que no se estire) — no de toda la pantalla.
6. **El paso "Imagen" se captura ANTES de subir un archivo** (el estado vacío "Subí una imagen", no el preview con una imagen ya cargada) — es lo que un usuario ve primero al llegar a ese paso.
7. **Las dimensiones (`width`/`height` de `GuideScreenshot`) dependen del recorte**: una captura del área de contenido sin sidebar da ~1024px de ancho (no 1280, que es el viewport completo) — siempre releer el PNG real (ver el truco de leer el IHDR chunk más abajo) en vez de asumir el viewport.

```js
// Leer width/height reales de un PNG sin dependencias (bytes 16-23 = IHDR)
const buf = fs.readFileSync(file);
const width = buf.readUInt32BE(16);
const height = buf.readUInt32BE(20);
```

## Mapa guía → feature real (mantenerlo al día)

Cada guía documenta un flujo concreto del dashboard. Si cambia el flujo, hay que revisar la guía en el mismo cambio:

| Guía (`/docs/...`) | Estado | Qué documenta | Archivos fuente a revisar si cambian |
|---|---|---|---|
| `eventos/crear` | Completa, con capturas reales (Cloudinary) salvo el diálogo final | Los 6 pasos del wizard de creación (Datos, Tipo, Fechas, Lugar, Imagen, Pagos); el diálogo de éxito está descrito en texto pero con `ScreenshotPlaceholder` (no capturado) | `app/(dashboard)/dashboard/components/create-event-wizard/*.tsx`, `components/dashboard/events-display.tsx` + `app/(dashboard)/dashboard/components/new-event-button/new-event-button.tsx` (botón "Crear evento"), `app/(dashboard)/dashboard/lib/config/dashboard-navigation.tsx` (entrada de sidebar "Eventos"), `components/dashboard/add-payment-method-dialog.tsx` + `components/dashboard/connect-mercadopago-button.tsx` (alta de método de pago dentro del paso Pagos). **Pendiente:** el día que se carguen las env vars de OAuth de MercadoPago (`MP_OAUTH_CLIENT_ID`/`SECRET`), el alta de MP pasa de "Access Token" a "Vincular con MercadoPago" (popup) — actualizar el texto del paso "Métodos de pago" y su captura en ese momento, no antes (mientras OAuth está apagado la guía actual es correcta) |
| `eventos/editar` | Stub (`ComingSoonNotice`) | Pendiente — wizard de edición (solo 3 pasos: Datos, Fechas, Lugar) | `app/(dashboard)/dashboard/components/edit-event-wizard/*.tsx`, `components/dashboard/edit-event-form.tsx`, `components/dashboard/event-details/*` |
| `eventos/eliminar` | Stub | Pendiente — eliminar evento y qué pasa con entradas vendidas | buscar la acción de eliminar evento en `lib/actions.ts` |
| `eventos/tipos-de-entrada` | Stub | Pendiente — crear `TicketType` para un evento | `app/(dashboard)/dashboard/evento/[id]/ticket-types/new/page.tsx`, `app/(dashboard)/dashboard/components/ticket-type-form/ticket-type-form.tsx` |
| `eventos/asignar-entradas` | Stub | Pendiente — ajustar stock de un tipo de entrada (modelo delta-based, ver skill `ticket-stock-flow`) | `app/(dashboard)/dashboard/components/edit-ticket-type-form/edit-ticket-type-form.tsx`, `lib/api/ticket-types.ts` (`adjustTicketTypeStock`) |

Cuando se complete el contenido de un stub, actualizar esta tabla (estado → "Completa") y el `ready` flag en `eventos/page.tsx`.

## Trampa: verificar contra lo que realmente se renderiza, no contra cualquier archivo que "parezca" la fuente

El sidebar real del dashboard es `components/dashboard/side-bar.tsx`, alimentado por `getSidebarNav()` en `app/(dashboard)/dashboard/lib/config/dashboard-navigation.tsx` — ahí "Eventos" es un link plano a `/dashboard/eventos`, **sin** submenú. Existe un segundo archivo, `app/(dashboard)/dashboard/data/menuData.ts` (consumido por `app/(dashboard)/dashboard/components/dashboard-navigation/dashboard-navigation.tsx`), que sí define un submenú "Eventos → Nuevo" — pero ese componente **no se importa en ningún lado** (`app/(dashboard)/dashboard/layout.tsx` usa `getSidebarNav`, no `DashboardNavigation`). Es código muerto. La guía `eventos/crear` citó "Eventos → Nuevo" basándose en `menuData.ts` sin verificar contra `layout.tsx`, y el usuario lo detectó en la captura real porque ese submenú no existe en la UI. Antes de escribir una instrucción de navegación ("abrí X → Y"), rastrear el componente hasta el `layout.tsx` que realmente lo importa — un `grep` del texto del label no alcanza si hay dos implementaciones del mismo concepto.

## Por qué esto importa

Esta guía de `/docs/eventos/crear` describe textualmente labels, orden de pasos y rutas que están hardcodeadas en los componentes del wizard (ej. "Eventos → Nuevo" en `menuData.ts`, el texto del botón "Crear evento", los 6 nombres de paso en `wizard-stepper.tsx`). Un rename de label, un paso agregado/quitado, o un cambio de ruta en cualquiera de los archivos fuente listados arriba deja la guía describiendo una pantalla que ya no existe así — hay que tratarlo como parte del mismo cambio, no como una tarea de documentación aparte para después.
