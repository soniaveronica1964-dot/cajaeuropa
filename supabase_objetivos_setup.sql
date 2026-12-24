-- Configuración, períodos recurrentes y cálculos de objetivos.

CREATE TABLE IF NOT EXISTS public.tipos_objetivo (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  metrica TEXT NOT NULL CHECK (metrica IN ('bonos_netos', 'depositos')),
  es_maximo BOOLEAN NOT NULL DEFAULT FALSE,
  color_cumplido VARCHAR(7) NOT NULL DEFAULT '#72d7ca',
  color_exceso VARCHAR(7) NOT NULL DEFAULT '#ff626c',
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.tipos_objetivo (nombre, metrica, es_maximo)
SELECT 'Bonos netos', 'bonos_netos', TRUE
WHERE NOT EXISTS (SELECT 1 FROM public.tipos_objetivo WHERE metrica = 'bonos_netos');

INSERT INTO public.tipos_objetivo (nombre, metrica, es_maximo, color_cumplido)
SELECT 'Depósitos', 'depositos', FALSE, '#69d99a'
WHERE NOT EXISTS (SELECT 1 FROM public.tipos_objetivo WHERE metrica = 'depositos');

CREATE TABLE IF NOT EXISTS public.objetivo_series (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  orden INTEGER,
  tipo_objetivo_id BIGINT NOT NULL REFERENCES public.tipos_objetivo(id) ON DELETE RESTRICT,
  objetivo NUMERIC(14,2) NOT NULL CHECK (objetivo > 0),
  fecha_inicio DATE NOT NULL,
  fecha_fin DATE NOT NULL,
  zona_horaria TEXT NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
  incluir_bono BOOLEAN NOT NULL DEFAULT FALSE,
  recurrencia TEXT NOT NULL DEFAULT 'ninguna'
    CHECK (recurrencia IN ('ninguna', 'dias', 'diaria', 'semanal', 'mensual', 'trimestral')),
  recurrencia_dias INTEGER,
  padre_id BIGINT REFERENCES public.objetivo_series(id) ON DELETE SET NULL,
  hijo_aporta_padre BOOLEAN NOT NULL DEFAULT FALSE,
  activa BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (fecha_fin >= fecha_inicio),
  CHECK (recurrencia <> 'dias' OR recurrencia_dias > 0)
);

ALTER TABLE public.objetivo_series
  ADD COLUMN IF NOT EXISTS orden INTEGER;

WITH series_sin_orden AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) - 1 AS posicion
  FROM public.objetivo_series
  WHERE orden IS NULL
)
UPDATE public.objetivo_series serie
SET orden = series_sin_orden.posicion
FROM series_sin_orden
WHERE serie.id = series_sin_orden.id;

ALTER TABLE public.objetivo_series
  ALTER COLUMN orden SET DEFAULT 0,
  ALTER COLUMN orden SET NOT NULL;

