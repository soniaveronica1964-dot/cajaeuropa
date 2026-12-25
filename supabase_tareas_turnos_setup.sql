BEGIN;

ALTER TABLE public.tareas
  ADD COLUMN IF NOT EXISTS tipos_turno_ids BIGINT[];

ALTER TABLE public.tareas_x_turno
  ADD COLUMN IF NOT EXISTS fecha_turno_origen DATE,
  ADD COLUMN IF NOT EXISTS nombre_turno_origen TEXT;

COMMIT;
