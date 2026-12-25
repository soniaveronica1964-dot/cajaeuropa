# Caja operativa

Panel React para gestionar turnos, cuentas, movimientos, bonos, logística, tareas y usuarios.

Desde la vista Caja, el botón de cámara descarga el cierre como PNG de 3840 × 2160, con las cuentas y operaciones del turno seleccionado.

Para clasificar los bonos de Caja por plataforma de origen, ejecutá `supabase_bonus_platform_origin.sql` en las bases existentes antes de desplegar esta versión. En los bonos se puede elegir **1 = Ganamos**, **2 = MultiPanel** o dejarlos sin clasificar.

## Estadísticas de plataformas · Ganamos

Las estadísticas consultan Ganamos en vivo desde funciones servidoras. La página puede mostrar depósitos, retiros, neto, bonos de Ganamos, bonos Ganamos anotados en Caja, comparativas con el período anterior y agregados diarios/horarios. Los bonos de Caja se comparan por caja; como el origen guardado es `1 = Ganamos` o `2 = MultiPanel` y no identifica una cuenta individual, no se atribuyen a una tarjeta de plataforma individual. MultiPanel todavía no tiene conexión API.

### Preparación de Supabase

1. Habilitá Supabase Auth y creá las cuentas autorizadas que usarán Caja. Desactivá el registro público de usuarios.
2. Ejecutá `supabase_bonus_platform_origin.sql`, `supabase_platform_integrations.sql` y `supabase_platform_statistics_jobs.sql` desde SQL Editor en cada base existente. En una base nueva, ejecutá también estos tres scripts después de `supabase_install.sql`.
3. Configurá estas variables en `.env.local` para desarrollo y en el entorno de servidor de Vercel para producción:

   ```dotenv
   SUPABASE_URL=https://tu-proyecto.supabase.co
   SUPABASE_ANON_KEY=tu-clave-anon
   SUPABASE_SERVICE_ROLE_KEY=clave-service-role-solo-servidor
   PLATFORM_CREDENTIALS_ENCRYPTION_KEY=clave-base64-de-32-bytes
   ```

   La clave de cifrado se genera con `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Guardala de forma persistente y respaldada: si se pierde o cambia, las contraseñas cifradas existentes no se podrán descifrar. No uses el prefijo `VITE_` en las variables servidoras ni publiques la clave `service_role` o la clave de cifrado.
4. En Vercel, desplegá como funciones Node.js; las rutas `/api/ganamos/config`, `/api/ganamos/stats` y `/api/ganamos/stats/step` están en `api/ganamos/`. Para desarrollo, el middleware de Vite expone las mismas rutas con las variables servidoras de `.env.local`.
5. Iniciá sesión en Caja y guardá el usuario y la contraseña de Ganamos en **Configuración → Control de fichas**, una cuenta por plataforma y caja. Después, abrí **Estadísticas → Plataformas**.

Ganamos usa UTC (GMT+0). El rango actual está limitado a 31 días y se compara con el período inmediatamente anterior de igual duración. Para entregar el progreso solicitado, Caja consulta una página a la vez y espera 10 segundos entre todas las peticiones a Ganamos (login, resúmenes y movimientos). Primero consulta la página inicial de cada día; con los `total_count` calcula y muestra el número exacto de llamadas restantes. Los movimientos se paginan de 100 en 100. El reporte se pausa al salir/cerrar Estadísticas y se reanuda al volver; puede tardar varios minutos o más según la cantidad de movimientos. La cookie temporal de Ganamos se guarda cifrada dentro del trabajo reanudable y se elimina al completar, cancelar o fallar. Las credenciales se cifran con AES-256-GCM antes de guardarse en Supabase.

**Validación de login pendiente:** el POST `/api/user/login` confirmado usa `username` y `password` y responde `status: 0`, pero no se identificó un encabezado `Set-Cookie` ni otra petición que cree la cookie `session`. La integración rechaza el login si no recibe esa cookie; no reutiliza cookies copiadas desde el navegador. Antes de usarla, hay que identificar de forma segura cómo se crea la sesión servidor-a-servidor.

## Desarrollo

```bash
npm install
npm run dev
```

La aplicación funciona con datos demo sin configuración adicional. Para conectar Supabase, copiá `.env.example` como `.env.local` y completá `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Para usar las funciones Ganamos localmente, completá también las variables servidoras de la sección anterior. En Vercel también se admiten opcionalmente `CAJACELTA_VITE_PUBLIC_SUPABASE_URL` y `CAJACELTA_VITE_PUBLIC_SUPABASE_ANON_KEY`; si están definidas las variables estándar, estas tienen prioridad.

### Actualización automática de bonos y fichas