ALTER TABLE public.objetivos
  ADD COLUMN IF NOT EXISTS serie_id BIGINT REFERENCES public.objetivo_series(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS tipo_objetivo_id BIGINT REFERENCES public.tipos_objetivo(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS incluir_bono BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS configuracion_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_objetivos_serie_periodo
  ON public.objetivos (serie_id, fecha_inicio, fecha_fin);
CREATE INDEX IF NOT EXISTS idx_lineas_bonos_fecha_hora
  ON public.lineas_bonos (fecha_hora_creacion);
CREATE UNIQUE INDEX IF NOT EXISTS idx_objetivos_serie_ciclo
  ON public.objetivos (serie_id, fecha_inicio, fecha_fin)
  WHERE serie_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.objetivo_asignaciones_serie (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  serie_id BIGINT NOT NULL REFERENCES public.objetivo_series(id) ON DELETE CASCADE,
  caja_id BIGINT REFERENCES public.cajas(id) ON DELETE CASCADE,
  plataforma_origen SMALLINT NOT NULL DEFAULT -1
    CHECK (plataforma_origen IN (-1, 0, 1, 2)),
  porcentaje NUMERIC(7,4) NOT NULL CHECK (porcentaje >= 0 AND porcentaje <= 100)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_objetivo_asignacion_serie_dimension
  ON public.objetivo_asignaciones_serie (serie_id, COALESCE(caja_id, 0), plataforma_origen);

CREATE TABLE IF NOT EXISTS public.objetivo_turnos_serie (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  serie_id BIGINT NOT NULL REFERENCES public.objetivo_series(id) ON DELETE CASCADE,
  caja_id BIGINT NOT NULL REFERENCES public.cajas(id) ON DELETE CASCADE,
  tipo_turno_id BIGINT NOT NULL REFERENCES public.tipos_turno(id) ON DELETE CASCADE,
  porcentaje NUMERIC(7,4) NOT NULL CHECK (porcentaje >= 0 AND porcentaje <= 100),
  UNIQUE (serie_id, tipo_turno_id)
);

CREATE TABLE IF NOT EXISTS public.objetivo_dias_serie (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  serie_id BIGINT NOT NULL REFERENCES public.objetivo_series(id) ON DELETE CASCADE,
  dia_indice INTEGER NOT NULL CHECK (dia_indice >= 0),
  porcentaje NUMERIC(7,4) NOT NULL CHECK (porcentaje >= 0 AND porcentaje <= 100),
  UNIQUE (serie_id, dia_indice)
);

CREATE TABLE IF NOT EXISTS public.objetivo_asignaciones (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  objetivo_id BIGINT NOT NULL REFERENCES public.objetivos(id) ON DELETE CASCADE,
  caja_id BIGINT REFERENCES public.cajas(id) ON DELETE CASCADE,
  plataforma_origen SMALLINT NOT NULL DEFAULT -1
    CHECK (plataforma_origen IN (-1, 0, 1, 2)),
  porcentaje NUMERIC(7,4) NOT NULL CHECK (porcentaje >= 0 AND porcentaje <= 100)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_objetivo_asignacion_periodo_dimension
  ON public.objetivo_asignaciones (objetivo_id, COALESCE(caja_id, 0), plataforma_origen);

CREATE TABLE IF NOT EXISTS public.objetivo_turnos (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  objetivo_id BIGINT NOT NULL REFERENCES public.objetivos(id) ON DELETE CASCADE,
  caja_id BIGINT NOT NULL REFERENCES public.cajas(id) ON DELETE CASCADE,
  tipo_turno_id BIGINT NOT NULL REFERENCES public.tipos_turno(id) ON DELETE CASCADE,
  porcentaje NUMERIC(7,4) NOT NULL CHECK (porcentaje >= 0 AND porcentaje <= 100),
  UNIQUE (objetivo_id, tipo_turno_id)
);

CREATE TABLE IF NOT EXISTS public.objetivo_dias (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  objetivo_id BIGINT NOT NULL REFERENCES public.objetivos(id) ON DELETE CASCADE,
  fecha DATE NOT NULL,
  porcentaje NUMERIC(7,4) NOT NULL CHECK (porcentaje >= 0 AND porcentaje <= 100),
  UNIQUE (objetivo_id, fecha)
);

ALTER TABLE public.tipos_objetivo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objetivo_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objetivo_asignaciones_serie ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objetivo_turnos_serie ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objetivo_dias_serie ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objetivo_asignaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objetivo_turnos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objetivo_dias ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS objetivos_app_all ON public.tipos_objetivo;
CREATE POLICY objetivos_app_all ON public.tipos_objetivo
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS objetivo_series_app_all ON public.objetivo_series;
CREATE POLICY objetivo_series_app_all ON public.objetivo_series
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS objetivo_asignaciones_serie_app_all ON public.objetivo_asignaciones_serie;
CREATE POLICY objetivo_asignaciones_serie_app_all ON public.objetivo_asignaciones_serie
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS objetivo_turnos_serie_app_all ON public.objetivo_turnos_serie;
CREATE POLICY objetivo_turnos_serie_app_all ON public.objetivo_turnos_serie
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS objetivo_dias_serie_app_all ON public.objetivo_dias_serie;
CREATE POLICY objetivo_dias_serie_app_all ON public.objetivo_dias_serie
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS objetivo_asignaciones_app_all ON public.objetivo_asignaciones;
CREATE POLICY objetivo_asignaciones_app_all ON public.objetivo_asignaciones
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS objetivo_turnos_app_all ON public.objetivo_turnos;
CREATE POLICY objetivo_turnos_app_all ON public.objetivo_turnos
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS objetivo_dias_app_all ON public.objetivo_dias;
CREATE POLICY objetivo_dias_app_all ON public.objetivo_dias
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS objetivos_app_insert ON public.objetivos;
CREATE POLICY objetivos_app_insert ON public.objetivos
  FOR INSERT TO anon, authenticated WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.tipos_objetivo,
  public.objetivo_series,
  public.objetivo_asignaciones_serie,
  public.objetivo_turnos_serie,
  public.objetivo_dias_serie,
  public.objetivo_asignaciones,
  public.objetivo_turnos,
  public.objetivo_dias,
  public.objetivos
TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE
  public.tipos_objetivo_id_seq,
  public.objetivo_series_id_seq,
  public.objetivo_asignaciones_serie_id_seq,
  public.objetivo_turnos_serie_id_seq,
  public.objetivo_dias_serie_id_seq,
  public.objetivo_asignaciones_id_seq,
  public.objetivo_turnos_id_seq,
  public.objetivo_dias_id_seq,
  public.objetivos_id_seq
TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_objective_series(
  p_series_id BIGINT,
  p_config JSONB,
  p_allocations JSONB,
  p_turns JSONB,
  p_days JSONB
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  saved_id BIGINT;
  current_instance_id BIGINT;
  instance_row RECORD;
  assignment_snapshot JSONB;
  day_snapshot JSONB;
  turn_snapshot JSONB;
  snapshot JSONB;
BEGIN
  IF COALESCE(jsonb_typeof(p_allocations), '') <> 'array'
    OR COALESCE(jsonb_typeof(p_turns), '') <> 'array'
    OR COALESCE(jsonb_typeof(p_days), '') <> 'array' THEN
    RAISE EXCEPTION 'Las distribuciones del objetivo no son válidas';
  END IF;

  IF COALESCE((p_config->>'objetivo')::NUMERIC, -1) <= 0
    OR (p_config->>'fecha_fin')::DATE < (p_config->>'fecha_inicio')::DATE THEN
    RAISE EXCEPTION 'El monto o el rango de fechas del objetivo no es válido';
  END IF;

  IF p_series_id IS NULL THEN
    INSERT INTO public.objetivo_series (
      nombre, orden, tipo_objetivo_id, objetivo, fecha_inicio, fecha_fin, zona_horaria,
      incluir_bono, recurrencia, recurrencia_dias, padre_id, hijo_aporta_padre, activa
    ) VALUES (
      trim(p_config->>'nombre'),
      COALESCE((SELECT MAX(orden) + 1 FROM public.objetivo_series), 0),
      (p_config->>'tipo_objetivo_id')::BIGINT,
      (p_config->>'objetivo')::NUMERIC,
      (p_config->>'fecha_inicio')::DATE,
      (p_config->>'fecha_fin')::DATE,
      COALESCE(NULLIF(p_config->>'zona_horaria', ''), 'America/Argentina/Buenos_Aires'),
      COALESCE((p_config->>'incluir_bono')::BOOLEAN, FALSE),
      COALESCE(NULLIF(p_config->>'recurrencia', ''), 'ninguna'),
      NULLIF(p_config->>'recurrencia_dias', '')::INTEGER,
      NULLIF(p_config->>'padre_id', '')::BIGINT,
      COALESCE((p_config->>'hijo_aporta_padre')::BOOLEAN, FALSE),
      TRUE
    ) RETURNING id INTO saved_id;
  ELSE
    UPDATE public.objetivo_series SET
      nombre = trim(p_config->>'nombre'),
      tipo_objetivo_id = (p_config->>'tipo_objetivo_id')::BIGINT,
      objetivo = (p_config->>'objetivo')::NUMERIC,
      fecha_inicio = (p_config->>'fecha_inicio')::DATE,
      fecha_fin = (p_config->>'fecha_fin')::DATE,
      zona_horaria = COALESCE(NULLIF(p_config->>'zona_horaria', ''), 'America/Argentina/Buenos_Aires'),
      incluir_bono = COALESCE((p_config->>'incluir_bono')::BOOLEAN, FALSE),
      recurrencia = COALESCE(NULLIF(p_config->>'recurrencia', ''), 'ninguna'),
      recurrencia_dias = NULLIF(p_config->>'recurrencia_dias', '')::INTEGER,
      padre_id = NULLIF(p_config->>'padre_id', '')::BIGINT,
      hijo_aporta_padre = COALESCE((p_config->>'hijo_aporta_padre')::BOOLEAN, FALSE)
    WHERE id = p_series_id
    RETURNING id INTO saved_id;

    IF saved_id IS NULL THEN
      RAISE EXCEPTION 'No se encontró la serie de objetivos';
    END IF;

    UPDATE public.objetivos SET
      fecha_inicio = (p_config->>'fecha_inicio')::DATE,
      fecha_fin = (p_config->>'fecha_fin')::DATE
    WHERE id = (
      SELECT id FROM public.objetivos
      WHERE serie_id = saved_id AND fecha_fin >= CURRENT_DATE
      ORDER BY fecha_inicio
      LIMIT 1
    );
  END IF;

  IF COALESCE((p_config->>'tipo_objetivo_id')::BIGINT, 0) = 0 THEN
    RAISE EXCEPTION 'Seleccioná un tipo de objetivo';
  END IF;
  IF NULLIF(p_config->>'padre_id', '') IS NOT NULL THEN
    IF (p_config->>'padre_id')::BIGINT = saved_id THEN
      RAISE EXCEPTION 'Un objetivo no puede ser su propio padre';
    END IF;
    IF p_series_id IS NOT NULL AND EXISTS (
      WITH RECURSIVE descendants(id) AS (
        SELECT id FROM public.objetivo_series WHERE padre_id = saved_id
        UNION
        SELECT child.id
        FROM public.objetivo_series child
        JOIN descendants parent ON child.padre_id = parent.id
      )
      SELECT 1 FROM descendants
      WHERE id = (p_config->>'padre_id')::BIGINT
    ) THEN
      RAISE EXCEPTION 'La jerarquía de objetivos no puede contener ciclos';
    END IF;
    IF COALESCE((p_config->>'hijo_aporta_padre')::BOOLEAN, FALSE)
      AND (SELECT metrica FROM public.tipos_objetivo WHERE id = (p_config->>'tipo_objetivo_id')::BIGINT)
        IS DISTINCT FROM (
          SELECT tipo.metrica
          FROM public.objetivo_series parent
          JOIN public.tipos_objetivo tipo ON tipo.id = parent.tipo_objetivo_id
          WHERE parent.id = (p_config->>'padre_id')::BIGINT
        ) THEN
      RAISE EXCEPTION 'El hijo y el objetivo padre deben usar la misma métrica para sumar resultados';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.objetivo_series child
    JOIN public.tipos_objetivo child_type ON child_type.id = child.tipo_objetivo_id
    JOIN public.tipos_objetivo parent_type ON parent_type.id = (p_config->>'tipo_objetivo_id')::BIGINT
    WHERE child.padre_id = saved_id
      AND child.hijo_aporta_padre
      AND child_type.metrica IS DISTINCT FROM parent_type.metrica
  ) THEN
    RAISE EXCEPTION 'No se puede cambiar la métrica: un subobjetivo activo aporta a este objetivo';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_allocations) item
    WHERE COALESCE((item->>'porcentaje')::NUMERIC, 0) < 0
       OR COALESCE((item->>'porcentaje')::NUMERIC, 0) > 100
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_turns) item
    WHERE COALESCE((item->>'porcentaje')::NUMERIC, 0) < 0
       OR COALESCE((item->>'porcentaje')::NUMERIC, 0) > 100
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_days) item
    WHERE COALESCE((item->>'porcentaje')::NUMERIC, 0) < 0
       OR COALESCE((item->>'porcentaje')::NUMERIC, 0) > 100
  ) THEN
    RAISE EXCEPTION 'Los porcentajes deben estar entre 0 y 100';
  END IF;
  IF jsonb_array_length(p_allocations) > 0 AND (
    SELECT SUM(COALESCE((item->>'porcentaje')::NUMERIC, 0))
    FROM jsonb_array_elements(p_allocations) item
  ) <= 0 THEN
    RAISE EXCEPTION 'La distribución por caja y plataforma no puede sumar cero';
  END IF;
  IF jsonb_array_length(p_turns) > 0 AND EXISTS (
    SELECT caja_id
    FROM (
      SELECT item->>'caja_id' AS caja_id,
        SUM(COALESCE((item->>'porcentaje')::NUMERIC, 0)) AS total
      FROM jsonb_array_elements(p_turns) item
      GROUP BY item->>'caja_id'
    ) distribution
    WHERE total <= 0
  ) THEN
    RAISE EXCEPTION 'La distribución de turnos de una caja no puede sumar cero';
  END IF;
  IF jsonb_array_length(p_days) > 0 AND (
    SELECT SUM(COALESCE((item->>'porcentaje')::NUMERIC, 0))
    FROM jsonb_array_elements(p_days) item
  ) <= 0 THEN
    RAISE EXCEPTION 'La distribución diaria no puede sumar cero';
  END IF;

  DELETE FROM public.objetivo_asignaciones_serie WHERE serie_id = saved_id;
  DELETE FROM public.objetivo_turnos_serie WHERE serie_id = saved_id;
  DELETE FROM public.objetivo_dias_serie WHERE serie_id = saved_id;

  INSERT INTO public.objetivo_asignaciones_serie (serie_id, caja_id, plataforma_origen, porcentaje)
  SELECT saved_id, NULLIF(item->>'caja_id', '')::BIGINT,
    COALESCE(NULLIF(item->>'plataforma_origen', '')::SMALLINT, -1),
    (item->>'porcentaje')::NUMERIC * 100 / totals.total
  FROM jsonb_array_elements(p_allocations) item
  CROSS JOIN (
    SELECT SUM((allocation->>'porcentaje')::NUMERIC) AS total
    FROM jsonb_array_elements(p_allocations) allocation
  ) totals;

  INSERT INTO public.objetivo_turnos_serie (serie_id, caja_id, tipo_turno_id, porcentaje)
  SELECT saved_id, (item->>'caja_id')::BIGINT, (item->>'tipo_turno_id')::BIGINT,
    (item->>'porcentaje')::NUMERIC * 100 / totals.total
  FROM jsonb_array_elements(p_turns) item
  JOIN LATERAL (
    SELECT SUM((turn_item->>'porcentaje')::NUMERIC) AS total
    FROM jsonb_array_elements(p_turns) turn_item
    WHERE turn_item->>'caja_id' = item->>'caja_id'
  ) totals ON TRUE;

  INSERT INTO public.objetivo_dias_serie (serie_id, dia_indice, porcentaje)
  SELECT saved_id, (item->>'dia_indice')::INTEGER,
    (item->>'porcentaje')::NUMERIC * 100 / totals.total
  FROM jsonb_array_elements(p_days) item
  CROSS JOIN (
    SELECT SUM((day_item->>'porcentaje')::NUMERIC) AS total
    FROM jsonb_array_elements(p_days) day_item
  ) totals;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'caja_id', caja_id, 'plataforma_origen', plataforma_origen, 'porcentaje', porcentaje
  )), '[]'::JSONB) INTO assignment_snapshot
  FROM public.objetivo_asignaciones_serie WHERE serie_id = saved_id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'caja_id', caja_id, 'tipo_turno_id', tipo_turno_id, 'porcentaje', porcentaje
  )), '[]'::JSONB) INTO turn_snapshot
  FROM public.objetivo_turnos_serie WHERE serie_id = saved_id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'dia_indice', dia_indice, 'porcentaje', porcentaje
  )), '[]'::JSONB) INTO day_snapshot
  FROM public.objetivo_dias_serie WHERE serie_id = saved_id;

  SELECT jsonb_build_object(
    'asignaciones', assignment_snapshot,
    'turnos', turn_snapshot,
    'dias', day_snapshot,
    'metrica', tipo.metrica,
    'es_maximo', tipo.es_maximo,
    'color_cumplido', tipo.color_cumplido,
    'color_exceso', tipo.color_exceso
  ) INTO snapshot
  FROM public.tipos_objetivo tipo
  WHERE tipo.id = (p_config->>'tipo_objetivo_id')::BIGINT;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el tipo de objetivo seleccionado';
  END IF;

  IF p_series_id IS NULL THEN
    INSERT INTO public.objetivos (
      nombre, fecha_inicio, fecha_fin, objetivo_final, tipo_objetivo_id,
      incluir_bono, serie_id, configuracion_snapshot
    ) VALUES (
      trim(p_config->>'nombre'), (p_config->>'fecha_inicio')::DATE, (p_config->>'fecha_fin')::DATE,
      (p_config->>'objetivo')::NUMERIC, (p_config->>'tipo_objetivo_id')::BIGINT,
      COALESCE((p_config->>'incluir_bono')::BOOLEAN, FALSE), saved_id, snapshot
    ) RETURNING id INTO current_instance_id;
  ELSE
    UPDATE public.objetivos SET
      nombre = trim(p_config->>'nombre'),
      objetivo_final = (p_config->>'objetivo')::NUMERIC,
      tipo_objetivo_id = (p_config->>'tipo_objetivo_id')::BIGINT,
      incluir_bono = COALESCE((p_config->>'incluir_bono')::BOOLEAN, FALSE),
      configuracion_snapshot = snapshot
    WHERE serie_id = saved_id AND fecha_fin >= CURRENT_DATE;
  END IF;

  FOR instance_row IN
    SELECT id, fecha_inicio, fecha_fin FROM public.objetivos
    WHERE serie_id = saved_id AND fecha_fin >= CURRENT_DATE
  LOOP
    DELETE FROM public.objetivo_asignaciones WHERE objetivo_id = instance_row.id;
    DELETE FROM public.objetivo_turnos WHERE objetivo_id = instance_row.id;
    DELETE FROM public.objetivo_dias WHERE objetivo_id = instance_row.id;

    INSERT INTO public.objetivo_asignaciones (objetivo_id, caja_id, plataforma_origen, porcentaje)
    SELECT instance_row.id, NULLIF(item->>'caja_id', '')::BIGINT,
      COALESCE(NULLIF(item->>'plataforma_origen', '')::SMALLINT, -1),
      (item->>'porcentaje')::NUMERIC
    FROM jsonb_array_elements(assignment_snapshot) item;
    INSERT INTO public.objetivo_turnos (objetivo_id, caja_id, tipo_turno_id, porcentaje)
    SELECT instance_row.id, (item->>'caja_id')::BIGINT, (item->>'tipo_turno_id')::BIGINT,
      (item->>'porcentaje')::NUMERIC
    FROM jsonb_array_elements(turn_snapshot) item;
    INSERT INTO public.objetivo_dias (objetivo_id, fecha, porcentaje)
    SELECT instance_row.id, instance_row.fecha_inicio + (item->>'dia_indice')::INTEGER,
      (item->>'porcentaje')::NUMERIC
    FROM jsonb_array_elements(day_snapshot) item
    WHERE instance_row.fecha_inicio + (item->>'dia_indice')::INTEGER <= instance_row.fecha_fin;
  END LOOP;

  RETURN saved_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reorder_objective_series(p_series_ids BIGINT[])
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  active_count INTEGER;
BEGIN
  IF p_series_ids IS NULL THEN
    RAISE EXCEPTION 'La lista de objetivos es obligatoria';
  END IF;

  SELECT COUNT(*) INTO active_count
  FROM public.objetivo_series
  WHERE activa;

  IF cardinality(p_series_ids) <> active_count
    OR (SELECT COUNT(DISTINCT id) FROM unnest(p_series_ids) AS ids(id)) <> active_count
    OR EXISTS (
      SELECT 1
      FROM unnest(p_series_ids) AS requested(id)
      LEFT JOIN public.objetivo_series serie ON serie.id = requested.id AND serie.activa
      WHERE serie.id IS NULL
    ) THEN
    RAISE EXCEPTION 'La lista debe contener una vez cada objetivo activo';
  END IF;

  UPDATE public.objetivo_series serie
  SET orden = ordered.posicion
  FROM unnest(p_series_ids) WITH ORDINALITY AS ordered(id, posicion)
  WHERE serie.id = ordered.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.objective_progress(p_objetivo_id BIGINT)
