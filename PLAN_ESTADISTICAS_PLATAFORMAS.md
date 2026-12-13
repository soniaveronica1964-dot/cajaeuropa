# Plan: estadísticas de plataformas

## Alcance de esta etapa

- Agregar una vista **Plataformas** dentro de **Estadísticas**, separada de las estadísticas operativas existentes.
- Usar las cajas y plataformas configuradas en la caja, con sus colores, para construir las tarjetas.
- Mostrar tarjetas por plataforma, subtotales por caja y un total general. Permitir alternar entre el detalle por plataforma y los totales por caja.
- Incluir filtros de período y cajas, comparación con el período inmediatamente anterior de igual duración, importes, cantidad de operaciones, porcentajes y una tabla diaria.
- Ofrecer una vista horaria identificada claramente como ilustrativa.
- Usar datos generados localmente solo para presentar y revisar la interfaz. Esta vista no consulta servicios de plataformas ni usa sus respuestas.

## Modelo visual y definiciones

- **Neto:** depósitos menos retiros; un resultado positivo representa la diferencia a favor antes de otros conceptos.
- **Retorno:** retiros divididos por depósitos.
- **Margen:** neto dividido por depósitos.
- **Bonos de plataforma:** importe y cantidad que, en la futura integración, informará la plataforma.
- **Bonos registrados en caja:** importe que, en la futura integración, se obtenga de los registros de bonos de la caja para el mismo período y caja.
- **Diferencia de bonos:** bonos de plataforma menos bonos de caja. La coincidencia se calcula en relación con el total de la plataforma.
- **Período anterior:** mismo número de días inmediatamente anterior al comienzo del período elegido. Los porcentajes de variación comparan cada importe con ese período; si el valor previo es cero, no se presenta una variación porcentual engañosa.

## Próxima etapa: integración de datos

1. Reunir las respuestas JSON y los ejemplos reales de consultas de Ganamos y Multipanel, incluidos sus filtros de fechas, paginación, zona horaria, límites y significado de cada importe/estado.
2. Confirmar si las plataformas devuelven totales agregados por día/hora o si estos deben derivarse de movimientos. No solicitar movimientos individuales si existe un agregado suficiente.
3. Definir, con la configuración de caja, cómo se identifica cada cuenta/plataforma remota y dónde se guardan esos identificadores. Mantener secretos y credenciales fuera del cliente y del repositorio.
4. Normalizar las respuestas de cada proveedor a un único formato interno con caja, plataforma, fecha, depósitos, retiros y bonos; documentar redondeos, monedas, estados excluidos y zona horaria.
5. Leer los bonos de caja con el mismo intervalo y la misma caja de forma comparable. Acordar cómo se tratan ajustes, bonos anulados/recuperados y diferencias de fecha.
6. Incorporar estados explícitos de carga/error y pruebas con respuestas guardadas de ejemplo antes de activar la integración en producción.
7. Validar los totales contra cada plataforma para períodos conocidos y habilitar la granularidad horaria solo si la fuente la respalda.

## Criterios de validación futura

- Cambiar fechas, cajas o plataforma actualiza los subtotales y el total general sin mezclar cajas.
- El período de comparación tiene la misma duración y termina el día anterior al período actual.
- Los importes diarios suman los totales del período; netos, porcentajes y diferencias de bonos coinciden con sus definiciones.
- La vista por hora se muestra únicamente cuando los datos de origen permiten una interpretación fiable; no se presentan distribuciones estimadas como datos reales.
- Los errores o faltantes de un proveedor se distinguen de un total real igual a cero.