Caja escucha los cambios de bonos y fichas del turno abierto mediante Supabase Realtime y vuelve a consultar únicamente esos datos. Para habilitarlo en cada proyecto Supabase, ejecutá `supabase_realtime_sync.sql` desde SQL Editor. Las políticas RLS también deben permitir que el rol de la aplicación lea las tablas `bonos`, `fichas` y `lineas_bonos`; el script habilita la publicación Realtime, pero no cambia permisos.

### Objetivos

Para habilitar **Configuración → Objetivos**, el resumen de objetivos en la parte superior de Caja y **Estadísticas → Objetivos**, ejecutá `supabase_objetivos_setup.sql` desde SQL Editor en la base existente antes de desplegar esta versión. Si ya instalaste una versión anterior de esta migración, volvé a ejecutarla para actualizar la herencia de porcentajes por día de semana y el orden persistente de objetivos. En una base nueva, ejecutalo después de `supabase_install.sql`. El script conserva las tablas antiguas de objetivos, instala los tipos, series, períodos, porcentajes y agregaciones; además programa en Supabase la creación horaria de los períodos recurrentes y recupera los ciclos faltantes.

Los objetivos de bonos netos se calculan como otorgados/publicidad menos recuperados. Los objetivos de depósitos suman las cargas positivas y permiten incluir también el bono otorgado; los retiros no se cuentan y las recuperaciones no se restan de este objetivo. Las fechas se interpretan en `America/Argentina/Buenos_Aires`. La métrica se consulta desde `lineas_bonos`, y el alcance de plataforma usa Ganamos, MultiPanel y Sin clasificar. En **Configuración → Objetivos** podés cambiar el orden de los objetivos activos con las flechas; ese orden también se respeta en el resumen de Caja. Los porcentajes diarios de ciclos futuros se heredan por día de semana y posición dentro del mes (por ejemplo, primer jueves), no por número de fecha. La pantalla de estadísticas conserva los períodos históricos y recalcula sus resultados desde los movimientos actuales; cuando se filtra por una caja o plataforma sin una distribución configurada, muestra que no hay una meta distribuida para comparar. Los subobjetivos solo se suman a sus padres cuando se habilita esa opción y ambos usan la misma métrica.

La migración usa las políticas públicas temporales del modelo actual (`anon`/`authenticated`), igual que otras áreas de la aplicación; no es adecuada como control de acceso para una instancia con datos sensibles sin migrar las políticas RLS.

### Instalación de Supabase desde cero

En un proyecto Supabase nuevo, ejecutá `supabase_install.sql` completo desde `Supabase → SQL Editor`. El archivo instala el esquema, las funciones, triggers, políticas RLS y el catálogo de colores base que están versionados en este repositorio. Ejecutalo solo una vez y únicamente en una base nueva: no lo ejecutes sobre Caja Europa ni sobre otra base que ya tenga tablas.

El instalador no copia los datos operativos ni los archivos de Storage de otra base. Si querés iniciar con los datos mínimos de prueba, ejecutá `seed.sql` después de la instalación; carga la caja Noruega, el turno Noche, billeteras, titulares, cuentas y registros de ejemplo. Para una copia exacta de Caja Europa también hay que exportar/importar los datos y copiar los objetos de Storage.

El instalador incluye `supabase_dev_policies.sql` para que las consultas del modelo operativo sigan usando el rol `anon`. Aunque la interfaz ahora pide Supabase Auth para habilitar las integraciones de plataforma, los datos operativos de Caja todavía conservan las políticas públicas de lectura y escritura. No uses datos reales o sensibles hasta migrar esas tablas a políticas RLS restringidas. Los scripts que dependen de datos particulares (por ejemplo, cajas existentes llamadas Suiza o Escocia) no forman parte del instalador.

Para habilitar el panel **Tareas** en una base existente, ejecutá `supabase_tareas_setup.sql` y luego `supabase_dev_policies.sql` desde Supabase SQL Editor. Para asociar gastos y movimientos de ahorro a las tareas, ejecutá `supabase_tareas_gastos_setup.sql` y después `supabase_tareas_ahorro_setup.sql`; luego ejecutá `supabase_movimientos_ahorro_saldo_setup.sql` para que los depósitos sumen y los retiros resten del saldo de la billetera, tanto en movimientos manuales como en los generados por tareas. Ejecutá también `supabase_tareas_turno_anterior_setup.sql` y `supabase_tareas_turnos_setup.sql` para habilitar la herencia de tareas pendientes y la selección de los turnos donde se crean automáticamente. Las tareas se aplican a todos los turnos por defecto; si una tarea queda sin completar ni ignorar, se hereda aunque el siguiente turno no esté seleccionado. La primera copia se identifica como **(Turno Anterior)**; si sigue pendiente, las siguientes indican la fecha y el turno en que se originó (por ejemplo, **(25/12 - Tarde)**). Completarla o ignorarla detiene la herencia. En una base nueva, ejecutá estos scripts después de `referencia.sql` y `seed.sql`. Las tareas pueden ser de tipo gasto o ahorro. Al completarlas, el monto del turno tiene prioridad; si queda vacío, se usa el monto fijo. Los gastos quedan ligados a la tarea y se muestran en **Tareas** en la captura final; las tareas de ahorro generan movimientos asociados a la cuenta de ahorro seleccionada, desde la caja del turno hacia la primera otra caja disponible.

