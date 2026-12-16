CREATE TABLE IF NOT EXISTS public.integraciones_plataformas (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  caja_id BIGINT NOT NULL REFERENCES public.cajas(id) ON DELETE CASCADE,
  plataforma_id BIGINT NOT NULL REFERENCES public.plataformas(id) ON DELETE CASCADE,
  proveedor TEXT NOT NULL CHECK (proveedor IN ('ganamos', 'multipanel')),
  username TEXT NOT NULL,
  password_ciphertext TEXT NOT NULL,
  password_iv TEXT NOT NULL,
  password_tag TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, plataforma_id)
);

ALTER TABLE public.integraciones_plataformas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integraciones_plataformas FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.integraciones_plataformas TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.integraciones_plataformas_id_seq TO service_role;
