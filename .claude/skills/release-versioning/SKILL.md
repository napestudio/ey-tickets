---
name: release-versioning
description: How this app is versioned and released — semver 0.x with package.json as the single source of truth, CHANGELOG.md (Keep a Changelog, in Spanish) with a mandatory "Pasos de deploy" section for migrations/manual SQL/env vars, the develop→main release PR flow, git tags vX.Y.Z, and the dev-only version page at /dashboard/configuracion/version. Use when finishing a change that should be noted in the changelog, preparing a release or release PR, bumping the version, tagging, or touching the version page.
---

# Versionado y releases

## Fuente de verdad

- La versión está en **`package.json` → `"version"`**. No hay otra constante de versión: la página de versión y cualquier otra cosa la leen de ahí.
- Esquema **semver en 0.x** (decisión del equipo, 2026-12-29):
  - **MINOR `0.X.0`:** features nuevas o cualquier cambio que requiera **pasos manuales** al deployar (migraciones de DB, scripts SQL en `prisma/manual/`, env vars nuevas, cambios de contrato de la API externa de superadmin).
  - **PATCH `0.x.Y`:** fixes y mejoras sin pasos manuales.
  - El paso a `1.0.0` lo decide el equipo, no se hace por iniciativa propia.
- `0.1.0` = el estado de producción al iniciar el versionado (main `4d17905`, 2026-12-29).

## `CHANGELOG.md` (raíz del repo)

- Formato Keep a Changelog, **en español**.
- Cada PR a `develop` agrega su entrada bajo `## [Sin publicar]`, en la sección que corresponda:
  - `### Agregado`, `### Cambiado`, `### Corregido`, `### Eliminado`, `### Seguridad`
  - `### Pasos de deploy`: **obligatoria** si hay migraciones, SQL manual, env vars o cualquier acción fuera del deploy de Vercel. Listar cada paso en orden y con el comando exacto (`pnpm db:deploy`, `psql … -f prisma/manual/…sql`, etc.).
- Escribir para quien deploya y para el equipo: qué cambia para la productora, no el detalle de implementación.

## Release (PR `develop` → `main`)

1. En el PR de release: subir la versión en `package.json` según las reglas de arriba.
2. Mover el contenido de `## [Sin publicar]` a `## [0.X.Y] - AAAA-MM-DD` y dejar `## [Sin publicar]` vacío arriba.
3. La descripción del PR copia la sección "Pasos de deploy". Esos pasos se ejecutan **antes** o junto con el deploy del código que los necesita (por ejemplo, las migraciones antes que el código que usa las columnas nuevas).
4. Después del merge a `main`, **solo con confirmación del usuario** (es una acción visible para otros):
   ```bash
   git tag -a v0.X.Y <sha-del-merge-en-main> -m "v0.X.Y"
   git push origin v0.X.Y
   gh release create v0.X.Y --title "v0.X.Y" --notes-file <sección del changelog>   # opcional
   ```
5. Nunca mover ni re-crear un tag ya pusheado. Si algo salió mal, se saca una versión nueva.

## Página de versión (`/dashboard/configuracion/version`)

- **Visible solo con `pnpm dev`** (`NODE_ENV=development`). El flag es `isVersionPageEnabled()` en `lib/app-version-flag.ts`, el **único** lugar a cambiar para habilitarla en otros entornos.
- Ese archivo no tiene imports de node: lo usa la config de nav (`dashboard/lib/config/dashboard-navigation.tsx`, ítem `devOnly`).
- Los datos salen de `getAppVersionInfo()` en `lib/app-version.ts` (`server-only`):
  - versión de `package.json`
  - commit, rama y si hay cambios sin commitear (vía `git`; `null` si no hay git disponible)
  - entorno y versión de Next
  - última migración de `prisma/migrations`
- En producción el ítem no aparece en la nav y la página llama a `notFound()`: se renderiza la UI de "no encontrado" (con `noindex`) sin ningún dato de versión. Ojo: el status HTTP queda en **200**, no 404, porque el layout del dashboard tiene `loading.tsx` y la respuesta se transmite en streaming antes de que la página decida. Verificado con `pnpm build && pnpm start`. Si alguna vez hace falta un 404 real, el chequeo tiene que hacerse antes del streaming (por ejemplo en `proxy.ts`).
