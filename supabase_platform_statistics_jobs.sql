CREATE TABLE IF NOT EXISTS public.estadisticas_plataformas_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('estimating', 'running', 'completed', 'failed', 'cancelled')),
  fecha_desde DATE NOT NULL,
  fecha_hasta DATE NOT NULL,
  plataforma_ids BIGINT[] NOT NULL,
  state JSONB NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  next_request_at TIMESTAMPTZ,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS estadisticas_plataformas_jobs_one_active_per_user
  ON public.estadisticas_plataformas_jobs (user_id)
  WHERE status IN ('estimating', 'running');

CREATE INDEX IF NOT EXISTS estadisticas_plataformas_jobs_user_created
  ON public.estadisticas_plataformas_jobs (user_id, created_at DESC);

ALTER TABLE public.estadisticas_plataformas_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.estadisticas_plataformas_jobs FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estadisticas_plataformas_jobs TO service_role;
