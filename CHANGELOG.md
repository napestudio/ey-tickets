# Changelog

Todos los cambios relevantes de EYTickets se registran en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [versionado semántico](https://semver.org/lang/es/) en 0.x:
- **MINOR** (`0.X.0`): features nuevas o cambios que requieren pasos manuales al deployar.
- **PATCH** (`0.x.Y`): correcciones y mejoras sin pasos manuales.

Cada entrada con migraciones, SQL manual o variables de entorno nuevas incluye la sección **Pasos de deploy**.

## [Sin publicar]

### Agregado
- Pantalla "Detalles y estado" del evento: categoría, edad mínima, restricciones, texto legal, sitio web y estado (no tenían pantalla).
- Productoras suspendidas o con deuda: el panel queda en solo lectura con un aviso y no se pueden vender entradas (tampoco online) ni crear o modificar eventos. Sí pueden comprar paquetes de tickets y confirmar transferencias de compras ya hechas.
- Se aplican los límites de la productora: máximo de invitaciones por evento y de validadores activos por evento (0 = sin límite).
- Vinculación de cuentas de MercadoPago por OAuth ("Vincular con MercadoPago"), dormida hasta cargar las credenciales de la app (PR #157).
- Página "Versión" en Configuración (solo visible en desarrollo) con versión, commit, rama y última migración.
- `CHANGELOG.md` y versionado semántico desde `0.1.0`.

### Cambiado
- Índices nuevos en `orders`, `ticket_orders`, `ticket_types`, `discount_codes` y `validator_tokens` para las consultas más usadas del dashboard (widget de stock, páginas de evento, ventas, reportes, validadores).
- Dashboard más rápido: la sesión se resuelve con 1 consulta en vez de 3 en cada página y acción; las páginas del evento (ventas, canceladas, transferencias, validadores, imágenes, entradas, tipos de entrada, vender entrada, venta rápida) cargan solo lo que muestran y en paralelo; la lista de eventos ya no descarga todas las entradas emitidas; la pantalla de Entradas obtiene las ventas de todos los tipos en una sola consulta (antes, una por tarjeta); el reporte de evento pasa de 18 a 12 consultas con resultados idénticos.

- Widget "Disponibles" del menú: el valor llega ya calculado con la página (antes aparecía un esqueleto y se pedía después), se actualiza cada 2 minutos en vez de cada 30 segundos y la animación ya no carga la librería gsap en todas las pantallas del panel.
- Las pantallas del panel muestran un esqueleto con la forma de la página mientras cargan, en lugar de un spinner a pantalla completa.
- Ajustar stock y configurar el mapa de un evento ya no recargan la página dos veces.
- La tabla de entradas vendidas y canceladas trae los datos del evento y de los tipos de entrada una sola vez por página, en vez de repetirlos en cada fila (2 consultas menos por página, mismo resultado).
- Descuentos, invitados, métodos de pago, editar evento, alta y edición de tipo de entrada y mapa de asientos ya no cargan el evento completo con todas sus relaciones: cada una trae solo lo que muestra (5 a 6 consultas menos por página). En el diálogo de invitados, los tipos de entrada aparecen en el orden configurado (como en Entradas).
- La pantalla de imágenes del evento muestra la imagen optimizada (redimensionada) en vez del archivo original.
- Interno (sin cambios en la base ni en la API): los modelos del stock que la productora le compra a la plataforma pasan a llamarse `StockPackage` y `MemberStockAllocation` (antes `TicketPackage`/`MemberTicketAllocation`), para no confundirlos con las entradas de los asistentes. Las tablas, los enums de Postgres, las URLs y el JSON de `/api/superadmin` no cambian.

### Corregido
- **Sobreventa de entradas.** Ya no se pueden vender más entradas que el stock de un tipo de entrada, ni siquiera con compras simultáneas (antes, 12 compras a la vez con 5 disponibles entraban todas). Aplica a la compra online, la boletería, la venta rápida y las invitaciones.
  - Quien entra al checkout tiene sus entradas reservadas durante los 15 minutos para pagar; si no paga, se liberan solas.
  - Las compras por transferencia reservan hasta que la productora las confirme o cancele.
  - Si MercadoPago aprueba un pago después de la ventana de 15 minutos, las entradas se emiten igual (nunca se cobra sin entregar), incluso si la orden ya figuraba vencida, y queda registrado en el log si el tipo se pasó del cupo.
  - El selector de cantidad del comprador y los formularios del panel ofrecen como máximo lo que queda (antes solo el límite por venta), y un tipo lleno se muestra "Agotado" mientras otros están pagando.
  - No se puede bajar el stock de un tipo por debajo de lo vendido, invitado o en proceso de compra. Sumar stock a un tipo agotado lo vuelve a habilitar.
- Boletería y venta rápida mostraban el doble de entradas disponibles en tipos 2x1, la boletería nunca mostraba un tipo como agotado, y el diálogo de invitaciones calculaba lo disponible con la cantidad de QRs (mal en eventos de varias fechas y contando canceladas).
- Venta en boletería: el precio se calcula en el servidor (antes se guardaba el total que mandaba el navegador) y se verifica que el tipo de entrada sea del evento. La venta rápida tampoco acepta un tipo de entrada de otro evento.
- Si falla el mail con las entradas (dirección mal escrita, proveedor caído), la venta ya no se informa como fallida: las entradas se emitieron. Antes la boletería mostraba error y se podía vender dos veces.
- Mapa de asientos: una mesa cuenta como tantas unidades de stock como su capacidad (contaba 1, así que una sola mesa agotaba el sector).
- En producción, los avisos de error del panel y de la compra muestran el motivo real (productora suspendida, sin permiso, límite alcanzado, stock insuficiente, asiento no disponible, invitación ya completada, etc.). Antes, en el sitio publicado, aparecía un texto genérico en inglés porque Next oculta el mensaje de los errores del servidor. Los errores internos siguen sin mostrarse y ahora quedan registrados en el log del servidor.
- Venta en boletería: ya no queda un error "sin manejar" en la consola después del aviso de error, y el total se recalcula también cuando cambia solo el descuento aplicado.
- Tabla de entradas vendidas: si se cambiaba el tamaño de página o el filtro de invitaciones mientras se escribía una búsqueda, la búsqueda podía pisar el resultado con los valores anteriores.
- App de validadores: el escáner usa siempre la versión actual de la actualización de estadísticas, sin reiniciar la cámara.
- La página "Versión" responde 404 real fuera de desarrollo (devolvía 200 con la pantalla de "no encontrado").
- Ya no se registra un error en el log del servidor cada vez que se cierra la sesión de un usuario eliminado (el cierre de sesión funcionaba; el log era ruido).
- Campos de texto del sitio: el estado de error (`aria-invalid`) pinta el borde de rojo, como indicaba la documentación.
- Cancelar una entrada libera su lugar en el stock del tipo de entrada (y lo reabre si estaba agotado) y libera el asiento si tenía.
- Reportes para superadmin: ahora lista y muestra los eventos de todas las productoras.
- Perfil: el rol Manager se muestra con su nombre.
- Mapa de asientos del comprador: se ve igual que en el editor (filas separadas, mesas, escenario, entrada y salida, precios por sector) y sin errores. Todavía no está conectado a la compra.
- Pausar/activar/eliminar un tipo de entrada desde la pantalla de Entradas ahora refresca la tarjeta (revalidaba `/dashboard/evento/undefined`) y el aviso de éxito solo aparece si la acción salió bien.

### Eliminado
- Tablas `Account` y `Session` de la base: eran del login con Google y del adaptador de NextAuth, que ya no existen (login solo con email y contraseña, sesiones JWT). También se quitó del seed un token de Google de ejemplo (vencido).
- Código sin uso: la pestaña vieja de validadores con su sección de sesiones (y la acción que las listaba), y las pestañas viejas de detalles e imagen del evento.
- **Cobro con Access Token de MercadoPago pegado a mano.** MercadoPago se cobra únicamente con la cuenta vinculada por OAuth. Se borran los métodos de MercadoPago existentes que no estaban vinculados (en producción, todos) y las productoras afectadas ven un aviso para volver a vincular su cuenta. Transferencia y efectivo no cambian.

### Seguridad
- Nadie puede acaparar el stock con compras sin pagar: cada comprador puede tener hasta 5 compras abiertas por evento (checkouts dentro de los 15 minutos y transferencias sin confirmar). Antes, como el checkout reserva las entradas, un script podía dejar un evento "Agotado" abriendo compras en loop. Se identifica al comprador con un hash de su IP; el IP no se guarda.
- La página pública de la orden mandaba al navegador todos los códigos de descuento del evento, con su porcentaje: cualquiera que iniciara una compra podía leerlos. Ahora solo llega el porcentaje del código aplicado a esa orden. También se quitó la acción pública que devolvía la orden completa por id.
- Un código de descuento vale para 1 entrada por compra también en el servidor (antes solo lo limitaba la pantalla, y armando el pedido a mano se conseguía el descuento sobre 10 entradas).
- Creaciones y ajustes de stock simultáneos ya no permiten asignar más tickets que los comprados a la plataforma (probado: con 3 disponibles, 8 altas a la vez entraban todas).
- Confirmar, cancelar y ver transferencias pendientes requiere ser Owner, Admin o Manager: confirmar emite las entradas, y antes alcanzaba con ser de la productora (también un Vendedor).
- La venta rápida registra el medio de pago en efectivo del evento en vez del que mande el navegador.
- Las acciones del panel validan sesión, permiso y que el recurso sea de la productora: eventos (editar, cancelar, borrar, crear), códigos de descuento, usuarios (cambio de rol y baja, con reglas por rol), invitaciones del equipo, datos y configuración de la productora, listados de ventas y exportación, tipos de entrada y mapa del evento. Se eliminaron 14 acciones públicas sin uso y otras 15 dejaron de ser públicas.
- Las páginas de un evento (`/dashboard/evento/[id]/*`) responden 404 si el evento es de otra productora.
- Usuarios con rol Vendedor o Manager ya no pueden abrir Configuración → Usuarios ni Métodos de pago.
- La lista de usuarios ya no envía los hashes de contraseña al navegador.
- `/dashboard/codigos` solo muestra los códigos de la propia productora (mostraba los de todas).
- Validadores: un token desactivado ya no permite iniciar sesión y cierra las sesiones abiertas; los tokens se generan con un generador criptográfico; un validador solo puede validar/invalidar entradas de su evento.
- Regenerar asientos verifica que el evento sea de la productora antes de borrar.
- Un usuario eliminado queda deslogueado en el próximo pedido.
- `next.config.ts` ya no declara en `env` variables que no se usaban (`API_KEY`, `GOOGLE_ID`, `GOOGLE_SECRET`, `GOOGLE_MAPS_API_KEY`).
- Se elimina de la base la columna con los Access Tokens de MercadoPago en texto plano.
- Los tokens de MercadoPago ya no llegan al navegador; auth en las server actions de pago; el monto del checkout se calcula en el servidor (PR #157).

### Pasos de deploy
Variables de entorno que ya no se usan y se pueden borrar de Vercel: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

0. Las migraciones nuevas de esta versión se aplican con el `pnpm db:deploy` del paso 5. Incluye `20261230000100_producer_limits_zero_means_unlimited` (pasa los límites por defecto a 0 = sin límite, para que nadie quede bloqueado) `20261230000200_drop_unused_auth_adapter_tables` (borra las tablas `Account` y `Session`; si tuvieran filas, son de un login que ya no existe) y `20261230000300_add_order_checkout_client_hash` (agrega una columna nullable a `orders`, sin reescribir la tabla).
1. Pasar la base de producción a migraciones (una sola vez): seguir la sección "Migraciones de base de datos" de `CLAUDE.md` (verificar diff → `migrate resolve --applied 20261229000000_baseline`). **No** correr todavía `pnpm db:deploy`.
2. Crear los índices sin bloquear escrituras, en horario de poco tráfico: `psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/manual/20261229175406_add_dashboard_hot_path_indexes.concurrently.sql` (`DIRECT_URL` = host de Neon **sin** `-pooler`; nunca con `--single-transaction`). La última consulta del script debe devolver 0 filas (si no, ver skill `prisma-migrations`).
3. **Antes de migrar, que no haya pagos de MercadoPago en curso** con los métodos viejos: después de la migración el webhook ya no puede verificarlos (no queda token) y esas órdenes no emitirían entradas. Chequear que esto dé 0 (o esperar a que venzan): `SELECT count(*) FROM orders o JOIN payment_methods pm ON pm.id = o."paymentMethodId" WHERE pm.type = 'DIGITAL' AND o.status = 'PENDING' AND o."createdAt" > now() - interval '2 hours';`
4. Cargar en Vercel las variables de la vinculación (**obligatorias**: sin ellas MercadoPago no está disponible): `MP_OAUTH_CLIENT_ID`, `MP_OAUTH_CLIENT_SECRET`, `MP_TOKEN_ENCRYPTION_KEY`, `MP_SITE_URL`, y opcionalmente `MP_WEBHOOK_SECRET`, `CRON_SECRET`. Registrar el redirect URI `${MP_SITE_URL}/api/mercadopago/oauth/callback` en la app de MercadoPago.
5. `pnpm db:deploy`: aplica `20261229000100_add_mercadopago_accounts`, `20261229175406_add_dashboard_hot_path_indexes` (no hace nada, los índices ya existen) `20261230000000_remove_manual_mercadopago_tokens` (borra los métodos de MercadoPago no vinculados y la columna `apiKey`, y marca a esas productoras para el aviso), `20261230000100_producer_limits_zero_means_unlimited`, `20261230000200_drop_unused_auth_adapter_tables` y `20261230000300_add_order_checkout_client_hash`. Deployar el código en el mismo momento.

## [0.1.0] - 2026-12-29

Estado de producción al iniciar el versionado (`main` en `4d17905`).
