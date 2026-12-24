# Plan de objetivos para Caja Europa

## Propósito

Definir cómo completar y evolucionar los objetivos de Caja Europa antes de implementar cambios funcionales. El sistema debe permitir crear tipos de objetivo y objetivos concretos, calcular resultados a partir de los datos operativos, repartir metas entre días, turnos, cajas y plataformas, mostrar el avance en Caja y conservar períodos anteriores para estadísticas.

## Relevamiento del estado actual

- En `supabase_install.sql` ya existen `objetivos`, `objetivos_x_tipo_turno`, `objetivos_x_caja`, `subplataformas_x_objetivo`, `subobjetivos` y `subobjetivos_x_turno`.
- `objetivos` solo guarda nombre, fechas y dos importes genéricos. No define qué se mide, cómo se calcula, si conviene superar o limitar el valor, ni si se repite.
- Hay asociaciones de turno y caja, pero la relación con cajas no guarda porcentajes. La de subplataformas guarda un importe, no una proporción. No hay distribución configurable por caja y plataforma.
- `subobjetivos` representa una meta por fecha y `subobjetivos_x_turno` otra por turno. Esto cubre parcialmente el desglose temporal, pero no expresa subobjetivos jerárquicos creados por el usuario.
- `src/lib/data.js` consulta objetivos asociados al turno abierto. `src/App.jsx` ya muestra una franja y filas sencillas en el panel Caja, y una pestaña **Objetivos** en Configuración. Esta pestaña solo lista filas; no hay alta, edición, cálculo ni archivo histórico.
- El cálculo del panel toma valores guardados en las tablas de objetivos, limita el porcentaje visual al 100 % y no calcula el resultado a partir de bonos o depósitos.
- Los bonos sí tienen un registro de detalle en `lineas_bonos`: fecha/hora, importe, otorgado/recuperado, publicidad y origen (`plataforma_origen`: Ganamos, MultiPanel o sin clasificar). Cada línea se vincula a un bono y a un turno; desde el turno se puede conocer su caja y tipo de turno.
- Las líneas de bono guardan `monto_carga`, además de `valor`, y ese monto admite signo: la interfaz ya distingue cargas positivas y retiros negativos. También guardan fecha/hora, turno y origen Ganamos/MultiPanel. No se vinculan a una subplataforma concreta.
- `tipos_cuenta.es_deposito` clasifica cuentas, pero no es la fuente de esta métrica. Los movimientos registrados en `movimientos` son de ahorro y tampoco son la fuente.
- Las tablas de objetivos tienen RLS activado. Las políticas de desarrollo permiten lectura, actualización y eliminación, pero no incluyen una política de inserción para las tablas de objetivos. El alta no funcionaría correctamente añadiendo solo un formulario.

## Propuesta de conceptos

Conviene separar tres conceptos que hoy se mezclan bajo el nombre «subobjetivo»:

1. **Tipo de objetivo:** define la métrica, su origen, su fórmula y su criterio de éxito. Ejemplos iniciales: bonos netos máximos y depósitos mínimos. El usuario podrá crear tipos seleccionando métricas/fórmulas disponibles y reglas/colores configurables, sin ejecutar fórmulas arbitrarias.
2. **Objetivo/serie:** la configuración reusable que el usuario crea: nombre, tipo, monto objetivo, fechas, filtros, repartos, estilo y regla de repetición.
3. **Período de objetivo (instancia):** un rango concreto perteneciente a una serie. Cada período tiene fechas propias; al editar la serie, se actualizan el período activo y los futuros, mientras que los períodos cerrados conservan la configuración anterior y siguen consultables en el historial. Sus resultados se recalculan con los datos operativos actuales.

Los objetivos pueden tener una relación padre-hijo para objetivos compuestos creados manualmente. El comportamiento de cada relación (si el hijo aporta al padre o se mide de forma independiente) debe poder configurarse. El desglose por fecha y turno es una distribución del mismo objetivo y no un hijo jerárquico. Mantener esas dos ideas separadas evita que el desglose diario se confunda con un subobjetivo independiente.

## Modelo de datos recomendado

Como evolución del esquema actual, no como migración que deba ejecutarse ahora:

