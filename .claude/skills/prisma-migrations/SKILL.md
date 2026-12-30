---
name: prisma-migrations
description: Advanced Prisma Migrate procedures for this repo (Prisma 7.8, Postgres on Neon) beyond the basic flow in CLAUDE.md — the prisma.config.ts guard that blocks migrate dev/reset/db push against non-local hosts, DIRECT_URL for Neon, adding indexes to large production tables without blocking writes (CREATE INDEX CONCURRENTLY + IF NOT EXISTS migration), Prisma index naming, renaming models/enums with @@map without any DB change and how to prove it, and what never to do. Use when creating a migration that adds indexes, renames models/fields/enums, touches big tables (orders, ticket_orders), or when running any prisma command against a non-local database.
---

# Migraciones: procedimientos avanzados

El flujo básico está en CLAUDE.md, sección "Migraciones de base de datos":
- `pnpm db:migrate --name x` en local
- `pnpm db:deploy` en otros entornos
- `pnpm db:status`
- la línea base `20261229000000_baseline`

Esta skill cubre lo que no está ahí.

## Reglas duras

- **Nunca `prisma db push`.** Todo pasa por migraciones.
- **Nunca editar una migración ya aplicada** en alguna base (Prisma guarda el checksum). Para corregir algo, crear una migración nueva.
- **`migrate dev` y `migrate reset` solo contra la base local.** `migrate dev` puede ofrecer un **reset** (borra todo) si detecta drift.
- **El guard de `prisma.config.ts`** bloquea `migrate dev`, `migrate reset` y `db push` si el host de la URL (incluida `--url`) no es `localhost`/`127.0.0.1`/`::1` ni `MIGRATE_DEV_ALLOWED_HOST`. Para una branch de Neon de desarrollo, setear `MIGRATE_DEV_ALLOWED_HOST=<host de la branch>`, **nunca** el de producción. No desactivar el guard.
- **Cualquier comando contra producción** (`status`, `diff`, `resolve`, `deploy`, SQL manual) se corre **solo con confirmación explícita del usuario** en ese momento.

## Conexión (Neon)

`prisma.config.ts` usa `DIRECT_URL ?? DATABASE_URL`.
- En Neon, `DATABASE_URL` es el host `-pooler` (PgBouncer, modo transacción), que rompe los advisory locks de Migrate.
- Para correr el CLI contra Neon, setear `DIRECT_URL` al mismo string **sin** `-pooler` en el host. Si se usa la integración Vercel↔Neon, es `DATABASE_URL_UNPOOLED`.
- El runtime de la app (`lib/prisma.ts`) sigue usando la URL pooled.

En PowerShell, `$env:X = …` queda seteado para toda la sesión, y los comandos siguientes apuntarían a esa base. Preferir Git Bash con la variable inline (`DIRECT_URL=… pnpm prisma migrate status`), o `Remove-Item Env:DIRECT_URL` apenas termines.

## Índices en tablas grandes (sin bloquear escrituras)

`CREATE INDEX` común bloquea las escrituras de la tabla mientras se construye: las compras de entradas quedarían esperando. `CREATE INDEX CONCURRENTLY` no bloquea, pero **no puede ir dentro de una transacción**. Prisma manda todo el `migration.sql` como un único script, así que no sirve dentro de una migración con más de una sentencia.

Procedimiento:
1. Agregar los `@@index([...])` al schema.
2. `pnpm db:migrate --name add_<algo>_indexes --create-only` (local), y editar el SQL generado para que cada sentencia sea `CREATE INDEX IF NOT EXISTS "…"`. Después `pnpm db:migrate` para aplicarla en local.
3. Crear `prisma/manual/<misma_migración>.concurrently.sql` con las **mismas** sentencias como `CREATE INDEX CONCURRENTLY IF NOT EXISTS "…"`, más el chequeo:
   ```sql
   SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE NOT i.indisvalid; -- debe dar 0 filas
   ```
4. **Producción** (🔒 confirmar con el usuario, en horario de poco tráfico):
   1. `psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/manual/….concurrently.sql`. psql manda sentencia por sentencia; **nunca** usar `-1`/`--single-transaction`. En el SQL editor de Neon, correr una sentencia por vez.
   2. Si quedó un índice INVALID (lo muestra el chequeo): `DROP INDEX CONCURRENTLY "<nombre>";` y reintentar. `IF NOT EXISTS` saltearía un índice inválido sin avisar.
   3. `pnpm db:deploy`: la migración no hace nada en prod (los índices ya existen) y en bases nuevas los crea normalmente.
5. Anotar los pasos en `CHANGELOG.md` → "Pasos de deploy" (skill `release-versioning`).

**Nombres de índice de Prisma:** `{tabla}_{col1}_{col2}_idx`, con el nombre físico de la tabla (`@@map`) y las columnas en camelCase tal cual (los campos no tienen `@map`). Ej: `orders_eventId_status_isInvitation_idx`. El SQL manual tiene que usar **exactamente** ese nombre y esas columnas, si no Prisma lo ve como drift.

## Renombrar modelos, campos o enums sin tocar la DB

- **Modelo:** `model StockPackage { … @@map("ticket_packages") }`. Los nombres de PK/FK/índices derivan de la tabla y no cambian.
- **Enum:** `enum StockPackageStatus { … @@map("TicketPackageStatus") }`.
- **Campo de relación** (ej. `Producer.ticketPackages` → `stockPackages`): es solo del cliente de Prisma, no está en la DB.
- **Campo escalar:** `newName Type @map("oldName")`.

Probar que la DB no cambia (sin conexión):
```bash
git show HEAD:prisma/schema.prisma > /tmp/before.prisma   # o al scratchpad
pnpm prisma migrate diff --from-schema /tmp/before.prisma --to-schema prisma/schema.prisma --exit-code   # 0 = sin cambios
```
Y contra la base local: `pnpm prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` debe dar 0.

**Cuidado con el JSON de las APIs:** si una ruta devuelve objetos de Prisma con spread (`{ ...producer }`), renombrar un campo de relación cambia las keys del JSON. La API de superadmin es contrato externo, así que hay que mapear explícitamente a la key vieja.

## Raw SQL

En `$queryRaw`, las tablas van con su nombre físico (`orders`, `ticket_orders`, `producer_members`, `"User"`, que no tiene `@@map`) y las columnas entre comillas en camelCase (`"eventId"`). Renombrar un modelo con `@@map` no rompe el raw SQL; renombrar una tabla sí.