Para configurar cuentas sueldo por caja y turno, habilitar titulares franqueros, extracción, reinicio de quincena y excepciones de titular por tarea, ejecutá `supabase_salary_accounts.sql` y `supabase_salary_accounts_shared_values.sql` si todavía no están instalados; luego ejecutá `supabase_salary_payroll_setup.sql`. Este último script requiere las tablas de tareas y la función `sync_task_expense`, por lo que en una base existente debe ejecutarse después de `supabase_tareas_setup.sql`, `supabase_tareas_gastos_setup.sql` y `supabase_tareas_ahorro_setup.sql`. Si ya habías ejecutado la migración de nómina, volvé a ejecutar la versión actualizada para agregar el cobro directo y la marca de asignación manual por tarea. En una instalación nueva, ejecutá primero `referencia.sql` y `seed.sql`, luego los scripts de tareas, después los dos scripts de cuentas sueldo y finalmente `supabase_salary_payroll_setup.sql`. Las tareas marcadas como sueldo siguen generando su gasto normal. Por defecto acreditan el pendiente de cobro; si se configura "Cobro directo", acreditan directamente el monto cobrado. Esta configuración se guarda en la tarea y se hereda a los próximos turnos. La herencia conserva el titular y el nombre del turno anterior sin alterar el nombre base de la tarea siguiente. El reinicio de quincena borra solo los importes extraídos, no el saldo pendiente.

Si la base ya estaba creada, ejecutá `supabase_update_tipo_estado_cantidad_porcentaje.sql` para guardar `cantidad_porcentaje` como un número entero de porcentajes distintos admitidos por cada tipo de bono.

Para habilitar **Reiniciar turnos**, ejecutá `supabase_reset_shift_history.sql` desde Supabase SQL Editor. El reinicio elimina los turnos y datos operativos vinculados a la caja seleccionada y crea un turno limpio según el horario actual. No borra turnos ni configuración de otras cajas, pero también elimina los movimientos conectados a los turnos/cuentas borrados.

Para corregir la sincronización de billeteras compartidas y conservar el saldo exacto de cada cierre, ejecutá `supabase_shared_account_snapshots_setup.sql` desde Supabase SQL Editor antes de desplegar esta versión de la aplicación. La migración crea el saldo canónico, los snapshots históricos y las funciones transaccionales de guardado y cierre. Los turnos cerrados antes de instalarla no tienen snapshots y no se pueden reconstruir con certeza; sus importes finales guardados en `turnos.caja_final` sí se seguirán mostrando.

Si la aplicación muestra "Sin turno abierto" aunque veas filas en el Table Editor, ejecutá también `supabase_dev_policies.sql`. La aplicación usa el rol `anon`; sin una política RLS de lectura, Supabase responde correctamente pero devuelve listas vacías. Ese archivo es solo para desarrollo sin login y debe reemplazarse por políticas basadas en `authenticated` antes de usar datos reales.

Si no existe un turno abierto, la aplicación muestra el asistente `Configurá tu primera caja`. Desde ahí se pueden crear la caja, el turno, titulares, billeteras, cuentas y vínculos básicos sin ejecutar un seed. Para que ese alta funcione con la clave `anon`, hay que ejecutar la versión actualizada de `supabase_dev_policies.sql`, que agrega las políticas temporales de inserción.

La interfaz también permite cambiar de caja desde el selector desplegable, editar valores de la matriz, usar los steppers de publicidad y crear bonos, gastos y propinas desde los controles rápidos. Cada una de esas acciones escribe en Supabase y vuelve a cargar el turno para confirmar el resultado.

La integración inicial consulta el turno abierto desde `turnos`; el resto de las operaciones se puede migrar progresivamente a consultas y funciones RPC sobre el modelo relacional existente.

El panel operativo consulta las cuentas, publicidad, bonos, propinas, gastos, fichas, logística, tareas y usuarios del turno abierto. Los objetivos se configuran en su apartado propio y su avance se calcula desde los bonos del período activo.
# cajaeuropa