- **Catálogo de tipos** (`tipos_objetivo`): nombre, clave estable, métrica/origen, agregación, sentido (`máximo` o `mínimo`), regla de éxito y color al cumplir/superar. Permitir inicialmente bonos netos y depósitos. El usuario puede crear tipos eligiendo métricas/fórmulas disponibles y configurar reglas y colores; no se ejecutan fórmulas arbitrarias.
- **Configuraciones/series** (`objetivos` o una tabla nueva equivalente): nombre, tipo, objetivo numérico, fecha inicial/final, activa/archivada, repetición, zona horaria y opciones de alcance. Para depósitos, incluir si la métrica suma solo la carga positiva o también el bono asociado.
- **Instancias por período**: serie de origen, fechas concretas, clave del ciclo y una copia/versionado de los parámetros que afectan el cálculo. Una restricción única por serie y ciclo evita duplicados al renovar.
- **Asignaciones**: tablas o estructura equivalente para porcentajes por tipo de turno dentro de cada caja y para cada combinación de caja-plataforma seleccionada. Cada turno de cada caja tiene su porcentaje propio; si se quieren porcentajes iguales entre cajas, se ingresan iguales explícitamente. Normalizar automáticamente los porcentajes ingresados dentro del conjunto de asignaciones aplicable; si la suma es cero, impedir el guardado.
- **Jerarquía opcional**: referencia a objetivo padre, sin reutilizar las filas de desglose diario/turno.
- **Desgloses calculados**: consultar/calcular por día, turno, caja y plataforma. No hace falta persistir cada cifra como dato fuente. Si se cachea el resultado, guardar cuándo se calculó y poder invalidarlo/recalcularlo.

No recomiendo conservar `objetivo_alcanzado` como fuente de verdad editable. La fuente debe ser la operación registrada; el objetivo configurado sí debe quedar guardado. Los campos existentes de resultados y tablas de subobjetivos se deben revisar antes de migrar: pueden ser transitorios o migrarse como cache, pero no deberían competir con el cálculo canónico.

## Definición inicial de métricas

### Bonos netos

Para cada línea del período y alcance seleccionados:

`bonos netos = suma(otorgados + publicidad) - suma(recuperados)`

La propuesta es considerar `valor` positivo en todos los renglones y aplicar el signo según `recuperado`; `es_publicidad` sigue siendo un bono otorgado, no una categoría que se reste. Así, 10.000 otorgados + 5.000 de publicidad - 3.000 recuperados = 12.000.

El objetivo se configura como **máximo**: permanecer por debajo es correcto; superar el límite cambia el estado a exceso y la barra a rojo. Mostrar tanto el importe como la diferencia respecto de la meta, no solo un porcentaje capado.

Usar `fecha_hora_creacion` para filtrar y agrupar por día local, y la relación con `turnos` para caja y tipo de turno. Las líneas históricas sin origen se muestran por separado como “Sin clasificar”; no se atribuyen silenciosamente a Ganamos ni a MultiPanel.

### Depósitos

La métrica se calcula desde las líneas de bonos, usando `monto_carga`: **sumar solo los valores positivos**. Los valores negativos (retiros) se excluyen; no se restan de las cargas. Los valores nulos o cero no aportan al total.

Cada objetivo de depósitos debe permitir elegir si contabiliza:

- **Solo carga:** para una carga de $10.000 con un bono de $3.500, suma $10.000.
- **Carga + bono:** para esa misma operación, suma $13.500.

La configuración debe guardarse en el objetivo/período para que la serie y su historial sean reproducibles. El monto de carga proviene de `monto_carga`; el monto de bono asociado proviene de la línea de bono. Según lo acordado, al usar **Carga + bono** se suman los bonos otorgados/publicitarios asociados y no se restan los recuperos.

El cálculo usa la fecha/hora de la línea para el período y puede desglosarse por caja y turno mediante el bono y su turno, y por origen Ganamos/MultiPanel mediante `plataforma_origen`. No debe usar `tipos_cuenta.es_deposito`, los saldos de `cuentas_x_turno` ni los movimientos de ahorro. Como las líneas no guardan una subplataforma concreta, el alcance por plataforma se limita al origen disponible, salvo que más adelante se agregue esa relación.

## Fechas, repetición y períodos

