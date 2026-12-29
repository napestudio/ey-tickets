# Changelog

Todos los cambios relevantes de EYTickets se registran en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [versionado semántico](https://semver.org/lang/es/) en 0.x:
- **MINOR** (`0.X.0`): features nuevas o cambios que requieren pasos manuales al deployar.
- **PATCH** (`0.x.Y`): correcciones y mejoras sin pasos manuales.

Cada entrada con migraciones, SQL manual o variables de entorno nuevas incluye la sección **Pasos de deploy**.

## [Sin publicar]

### Agregado
- Vinculación de cuentas de MercadoPago por OAuth ("Vincular con MercadoPago"), dormida hasta cargar las credenciales de la app (PR #157).
- Página "Versión" en Configuración (solo visible en desarrollo) con versión, commit, rama y última migración.
- `CHANGELOG.md` y versionado semántico desde `0.1.0`.

### Seguridad
- Los tokens de MercadoPago ya no llegan al navegador; auth en las server actions de pago; el monto del checkout se calcula en el servidor (PR #157).

### Pasos de deploy
1. Pasar la base de producción a migraciones (una sola vez): seguir la sección "Migraciones de base de datos" de `CLAUDE.md` (verificar diff → `migrate resolve --applied 20261229000000_baseline` → `pnpm db:deploy`, que aplica `20261229000100_add_mercadopago_accounts`).
2. (Opcional, para activar OAuth) Cargar en Vercel `MP_OAUTH_CLIENT_ID`, `MP_OAUTH_CLIENT_SECRET`, `MP_TOKEN_ENCRYPTION_KEY`, `MP_SITE_URL` y opcionalmente `MP_WEBHOOK_SECRET`, `CRON_SECRET`. Registrar el redirect URI `${MP_SITE_URL}/api/mercadopago/oauth/callback` en la app de MercadoPago.

## [0.1.0] - 2026-12-29

Estado de producción al iniciar el versionado (`main` en `4d17905`).
