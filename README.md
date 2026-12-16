# Caja operativa

Panel React para gestionar turnos, cuentas, movimientos, bonos, logística, tareas y usuarios.

Desde la vista Caja, el botón de cámara descarga el cierre como PNG de 3840 × 2160, con las cuentas y operaciones del turno seleccionado.

## Desarrollo

```bash
npm install
npm run dev
```

La aplicación funciona con datos demo sin configuración adicional. Para conectar Supabase, copiá `.env.example` como `.env.local` y completá `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. En Vercel también se admiten opcionalmente `CAJACELTA_VITE_PUBLIC_SUPABASE_URL` y `CAJACELTA_VITE_PUBLIC_SUPABASE_ANON_KEY`; si están definidas las variables estándar, estas tienen prioridad.

### Estadísticas de Ganamos

La vista **Estadísticas → Plataformas** consulta Ganamos en GMT 0. Como el historial detallado admite un día por consulta, la aplicación recorre los días del período actual y del período comparativo, pidiendo secuencialmente páginas de 100 registros. Clasifica `operation: 0` como depósito, `1` como retiro y `2` como bono. Los bonos de Ganamos se comparan con la suma de bonos no recuperados de Caja por caja; Caja no asigna actualmente cada bono a una plataforma individual.

Para habilitar esta integración en una base existente:

1. Ejecutá `supabase_ganamos_platform_user_id.sql` en Supabase.
2. En **Configuración → Plataformas**, ingresá el ID de usuario/agente de Ganamos en cada plataforma Ganamos que corresponda.
3. En **Supabase → Authentication → Users**, creá las cuentas de los operadores autorizados.
4. En las variables de entorno server-side del proyecto Vercel, creá una variable `GANAMOS_SESSION_CAJA_<ID_CAJA>` por cada caja, con el valor de la cookie `session` vigente para esa caja (solo el valor, sin el prefijo `session=`). Por ejemplo, si el ID de una caja es `12`, el nombre será `GANAMOS_SESSION_CAJA_12`. Configurá también `GANAMOS_ALLOWED_EMAILS` con los correos autorizados separados por comas. La función necesita además `SUPABASE_URL` y `SUPABASE_ANON_KEY`; si ya existen `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en Vercel, puede reutilizarlas.
5. Volvé a desplegar Vercel. El acceso a Ganamos se valida mediante Supabase Auth y la lista explícita de correos autorizados; la cookie de Ganamos solo se lee en la función server-side y nunca se envía al navegador.

Guardá cada `GANAMOS_SESSION_CAJA_<ID_CAJA>` únicamente como variable protegida de Vercel. No agregues credenciales al repositorio, a archivos `.env` compartidos ni a mensajes. Si una sesión de Ganamos vence o se expone, revocala y reemplazá solo la variable de esa caja en Vercel. La autenticación descrita protege el endpoint de estadísticas de Ganamos; no cambia el modelo de acceso existente para el resto de la aplicación.

### Actualización automática de bonos y fichas

Caja escucha los cambios de bonos y fichas del turno abierto mediante Supabase Realtime y vuelve a consultar únicamente esos datos. Para habilitarlo en cada proyecto Supabase, ejecutá `supabase_realtime_sync.sql` desde SQL Editor. Las políticas RLS también deben permitir que el rol de la aplicación lea las tablas `bonos`, `fichas` y `lineas_bonos`; el script habilita la publicación Realtime, pero no cambia permisos.

### Instalación de Supabase desde cero

En un proyecto Supabase nuevo, ejecutá `supabase_install.sql` completo desde `Supabase → SQL Editor`. El archivo instala el esquema, las funciones, triggers, políticas RLS y el catálogo de colores base que están versionados en este repositorio. Ejecutalo solo una vez y únicamente en una base nueva: no lo ejecutes sobre Caja Europa ni sobre otra base que ya tenga tablas.

El instalador no copia los datos operativos ni los archivos de Storage de otra base. Si querés iniciar con los datos mínimos de prueba, ejecutá `seed.sql` después de la instalación; carga la caja Noruega, el turno Noche, billeteras, titulares, cuentas y registros de ejemplo. Para una copia exacta de Caja Europa también hay que exportar/importar los datos y copiar los objetos de Storage.

El instalador incluye `supabase_dev_policies.sql` porque la aplicación todavía accede sin iniciar sesión, con el rol `anon`. Esas políticas permiten acceso público de lectura y escritura; no uses datos reales o sensibles con ellas sin antes implementar autenticación y políticas RLS restringidas. Los scripts que dependen de datos particulares (por ejemplo, cajas existentes llamadas Suiza o Escocia) no forman parte del instalador.

