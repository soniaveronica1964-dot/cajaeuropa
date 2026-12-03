BEGIN;

CREATE TABLE IF NOT EXISTS public.saldos_cuentas_compartidas (
  cuenta_id BIGINT PRIMARY KEY REFERENCES public.cuentas(id) ON DELETE CASCADE,
  valor NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  caja_id BIGINT REFERENCES public.cajas(id) ON DELETE SET NULL,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.saldos_cuentas_compartidas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shared_account_balances_select ON public.saldos_cuentas_compartidas;
CREATE POLICY shared_account_balances_select ON public.saldos_cuentas_compartidas
  FOR SELECT TO anon, authenticated USING (true);

GRANT SELECT ON public.saldos_cuentas_compartidas TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.saldos_cuentas_compartidas FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.cuentas_x_turno_cierre (
  turno_id BIGINT NOT NULL REFERENCES public.turnos(id) ON DELETE CASCADE,
  cuenta_x_turno_id BIGINT NOT NULL REFERENCES public.cuentas_x_turno(id) ON DELETE CASCADE,
  cuenta_id BIGINT NOT NULL REFERENCES public.cuentas(id) ON DELETE CASCADE,
  valor NUMERIC(14,2) NOT NULL DEFAULT 0,
  caja_id BIGINT,
  caja_propietaria_id BIGINT REFERENCES public.cajas(id) ON DELETE SET NULL,
  es_compartido BOOLEAN NOT NULL DEFAULT FALSE,
  es_deposito BOOLEAN NOT NULL DEFAULT FALSE,
  ahorro BOOLEAN NOT NULL DEFAULT FALSE,
  capturado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (turno_id, cuenta_x_turno_id)
);

ALTER TABLE public.cuentas_x_turno_cierre ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shift_account_close_snapshots_select ON public.cuentas_x_turno_cierre;
CREATE POLICY shift_account_close_snapshots_select ON public.cuentas_x_turno_cierre
  FOR SELECT TO anon, authenticated USING (true);

GRANT SELECT ON public.cuentas_x_turno_cierre TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.cuentas_x_turno_cierre FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.cierres_turno_pendientes (
  token UUID PRIMARY KEY,
  turno_anterior_id BIGINT NOT NULL REFERENCES public.turnos(id) ON DELETE CASCADE,
  turno_nuevo_id BIGINT NOT NULL REFERENCES public.turnos(id) ON DELETE CASCADE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.cierres_turno_pendientes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cierres_turno_pendientes FROM PUBLIC, anon, authenticated;

WITH shared_accounts AS (
  SELECT account.id
  FROM public.cuentas AS account
  JOIN public.tipos_cuenta AS account_type ON account_type.id = account.tipo_cuenta_id
  WHERE account_type.es_compartido IS TRUE OR account_type.es_deposito IS TRUE
)
INSERT INTO public.saldos_cuentas_compartidas (cuenta_id, valor, caja_id, actualizado_en)
SELECT
  account.id,
  COALESCE(balance.valor, 0),
  owner.caja_id,
  COALESCE(balance.valor_actualizado_en, NOW())
FROM shared_accounts AS account
LEFT JOIN LATERAL (
  SELECT account_shift.valor, account_shift.valor_actualizado_en
  FROM public.cuentas_x_turno AS account_shift
  WHERE account_shift.cuenta_id = account.id
  ORDER BY account_shift.valor_actualizado_en DESC NULLS LAST, account_shift.id DESC
  LIMIT 1
) AS balance ON TRUE
LEFT JOIN LATERAL (
  SELECT account_shift.caja_id
  FROM public.cuentas_x_turno AS account_shift
  WHERE account_shift.cuenta_id = account.id
  ORDER BY account_shift.caja_id_actualizado_en DESC NULLS LAST, account_shift.id DESC
  LIMIT 1
) AS owner ON TRUE
ON CONFLICT (cuenta_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.ensure_shared_account_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  initial_value NUMERIC(14,2);
  owner_box_id BIGINT;
  value_timestamp TIMESTAMPTZ;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.tipos_cuenta AS account_type
    WHERE account_type.id = NEW.tipo_cuenta_id
      AND (account_type.es_compartido IS TRUE OR account_type.es_deposito IS TRUE)
  ) THEN
    SELECT account_shift.valor, account_shift.valor_actualizado_en
    INTO initial_value, value_timestamp
    FROM public.cuentas_x_turno AS account_shift
    WHERE account_shift.cuenta_id = NEW.id
    ORDER BY account_shift.valor_actualizado_en DESC NULLS LAST, account_shift.id DESC
    LIMIT 1;

    SELECT account_shift.caja_id
    INTO owner_box_id
    FROM public.cuentas_x_turno AS account_shift
    WHERE account_shift.cuenta_id = NEW.id
    ORDER BY account_shift.caja_id_actualizado_en DESC NULLS LAST, account_shift.id DESC
    LIMIT 1;

    INSERT INTO public.saldos_cuentas_compartidas (cuenta_id, valor, caja_id, actualizado_en)
    VALUES (NEW.id, COALESCE(initial_value, 0), owner_box_id, COALESCE(value_timestamp, NOW()))
    ON CONFLICT (cuenta_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_shared_account_balance ON public.cuentas;
CREATE TRIGGER trg_ensure_shared_account_balance
AFTER INSERT OR UPDATE OF tipo_cuenta_id ON public.cuentas
FOR EACH ROW
EXECUTE FUNCTION public.ensure_shared_account_balance();

CREATE OR REPLACE FUNCTION public.sync_shared_balance_to_new_link()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.cuentas_x_turno AS account_shift
  SET valor = balance.valor,
      valor_actualizado_en = balance.actualizado_en
  FROM public.saldos_cuentas_compartidas AS balance
  WHERE account_shift.id = NEW.id
    AND balance.cuenta_id = NEW.cuenta_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_shared_balance_to_new_link ON public.cuentas_x_turno;
CREATE TRIGGER trg_sync_shared_balance_to_new_link
AFTER INSERT ON public.cuentas_x_turno
FOR EACH ROW
EXECUTE FUNCTION public.sync_shared_balance_to_new_link();

CREATE OR REPLACE FUNCTION public.guard_closed_shift_account_value()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.valor IS DISTINCT FROM OLD.valor
     AND NOT EXISTS (
       SELECT 1
       FROM public.turnos AS shift
       WHERE shift.id = NEW.turno_id
         AND shift.abierto IS TRUE
     ) THEN
    RAISE EXCEPTION 'No se puede modificar el saldo de una cuenta de un turno cerrado';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_closed_shift_account_value ON public.cuentas_x_turno;
CREATE TRIGGER trg_guard_closed_shift_account_value
BEFORE UPDATE OF valor ON public.cuentas_x_turno
FOR EACH ROW
EXECUTE FUNCTION public.guard_closed_shift_account_value();

CREATE OR REPLACE FUNCTION public.set_shared_account_balance(
  p_cuenta_x_turno_id BIGINT,
  p_valor NUMERIC
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  account_id BIGINT;
  shift_id BIGINT;
BEGIN
  IF p_valor IS NULL OR p_valor < 0 THEN
    RAISE EXCEPTION 'El saldo compartido debe ser un valor válido, igual o mayor a cero';
  END IF;

  SELECT account_shift.cuenta_id, shift.id
  INTO account_id, shift_id
  FROM public.cuentas_x_turno AS account_shift
  JOIN public.turnos AS shift ON shift.id = account_shift.turno_id
  WHERE account_shift.id = p_cuenta_x_turno_id
    AND shift.abierto IS TRUE
  FOR UPDATE OF shift;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La cuenta no pertenece a un turno abierto';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.cuentas AS account
    JOIN public.tipos_cuenta AS account_type ON account_type.id = account.tipo_cuenta_id
    WHERE account.id = account_id
      AND (account_type.es_compartido IS TRUE OR account_type.es_deposito IS TRUE)
  ) THEN
    RAISE EXCEPTION 'La cuenta no es compartida ni de depósito';
  END IF;

  INSERT INTO public.saldos_cuentas_compartidas (cuenta_id, valor)
  VALUES (account_id, p_valor)
  ON CONFLICT (cuenta_id) DO UPDATE
    SET valor = EXCLUDED.valor,
        actualizado_en = NOW();

  UPDATE public.cuentas_x_turno AS account_shift
  SET valor = p_valor,
      valor_actualizado_en = NOW()
  FROM public.turnos AS shift
  WHERE account_shift.turno_id = shift.id
    AND account_shift.cuenta_id = account_id
    AND shift.abierto IS TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_shared_account_owner(
  p_cuenta_x_turno_id BIGINT,
  p_caja_id BIGINT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  account_id BIGINT;
  current_shift_id BIGINT;
  owner_shift_id BIGINT;
  owner_link_id BIGINT;
BEGIN
  SELECT account_shift.cuenta_id, shift.id
  INTO account_id, current_shift_id
  FROM public.cuentas_x_turno AS account_shift
  JOIN public.turnos AS shift ON shift.id = account_shift.turno_id
  WHERE account_shift.id = p_cuenta_x_turno_id
    AND shift.abierto IS TRUE
  FOR UPDATE OF shift;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La cuenta no pertenece a un turno abierto';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.cuentas AS account
    JOIN public.tipos_cuenta AS account_type ON account_type.id = account.tipo_cuenta_id
    WHERE account.id = account_id
      AND (account_type.es_compartido IS TRUE OR account_type.es_deposito IS TRUE)
  ) THEN
    RAISE EXCEPTION 'La cuenta no es compartida ni de depósito';
  END IF;

  IF p_caja_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.cajas WHERE id = p_caja_id
  ) THEN
    RAISE EXCEPTION 'La caja propietaria no existe';
  END IF;

  INSERT INTO public.saldos_cuentas_compartidas (cuenta_id)
  VALUES (account_id)
  ON CONFLICT (cuenta_id) DO NOTHING;

  UPDATE public.saldos_cuentas_compartidas
  SET caja_id = p_caja_id,
      actualizado_en = NOW()
  WHERE cuenta_id = account_id;

  FOR owner_shift_id IN
    SELECT DISTINCT shift.id
    FROM public.cuentas_x_turno AS account_shift
    JOIN public.turnos AS shift ON shift.id = account_shift.turno_id
    WHERE account_shift.cuenta_id = account_id
      AND shift.abierto IS TRUE
  LOOP
    SELECT account_shift.id
    INTO owner_link_id
    FROM public.cuentas_x_turno AS account_shift
    JOIN public.turnos AS shift ON shift.id = account_shift.turno_id
    WHERE account_shift.turno_id = owner_shift_id
      AND account_shift.cuenta_id = account_id
    ORDER BY
      (p_caja_id IS NOT NULL AND account_shift.caja_id = p_caja_id) DESC,
      (account_shift.id = p_cuenta_x_turno_id) DESC,
      (account_shift.caja_id = shift.caja_id) DESC,
      account_shift.id
    LIMIT 1;

    UPDATE public.cuentas_x_turno
    SET caja_id = p_caja_id,
        caja_id_actualizado_en = NOW()
    WHERE id = owner_link_id;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_shared_account_values_for_shift(p_turno_id BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.turnos WHERE id = p_turno_id AND abierto IS TRUE
  ) THEN
    RAISE EXCEPTION 'Solo se pueden sincronizar cuentas de un turno abierto';
  END IF;

  UPDATE public.cuentas_x_turno AS account_shift
  SET valor = balance.valor,
      valor_actualizado_en = balance.actualizado_en
  FROM public.cuentas AS account
  JOIN public.tipos_cuenta AS account_type ON account_type.id = account.tipo_cuenta_id
  JOIN public.saldos_cuentas_compartidas AS balance ON balance.cuenta_id = account.id
  WHERE account_shift.turno_id = p_turno_id
    AND account_shift.cuenta_id = account.id
    AND (account_type.es_compartido IS TRUE OR account_type.es_deposito IS TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION public.capture_shift_account_snapshot(p_turno_id BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.cuentas_x_turno AS account_shift
  SET valor = balance.valor,
      valor_actualizado_en = balance.actualizado_en
  FROM public.cuentas AS account
  JOIN public.tipos_cuenta AS account_type ON account_type.id = account.tipo_cuenta_id
  JOIN public.saldos_cuentas_compartidas AS balance ON balance.cuenta_id = account.id
  WHERE account_shift.turno_id = p_turno_id
    AND account_shift.cuenta_id = account.id
    AND (account_type.es_compartido IS TRUE OR account_type.es_deposito IS TRUE);

  INSERT INTO public.cuentas_x_turno_cierre (
    turno_id,
    cuenta_x_turno_id,
    cuenta_id,
    valor,
    caja_id,
    caja_propietaria_id,
    es_compartido,
    es_deposito,
    ahorro
  )
  SELECT
    account_shift.turno_id,
    account_shift.id,
    account_shift.cuenta_id,
    account_shift.valor,
    account_shift.caja_id,
    CASE
      WHEN account_type.es_compartido IS TRUE OR account_type.es_deposito IS TRUE
        THEN balance.caja_id
      ELSE account_shift.caja_id
    END,
    COALESCE(account_type.es_compartido, FALSE),
    COALESCE(account_type.es_deposito, FALSE),
    COALESCE(account_type.ahorro, FALSE)
  FROM public.cuentas_x_turno AS account_shift
  JOIN public.cuentas AS account ON account.id = account_shift.cuenta_id
  JOIN public.tipos_cuenta AS account_type ON account_type.id = account.tipo_cuenta_id
  LEFT JOIN public.saldos_cuentas_compartidas AS balance
    ON balance.cuenta_id = account.id
  WHERE account_shift.turno_id = p_turno_id
  ON CONFLICT (turno_id, cuenta_x_turno_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.close_and_start_next_shift(
  p_turno_id BIGINT,
  p_dia_turno_id BIGINT,
  p_expected_amount NUMERIC,
  p_started_at TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  previous_shift RECORD;
  new_shift_id BIGINT;
  closing_amount NUMERIC(14,2);
  rollback_token UUID := gen_random_uuid();
BEGIN
  SELECT id, caja_id, abierto
  INTO previous_shift
  FROM public.turnos
  WHERE id = p_turno_id
  FOR UPDATE;
  IF NOT FOUND OR previous_shift.abierto IS NOT TRUE THEN
    RAISE EXCEPTION 'El turno seleccionado ya no está abierto';
  END IF;
  IF p_started_at IS NULL OR p_expected_amount IS NULL OR p_expected_amount < 0 THEN
    RAISE EXCEPTION 'Faltan datos válidos para cerrar el turno';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.dias_turno AS day
    JOIN public.tipos_turno AS shift_type ON shift_type.id = day.tipo_turno_id
    WHERE day.id = p_dia_turno_id
      AND shift_type.caja_id = previous_shift.caja_id
  ) THEN
    RAISE EXCEPTION 'El siguiente turno configurado no pertenece a esta caja';
  END IF;

  PERFORM balance.cuenta_id
  FROM public.saldos_cuentas_compartidas AS balance
  JOIN public.cuentas_x_turno AS account_shift
    ON account_shift.cuenta_id = balance.cuenta_id
  WHERE account_shift.turno_id = p_turno_id
  ORDER BY balance.cuenta_id
  FOR UPDATE OF balance;

  PERFORM account_shift.id
  FROM public.cuentas_x_turno AS account_shift
  WHERE account_shift.turno_id = p_turno_id
  ORDER BY account_shift.id
  FOR UPDATE;

  SELECT
    COALESCE((
      SELECT SUM(account_shift.valor)
      FROM public.cuentas_x_turno AS account_shift
      JOIN public.cuentas AS account ON account.id = account_shift.cuenta_id
      JOIN public.tipos_cuenta AS account_type ON account_type.id = account.tipo_cuenta_id
      JOIN public.cuentas_x_caja AS account_box
        ON account_box.cuenta_id = account.id
       AND account_box.caja_id = previous_shift.caja_id
       AND account_box.activa IS TRUE
      WHERE account_shift.turno_id = p_turno_id
        AND account_shift.caja_id = previous_shift.caja_id
        AND account_type.es_compartido IS NOT TRUE
        AND account_type.es_deposito IS NOT TRUE
        AND account_type.ahorro IS NOT TRUE
    ), 0)
    +
    COALESCE((
      SELECT SUM(balance.valor)
      FROM public.saldos_cuentas_compartidas AS balance
      JOIN public.cuentas AS account ON account.id = balance.cuenta_id
      JOIN public.tipos_cuenta AS account_type ON account_type.id = account.tipo_cuenta_id
      WHERE account.activa IS TRUE
        AND (account_type.es_compartido IS TRUE OR account_type.es_deposito IS TRUE)
        AND account_type.ahorro IS NOT TRUE
        AND balance.caja_id = previous_shift.caja_id
        AND EXISTS (
          SELECT 1
          FROM public.cuentas_x_turno AS account_shift
          WHERE account_shift.turno_id = p_turno_id
            AND account_shift.cuenta_id = account.id
        )
    ), 0)
  INTO closing_amount;

  IF ABS(closing_amount - p_expected_amount) > 0.01 THEN
    RAISE EXCEPTION 'Los saldos cambiaron mientras se preparaba el cierre. Sincronizá la caja e intentá nuevamente';
  END IF;

  PERFORM public.capture_shift_account_snapshot(p_turno_id);

  UPDATE public.turnos
  SET abierto = FALSE,
      fecha_hora_fin = p_started_at,
      caja_final = closing_amount
  WHERE id = p_turno_id;

  INSERT INTO public.turnos (
    dia_turno_id,
    abierto,
    fecha_hora_inicio,
    caja_inicial,
    redondeo
  )
  VALUES (p_dia_turno_id, TRUE, p_started_at, closing_amount, 0)
  RETURNING id INTO new_shift_id;

  INSERT INTO public.cuentas_x_turno (
    turno_id,
    cuenta_id,
    caja_id,
    valor,
    valor_actualizado_en,
    caja_id_actualizado_en,
    cobros,
    retiros
  )
  SELECT
    new_shift_id,
    account_shift.cuenta_id,
    account_shift.caja_id,
    account_shift.valor,
    account_shift.valor_actualizado_en,
    account_shift.caja_id_actualizado_en,
    account_shift.cobros,
    account_shift.retiros
  FROM public.cuentas_x_turno AS account_shift
  JOIN public.cuentas AS account ON account.id = account_shift.cuenta_id
  JOIN public.tipos_cuenta AS account_type ON account_type.id = account.tipo_cuenta_id
  WHERE account_shift.turno_id = p_turno_id
    AND account_type.es_compartido IS NOT TRUE
    AND account_type.es_deposito IS NOT TRUE;

  INSERT INTO public.cuentas_x_turno (
    turno_id,
    cuenta_id,
    caja_id,
    valor,
    valor_actualizado_en,
    caja_id_actualizado_en,
    cobros,
    retiros
  )
  SELECT DISTINCT ON (account_shift.cuenta_id)
    new_shift_id,
    account_shift.cuenta_id,
    COALESCE(balance.caja_id, account_shift.caja_id),
    COALESCE(balance.valor, account_shift.valor),
    COALESCE(balance.actualizado_en, account_shift.valor_actualizado_en),
    account_shift.caja_id_actualizado_en,
    account_shift.cobros,
    account_shift.retiros
  FROM public.cuentas_x_turno AS account_shift
  JOIN public.cuentas AS account ON account.id = account_shift.cuenta_id
  JOIN public.tipos_cuenta AS account_type ON account_type.id = account.tipo_cuenta_id
  LEFT JOIN public.saldos_cuentas_compartidas AS balance
    ON balance.cuenta_id = account_shift.cuenta_id
  WHERE account_shift.turno_id = p_turno_id
    AND (account_type.es_compartido IS TRUE OR account_type.es_deposito IS TRUE)
  ORDER BY account_shift.cuenta_id,
           account_shift.caja_id_actualizado_en DESC NULLS LAST,
           account_shift.id DESC;

  INSERT INTO public.fichas (
    turno_id,
    plataforma_id,
    fichas_inicial,
    fichas_final
  )
  SELECT
    new_shift_id,
    chip.plataforma_id,
    chip.fichas_final,
    chip.fichas_final
  FROM public.fichas AS chip
  WHERE chip.turno_id = p_turno_id;

  INSERT INTO public.cierres_turno_pendientes (
    token,
    turno_anterior_id,
    turno_nuevo_id
  )
  VALUES (rollback_token, p_turno_id, new_shift_id);

  RETURN jsonb_build_object(
    'new_shift_id', new_shift_id,
    'rollback_token', rollback_token,
    'closing_amount', closing_amount
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.close_shift_with_snapshot(
  p_turno_id BIGINT,
  p_final_amount NUMERIC,
  p_ended_at TIMESTAMPTZ
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_final_amount IS NULL OR p_final_amount < 0 OR p_ended_at IS NULL THEN
    RAISE EXCEPTION 'Faltan datos válidos para cerrar el turno';
  END IF;

  PERFORM 1
  FROM public.turnos
  WHERE id = p_turno_id
    AND abierto IS TRUE
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El turno seleccionado ya no está abierto';
  END IF;

  PERFORM balance.cuenta_id
  FROM public.saldos_cuentas_compartidas AS balance
  JOIN public.cuentas_x_turno AS account_shift
    ON account_shift.cuenta_id = balance.cuenta_id
  WHERE account_shift.turno_id = p_turno_id
  ORDER BY balance.cuenta_id
  FOR UPDATE OF balance;

  PERFORM account_shift.id
  FROM public.cuentas_x_turno AS account_shift
  WHERE account_shift.turno_id = p_turno_id
  ORDER BY account_shift.id
  FOR UPDATE;

  PERFORM public.capture_shift_account_snapshot(p_turno_id);

  UPDATE public.turnos
  SET abierto = FALSE,
      fecha_hora_fin = p_ended_at,
      caja_final = p_final_amount
  WHERE id = p_turno_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.rollback_shift_close(p_token UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  pending_close RECORD;
BEGIN
  SELECT turno_anterior_id, turno_nuevo_id
  INTO pending_close
  FROM public.cierres_turno_pendientes
  WHERE token = p_token
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el cierre pendiente para revertir';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.dinero_encontrado AS found_money
    JOIN public.cuentas_x_turno AS account_shift
      ON account_shift.id = found_money.cuenta_x_turno_id
    WHERE account_shift.turno_id = pending_close.turno_nuevo_id
  ) OR EXISTS (
    SELECT 1
    FROM public.movimientos AS movement
    WHERE movement.turno_id = pending_close.turno_nuevo_id
       OR movement.turno_destino_id = pending_close.turno_nuevo_id
  ) THEN
    RAISE EXCEPTION 'No se puede revertir el cierre porque el turno nuevo ya tiene movimientos asociados';
  END IF;

  DELETE FROM public.lineas_logistica
  WHERE logistica_id IN (
    SELECT logistics.id
    FROM public.logistica AS logistics
    WHERE logistics.turno_id = pending_close.turno_nuevo_id
  );
  DELETE FROM public.logistica
  WHERE turno_id = pending_close.turno_nuevo_id;

  DELETE FROM public.turnos
  WHERE id = pending_close.turno_nuevo_id
    AND abierto IS TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El turno nuevo ya no está disponible para revertir';
  END IF;

  DELETE FROM public.cuentas_x_turno_cierre
  WHERE turno_id = pending_close.turno_anterior_id;

  UPDATE public.turnos
  SET abierto = TRUE,
      fecha_hora_fin = NULL,
      caja_final = NULL
  WHERE id = pending_close.turno_anterior_id
    AND abierto IS FALSE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se pudo reabrir el turno anterior';
  END IF;

  DELETE FROM public.cierres_turno_pendientes WHERE token = p_token;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_shift_close(p_token UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.cierres_turno_pendientes WHERE token = p_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el cierre pendiente para finalizar';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.set_shared_account_balance(BIGINT, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_shared_account_owner(BIGINT, BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_shared_account_values_for_shift(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.capture_shift_account_snapshot(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_and_start_next_shift(BIGINT, BIGINT, NUMERIC, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_shift_with_snapshot(BIGINT, NUMERIC, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rollback_shift_close(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finalize_shift_close(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.set_shared_account_balance(BIGINT, NUMERIC) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_shared_account_owner(BIGINT, BIGINT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_shared_account_values_for_shift(BIGINT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_and_start_next_shift(BIGINT, BIGINT, NUMERIC, TIMESTAMPTZ) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_shift_with_snapshot(BIGINT, NUMERIC, TIMESTAMPTZ) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_shift_close(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_shift_close(UUID) TO anon, authenticated;

COMMIT;