- Guardar fechas como rango inclusivo de días en una zona horaria explícita (recomendación inicial: `America/Argentina/Buenos_Aires`). Para consultas de timestamps usar desde el inicio local hasta el inicio local del día posterior a la fecha final, convertido a instantes.
- Agrupar las operaciones por la fecha local del evento. Atribuir el turno/caja por las relaciones operativas. En turnos que cruzan medianoche, cada movimiento pertenece al día de su timestamp, aunque el turno haya comenzado el día anterior.
- Permitir rangos manuales arbitrarios, además de atajos de interfaz (día, semana, mes, trimestre); los atajos solo rellenan fechas y no restringen el rango.
- La repetición debe definir una regla, no inferirla solo de la duración del primer período: intervalo de N días o calendario. Para recurrencias mensuales/trimestrales alineadas con calendario, usar los límites del calendario (por ejemplo, un período mensual del 1 al último día del mes). Al editar la serie, aplicar los cambios al período activo y a los futuros; los cerrados conservan sus fechas y configuración, mientras que sus resultados se recalculan si cambian los datos operativos.
- Crear períodos con una tarea programada en servidor, aunque nadie abra la aplicación. Si la tarea estuvo interrumpida, materializar todos los ciclos faltantes para conservar el historial. La operación debe ser idempotente y tener una clave única por serie/ciclo.
- No borrar períodos anteriores al archivar una serie. Permitir consultar la configuración original de cada período y recalcular resultados si cambian los datos fuente.

## Reparto de metas y cálculo del avance esperado

- Distribuir la meta del período entre días con porcentajes configurables por fecha. No asumir reparto uniforme; la configuración debe permitir expresar días con distinta participación y normalizar sus porcentajes, usando una regla estable para centavos residuales.
- Dentro de cada día, repartir por los tipos de turno configurados en cada caja, con porcentajes propios por caja/turno. El orden base será mañana → tarde → noche, independiente del ID o del orden alfabético; las barras de avance respetarán ese orden.
- Si el objetivo abarca varias cajas y plataformas, repartir el monto con porcentajes configurados directamente para cada combinación. Normalizar automáticamente el conjunto ingresado y usar una regla estable para los centavos residuales, de modo que la suma distribuida coincida exactamente con la meta.
- La línea de ritmo esperado del objetivo general avanza según el tiempo transcurrido del rango. La de un día marca el acumulado esperado hasta el turno seleccionado: por ejemplo, 25 % al cierre de mañana y 75 % al cierre de tarde cuando los pesos son 25/50/25. El valor real y la marca esperada deben distinguirse visualmente.
- Para máximos, el progreso hacia el límite puede mostrarse con color normal y volverse rojo al excederlo. Para mínimos, usar color normal mientras falte y verde al cumplir/superar. La barra puede limitar su relleno visual al 100 %, pero debe seguir mostrando el monto real y el exceso.
- Aplicar la misma regla a objetivo, día, turno y subobjetivos; el color base viene de la caja/perfil cuando no se activa un estado de alerta.

## Interfaz propuesta

### Caja

Completar la franja **Objetivos** ya existente como resumen de los objetivos activos en el rango actual. Expandir cada objetivo para mostrar meta general, resultado, diferencia/estado, barra con ritmo esperado y navegación a días, turnos, cajas o plataformas según el alcance configurado. El resumen vacío debe diferenciar “sin objetivos activos” de “no se pudieron cargar”.

### Configuración → Objetivos

Reemplazar la lista de solo lectura por dos áreas:

- **Tipos de objetivo:** crear/editar/desactivar una definición con métrica, regla de éxito y visualización.
- **Objetivos:** crear/editar una serie con nombre, tipo, rango, monto, alcance, porcentajes por turno/caja/plataforma, recurrencia y, opcionalmente, padre. Mostrar validaciones antes de guardar y permitir archivar sin borrar el historial.

### Estadísticas

Añadir una vista histórica de objetivos con filtros por rango, tipo, serie, caja y plataforma. Comparar períodos completos y mostrar los desgloses diarios/por turno. Indicar si el valor es calculado en vivo o cacheado y cuándo se actualizó.

El efecto animado tipo “sable de luz” puede usarse en la barra de avance, con respeto a `prefers-reduced-motion` y a la opción de animaciones desactivadas existente. Mantener contraste y no depender únicamente del color para comunicar exceso/cumplimiento.

## Arquitectura de consulta y consistencia