Para habilitar el panel **Tareas** en una base existente, ejecutá `supabase_tareas_setup.sql` y luego `supabase_dev_policies.sql` desde Supabase SQL Editor. Para asociar gastos y movimientos de ahorro a las tareas, ejecutá `supabase_tareas_gastos_setup.sql` y después `supabase_tareas_ahorro_setup.sql`; luego ejecutá `supabase_movimientos_ahorro_saldo_setup.sql` para que los depósitos sumen y los retiros resten del saldo de la billetera, tanto en movimientos manuales como en los generados por tareas. Ejecutá también `supabase_tareas_turno_anterior_setup.sql` para habilitar las copias interactivas de tareas pendientes del turno anterior. Estas copias aparecen con el sufijo **(Turno Anterior)**, pueden completarse o ignorarse en el turno actual y no se vuelven a heredar. En una base nueva, ejecutá estos scripts después de `referencia.sql` y `seed.sql`. Las tareas pueden ser de tipo gasto o ahorro. Al completarlas, el monto del turno tiene prioridad; si queda vacío, se usa el monto fijo. Los gastos quedan ligados a la tarea y se muestran en **Tareas** en la captura final; las tareas de ahorro generan movimientos asociados a la cuenta de ahorro seleccionada, desde la caja del turno hacia la primera otra caja disponible.

Para configurar cuentas sueldo por caja y turno, habilitar titulares franqueros, extracción, reinicio de quincena y excepciones de titular por tarea, ejecutá `supabase_salary_accounts.sql` y `supabase_salary_accounts_shared_values.sql` si todavía no están instalados; luego ejecutá `supabase_salary_payroll_setup.sql`. Este último script requiere las tablas de tareas y la función `sync_task_expense`, por lo que en una base existente debe ejecutarse después de `supabase_tareas_setup.sql`, `supabase_tareas_gastos_setup.sql` y `supabase_tareas_ahorro_setup.sql`. Si ya habías ejecutado la migración de nómina, volvé a ejecutar la versión actualizada para agregar la marca de asignación manual por tarea. En una instalación nueva, ejecutá primero `referencia.sql` y `seed.sql`, luego los scripts de tareas, después los dos scripts de cuentas sueldo y finalmente `supabase_salary_payroll_setup.sql`. Las tareas marcadas como sueldo siguen generando su gasto normal y acreditan el pendiente de cobro de la persona asignada al turno. La herencia conserva el titular y el nombre del turno anterior sin alterar el nombre base de la tarea siguiente. El reinicio de quincena borra solo los importes extraídos, no el saldo pendiente.

Si la base ya estaba creada, ejecutá `supabase_update_tipo_estado_cantidad_porcentaje.sql` para guardar `cantidad_porcentaje` como un número entero de porcentajes distintos admitidos por cada tipo de bono.

Para habilitar **Reiniciar turnos**, ejecutá `supabase_reset_shift_history.sql` desde Supabase SQL Editor. El reinicio elimina los turnos y datos operativos vinculados a la caja seleccionada y crea un turno limpio según el horario actual. No borra turnos ni configuración de otras cajas, pero también elimina los movimientos conectados a los turnos/cuentas borrados.

Para corregir la sincronización de billeteras compartidas y conservar el saldo exacto de cada cierre, ejecutá `supabase_shared_account_snapshots_setup.sql` desde Supabase SQL Editor antes de desplegar esta versión de la aplicación. La migración crea el saldo canónico, los snapshots históricos y las funciones transaccionales de guardado y cierre. Los turnos cerrados antes de instalarla no tienen snapshots y no se pueden reconstruir con certeza; sus importes finales guardados en `turnos.caja_final` sí se seguirán mostrando.

Si la aplicación muestra "Sin turno abierto" aunque veas filas en el Table Editor, ejecutá también `supabase_dev_policies.sql`. La aplicación usa el rol `anon`; sin una política RLS de lectura, Supabase responde correctamente pero devuelve listas vacías. Ese archivo es solo para desarrollo sin login y debe reemplazarse por políticas basadas en `authenticated` antes de usar datos reales.

Si no existe un turno abierto, la aplicación muestra el asistente `Configurá tu primera caja`. Desde ahí se pueden crear la caja, el turno, titulares, billeteras, cuentas y vínculos básicos sin ejecutar un seed. Para que ese alta funcione con la clave `anon`, hay que ejecutar la versión actualizada de `supabase_dev_policies.sql`, que agrega las políticas temporales de inserción.

La interfaz también permite cambiar de caja desde el selector desplegable, editar valores de la matriz, usar los steppers de publicidad y crear bonos, gastos y propinas desde los controles rápidos. Cada una de esas acciones escribe en Supabase y vuelve a cargar el turno para confirmar el resultado.

La integración inicial consulta el turno abierto desde `turnos`; el resto de las operaciones se puede migrar progresivamente a consultas y funciones RPC sobre el modelo relacional existente.

El panel operativo consulta ahora las cuentas, publicidad, bonos, propinas, gastos, fichas, logística, tareas, usuarios y objetivos asociados al turno abierto. Si una tabla no tiene registros, la interfaz muestra un estado vacío. La matriz de cuentas, el redondeo y los contadores de publicidad guardan sus cambios en Supabase; las acciones de alta de movimientos y catálogos siguen pendientes de completar.
# cajaeuropa