RETURNS TABLE (
  fecha DATE,
  caja_id BIGINT,
  tipo_turno_id BIGINT,
  plataforma_origen SMALLINT,
  actual NUMERIC
)
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH RECURSIVE requested AS (
    SELECT instancia.id, instancia.serie_id, instancia.fecha_inicio, instancia.fecha_fin,
      COALESCE(instancia.configuracion_snapshot->>'metrica', tipo.metrica) AS metrica
    FROM public.objetivos instancia
    JOIN public.objetivo_series serie ON serie.id = instancia.serie_id
    JOIN public.tipos_objetivo tipo ON tipo.id = instancia.tipo_objetivo_id
    WHERE instancia.id = p_objetivo_id
  ),
  contributing_series AS (
    SELECT child.id
    FROM requested parent
    JOIN public.objetivo_series child
      ON child.padre_id = parent.serie_id AND child.hijo_aporta_padre
    UNION
    SELECT child.id
    FROM contributing_series parent
    JOIN public.objetivo_series child
      ON child.padre_id = parent.id AND child.hijo_aporta_padre
  ),
  periods AS (
    SELECT instancia.fecha_inicio, instancia.fecha_fin, instancia.configuracion_snapshot,
      instancia.incluir_bono, serie.zona_horaria,
      COALESCE(instancia.configuracion_snapshot->>'metrica', tipo.metrica) AS metrica
    FROM requested parent
    JOIN public.objetivos instancia ON instancia.id = parent.id
    JOIN public.objetivo_series serie ON serie.id = instancia.serie_id
    JOIN public.tipos_objetivo tipo ON tipo.id = instancia.tipo_objetivo_id
    UNION ALL
    SELECT GREATEST(instancia.fecha_inicio, parent.fecha_inicio),
      LEAST(instancia.fecha_fin, parent.fecha_fin), instancia.configuracion_snapshot,
      instancia.incluir_bono, serie.zona_horaria,
      COALESCE(instancia.configuracion_snapshot->>'metrica', tipo.metrica)
    FROM requested parent
    JOIN contributing_series descendant ON TRUE
    JOIN public.objetivo_series serie ON serie.id = descendant.id
    JOIN public.objetivos instancia ON instancia.serie_id = serie.id
      AND instancia.fecha_inicio <= parent.fecha_fin
      AND instancia.fecha_fin >= parent.fecha_inicio
    JOIN public.tipos_objetivo tipo ON tipo.id = instancia.tipo_objetivo_id
    WHERE COALESCE(instancia.configuracion_snapshot->>'metrica', tipo.metrica) = parent.metrica
  )
  SELECT
    (line.fecha_hora_creacion AT TIME ZONE COALESCE(periodo.zona_horaria, 'America/Argentina/Buenos_Aires'))::DATE,
    turno.caja_id,
    dia.tipo_turno_id,
    COALESCE(line.plataforma_origen, 0)::SMALLINT,
    SUM(CASE
      WHEN periodo.metrica = 'bonos_netos'
        THEN CASE WHEN line.recuperado THEN -line.valor ELSE line.valor END
      WHEN line.monto_carga > 0
        THEN line.monto_carga + CASE
          WHEN periodo.incluir_bono THEN line.valor
          ELSE 0
        END
      ELSE 0
    END)::NUMERIC
  FROM periods periodo
  JOIN public.lineas_bonos line
    ON line.fecha_hora_creacion >= (periodo.fecha_inicio::TIMESTAMP AT TIME ZONE COALESCE(periodo.zona_horaria, 'America/Argentina/Buenos_Aires'))
   AND line.fecha_hora_creacion < ((periodo.fecha_fin + 1)::TIMESTAMP AT TIME ZONE COALESCE(periodo.zona_horaria, 'America/Argentina/Buenos_Aires'))
  JOIN public.bonos bono ON bono.id = line.bono_id
  JOIN public.turnos turno ON turno.id = bono.turno_id
  JOIN public.dias_turno dia ON dia.id = turno.dia_turno_id
  WHERE (
      periodo.metrica = 'bonos_netos'
      OR line.monto_carga > 0
    )
    AND (
      jsonb_array_length(COALESCE(periodo.configuracion_snapshot->'asignaciones', '[]'::JSONB)) = 0
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements(periodo.configuracion_snapshot->'asignaciones') assignment
        WHERE (NULLIF(assignment->>'caja_id', '') IS NULL
               OR (assignment->>'caja_id')::BIGINT = turno.caja_id)
          AND COALESCE((assignment->>'porcentaje')::NUMERIC, 0) > 0
          AND (
            COALESCE((assignment->>'plataforma_origen')::SMALLINT, -1) = -1
            OR (assignment->>'plataforma_origen')::SMALLINT = COALESCE(line.plataforma_origen, 0)
          )
      )
    )
    AND (
      jsonb_array_length(COALESCE(periodo.configuracion_snapshot->'turnos', '[]'::JSONB)) = 0
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements(periodo.configuracion_snapshot->'turnos') turn_allocation
        WHERE (turn_allocation->>'caja_id')::BIGINT = turno.caja_id
          AND (turn_allocation->>'tipo_turno_id')::BIGINT = dia.tipo_turno_id
          AND COALESCE((turn_allocation->>'porcentaje')::NUMERIC, 0) > 0
      )
    )
  GROUP BY 1, 2, 3, 4
