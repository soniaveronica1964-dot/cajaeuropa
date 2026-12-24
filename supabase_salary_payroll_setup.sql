BEGIN;

ALTER TABLE public.cuentas_sueldo
  ADD COLUMN IF NOT EXISTS meta NUMERIC(14,2) NOT NULL DEFAULT 500000,
  ADD COLUMN IF NOT EXISTS modo_asignacion TEXT NOT NULL DEFAULT 'sin_asignar',
  ADD COLUMN IF NOT EXISTS caja_id BIGINT,
  ADD COLUMN IF NOT EXISTS tipo_turno_id BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cuentas_sueldo_meta'
      AND conrelid = 'public.cuentas_sueldo'::regclass
  ) THEN
    ALTER TABLE public.cuentas_sueldo
      ADD CONSTRAINT chk_cuentas_sueldo_meta CHECK (meta >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_cuentas_sueldo_caja'
      AND conrelid = 'public.cuentas_sueldo'::regclass
  ) THEN
    ALTER TABLE public.cuentas_sueldo
      ADD CONSTRAINT fk_cuentas_sueldo_caja
      FOREIGN KEY (caja_id) REFERENCES public.cajas(id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_cuentas_sueldo_tipo_turno'
      AND conrelid = 'public.cuentas_sueldo'::regclass
  ) THEN
    ALTER TABLE public.cuentas_sueldo
      ADD CONSTRAINT fk_cuentas_sueldo_tipo_turno
      FOREIGN KEY (tipo_turno_id) REFERENCES public.tipos_turno(id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cuentas_sueldo_asignacion'     
      AND conrelid = 'public.cuentas_sueldo'::regclass
  ) THEN
    ALTER TABLE public.cuentas_sueldo
      ADD CONSTRAINT chk_cuentas_sueldo_asignacion CHECK (
        (modo_asignacion = 'sin_asignar' AND caja_id IS NULL AND tipo_turno_id IS NULL)
        OR (modo_asignacion = 'fijo' AND caja_id IS NOT NULL AND tipo_turno_id IS NOT NULL)
        OR (modo_asignacion = 'franquero' AND caja_id IS NULL AND tipo_turno_id IS NULL)
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_cuentas_sueldo_turno_fijo
  ON public.cuentas_sueldo(tipo_turno_id)
  WHERE modo_asignacion = 'fijo';

CREATE TABLE IF NOT EXISTS public.cuentas_sueldo_franquero (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cuenta_sueldo_id BIGINT NOT NULL
    REFERENCES public.cuentas_sueldo(id) ON DELETE CASCADE,
  dia_semana SMALLINT NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
  es_franco BOOLEAN NOT NULL DEFAULT TRUE,
  dia_turno_id BIGINT REFERENCES public.dias_turno(id) ON DELETE RESTRICT,
  CONSTRAINT chk_cuentas_sueldo_franquero_dia CHECK (
    (es_franco AND dia_turno_id IS NULL)
    OR (NOT es_franco AND dia_turno_id IS NOT NULL)
  ),
  UNIQUE (cuenta_sueldo_id, dia_semana)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cuentas_sueldo_franquero_dia_turno
  ON public.cuentas_sueldo_franquero(dia_turno_id)
  WHERE dia_turno_id IS NOT NULL;

ALTER TABLE public.tareas
  ADD COLUMN IF NOT EXISTS es_sueldo BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cobro_directo BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.tareas_x_turno
  ADD COLUMN IF NOT EXISTS es_sueldo BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cobro_directo BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cuenta_sueldo_id BIGINT,
  ADD COLUMN IF NOT EXISTS titular_sueldo_nombre TEXT,
  ADD COLUMN IF NOT EXISTS cuenta_sueldo_asignacion_manual BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_tareas_x_turno_cuenta_sueldo'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT fk_tareas_x_turno_cuenta_sueldo
      FOREIGN KEY (cuenta_sueldo_id)
      REFERENCES public.cuentas_sueldo(id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_tareas_tipo_no_ahorro_y_sueldo'
      AND conrelid = 'public.tareas'::regclass
  ) THEN
    ALTER TABLE public.tareas
      ADD CONSTRAINT chk_tareas_tipo_no_ahorro_y_sueldo
      CHECK (NOT (es_ahorro AND es_sueldo));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_tareas_x_turno_tipo_no_ahorro_y_sueldo'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT chk_tareas_x_turno_tipo_no_ahorro_y_sueldo
      CHECK (NOT (es_ahorro AND es_sueldo));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_tareas_cobro_directo_requiere_sueldo'
      AND conrelid = 'public.tareas'::regclass
  ) THEN
    ALTER TABLE public.tareas
      ADD CONSTRAINT chk_tareas_cobro_directo_requiere_sueldo
      CHECK (NOT cobro_directo OR es_sueldo);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_tareas_x_turno_cobro_directo_requiere_sueldo'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT chk_tareas_x_turno_cobro_directo_requiere_sueldo
      CHECK (NOT cobro_directo OR es_sueldo);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.valores_sueldo_compartidos (
  cuenta_sueldo_id BIGINT PRIMARY KEY
    REFERENCES public.cuentas_sueldo(id) ON DELETE CASCADE,
  valor NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  extraido_quincena NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (extraido_quincena >= 0),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  quincena_reiniciada_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.valores_sueldo_compartidos
  ADD COLUMN IF NOT EXISTS extraido_quincena NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS quincena_reiniciada_en TIMESTAMPTZ NOT NULL DEFAULT NOW();

INSERT INTO public.valores_sueldo_compartidos (cuenta_sueldo_id, valor)
SELECT account.id, COALESCE((
  SELECT salary_link.valor
  FROM public.cuentas_sueldo_x_turno AS salary_link
  WHERE salary_link.cuenta_sueldo_id = account.id
  ORDER BY salary_link.id DESC
  LIMIT 1
), 0)
FROM public.cuentas_sueldo AS account
ON CONFLICT (cuenta_sueldo_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.ensure_shared_salary_value()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.valores_sueldo_compartidos (cuenta_sueldo_id, valor)
  VALUES (NEW.id, 0)
  ON CONFLICT (cuenta_sueldo_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_shared_salary_value ON public.cuentas_sueldo;
CREATE TRIGGER trg_ensure_shared_salary_value
AFTER INSERT ON public.cuentas_sueldo
FOR EACH ROW
EXECUTE FUNCTION public.ensure_shared_salary_value();

CREATE TABLE IF NOT EXISTS public.acreditaciones_sueldo_tarea (
  tarea_x_turno_id BIGINT PRIMARY KEY
    REFERENCES public.tareas_x_turno(id) ON DELETE CASCADE,
  cuenta_sueldo_id BIGINT NOT NULL
    REFERENCES public.cuentas_sueldo(id) ON DELETE RESTRICT,
  monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
  cobro_directo BOOLEAN NOT NULL DEFAULT FALSE,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.acreditaciones_sueldo_tarea
  ADD COLUMN IF NOT EXISTS cobro_directo BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.cuentas_sueldo_franquero ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acreditaciones_sueldo_tarea ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valores_sueldo_compartidos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS salary_franchise_select ON public.cuentas_sueldo_franquero;
CREATE POLICY salary_franchise_select ON public.cuentas_sueldo_franquero
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS salary_franchise_insert ON public.cuentas_sueldo_franquero;
DROP POLICY IF EXISTS salary_franchise_update ON public.cuentas_sueldo_franquero;
DROP POLICY IF EXISTS salary_franchise_delete ON public.cuentas_sueldo_franquero;

DROP POLICY IF EXISTS salary_task_accruals_select ON public.acreditaciones_sueldo_tarea;
CREATE POLICY salary_task_accruals_select ON public.acreditaciones_sueldo_tarea
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS salary_task_accruals_insert ON public.acreditaciones_sueldo_tarea;
DROP POLICY IF EXISTS salary_task_accruals_update ON public.acreditaciones_sueldo_tarea;
DROP POLICY IF EXISTS salary_task_accruals_delete ON public.acreditaciones_sueldo_tarea;

DROP POLICY IF EXISTS shared_salary_values_select ON public.valores_sueldo_compartidos;
CREATE POLICY shared_salary_values_select ON public.valores_sueldo_compartidos
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS shared_salary_values_insert ON public.valores_sueldo_compartidos;
CREATE POLICY shared_salary_values_insert ON public.valores_sueldo_compartidos
  FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS shared_salary_values_update ON public.valores_sueldo_compartidos;
CREATE POLICY shared_salary_values_update ON public.valores_sueldo_compartidos
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS shared_salary_values_delete ON public.valores_sueldo_compartidos;
CREATE POLICY shared_salary_values_delete ON public.valores_sueldo_compartidos
  FOR DELETE TO anon, authenticated USING (true);

REVOKE INSERT, UPDATE, DELETE ON
  public.cuentas_sueldo_franquero,
  public.acreditaciones_sueldo_tarea
FROM anon, authenticated;
GRANT SELECT ON
  public.cuentas_sueldo_franquero,
  public.acreditaciones_sueldo_tarea
TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.valores_sueldo_compartidos
TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_salary_account_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  shift_type_box_id BIGINT;
BEGIN
  IF NEW.modo_asignacion = 'fijo' THEN
    SELECT caja_id INTO shift_type_box_id
    FROM public.tipos_turno
    WHERE id = NEW.tipo_turno_id;

    IF shift_type_box_id IS NULL OR shift_type_box_id <> NEW.caja_id THEN
      RAISE EXCEPTION 'El tipo de turno seleccionado no pertenece a la caja';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_salary_account_assignment ON public.cuentas_sueldo;
CREATE TRIGGER trg_validate_salary_account_assignment
BEFORE INSERT OR UPDATE OF modo_asignacion, caja_id, tipo_turno_id
ON public.cuentas_sueldo
FOR EACH ROW
EXECUTE FUNCTION public.validate_salary_account_assignment();

CREATE OR REPLACE FUNCTION public.validate_salary_franchise_day()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  configured_weekday SMALLINT;
  account_mode TEXT;
BEGIN
  SELECT modo_asignacion INTO account_mode
  FROM public.cuentas_sueldo
  WHERE id = NEW.cuenta_sueldo_id;

  IF account_mode IS DISTINCT FROM 'franquero' THEN
    RAISE EXCEPTION 'La cuenta debe configurarse como franquero antes de guardar sus días';
  END IF;

  IF NOT NEW.es_franco THEN
    SELECT dia_semana INTO configured_weekday
    FROM public.dias_turno
    WHERE id = NEW.dia_turno_id;

    IF configured_weekday IS NULL OR configured_weekday <> NEW.dia_semana THEN
      RAISE EXCEPTION 'El día configurado no coincide con el día de la semana';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_salary_franchise_day ON public.cuentas_sueldo_franquero;
CREATE TRIGGER trg_validate_salary_franchise_day
BEFORE INSERT OR UPDATE OF cuenta_sueldo_id, dia_semana, es_franco, dia_turno_id
ON public.cuentas_sueldo_franquero
FOR EACH ROW
EXECUTE FUNCTION public.validate_salary_franchise_day();

CREATE OR REPLACE FUNCTION public.save_salary_account_assignment(
  p_cuenta_sueldo_id BIGINT,
  p_modo_asignacion TEXT,
  p_caja_id BIGINT DEFAULT NULL,
  p_tipo_turno_id BIGINT DEFAULT NULL,
  p_dias_franquero JSONB DEFAULT '[]'::JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  schedule_count INTEGER;
  schedule_weekdays INTEGER;
BEGIN
  IF p_modo_asignacion IS NULL
     OR p_modo_asignacion NOT IN ('sin_asignar', 'fijo', 'franquero') THEN
    RAISE EXCEPTION 'Modo de asignación de sueldo inválido';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.cuentas_sueldo WHERE id = p_cuenta_sueldo_id) THEN
    RAISE EXCEPTION 'La cuenta de sueldo ya no existe';
  END IF;

  IF p_modo_asignacion = 'fijo' THEN
    IF p_caja_id IS NULL OR p_tipo_turno_id IS NULL THEN
      RAISE EXCEPTION 'Seleccioná una caja y un tipo de turno';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.tipos_turno
      WHERE id = p_tipo_turno_id AND caja_id = p_caja_id
    ) THEN
      RAISE EXCEPTION 'El tipo de turno seleccionado no pertenece a la caja';
    END IF;
  ELSIF p_caja_id IS NOT NULL OR p_tipo_turno_id IS NOT NULL THEN
    RAISE EXCEPTION 'La asignación franquero no lleva caja ni tipo de turno fijos';
  END IF;

  IF p_modo_asignacion = 'franquero' THEN
    IF jsonb_typeof(p_dias_franquero) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'La configuración de franquero debe incluir los siete días';
    END IF;

    SELECT COUNT(*), COUNT(DISTINCT day_entry.dia_semana)
    INTO schedule_count, schedule_weekdays
    FROM jsonb_to_recordset(p_dias_franquero) AS day_entry(dia_semana SMALLINT, dia_turno_id BIGINT);

    IF schedule_count <> 7 OR schedule_weekdays <> 7 THEN
      RAISE EXCEPTION 'Configurá exactamente una opción para cada día de la semana';
    END IF;
  ELSIF jsonb_array_length(COALESCE(p_dias_franquero, '[]'::JSONB)) <> 0 THEN
    RAISE EXCEPTION 'Solo una cuenta franquero puede tener días semanales';
  END IF;

  UPDATE public.cuentas_sueldo
  SET modo_asignacion = p_modo_asignacion,
      caja_id = p_caja_id,
      tipo_turno_id = p_tipo_turno_id
  WHERE id = p_cuenta_sueldo_id;

  DELETE FROM public.cuentas_sueldo_franquero
  WHERE cuenta_sueldo_id = p_cuenta_sueldo_id;

  IF p_modo_asignacion = 'franquero' THEN
    INSERT INTO public.cuentas_sueldo_franquero (
      cuenta_sueldo_id, dia_semana, es_franco, dia_turno_id
    )
    SELECT
      p_cuenta_sueldo_id,
      day_entry.dia_semana,
      day_entry.dia_turno_id IS NULL,
      day_entry.dia_turno_id
    FROM jsonb_to_recordset(p_dias_franquero) AS day_entry(dia_semana SMALLINT, dia_turno_id BIGINT);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.save_salary_account_assignment(BIGINT, TEXT, BIGINT, BIGINT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_salary_account_assignment(BIGINT, TEXT, BIGINT, BIGINT, JSONB) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_salary_account_value_links()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.cuentas_sueldo_x_turno AS salary_link
  SET valor = NEW.valor
  FROM public.turnos AS shift
  WHERE salary_link.turno_id = shift.id
    AND salary_link.cuenta_sueldo_id = NEW.cuenta_sueldo_id
    AND shift.abierto;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_salary_account_value_links ON public.valores_sueldo_compartidos;
CREATE TRIGGER trg_sync_salary_account_value_links
AFTER INSERT OR UPDATE OF valor
ON public.valores_sueldo_compartidos
FOR EACH ROW
EXECUTE FUNCTION public.sync_salary_account_value_links();

CREATE OR REPLACE FUNCTION public.sync_salary_task_accrual()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  previous_accrual public.acreditaciones_sueldo_tarea%ROWTYPE;
  desired_account_id BIGINT;
  desired_amount NUMERIC(14,2);
  desired_direct_charge BOOLEAN := FALSE;
  updated_rows INTEGER;
  has_previous_accrual BOOLEAN;
BEGIN
  IF NEW.completada AND NOT NEW.ignorada AND NOT NEW.eliminada
     AND NEW.es_sueldo AND NOT NEW.es_ahorro THEN
    desired_amount := COALESCE(NEW.monto, NEW.monto_a_transferir);
    IF desired_amount IS NOT NULL AND desired_amount > 0 THEN
      desired_account_id := NEW.cuenta_sueldo_id;
      desired_direct_charge := NEW.cobro_directo;
      IF desired_account_id IS NULL THEN
        RAISE EXCEPTION 'No hay una cuenta sueldo asignada a esta tarea de turno';
      END IF;
    END IF;
  END IF;

  SELECT * INTO previous_accrual
  FROM public.acreditaciones_sueldo_tarea
  WHERE tarea_x_turno_id = NEW.id
  FOR UPDATE;
  has_previous_accrual := FOUND;

  IF has_previous_accrual
     AND previous_accrual.cuenta_sueldo_id = desired_account_id
     AND previous_accrual.monto = desired_amount
     AND previous_accrual.cobro_directo = desired_direct_charge THEN
    RETURN NEW;
  END IF;

  IF has_previous_accrual THEN
    IF previous_accrual.cobro_directo THEN
      UPDATE public.valores_sueldo_compartidos
      SET extraido_quincena = extraido_quincena - previous_accrual.monto,
          actualizado_en = NOW()
      WHERE cuenta_sueldo_id = previous_accrual.cuenta_sueldo_id
        AND extraido_quincena >= previous_accrual.monto;
    ELSE
      UPDATE public.valores_sueldo_compartidos
      SET valor = valor - previous_accrual.monto,
          actualizado_en = NOW()
      WHERE cuenta_sueldo_id = previous_accrual.cuenta_sueldo_id
        AND valor >= previous_accrual.monto;
    END IF;

    GET DIAGNOSTICS updated_rows = ROW_COUNT;
    IF updated_rows = 0 AND NOT previous_accrual.cobro_directo THEN
      RAISE EXCEPTION 'No se puede revertir el sueldo: el saldo actual ya fue retirado o ajustado';
    END IF;

    DELETE FROM public.acreditaciones_sueldo_tarea
    WHERE tarea_x_turno_id = NEW.id;
  END IF;

  IF desired_account_id IS NOT NULL AND desired_amount IS NOT NULL AND desired_amount > 0 THEN
    INSERT INTO public.valores_sueldo_compartidos (cuenta_sueldo_id, valor)
    VALUES (desired_account_id, 0)
    ON CONFLICT (cuenta_sueldo_id) DO NOTHING;

    IF desired_direct_charge THEN
      UPDATE public.valores_sueldo_compartidos
      SET extraido_quincena = extraido_quincena + desired_amount,
          actualizado_en = NOW()
      WHERE cuenta_sueldo_id = desired_account_id;
    ELSE
      UPDATE public.valores_sueldo_compartidos
      SET valor = valor + desired_amount,
          actualizado_en = NOW()
      WHERE cuenta_sueldo_id = desired_account_id;
    END IF;

    INSERT INTO public.acreditaciones_sueldo_tarea (
      tarea_x_turno_id, cuenta_sueldo_id, monto, cobro_directo, actualizado_en
    )
    VALUES (NEW.id, desired_account_id, desired_amount, desired_direct_charge, NOW());
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_salary_task_accrual ON public.tareas_x_turno;
CREATE TRIGGER trg_sync_salary_task_accrual
AFTER INSERT OR UPDATE OF
  completada,
  ignorada,
  eliminada,
  monto,
  monto_a_transferir,
  es_sueldo,
  es_ahorro,
  cobro_directo,
  cuenta_sueldo_id,
  cuenta_sueldo_asignacion_manual
ON public.tareas_x_turno
FOR EACH ROW
EXECUTE FUNCTION public.sync_salary_task_accrual();

DROP TRIGGER IF EXISTS trg_sync_task_expense ON public.tareas_x_turno;
CREATE TRIGGER trg_sync_task_expense
AFTER INSERT OR UPDATE OF
  completada,
  ignorada,
  eliminada,
  monto,
  monto_a_transferir,
  titulo,
  turno_id,
  es_ahorro,
  cuenta_ahorro_id,
  es_sueldo,
  cuenta_sueldo_id
ON public.tareas_x_turno
FOR EACH ROW
EXECUTE FUNCTION public.sync_task_expense();

CREATE OR REPLACE FUNCTION public.extract_salary(
  p_cuenta_sueldo_id BIGINT,
  p_monto NUMERIC(14,2)
)
RETURNS TABLE(valor NUMERIC, extraido_quincena NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_value NUMERIC(14,2);
  current_extracted NUMERIC(14,2);
BEGIN
  IF p_monto IS NULL OR p_monto = 0 THEN
    RAISE EXCEPTION 'El monto a extraer no puede ser cero';
  END IF;

  SELECT balance.valor, balance.extraido_quincena
  INTO current_value, current_extracted
  FROM public.valores_sueldo_compartidos AS balance
  WHERE balance.cuenta_sueldo_id = p_cuenta_sueldo_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe un saldo para esta cuenta sueldo';
  END IF;
  IF p_monto > 0 AND p_monto > current_value THEN
    RAISE EXCEPTION 'El monto supera el saldo pendiente de cobrar';
  END IF;
  IF p_monto < 0 AND current_extracted + p_monto < 0 THEN
    RAISE EXCEPTION 'El monto supera lo cobrado';
  END IF;

  RETURN QUERY
  UPDATE public.valores_sueldo_compartidos AS balance
  SET valor = balance.valor - p_monto,
      extraido_quincena = balance.extraido_quincena + p_monto,
      actualizado_en = NOW()
  WHERE balance.cuenta_sueldo_id = p_cuenta_sueldo_id
  RETURNING balance.valor, balance.extraido_quincena;
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_salary_quincena()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  affected_rows INTEGER;
BEGIN
  UPDATE public.valores_sueldo_compartidos
  SET extraido_quincena = 0,
      quincena_reiniciada_en = NOW(),
      actualizado_en = NOW()
  WHERE extraido_quincena <> 0;

  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  RETURN affected_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.extract_salary(BIGINT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.extract_salary(BIGINT, NUMERIC) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_salary_quincena() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_salary_quincena() TO anon, authenticated;

COMMIT;