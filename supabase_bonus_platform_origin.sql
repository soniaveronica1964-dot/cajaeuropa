ALTER TABLE public.lineas_bonos
  ADD COLUMN IF NOT EXISTS plataforma_origen SMALLINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.lineas_bonos'::regclass
      AND conname = 'lineas_bonos_plataforma_origen_check'
  ) THEN
    ALTER TABLE public.lineas_bonos
      ADD CONSTRAINT lineas_bonos_plataforma_origen_check
      CHECK (plataforma_origen IN (1, 2));
  END IF;
END
$$;
