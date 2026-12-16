# Plan: estadísticas de plataformas

## Integración Ganamos implementada

- La función server-side consulta un día por petición y devuelve una página de hasta 100 registros. El navegador recorre secuencialmente las páginas de los días del período actual y del comparativo.
- Los movimientos se agrupan en GMT 0: `operation` 0 = depósito/carga, 1 = retiro, 2 = bono. Los códigos desconocidos se advierten y no se suman a esas categorías.
- Se muestran importes, cantidades, neto, tasas, promedios, comparación con el mismo número de días anterior y detalle diario/horario.
- Los bonos de Caja se comparan como total de caja contra la suma de Ganamos de sus plataformas configuradas. No se distribuyen entre plataformas individuales.
- El ID remoto se configura por plataforma y la sesión de Ganamos se selecciona por caja (`GANAMOS_SESSION_CAJA_<ID_CAJA>`). Las sesiones y la lista de operadores autorizados se mantienen en variables server-side de Vercel; el endpoint requiere Supabase Auth.

## Configuración requerida para producción

1. Aplicar `supabase_ganamos_platform_user_id.sql` a las bases existentes.
2. Crear los operadores autorizados en Supabase Auth y definir `GANAMOS_ALLOWED_EMAILS` en Vercel.
3. Configurar una variable `GANAMOS_SESSION_CAJA_<ID_CAJA>` protegida por cada caja; nunca copiar sesiones al frontend, al repositorio ni al chat.
4. Completar el ID de usuario/agente en cada plataforma Ganamos de **Configuración → Plataformas**.

## Próximos pasos

1. Validar que los totales calculados desde las operaciones 0/1/2 concuerden con el informe financiero de Ganamos para días conocidos y confirmar el tratamiento de bonos.
2. Revisar tiempos y límites para rangos largos; añadir caché server-side si hace falta.
3. Integrar Multipanel cuando estén disponibles sus endpoints, respuestas de ejemplo y reglas de fecha/estado.
4. Mantener la comparación de bonos por caja hasta que Caja disponga de una asociación explícita entre cada bono otorgado y su plataforma.

## Criterios de validación

- Cambiar fechas, cajas o plataforma actualiza los subtotales y el total general sin mezclar cajas.
- El período de comparación tiene la misma duración y termina el día anterior al período actual.
- Los importes diarios suman los totales del período; netos, porcentajes y diferencias de bonos coinciden con sus definiciones.
- La consulta diaria completa todas las páginas y no muestra resultados parciales ante errores, cambios en el total o una sesión vencida.
- Los errores o faltantes se distinguen de un total real igual a cero.