- La base de datos debe ser la fuente de verdad. Evitar cargar todos los bonos/movimientos históricos al cliente para calcular allí los objetivos.
- Implementar agregaciones en una consulta/RPC o vista del servidor con filtros de fecha, caja y origen, devolviendo resultado y desglose en una respuesta consistente. Revisar índices para fecha/hora, turno, caja y relaciones usadas.
- Refrescar el resumen cuando cambien los eventos relevantes (bonos o depósitos), al abrir/volver a la Caja y al cierre del turno. Si el volumen lo requiere, agregar cache invalidable con `calculado_en`; nunca convertirlo en el único registro del resultado.
- Actualizar RLS y políticas de lectura/escritura junto con las migraciones. Las políticas temporales de desarrollo actuales son abiertas y no deben asumirse como permisos adecuados para producción.
- Mantener explícitos los estados de carga y error. Una consulta fallida no debe convertirse en objetivo en cero.

## Decisiones que conviene cerrar antes de implementar

1. **Bonos recuperados en depósitos:** acordado; al elegir **Carga + bono**, contar bonos otorgados/publicitarios y no restar recuperos.
2. **Plataformas sin clasificar:** acordado; mostrar esos registros como una categoría separada. El origen disponible sigue siendo Ganamos/MultiPanel, no una subplataforma.
3. **Rango y zona horaria:** acordado; fechas inclusivas y zona `America/Argentina/Buenos_Aires`, agrupando cada evento por la fecha local de su timestamp.
4. **Renovación:** acordado; ofrecer tanto intervalos configurables de N días como recurrencias de calendario. Las recurrencias de calendario usan sus límites naturales, como del primer al último día para un mes completo. Crear los períodos faltantes con ejecución programada en servidor.
5. **Porcentajes:** acordado; normalizar automáticamente los valores ingresados; si todos son cero, no permitir guardar. Los porcentajes de turno se configuran por cada turno de cada caja. Cuando el objetivo incluye varias cajas y plataformas, definir porcentajes directamente por combinación caja-plataforma.
6. **Edición e historial:** acordado; los cambios se aplican al período activo y a los futuros. Los cerrados conservan su configuración, pero los resultados se recalculan con los datos operativos actuales.
7. **Objetivos hijos:** acordado; permitir configurar por relación si el hijo aporta al padre o se mide de forma independiente.
8. **Tipos configurables:** acordado; crear tipos eligiendo métricas/fórmulas disponibles y configurar reglas/colores, sin fórmulas arbitrarias.

## Etapas de implementación

1. **Diseñar migración:** adaptar el modelo existente a tipos, series/instancias y asignaciones porcentuales; fijar compatibilidad con filas antiguas, restricciones, índices, RLS y políticas. No borrar ni recrear las tablas actuales sin comprobar si contienen datos reales.
2. **Construir agregaciones:** implementar cálculos de bonos netos y depósitos definidos, desglose por dimensión y tests con bordes de fechas, turnos nocturnos, datos sin clasificar, devoluciones y redondeo.
3. **Implementar gestión:** formularios para tipos y series, normalización porcentual, creación/edición/archivo y renovación idempotente.
4. **Completar Caja:** integrar los objetivos activos en la franja existente, con barras, marcas de ritmo, estados y desglose diario/por turno.
5. **Añadir historial y rendimiento:** vista de estadísticas, cache solo si las mediciones lo justifican, actualización fiable y verificación de permisos/índices.
6. **Verificar con datos reales:** comparar los totales visibles con consultas independientes en Supabase para rangos representativos antes de habilitarlo como cálculo operativo.

## Criterios de aceptación

- Un objetivo de bonos suma otorgados y publicidad, resta recuperados y filtra correctamente el rango inclusivo y el alcance elegido.
- Un objetivo de depósitos suma solo `monto_carga > 0`; los retiros negativos, ceros y nulos no se cuentan. Según su configuración, el resultado es solo la carga o carga más bono.
- Cada desglose por día, turno, caja y plataforma suma de forma coherente con el total, y las asignaciones de meta cierran exactamente con el objetivo.
- La meta esperada del turno respeta porcentajes y orden de turnos; el progreso real puede exceder 100 % sin perder el dato de exceso.
- Una renovación repetida del mismo ciclo no crea duplicados; los períodos anteriores conservan fechas y configuración y siguen disponibles para estadísticas.
- Fallos de carga, datos no clasificados y datos faltantes se informan como tales, no como cero ni como una atribución inferida.
- El panel mantiene la configuración y preferencias visuales existentes, y la animación puede reducirse o desactivarse.
