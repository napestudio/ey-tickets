---
name: client-state-management
description: Convention for choosing and structuring client-side state in this Next.js dashboard — when to use Zustand (local/ephemeral UI state) vs SWR (server-derived data that must stay fresh across mutations from multiple sources). Use when adding a new global client store, a widget that reads server data, or any hook that fetches via a server action.
---

# Zustand vs SWR en este proyecto

Solo hay dos librerías de client-state en uso: `zustand` (`^5`) y `swr` (`^2`). No hay React Query instalado — no lo agregues sin acordarlo antes, para no tener dos formas de resolver lo mismo.

## Árbol de decisión

¿El dato tiene una fuente de verdad en el servidor (una tabla de la base) que puede cambiar por mutaciones de **otros** orígenes mientras el usuario tiene la pantalla abierta (otro componente, otra pestaña, un webhook, el panel superadmin)?

- **Sí → SWR.** Necesitás que el estado se pueda "revalidar" (refetch) de forma centralizada, no solo setearse una vez.
- **No, es un buffer de edición puramente local** (wizard, editor de canvas, estado de un formulario multi-paso) que no necesita estar sincronizado con lo que ven otros usuarios → **Zustand**, o directamente `useState`/`useReducer` si no se comparte entre componentes hermanos.

Ejemplo de cada uno en el repo:
- SWR: `hooks/use-producer-stock-summary.ts` (resumen de stock del pool de la productora — puede cambiar por un webhook de MercadoPago, el panel superadmin, o cualquier otro componente del dashboard).
- Zustand: `app/(dashboard)/dashboard/components/venue-map-editor/use-venue-editor-store.ts` (buffer del editor visual del mapa de venue — se siembra una vez desde props que ya vinieron del servidor con `loadFromSaved`, y no vuelve a leer del servidor hasta que el usuario guarda explícitamente).

## Convención para un hook SWR nuevo

Un hook por recurso en `hooks/use-<recurso>.ts`. Usar `hooks/use-producer-stock-summary.ts` como plantilla:

```ts
"use client";

import useSWR, { mutate } from "swr";
import { getXAction } from "@/lib/actions";

export const X_KEY = "x-resource-name";

// `initial` = valor calculado en el servidor (layout/página) y pasado por props.
export function useX(initial?: XData) {
  const { data, isLoading } = useSWR(X_KEY, () => getXAction(), {
    fallbackData: initial,
    revalidateOnMount: initial === undefined, // con fallback, no refetchear al montar
    refreshInterval: 120_000,      // omitir si el dato solo puede cambiar por acción del propio usuario
    revalidateOnFocus: true,
    focusThrottleInterval: 60_000,
    revalidateOnReconnect: true,
  });
  return { data: data ?? null, isLoading: isLoading && data === undefined };
}

export function refreshX() {
  return mutate(X_KEY);
}
```

Reglas:

- **El fetcher es siempre un server action ya existente** (`'use server'` en `lib/actions.ts`), no una API route nueva creada para el hook. El action ya resuelve `producerId`/`userId` desde la sesión server-side — la key de cache puede ser un string fijo simple porque cada usuario solo ve su propia respuesta.
- **Nunca construir la key de cache con un `producerId`/`userId` que venga del cliente.** Si en algún momento hace falta cachear datos de varios recursos distintos con el mismo hook (ej. por evento), la key debe incluir el id de ese recurso (`["x-resource", recursoId]`), pero jamás un identificador de usuario/productora tomado de props del cliente — ese scoping lo hace el server action con la sesión.
- **Exportar la key y un `refresh<Recurso>()`** para que los componentes que mutan no tengan que importar `swr` directamente ni conocer el nombre exacto de la key.
- **Sembrar con `fallbackData` desde el servidor.** Si el dato se muestra apenas carga la página (ej. el widget del sidebar), calcularlo en el server component (layout/página, en paralelo con el resto con `Promise.all`) y pasarlo como `fallbackData` + `revalidateOnMount: false`. Sin eso, el primer render muestra un skeleton y dispara un server action extra después de hidratar. Ojo: en SWR 2.5 `fallbackData` sola **no** evita el refetch al montar (`revalidateIfStale` es true por default), hace falta `revalidateOnMount: false`.
- **No pollear agresivo.** Las server actions se ejecutan **de a una por pestaña** (cola del router de Next): un poll frecuente hace cola delante de las acciones del usuario (paginar, guardar). 120s + `focusThrottleInterval: 60_000` es el piso razonable para datos que no cambian por acción del propio usuario. El throttle de foco en SWR 2.5 arranca al montar: en el primer minuto el foco no revalida.
- **`refreshInterval`/`revalidateOnFocus` son una red de seguridad, no el mecanismo principal.** Cada sitio que hace la mutación correspondiente debe seguir llamando `refresh<Recurso>()` explícitamente tras el éxito, para que el usuario vea el cambio al instante — el polling/focus solo cubre los casos donde no hay ningún cliente al que avisarle (webhooks, rutas de superadmin) o donde alguien se olvidó de llamar al refresh.

## Qué NO es esto

Esta convención es sobre **cache de datos que viven en el servidor** (la fuente de verdad es la base de datos). Es un problema distinto al de persistir borradores de formularios/wizards en el browser — para eso sigue vigente la regla de arriba en este archivo: **nunca** `localStorage`/`sessionStorage` con una key fija, porque el sistema se usa desde la misma compu/browser por varios usuarios (kiosco, mostrador). El cache de SWR vive en memoria del tab y se pierde al cerrar la pestaña, así que no tiene ese riesgo — pero eso no lo habilita como lugar para guardar estado de usuario que necesite sobrevivir un reload; para eso, si hace falta, la solución es guardado server-side asociado al usuario (escalarlo con el usuario antes de implementarlo).