$$;

CREATE OR REPLACE FUNCTION public.rollover_recurring_objectives()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  series RECORD;
  last_instance RECORD;
  next_start DATE;
  next_end DATE;
  new_instance_id BIGINT;
  snapshot JSONB;
  generated_count INTEGER := 0;
BEGIN
  FOR series IN
    SELECT * FROM public.objetivo_series
    WHERE activa AND recurrencia <> 'ninguna'
    ORDER BY id
  LOOP
    LOOP
      SELECT fecha_inicio, fecha_fin INTO last_instance
      FROM public.objetivos
      WHERE serie_id = series.id
      ORDER BY fecha_fin DESC
      LIMIT 1;

      IF last_instance.fecha_fin IS NULL OR last_instance.fecha_fin >= CURRENT_DATE THEN
        EXIT;
      END IF;

      CASE series.recurrencia
        WHEN 'diaria' THEN
          next_start := last_instance.fecha_fin + 1;
          next_end := next_start;
        WHEN 'semanal' THEN
          next_start := date_trunc('week', (last_instance.fecha_fin + 1)::TIMESTAMP)::DATE;
          IF next_start <= last_instance.fecha_fin THEN
            next_start := next_start + 7;
          END IF;
          next_end := next_start + 6;
        WHEN 'mensual' THEN
          next_start := (date_trunc('month', last_instance.fecha_fin::TIMESTAMP) + INTERVAL '1 month')::DATE;
          next_end := (next_start + INTERVAL '1 month - 1 day')::DATE;
        WHEN 'trimestral' THEN
          next_start := (date_trunc('quarter', last_instance.fecha_fin::TIMESTAMP) + INTERVAL '3 months')::DATE;
          next_end := (next_start + INTERVAL '3 months - 1 day')::DATE;
        WHEN 'dias' THEN
          next_start := last_instance.fecha_fin + 1;
          next_end := next_start + series.recurrencia_dias - 1;
        ELSE
          EXIT;
      END CASE;

      IF next_start > CURRENT_DATE THEN
        EXIT;
      END IF;

      SELECT configuracion_snapshot INTO snapshot
      FROM public.objetivos
      WHERE serie_id = series.id
      ORDER BY fecha_fin DESC
      LIMIT 1;

      INSERT INTO public.objetivos (
        nombre, fecha_inicio, fecha_fin, objetivo_final, tipo_objetivo_id,
        incluir_bono, serie_id, configuracion_snapshot
      ) VALUES (
        series.nombre, next_start, next_end, series.objetivo, series.tipo_objetivo_id,
        series.incluir_bono, series.id, COALESCE(snapshot, '{}'::JSONB)
      )
      ON CONFLICT (serie_id, fecha_inicio, fecha_fin) WHERE serie_id IS NOT NULL
      DO NOTHING
      RETURNING id INTO new_instance_id;

      IF new_instance_id IS NULL THEN
        EXIT;
      END IF;

      INSERT INTO public.objetivo_asignaciones (objetivo_id, caja_id, plataforma_origen, porcentaje)
      SELECT new_instance_id, caja_id, plataforma_origen, porcentaje
      FROM public.objetivo_asignaciones_serie WHERE serie_id = series.id;
      INSERT INTO public.objetivo_turnos (objetivo_id, caja_id, tipo_turno_id, porcentaje)
      SELECT new_instance_id, caja_id, tipo_turno_id, porcentaje
      FROM public.objetivo_turnos_serie WHERE serie_id = series.id;
      WITH source_weights AS (
        SELECT day_weight.dia_indice, day_weight.porcentaje,
          EXTRACT(ISODOW FROM series.fecha_inicio + day_weight.dia_indice)::INTEGER AS weekday,
          ((EXTRACT(DAY FROM series.fecha_inicio + day_weight.dia_indice)::INTEGER - 1) / 7 + 1) AS weekday_occurrence
        FROM public.objetivo_dias_serie day_weight
        WHERE day_weight.serie_id = series.id
      ),
      period_days AS (
        SELECT generated.day_index, next_start + generated.day_index AS target_date
        FROM generate_series(0, next_end - next_start) AS generated(day_index)
      ),
      mapped_days AS (
        SELECT period_days.day_index,
          COALESCE(
            (
              SELECT source.porcentaje
              FROM source_weights source
              WHERE source.weekday = EXTRACT(ISODOW FROM period_days.target_date)::INTEGER
              ORDER BY
                CASE WHEN source.weekday_occurrence =
                  ((EXTRACT(DAY FROM period_days.target_date)::INTEGER - 1) / 7 + 1)
                  THEN 0 ELSE 1 END,
                ABS(source.weekday_occurrence -
                  ((EXTRACT(DAY FROM period_days.target_date)::INTEGER - 1) / 7 + 1)),
                source.weekday_occurrence DESC,
                source.dia_indice
              LIMIT 1
            ),
            (
              SELECT source.porcentaje
              FROM source_weights source
              ORDER BY ABS(source.dia_indice - period_days.day_index), source.dia_indice DESC
              LIMIT 1
            )
          ) AS weight
        FROM period_days
      ),
      total_weight AS (
        SELECT SUM(weight) AS total FROM mapped_days
      )
      INSERT INTO public.objetivo_dias (objetivo_id, fecha, porcentaje)
      SELECT new_instance_id, next_start + mapped_days.day_index,
        mapped_days.weight * 100 / total_weight.total
      FROM mapped_days CROSS JOIN total_weight
      WHERE mapped_days.weight IS NOT NULL AND total_weight.total > 0;

      generated_count := generated_count + 1;
    END LOOP;
  END LOOP;

  RETURN generated_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_objective_series(BIGINT, JSONB, JSONB, JSONB, JSONB)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reorder_objective_series(BIGINT[])
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.objective_progress(BIGINT)
  TO anon, authenticated;
REVOKE ALL ON FUNCTION public.rollover_recurring_objectives() FROM PUBLIC, anon, authenticated;

-- Supabase pg_cron runs this independently of application traffic.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'rollover-recurring-objectives';
SELECT cron.schedule(
  'rollover-recurring-objectives',
  '5 * * * *',
  'SELECT public.rollover_recurring_objectives();'
);
