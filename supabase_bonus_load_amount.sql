ALTER TABLE public.lineas_bonos
ADD COLUMN IF NOT EXISTS monto_carga NUMERIC(14,2);

ALTER TABLE public.lineas_bonos
DROP CONSTRAINT IF EXISTS lineas_bonos_monto_carga_check;

ALTER TABLE public.lineas_bonos
ADD CONSTRAINT lineas_bonos_monto_carga_check
CHECK (monto_carga IS NULL OR monto_carga > 0);
