-- Instalacion integral de estructura, funciones, triggers, politicas y catalogo base.
-- Ejecutar una sola vez en un proyecto Supabase nuevo, con el esquema public vacio.
-- No incluye datos operativos; ejecutar seed.sql solo si se desea el conjunto de prueba.
-- No usar sobre la base existente de Caja Europa: referencia.sql crea tablas sin IF NOT EXISTS.

-- >>> Fuente: referencias\referencia.sql
-- =========================================================
-- 0. MOTOR DE VIGENCIA INTELIGENTE (GLOBAL)
-- =========================================================

-- Tabla centralizada de historial de activaciÃ³n/desactivaciÃ³n para TODO el sistema.
CREATE TABLE historial_vigencias (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entidad VARCHAR(100) NOT NULL,       -- Nombre de la tabla (ej: 'colores', 'cajas', 'billeteras')
    registro_id BIGINT NOT NULL,         -- ID del registro en esa tabla
    fecha_hora_inicio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fecha_hora_fin TIMESTAMPTZ,          -- NULL significa que actualmente SÃ estÃ¡ activo
    
    CHECK (fecha_hora_fin IS NULL OR fecha_hora_fin >= fecha_hora_inicio)
);

-- Ãndices de alto rendimiento para consultas de estado actual e histÃ³rico
CREATE INDEX idx_historial_vigencias_entidad_reg 
    ON historial_vigencias(entidad, registro_id, fecha_hora_inicio DESC);

-- Ãndice Ãºnico parcial crucial: Garantiza que un registro SOLO pueda tener un periodo abierto (activo) a la vez.
CREATE UNIQUE INDEX idx_unico_activo_por_entidad 
    ON historial_vigencias(entidad, registro_id) 
    WHERE fecha_hora_fin IS NULL;


-- =========================================================
-- 1. CONFIGURACIÃ“N Y CATÃLOGOS
-- =========================================================

CREATE TABLE app_config (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    icono VARCHAR(255),
    imagen TEXT,
    imagen_mini TEXT,
    tema BOOLEAN NOT NULL DEFAULT FALSE,
    ver_notas BOOLEAN NOT NULL DEFAULT TRUE,
    scroll_secciones BOOLEAN NOT NULL DEFAULT TRUE,
    animaciones BOOLEAN NOT NULL DEFAULT TRUE,
    singleton BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT chk_app_config_singleton CHECK (singleton),
    CONSTRAINT uq_app_config_singleton UNIQUE (singleton)
);

CREATE TABLE colores (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    hex VARCHAR(7) NOT NULL
        CHECK (hex ~ '^#[0-9A-Fa-f]{6}$')
);

CREATE TABLE tipos_gasto (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    invertir_signo BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE tipos_billetera (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    cobros BOOLEAN NOT NULL DEFAULT FALSE,
    retiros BOOLEAN NOT NULL DEFAULT FALSE,
    is_off BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE tipos_cuenta (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    es_compartido BOOLEAN NOT NULL DEFAULT FALSE,
    es_deposito BOOLEAN NOT NULL DEFAULT FALSE,
    es_publicidad BOOLEAN NOT NULL DEFAULT FALSE,
    cobros BOOLEAN NOT NULL DEFAULT FALSE,
    retiros BOOLEAN NOT NULL DEFAULT FALSE,
    ahorro BOOLEAN NOT NULL DEFAULT FALSE,
    is_off BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE tipos_estado (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    cantidad_porcentaje INTEGER NOT NULL DEFAULT 1
        CHECK (cantidad_porcentaje >= 0)
);

CREATE TABLE condiciones_bono (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    plataforma BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE titulares (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    orden_num INTEGER,
    is_off BOOLEAN NOT NULL DEFAULT FALSE,

    CHECK (orden_num IS NULL OR orden_num > 0)
);

CREATE TABLE billeteras (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    orden_num INTEGER,
    is_off BOOLEAN NOT NULL DEFAULT FALSE,
    tipo_billetera_id BIGINT NOT NULL
        REFERENCES tipos_billetera(id)
        ON DELETE RESTRICT,

    CHECK (orden_num IS NULL OR orden_num > 0)
);

CREATE UNIQUE INDEX idx_titulares_nombre_activo
    ON titulares (LOWER(TRIM(nombre)))
    WHERE is_off = FALSE;

CREATE UNIQUE INDEX idx_billeteras_nombre_activo
    ON billeteras (LOWER(TRIM(nombre)))
    WHERE is_off = FALSE;

CREATE UNIQUE INDEX idx_titulares_orden_activo
    ON titulares (orden_num)
    WHERE is_off = FALSE AND orden_num IS NOT NULL;

CREATE UNIQUE INDEX idx_billeteras_orden_activo
    ON billeteras (orden_num)
    WHERE is_off = FALSE AND orden_num IS NOT NULL;

CREATE TABLE cajas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    imagen TEXT,
    imagen_mini TEXT,
    color_id BIGINT REFERENCES colores(id)
        ON DELETE SET NULL,
    es_publicidad BOOLEAN NOT NULL DEFAULT FALSE
);

-- =========================================================
-- TABLAS DE CONFIGURACIÃ“N: TITULARES Y BILLETERAS POR CAJA
-- =========================================================

CREATE TABLE titulares_x_caja (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    titular_id BIGINT NOT NULL REFERENCES titulares(id)
        ON DELETE CASCADE,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE CASCADE,

    UNIQUE (titular_id, caja_id)
);

CREATE TABLE billeteras_x_caja (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    billetera_id BIGINT NOT NULL REFERENCES billeteras(id)
        ON DELETE CASCADE,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE CASCADE,

    UNIQUE (billetera_id, caja_id)
);

CREATE TABLE tipos_turno (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE CASCADE,
    nombre VARCHAR(100) NOT NULL,
    color_id BIGINT REFERENCES colores(id)
        ON DELETE SET NULL
);

CREATE TABLE dias_turno (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    dia_semana SMALLINT NOT NULL
        CHECK (dia_semana BETWEEN 1 AND 7),
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    cruza_medianoche BOOLEAN NOT NULL DEFAULT FALSE,
    tipo_turno_id BIGINT NOT NULL REFERENCES tipos_turno(id)
        ON DELETE CASCADE,

    CHECK (
        (
            cruza_medianoche = FALSE
            AND hora_fin > hora_inicio
        )
        OR
        (
            cruza_medianoche = TRUE
            AND hora_fin <= hora_inicio
        )
    )
);

-- =========================================================
-- 2. TURNOS Y CAJAS
-- =========================================================

CREATE TABLE turnos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dia_turno_id BIGINT NOT NULL REFERENCES dias_turno(id)
        ON DELETE RESTRICT,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE RESTRICT,
    abierto BOOLEAN NOT NULL DEFAULT FALSE,
    fecha_hora_inicio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fecha_hora_fin TIMESTAMPTZ,
    caja_inicial NUMERIC(14,2) NOT NULL DEFAULT 0
        CHECK (caja_inicial >= 0),
    caja_final NUMERIC(14,2)
        CHECK (caja_final >= 0),
    redondeo NUMERIC(14,2) NOT NULL DEFAULT 0,

    CHECK (
        fecha_hora_fin IS NULL
        OR fecha_hora_fin >= fecha_hora_inicio
    ),

    CONSTRAINT chk_turno_cerrado_completo CHECK (
        abierto = TRUE
        OR (fecha_hora_fin IS NOT NULL AND caja_final IS NOT NULL)
    )
);

CREATE OR REPLACE FUNCTION fn_set_caja_id_turno()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    SELECT tt.caja_id
    INTO NEW.caja_id
    FROM dias_turno dt
    JOIN tipos_turno tt ON tt.id = dt.tipo_turno_id
    WHERE dt.id = NEW.dia_turno_id;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_set_caja_id_turno
BEFORE INSERT OR UPDATE OF dia_turno_id ON turnos
FOR EACH ROW
EXECUTE FUNCTION fn_set_caja_id_turno();

CREATE UNIQUE INDEX idx_turno_unico_abierto_por_caja
    ON turnos(caja_id) WHERE abierto;

CREATE TABLE tareas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE CASCADE,
    titulo TEXT NOT NULL
        CHECK (length(btrim(titulo)) > 0),
    alias TEXT,
    titular TEXT,
    monto_a_transferir NUMERIC(14,2),
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    fecha_hora_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    tipos_turno_ids BIGINT[],
    es_ahorro BOOLEAN NOT NULL DEFAULT FALSE,
    es_sueldo BOOLEAN NOT NULL DEFAULT FALSE,
    cuenta_ahorro_id BIGINT,

    CONSTRAINT chk_tareas_ahorro_cuenta
        CHECK (NOT es_ahorro OR cuenta_ahorro_id IS NOT NULL),
    CONSTRAINT chk_tareas_tipo_no_ahorro_y_sueldo
        CHECK (NOT (es_ahorro AND es_sueldo))
);

CREATE UNIQUE INDEX idx_tareas_titulo_activo_por_caja
    ON tareas(caja_id, lower(btrim(titulo))) WHERE activa;

CREATE TABLE tareas_x_turno (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,
    tarea_id BIGINT REFERENCES tareas(id)
        ON DELETE CASCADE,
    origen_tarea_x_turno_id BIGINT REFERENCES tareas_x_turno(id)
        ON DELETE CASCADE,
    titulo TEXT NOT NULL
        CHECK (length(btrim(titulo)) > 0),
    alias TEXT,
    titular TEXT,
    monto_a_transferir NUMERIC(14,2),
    completada BOOLEAN NOT NULL DEFAULT FALSE,
    ignorada BOOLEAN NOT NULL DEFAULT FALSE,
    eliminada BOOLEAN NOT NULL DEFAULT FALSE,
    monto NUMERIC(14,2),
    notas TEXT,
    es_ahorro BOOLEAN NOT NULL DEFAULT FALSE,
    es_sueldo BOOLEAN NOT NULL DEFAULT FALSE,
    cuenta_ahorro_id BIGINT,
    cuenta_sueldo_id BIGINT,
    titular_sueldo_nombre TEXT,
    cuenta_sueldo_asignacion_manual BOOLEAN NOT NULL DEFAULT FALSE,
    fecha_turno_origen DATE,
    nombre_turno_origen TEXT,

    UNIQUE (turno_id, tarea_id),
    UNIQUE (turno_id, origen_tarea_x_turno_id),
    CONSTRAINT chk_tareas_x_turno_tarea_origen CHECK (
        (tarea_id IS NOT NULL AND origen_tarea_x_turno_id IS NULL)
        OR (tarea_id IS NULL AND origen_tarea_x_turno_id IS NOT NULL)
    ),
    CONSTRAINT chk_tareas_x_turno_ahorro_cuenta
        CHECK (NOT es_ahorro OR cuenta_ahorro_id IS NOT NULL),
    CONSTRAINT chk_tareas_x_turno_tipo_no_ahorro_y_sueldo
        CHECK (NOT (es_ahorro AND es_sueldo)),
    CHECK (NOT (completada AND ignorada))
);

CREATE INDEX idx_tareas_x_turno_turno
    ON tareas_x_turno(turno_id, id);

CREATE TABLE cuentas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    titular_id BIGINT NOT NULL
        REFERENCES titulares(id)
        ON DELETE RESTRICT,
    billetera_id BIGINT NOT NULL
        REFERENCES billeteras(id)
        ON DELETE RESTRICT,
    alias VARCHAR(150),
    cuil VARCHAR(20),
    patron TEXT,
    notas TEXT,
    tipo_cuenta_id BIGINT NOT NULL REFERENCES tipos_cuenta(id)
        ON DELETE RESTRICT,
    activa BOOLEAN NOT NULL DEFAULT FALSE,

    UNIQUE (titular_id, billetera_id)
);

CREATE TABLE titulares_sueldo (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    orden_num INTEGER,
    is_off BOOLEAN NOT NULL DEFAULT FALSE,

    CHECK (orden_num IS NULL OR orden_num > 0)
);

CREATE UNIQUE INDEX idx_titulares_sueldo_nombre_activo
    ON titulares_sueldo (LOWER(TRIM(nombre)))
    WHERE is_off = FALSE;

CREATE TABLE cuentas_sueldo (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    titular_sueldo_id BIGINT NOT NULL UNIQUE
        REFERENCES titulares_sueldo(id)
        ON DELETE CASCADE,
    alias TEXT NOT NULL DEFAULT '',
    cuil TEXT NOT NULL DEFAULT '',
    patron TEXT NOT NULL DEFAULT '',
    notas TEXT NOT NULL DEFAULT '',
    meta NUMERIC(14,2) NOT NULL DEFAULT 500000 CHECK (meta >= 0),
    activa BOOLEAN NOT NULL DEFAULT FALSE,
    modo_asignacion TEXT NOT NULL DEFAULT 'sin_asignar'
        CHECK (modo_asignacion IN ('sin_asignar', 'fijo', 'franquero')),
    caja_id BIGINT REFERENCES cajas(id) ON DELETE RESTRICT,
    tipo_turno_id BIGINT REFERENCES tipos_turno(id) ON DELETE RESTRICT,

    CONSTRAINT chk_cuentas_sueldo_asignacion CHECK (
        (modo_asignacion = 'sin_asignar' AND caja_id IS NULL AND tipo_turno_id IS NULL)
        OR (modo_asignacion = 'fijo' AND caja_id IS NOT NULL AND tipo_turno_id IS NOT NULL)
        OR (modo_asignacion = 'franquero' AND caja_id IS NULL AND tipo_turno_id IS NULL)
    )
);

CREATE UNIQUE INDEX idx_cuentas_sueldo_turno_fijo
    ON cuentas_sueldo(tipo_turno_id)
    WHERE modo_asignacion = 'fijo';

CREATE TABLE cuentas_sueldo_franquero (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cuenta_sueldo_id BIGINT NOT NULL REFERENCES cuentas_sueldo(id)
        ON DELETE CASCADE,
    dia_semana SMALLINT NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
    es_franco BOOLEAN NOT NULL DEFAULT TRUE,
    dia_turno_id BIGINT REFERENCES dias_turno(id) ON DELETE RESTRICT,

    CONSTRAINT chk_cuentas_sueldo_franquero_dia CHECK (
        (es_franco AND dia_turno_id IS NULL)
        OR (NOT es_franco AND dia_turno_id IS NOT NULL)
    ),
    UNIQUE (cuenta_sueldo_id, dia_semana)
);

CREATE UNIQUE INDEX idx_cuentas_sueldo_franquero_dia_turno
    ON cuentas_sueldo_franquero(dia_turno_id)
    WHERE dia_turno_id IS NOT NULL;

CREATE TABLE valores_sueldo_compartidos (
    cuenta_sueldo_id BIGINT PRIMARY KEY REFERENCES cuentas_sueldo(id)
        ON DELETE CASCADE,
    valor NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
    extraido_quincena NUMERIC(14,2) NOT NULL DEFAULT 0
        CHECK (extraido_quincena >= 0),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    quincena_reiniciada_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cuentas_sueldo_x_turno (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,
    cuenta_sueldo_id BIGINT NOT NULL REFERENCES cuentas_sueldo(id)
        ON DELETE CASCADE,
    valor NUMERIC(14,2) NOT NULL DEFAULT 0
        CHECK (valor >= 0),

    UNIQUE (turno_id, cuenta_sueldo_id)
);

ALTER TABLE tareas
    ADD CONSTRAINT fk_tareas_cuenta_ahorro
    FOREIGN KEY (cuenta_ahorro_id)
    REFERENCES cuentas(id)
    ON DELETE RESTRICT;

ALTER TABLE tareas_x_turno
    ADD CONSTRAINT fk_tareas_x_turno_cuenta_ahorro
    FOREIGN KEY (cuenta_ahorro_id)
    REFERENCES cuentas(id)
    ON DELETE RESTRICT;

ALTER TABLE tareas_x_turno
    ADD CONSTRAINT fk_tareas_x_turno_cuenta_sueldo
    FOREIGN KEY (cuenta_sueldo_id)
    REFERENCES cuentas_sueldo(id)
    ON DELETE RESTRICT;

CREATE TABLE acreditaciones_sueldo_tarea (
    tarea_x_turno_id BIGINT PRIMARY KEY REFERENCES tareas_x_turno(id)
        ON DELETE CASCADE,
    cuenta_sueldo_id BIGINT NOT NULL REFERENCES cuentas_sueldo(id)
        ON DELETE RESTRICT,
    monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cuentas_x_caja (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cuenta_id BIGINT NOT NULL REFERENCES cuentas(id)
        ON DELETE CASCADE,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE CASCADE,

    UNIQUE (cuenta_id, caja_id)
);

CREATE TABLE cuentas_x_turno (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,
    cuenta_id BIGINT NOT NULL,
    caja_id BIGINT,
    valor NUMERIC(14,2) NOT NULL DEFAULT 0,
    valor_actualizado_en TIMESTAMPTZ,
    caja_id_actualizado_en TIMESTAMPTZ,
    cobros BOOLEAN NOT NULL DEFAULT FALSE,
    retiros BOOLEAN NOT NULL DEFAULT FALSE,

    UNIQUE (turno_id, cuenta_id, caja_id),

    FOREIGN KEY (cuenta_id, caja_id)
        REFERENCES cuentas_x_caja (cuenta_id, caja_id)
        ON DELETE RESTRICT
);

-- =========================================================
-- 3. MOVIMIENTOS OPERATIVOS
-- =========================================================

CREATE TABLE propinas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id BIGINT,
    usuario_texto TEXT,
    monto NUMERIC(14,2) NOT NULL,
    notas TEXT,
    fecha_hora_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE
);

CREATE TABLE cargas_ta (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id BIGINT,
    usuario_texto TEXT,
    monto NUMERIC(14,2) NOT NULL,
    notas TEXT,
    fecha_hora_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE
);

CREATE TABLE dinero_encontrado (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cuenta_x_turno_id BIGINT NOT NULL REFERENCES cuentas_x_turno(id)
        ON DELETE RESTRICT,
    monto NUMERIC(14,2) NOT NULL,
    notas TEXT,
    fecha_hora_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE gastos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo_gasto_id BIGINT NOT NULL REFERENCES tipos_gasto(id)
        ON DELETE RESTRICT,
    monto NUMERIC(14,2) NOT NULL,
    notas TEXT,
    fecha_hora_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,
    tarea_x_turno_id BIGINT REFERENCES tareas_x_turno(id)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX idx_gastos_tarea_x_turno
    ON gastos(tarea_x_turno_id)
    WHERE tarea_x_turno_id IS NOT NULL;

CREATE TABLE notas_turno (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nota_general TEXT,
    nota_heredable TEXT,
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,

    UNIQUE (turno_id)
);

CREATE TABLE movimientos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    caja_desde_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE RESTRICT,
    caja_hasta_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE RESTRICT,
    fecha_hora_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,
    turno_destino_id BIGINT REFERENCES turnos(id)
        ON DELETE RESTRICT,
    monto NUMERIC(14,2) NOT NULL,
    es_ahorro BOOLEAN NOT NULL DEFAULT FALSE,
    cuenta_x_turno_id BIGINT NOT NULL REFERENCES cuentas_x_turno(id)
        ON DELETE RESTRICT,
    notas TEXT,
    tarea_x_turno_id BIGINT REFERENCES tareas_x_turno(id)
        ON DELETE CASCADE,

    CHECK (caja_desde_id <> caja_hasta_id)
);

CREATE UNIQUE INDEX idx_movimientos_tarea_x_turno
    ON movimientos(tarea_x_turno_id)
    WHERE tarea_x_turno_id IS NOT NULL;

-- =========================================================
-- 4. PUBLICIDAD Y BONOS
-- =========================================================

CREATE TABLE publicidad (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,

    UNIQUE (turno_id)
);

CREATE TABLE lineas_publicidad (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    publicidad_id BIGINT NOT NULL REFERENCES publicidad(id)
        ON DELETE CASCADE,
    total_llegados INTEGER NOT NULL DEFAULT 0,
    nuevos INTEGER NOT NULL DEFAULT 0,
    repetidos INTEGER NOT NULL DEFAULT 0,
    sin_respuesta INTEGER NOT NULL DEFAULT 0,
    total_derivados INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE lineas_publicidad_x_caja (
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE CASCADE,
    linea_publicidad_id BIGINT NOT NULL
        REFERENCES lineas_publicidad(id)
        ON DELETE CASCADE,
    num_derivado INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (caja_id, linea_publicidad_id)
);

CREATE TABLE bonos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,
    total_otorgado NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_recuperado NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_publicidad NUMERIC(14,2) NOT NULL DEFAULT 0,
    numero_bonos INTEGER NOT NULL DEFAULT 0,

    UNIQUE (turno_id)
);


CREATE TABLE lineas_bonos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bono_id BIGINT NOT NULL REFERENCES bonos(id)
        ON DELETE CASCADE,
    valor NUMERIC(14,2) NOT NULL,
    monto_carga NUMERIC(14,2),
    recuperado BOOLEAN NOT NULL DEFAULT FALSE,
    es_publicidad BOOLEAN NOT NULL DEFAULT FALSE,
    plataforma_origen SMALLINT CHECK (plataforma_origen IN (1, 2)),
    notas TEXT,
    fecha_hora_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================
-- 5. FICHAS Y PLATAFORMAS
-- =========================================================

CREATE TABLE plataformas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE CASCADE,
    nombre VARCHAR(100) NOT NULL,
    color_id BIGINT REFERENCES colores(id)
        ON DELETE SET NULL
);

CREATE TABLE subplataformas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    plataforma_id BIGINT NOT NULL REFERENCES plataformas(id)
        ON DELETE CASCADE,
    color_id BIGINT REFERENCES colores(id)
        ON DELETE SET NULL
);

CREATE TABLE fichas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fichas_inicial NUMERIC(14,2) NOT NULL DEFAULT 0
        CHECK (fichas_inicial >= 0),
    fichas_final NUMERIC(14,2)
        CHECK (fichas_final >= 0),
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,
    plataforma_id BIGINT NOT NULL REFERENCES plataformas(id)
        ON DELETE RESTRICT,

    UNIQUE (turno_id, plataforma_id)
);

CREATE TABLE cargas_fichas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fichas_id BIGINT NOT NULL REFERENCES fichas(id)
        ON DELETE CASCADE,
    valor NUMERIC(14,2) NOT NULL,
    fecha_hora_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================
-- 6. LOGÃSTICA
-- =========================================================

CREATE TABLE logistica (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,

    UNIQUE (turno_id)
);

CREATE TABLE lineas_logistica (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    logistica_id BIGINT NOT NULL REFERENCES logistica(id)
        ON DELETE CASCADE,
    cuenta_x_turno_id BIGINT NOT NULL
        REFERENCES cuentas_x_turno(id)
        ON DELETE RESTRICT,
    aclaracion TEXT,
    ultimo_reinicio_cobros TIMESTAMPTZ,
    ultimo_reinicio_retiros TIMESTAMPTZ,
    ultimo_reinicio_caja TIMESTAMPTZ,
    ultimo_reinicio_general TIMESTAMPTZ,
    num_orden INTEGER,
    is_off BOOLEAN NOT NULL DEFAULT FALSE,

    UNIQUE (logistica_id, cuenta_x_turno_id)
);

-- =========================================================
-- 7. USUARIOS / CLIENTES
-- =========================================================

CREATE TABLE usuarios (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    bloqueado BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE nombres_usuario (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id)
        ON DELETE CASCADE
);

CREATE TABLE telefonos_usuario (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    numero VARCHAR(50) NOT NULL,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id)
        ON DELETE CASCADE
);

CREATE TABLE titulares_usuario (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id)
        ON DELETE CASCADE
);

CREATE TABLE paneles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE CASCADE
);

CREATE TABLE paneles_x_usuario (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE CASCADE,
    panel_id BIGINT REFERENCES paneles(id)
        ON DELETE SET NULL,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX idx_paneles_x_usuario_usuario_panel
    ON paneles_x_usuario(usuario_id, panel_id)
    WHERE panel_id IS NOT NULL;

CREATE UNIQUE INDEX idx_paneles_x_usuario_usuario_caja
    ON paneles_x_usuario(usuario_id, caja_id)
    WHERE panel_id IS NULL;

CREATE FUNCTION completar_caja_panel_usuario()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.panel_id IS NOT NULL THEN
        SELECT caja_id INTO NEW.caja_id
        FROM paneles
        WHERE id = NEW.panel_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_completar_caja_panel_usuario
BEFORE INSERT OR UPDATE OF panel_id, caja_id
ON paneles_x_usuario
FOR EACH ROW
EXECUTE FUNCTION completar_caja_panel_usuario();

CREATE TABLE subplataformas_x_usuario (
    subplataforma_id BIGINT NOT NULL
        REFERENCES subplataformas(id)
        ON DELETE CASCADE,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id)
        ON DELETE CASCADE,

    PRIMARY KEY (subplataforma_id, usuario_id)
);

CREATE TABLE categorias_usuario (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    color_id BIGINT REFERENCES colores(id)
        ON DELETE SET NULL,
    emote_tipo VARCHAR(100)
);

CREATE TABLE categorias_x_usuario (
    categoria_id BIGINT NOT NULL
        REFERENCES categorias_usuario(id)
        ON DELETE CASCADE,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id)
        ON DELETE CASCADE,

    PRIMARY KEY (categoria_id, usuario_id)
);

CREATE TABLE usuarios_vinculados (
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id)
        ON DELETE CASCADE,
    usuario_rel_id BIGINT NOT NULL REFERENCES usuarios(id)
        ON DELETE CASCADE,

    PRIMARY KEY (usuario_id, usuario_rel_id),

    CHECK (usuario_id < usuario_rel_id)
);

-- =========================================================
-- 8. ESTADOS
-- =========================================================

CREATE TABLE estados (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE RESTRICT,
    imagen TEXT,
    imagen_mini TEXT,
    nombre VARCHAR(100) NOT NULL,
    tipo_estado_id BIGINT NOT NULL REFERENCES tipos_estado(id)
        ON DELETE RESTRICT
);

CREATE TABLE lineas_estado (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    porcentaje NUMERIC(5,2) NOT NULL
        CHECK (porcentaje BETWEEN 0 AND 100),
    condicion_bono_id BIGINT NOT NULL
        REFERENCES condiciones_bono(id)
        ON DELETE RESTRICT,
    subplataforma_id BIGINT
        REFERENCES subplataformas(id)
        ON DELETE CASCADE,
    estado_id BIGINT NOT NULL REFERENCES estados(id)
        ON DELETE CASCADE
);

-- =========================================================
-- 9. OBJETIVOS
-- =========================================================

CREATE TABLE objetivos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    fecha_inicio DATE NOT NULL,
    fecha_fin DATE NOT NULL,
    objetivo_alcanzado NUMERIC(14,2) NOT NULL DEFAULT 0,
    objetivo_final NUMERIC(14,2) NOT NULL DEFAULT 0,

    CHECK (fecha_fin >= fecha_inicio)
);

CREATE TABLE objetivos_x_tipo_turno (
    objetivo_id BIGINT NOT NULL REFERENCES objetivos(id)
        ON DELETE CASCADE,
    tipo_turno_id BIGINT NOT NULL REFERENCES tipos_turno(id)
        ON DELETE CASCADE,
    porcentaje NUMERIC(5,2) NOT NULL
        CHECK (porcentaje BETWEEN 0 AND 100),

    PRIMARY KEY (objetivo_id, tipo_turno_id)
);

CREATE TABLE objetivos_x_caja (
    objetivo_id BIGINT NOT NULL REFERENCES objetivos(id)
        ON DELETE CASCADE,
    caja_id BIGINT NOT NULL REFERENCES cajas(id)
        ON DELETE CASCADE,

    PRIMARY KEY (objetivo_id, caja_id)
);

CREATE TABLE subplataformas_x_objetivo (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    valor NUMERIC(14,2) NOT NULL DEFAULT 0,
    subplataforma_id BIGINT NOT NULL
        REFERENCES subplataformas(id)
        ON DELETE CASCADE,
    objetivo_id BIGINT NOT NULL REFERENCES objetivos(id)
        ON DELETE CASCADE,

    UNIQUE (subplataforma_id, objetivo_id)
);

CREATE TABLE subobjetivos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha DATE NOT NULL,
    objetivo_id BIGINT NOT NULL REFERENCES objetivos(id)
        ON DELETE CASCADE,
    objetivo_alcanzado_dia NUMERIC(14,2) NOT NULL DEFAULT 0,
    objetivo_final_dia NUMERIC(14,2) NOT NULL DEFAULT 0,

    UNIQUE (fecha, objetivo_id)
);

CREATE TABLE subobjetivos_x_turno (
    subobjetivo_id BIGINT NOT NULL REFERENCES subobjetivos(id)
        ON DELETE CASCADE,
    turno_id BIGINT NOT NULL REFERENCES turnos(id)
        ON DELETE CASCADE,
    objetivo_alcanzado_turno NUMERIC(14,2) NOT NULL DEFAULT 0,
    objetivo_final_turno NUMERIC(14,2) NOT NULL DEFAULT 0,

    PRIMARY KEY (subobjetivo_id, turno_id)
);

-- =========================================================
-- 10. RELACIONES AÃ‘ADIDAS DESPUÃ‰S DE CREAR USUARIOS
-- =========================================================

ALTER TABLE propinas
    ADD CONSTRAINT fk_propinas_usuario
    FOREIGN KEY (usuario_id)
    REFERENCES usuarios(id)
    ON DELETE SET NULL;

ALTER TABLE cargas_ta
    ADD CONSTRAINT fk_cargas_ta_usuario
    FOREIGN KEY (usuario_id)
    REFERENCES usuarios(id)
    ON DELETE SET NULL;

-- =========================================================
-- 11. ÃNDICES
-- =========================================================

CREATE INDEX idx_billeteras_tipo_billetera ON billeteras(tipo_billetera_id);
CREATE INDEX idx_cajas_color ON cajas(color_id);
CREATE INDEX idx_titulares_x_caja_titular ON titulares_x_caja(titular_id);
CREATE INDEX idx_titulares_x_caja_caja ON titulares_x_caja(caja_id);
CREATE INDEX idx_billeteras_x_caja_billetera ON billeteras_x_caja(billetera_id);
CREATE INDEX idx_billeteras_x_caja_caja ON billeteras_x_caja(caja_id);
CREATE INDEX idx_tipos_turno_caja ON tipos_turno(caja_id);
CREATE INDEX idx_tipos_turno_color ON tipos_turno(color_id);
CREATE INDEX idx_dias_turno_tipo_turno ON dias_turno(tipo_turno_id);
CREATE INDEX idx_turnos_dia_turno ON turnos(dia_turno_id);
CREATE INDEX idx_turnos_caja ON turnos(caja_id);

CREATE INDEX idx_cuentas_titular ON cuentas(titular_id);
CREATE INDEX idx_cuentas_billetera ON cuentas(billetera_id);
CREATE INDEX idx_cuentas_tipo_cuenta ON cuentas(tipo_cuenta_id);
CREATE INDEX idx_cuentas_x_caja_caja ON cuentas_x_caja(caja_id);
CREATE INDEX idx_cuentas_x_turno_cuenta_caja ON cuentas_x_turno(cuenta_id, caja_id);
CREATE INDEX idx_cuentas_sueldo_titular ON cuentas_sueldo(titular_sueldo_id);
CREATE INDEX idx_cuentas_sueldo_x_turno_turno ON cuentas_sueldo_x_turno(turno_id);
CREATE INDEX idx_cuentas_sueldo_x_turno_cuenta ON cuentas_sueldo_x_turno(cuenta_sueldo_id);

CREATE INDEX idx_propinas_turno ON propinas(turno_id);
CREATE INDEX idx_propinas_usuario ON propinas(usuario_id);
CREATE INDEX idx_cargas_ta_turno ON cargas_ta(turno_id);
CREATE INDEX idx_cargas_ta_usuario ON cargas_ta(usuario_id);
CREATE INDEX idx_dinero_encontrado_cuenta_x_turno ON dinero_encontrado(cuenta_x_turno_id);
CREATE INDEX idx_gastos_turno ON gastos(turno_id);
CREATE INDEX idx_gastos_tipo_gasto ON gastos(tipo_gasto_id);
CREATE INDEX idx_movimientos_turno ON movimientos(turno_id);
CREATE INDEX idx_movimientos_turno_destino ON movimientos(turno_destino_id);
CREATE INDEX idx_movimientos_desde ON movimientos(caja_desde_id);
CREATE INDEX idx_movimientos_hasta ON movimientos(caja_hasta_id);

CREATE INDEX idx_lineas_publicidad_publicidad ON lineas_publicidad(publicidad_id);
CREATE INDEX idx_lineas_publicidad_x_caja_linea ON lineas_publicidad_x_caja(linea_publicidad_id);
CREATE INDEX idx_lineas_bonos_bono ON lineas_bonos(bono_id);

CREATE INDEX idx_plataformas_caja ON plataformas(caja_id);
CREATE INDEX idx_plataformas_color ON plataformas(color_id);
CREATE INDEX idx_subplataformas_plataforma ON subplataformas(plataforma_id);
CREATE INDEX idx_subplataformas_color ON subplataformas(color_id);
CREATE INDEX idx_fichas_plataforma ON fichas(plataforma_id);
CREATE INDEX idx_cargas_fichas_fichas ON cargas_fichas(fichas_id);

CREATE INDEX idx_lineas_logistica_logistica ON lineas_logistica(logistica_id);
CREATE INDEX idx_lineas_logistica_cuenta_x_turno ON lineas_logistica(cuenta_x_turno_id);

CREATE INDEX idx_nombres_usuario_usuario ON nombres_usuario(usuario_id);
CREATE INDEX idx_telefonos_usuario_usuario ON telefonos_usuario(usuario_id);
CREATE INDEX idx_titulares_usuario_usuario ON titulares_usuario(usuario_id);
CREATE INDEX idx_paneles_caja ON paneles(caja_id);
CREATE INDEX idx_paneles_x_usuario_usuario ON paneles_x_usuario(usuario_id);
CREATE INDEX idx_subplataformas_x_usuario_usuario ON subplataformas_x_usuario(usuario_id);
CREATE INDEX idx_categorias_usuario_color ON categorias_usuario(color_id);
CREATE INDEX idx_categorias_x_usuario_usuario ON categorias_x_usuario(usuario_id);
CREATE INDEX idx_usuarios_vinculados_rel ON usuarios_vinculados(usuario_rel_id);

CREATE INDEX idx_estados_tipo_estado ON estados(tipo_estado_id);
CREATE INDEX idx_estados_caja_id ON estados(caja_id);
CREATE INDEX idx_lineas_estado_condicion_bono ON lineas_estado(condicion_bono_id);
CREATE INDEX idx_lineas_estado_subplataforma ON lineas_estado(subplataforma_id);
CREATE INDEX idx_lineas_estado_estado ON lineas_estado(estado_id);

CREATE INDEX idx_objetivos_x_tipo_turno_tipo_turno ON objetivos_x_tipo_turno(tipo_turno_id);
CREATE INDEX idx_objetivos_x_caja_caja ON objetivos_x_caja(caja_id);
CREATE INDEX idx_subplataformas_x_objetivo_objetivo ON subplataformas_x_objetivo(objetivo_id);
CREATE INDEX idx_subplataformas_x_objetivo_subplataforma ON subplataformas_x_objetivo(subplataforma_id);
CREATE INDEX idx_subobjetivos_objetivo ON subobjetivos(objetivo_id);
CREATE INDEX idx_subobjetivos_x_turno_turno ON subobjetivos_x_turno(turno_id);

-- =========================================================
-- 12. CAJEROS Y PLANIFICACIÃ“N
-- =========================================================

CREATE TABLE cajeros (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    notas TEXT
);

CREATE TABLE asignaciones_cajero (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cajero_id BIGINT NOT NULL REFERENCES cajeros(id)
        ON DELETE CASCADE,
    dia_turno_id BIGINT NOT NULL REFERENCES dias_turno(id)
        ON DELETE CASCADE,
    fecha_desde DATE NOT NULL DEFAULT CURRENT_DATE,
    fecha_hasta DATE,

    CHECK (
        fecha_hasta IS NULL
        OR fecha_hasta >= fecha_desde
    )
);

CREATE TABLE excepciones_cajero (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cajero_id BIGINT NOT NULL REFERENCES cajeros(id)
        ON DELETE CASCADE,
    fecha DATE NOT NULL,
    dia_turno_id BIGINT REFERENCES dias_turno(id)
        ON DELETE SET NULL,
    tipo_excepcion VARCHAR(50) NOT NULL,
    notas TEXT
);

CREATE INDEX idx_asignaciones_cajero_cajero ON asignaciones_cajero(cajero_id);
CREATE INDEX idx_asignaciones_cajero_dia_turno ON asignaciones_cajero(dia_turno_id);
CREATE INDEX idx_excepciones_cajero_fecha ON excepciones_cajero(fecha);
CREATE INDEX idx_excepciones_cajero_dia_turno ON excepciones_cajero(dia_turno_id);
CREATE INDEX idx_excepciones_cajero_cajero ON excepciones_cajero(cajero_id);
-- <<< Fin: referencias\referencia.sql

-- >>> Fuente: supabase_add_es_deposito.sql
-- MigraciÃ³n para agregar el check "DepÃ³sito" a tipos_cuenta.
-- Ejecutar en Supabase SQL Editor sobre una base que ya contiene tipos_cuenta.

ALTER TABLE tipos_cuenta
    ADD COLUMN IF NOT EXISTS es_deposito BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE tipos_cuenta
    ADD COLUMN IF NOT EXISTS is_off BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE tipos_billetera
    ADD COLUMN IF NOT EXISTS is_off BOOLEAN NOT NULL DEFAULT FALSE;

-- Permisos temporales para que el asistente de alta pueda crear app_config
-- cuando se usa el rol anon en el entorno de desarrollo.
ALTER TABLE app_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dev_read_app_config ON public.app_config;
CREATE POLICY dev_read_app_config ON public.app_config
    FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS dev_insert_app_config ON public.app_config;
CREATE POLICY dev_insert_app_config ON public.app_config
    FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS dev_update_app_config ON public.app_config;
CREATE POLICY dev_update_app_config ON public.app_config
    FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS dev_delete_app_config ON public.app_config;
CREATE POLICY dev_delete_app_config ON public.app_config
    FOR DELETE TO anon, authenticated USING (true);

-- Solo para el entorno de desarrollo. Elimina todos los datos de la app
-- y reinicia las identidades para que los nuevos IDs vuelvan a comenzar en 1.
CREATE OR REPLACE FUNCTION public.format_caja_database()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    TRUNCATE TABLE
        historial_vigencias,
        subobjetivos_x_turno,
        subobjetivos,
        subplataformas_x_objetivo,
        objetivos_x_tipo_turno,
        objetivos_x_caja,
        objetivos,
        lineas_estado,
        estados,
        tipos_estado,
        condiciones_bono,
        cargas_fichas,
        fichas,
        subplataformas_x_usuario,
        categorias_x_usuario,
        categorias_usuario,
        paneles_x_usuario,
        paneles,
        titulares_usuario,
        telefonos_usuario,
        nombres_usuario,
        usuarios_vinculados,
        usuarios,
        lineas_logistica,
        logistica,
        lineas_bonos,
        bonos,
        lineas_publicidad_x_caja,
        lineas_publicidad,
        publicidad,
        movimientos,
        dinero_encontrado,
        gastos,
        notas_turno,
        propinas,
        cargas_ta,
        cuentas_x_turno,
        cuentas_x_caja,
        cuentas,
        turnos,
        dias_turno,
        tipos_turno,
        billeteras_x_caja,
        titulares_x_caja,
        billeteras,
        titulares,
        cajas,
        plataformas,
        tipos_cuenta,
        tipos_billetera,
        tipos_gasto,
        colores,
        cajeros,
        asignaciones_cajero,
        excepciones_cajero,
        app_config
    RESTART IDENTITY CASCADE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.format_caja_database() TO anon, authenticated;
-- <<< Fin: supabase_add_es_deposito.sql

-- >>> Fuente: supabase_cuentas_activas_por_caja.sql
BEGIN;

ALTER TABLE public.cuentas_x_caja
  ADD COLUMN IF NOT EXISTS activa BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.cuentas_x_caja AS account_boxes
SET activa = accounts.activa
FROM public.cuentas AS accounts
WHERE accounts.id = account_boxes.cuenta_id;

COMMIT;

-- <<< Fin: supabase_cuentas_activas_por_caja.sql

-- >>> Fuente: supabase_cuentas_compartidas_auditoria.sql
ALTER TABLE cuentas_x_turno
    ALTER COLUMN caja_id DROP NOT NULL;

ALTER TABLE cuentas_x_turno
    ADD COLUMN IF NOT EXISTS valor_actualizado_en TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS caja_id_actualizado_en TIMESTAMPTZ;

UPDATE cuentas_x_turno
SET valor_actualizado_en = NOW()
WHERE valor <> 0
  AND valor_actualizado_en IS NULL;

-- <<< Fin: supabase_cuentas_compartidas_auditoria.sql

-- >>> Fuente: supabase_cuentas_compartidas_caja_opcional.sql
ALTER TABLE cuentas_x_turno
    ALTER COLUMN caja_id DROP NOT NULL;

UPDATE cuentas_x_turno AS cxt
SET caja_id = NULL
WHERE cxt.turno_id IN (
    SELECT t.id
    FROM turnos AS t
    WHERE t.abierto IS TRUE
)
AND cxt.cuenta_id IN (
    SELECT c.id
    FROM cuentas AS c
    JOIN tipos_cuenta AS tc ON tc.id = c.tipo_cuenta_id
    WHERE tc.es_compartido IS TRUE
);

-- <<< Fin: supabase_cuentas_compartidas_caja_opcional.sql

-- >>> Fuente: supabase_chip_loads_setup.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.cargas_fichas (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fichas_id BIGINT NOT NULL REFERENCES public.fichas(id) ON DELETE CASCADE,
  valor NUMERIC(14, 2) NOT NULL,
  fecha_hora_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cargas_fichas_fichas
  ON public.cargas_fichas(fichas_id);

ALTER TABLE public.cargas_fichas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dev_read_cargas_fichas ON public.cargas_fichas;
CREATE POLICY dev_read_cargas_fichas
  ON public.cargas_fichas
  FOR SELECT TO anon
  USING (true);

DROP POLICY IF EXISTS dev_insert_cargas_fichas ON public.cargas_fichas;
CREATE POLICY dev_insert_cargas_fichas
  ON public.cargas_fichas
  FOR INSERT TO anon
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.fichas AS chips
      JOIN public.turnos AS shifts ON shifts.id = chips.turno_id
      WHERE chips.id = cargas_fichas.fichas_id
        AND shifts.abierto IS TRUE
    )
  );

CREATE OR REPLACE FUNCTION public.create_chip_load(p_chip_id BIGINT, p_value NUMERIC)
RETURNS public.cargas_fichas
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  target_chip public.fichas%ROWTYPE;
  new_load public.cargas_fichas%ROWTYPE;
BEGIN
  IF p_value IS NULL OR p_value <= 0 THEN
    RAISE EXCEPTION 'IngresÃ¡ un monto mayor a cero';
  END IF;

  SELECT *
  INTO target_chip
  FROM public.fichas
  WHERE id = p_chip_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontrÃ³ la plataforma de fichas seleccionada';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.turnos
    WHERE id = target_chip.turno_id
      AND abierto IS TRUE
  ) THEN
    RAISE EXCEPTION 'Solo se pueden cargar fichas en un turno abierto';
  END IF;

  UPDATE public.fichas
  SET fichas_inicial = fichas_inicial + p_value
  WHERE id = target_chip.id;

  INSERT INTO public.cargas_fichas (fichas_id, valor)
  VALUES (target_chip.id, p_value)
  RETURNING * INTO new_load;

  RETURN new_load;
END;
$$;

GRANT SELECT, INSERT ON public.cargas_fichas TO anon;
GRANT SELECT, UPDATE ON public.fichas TO anon;
GRANT SELECT ON public.turnos TO anon;
GRANT USAGE, SELECT ON SEQUENCE public.cargas_fichas_id_seq TO anon;
GRANT EXECUTE ON FUNCTION public.create_chip_load(BIGINT, NUMERIC) TO anon;

COMMIT;

-- <<< Fin: supabase_chip_loads_setup.sql

-- >>> Fuente: supabase_tareas_setup.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.tareas (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  caja_id BIGINT NOT NULL REFERENCES public.cajas(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL CHECK (length(btrim(titulo)) > 0),
  alias TEXT,
  titular TEXT,
  monto_a_transferir NUMERIC(14,2),
  activa BOOLEAN NOT NULL DEFAULT TRUE,
  fecha_hora_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.tareas
  ADD COLUMN IF NOT EXISTS alias TEXT,
  ADD COLUMN IF NOT EXISTS titular TEXT,
  ADD COLUMN IF NOT EXISTS monto_a_transferir NUMERIC(14,2);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tareas_titulo_activo_por_caja
  ON public.tareas(caja_id, lower(btrim(titulo))) WHERE activa;

CREATE TABLE IF NOT EXISTS public.tareas_x_turno (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  turno_id BIGINT NOT NULL REFERENCES public.turnos(id) ON DELETE CASCADE,
  tarea_id BIGINT REFERENCES public.tareas(id) ON DELETE CASCADE,
  origen_tarea_x_turno_id BIGINT REFERENCES public.tareas_x_turno(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL CHECK (length(btrim(titulo)) > 0),
  alias TEXT,
  titular TEXT,
  monto_a_transferir NUMERIC(14,2),
  completada BOOLEAN NOT NULL DEFAULT FALSE,
  ignorada BOOLEAN NOT NULL DEFAULT FALSE,
  eliminada BOOLEAN NOT NULL DEFAULT FALSE,
  monto NUMERIC(14,2),
  notas TEXT,
  UNIQUE (turno_id, tarea_id),
  UNIQUE (turno_id, origen_tarea_x_turno_id),
  CONSTRAINT chk_tareas_x_turno_tarea_origen CHECK (
    (tarea_id IS NOT NULL AND origen_tarea_x_turno_id IS NULL)
    OR (tarea_id IS NULL AND origen_tarea_x_turno_id IS NOT NULL)
  ),
  CHECK (NOT (completada AND ignorada))
);

ALTER TABLE public.tareas_x_turno
  ALTER COLUMN tarea_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS origen_tarea_x_turno_id BIGINT;

DO $$
DECLARE
  has_task_details_snapshot BOOLEAN;
BEGIN
  SELECT COUNT(*) = 3
  INTO has_task_details_snapshot
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'tareas_x_turno'
    AND column_name IN ('alias', 'titular', 'monto_a_transferir');

  IF NOT has_task_details_snapshot THEN
    ALTER TABLE public.tareas_x_turno
      ADD COLUMN IF NOT EXISTS alias TEXT,
      ADD COLUMN IF NOT EXISTS titular TEXT,
      ADD COLUMN IF NOT EXISTS monto_a_transferir NUMERIC(14,2);

    UPDATE public.tareas_x_turno AS task_lines
    SET alias = task_definitions.alias,
        titular = task_definitions.titular,
        monto_a_transferir = task_definitions.monto_a_transferir
    FROM public.tareas AS task_definitions
    WHERE task_definitions.id = task_lines.tarea_id;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tareas_x_turno_origen_tarea_x_turno_id_fkey'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT tareas_x_turno_origen_tarea_x_turno_id_fkey
      FOREIGN KEY (origen_tarea_x_turno_id)
      REFERENCES public.tareas_x_turno(id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tareas_x_turno_turno_id_origen_tarea_x_turno_id_key'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT tareas_x_turno_turno_id_origen_tarea_x_turno_id_key
      UNIQUE (turno_id, origen_tarea_x_turno_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_tareas_x_turno_tarea_origen'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT chk_tareas_x_turno_tarea_origen
      CHECK (
        (tarea_id IS NOT NULL AND origen_tarea_x_turno_id IS NULL)
        OR (tarea_id IS NULL AND origen_tarea_x_turno_id IS NOT NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tareas_x_turno_turno
  ON public.tareas_x_turno(turno_id, id);

ALTER TABLE public.tareas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tareas_x_turno ENABLE ROW LEVEL SECURITY;

COMMIT;

-- <<< Fin: supabase_tareas_setup.sql

-- >>> Fuente: supabase_dev_policies.sql
-- SOLO DESARROLLO
-- La app actual no tiene autenticaciÃ³n, por eso usa el rol anon.
-- Estas polÃ­ticas permiten probarla con la clave anon pÃºblica.
-- Antes de usar datos reales, reemplazalas por polÃ­ticas para authenticated.

BEGIN;

ALTER TABLE public.movimientos
  ADD COLUMN IF NOT EXISTS turno_destino_id BIGINT
  REFERENCES public.turnos(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_movimientos_turno_destino
  ON public.movimientos(turno_destino_id);

-- Tablas que la interfaz consulta.
ALTER TABLE cajas ENABLE ROW LEVEL SECURITY;
ALTER TABLE turnos ENABLE ROW LEVEL SECURITY;
ALTER TABLE dias_turno ENABLE ROW LEVEL SECURITY;
ALTER TABLE tipos_turno ENABLE ROW LEVEL SECURITY;
ALTER TABLE colores ENABLE ROW LEVEL SECURITY;
ALTER TABLE tipos_billetera ENABLE ROW LEVEL SECURITY;
ALTER TABLE tipos_cuenta ENABLE ROW LEVEL SECURITY;
ALTER TABLE cuentas_x_turno ENABLE ROW LEVEL SECURITY;
ALTER TABLE cuentas ENABLE ROW LEVEL SECURITY;
ALTER TABLE titulares ENABLE ROW LEVEL SECURITY;
ALTER TABLE billeteras ENABLE ROW LEVEL SECURITY;
ALTER TABLE titulares_x_caja ENABLE ROW LEVEL SECURITY;
ALTER TABLE billeteras_x_caja ENABLE ROW LEVEL SECURITY;
ALTER TABLE cuentas_x_caja ENABLE ROW LEVEL SECURITY;
ALTER TABLE lineas_publicidad ENABLE ROW LEVEL SECURITY;
ALTER TABLE lineas_publicidad_x_caja ENABLE ROW LEVEL SECURITY;
ALTER TABLE publicidad ENABLE ROW LEVEL SECURITY;
ALTER TABLE lineas_bonos ENABLE ROW LEVEL SECURITY;
ALTER TABLE bonos ENABLE ROW LEVEL SECURITY;
ALTER TABLE tareas ENABLE ROW LEVEL SECURITY;
ALTER TABLE tareas_x_turno ENABLE ROW LEVEL SECURITY;
ALTER TABLE propinas ENABLE ROW LEVEL SECURITY;
ALTER TABLE cargas_ta ENABLE ROW LEVEL SECURITY;
ALTER TABLE dinero_encontrado ENABLE ROW LEVEL SECURITY;
ALTER TABLE gastos ENABLE ROW LEVEL SECURITY;
ALTER TABLE movimientos ENABLE ROW LEVEL SECURITY;
ALTER TABLE notas_turno ENABLE ROW LEVEL SECURITY;
ALTER TABLE tipos_gasto ENABLE ROW LEVEL SECURITY;
ALTER TABLE lineas_logistica ENABLE ROW LEVEL SECURITY;
ALTER TABLE logistica ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE nombres_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE telefonos_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE titulares_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE paneles_x_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE paneles ENABLE ROW LEVEL SECURITY;
ALTER TABLE categorias_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE categorias_x_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE subplataformas_x_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE subobjetivos_x_turno ENABLE ROW LEVEL SECURITY;
ALTER TABLE subobjetivos ENABLE ROW LEVEL SECURITY;
ALTER TABLE objetivos ENABLE ROW LEVEL SECURITY;
ALTER TABLE fichas ENABLE ROW LEVEL SECURITY;
ALTER TABLE plataformas ENABLE ROW LEVEL SECURITY;
ALTER TABLE subplataformas ENABLE ROW LEVEL SECURITY;
ALTER TABLE cargas_fichas ENABLE ROW LEVEL SECURITY;
ALTER TABLE condiciones_bono ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE tipos_estado ENABLE ROW LEVEL SECURITY;
ALTER TABLE estados ENABLE ROW LEVEL SECURITY;
ALTER TABLE lineas_estado ENABLE ROW LEVEL SECURITY;

-- Lectura pÃºblica temporal para la app sin login.
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'cajas', 'turnos', 'dias_turno', 'tipos_turno', 'colores', 'tipos_billetera', 'tipos_cuenta',
    'cuentas_x_turno', 'cuentas', 'titulares', 'billeteras', 'titulares_x_caja', 'billeteras_x_caja', 'cuentas_x_caja',
    'lineas_publicidad', 'lineas_publicidad_x_caja', 'publicidad', 'lineas_bonos', 'bonos', 'tareas', 'tareas_x_turno',
    'propinas', 'cargas_ta', 'dinero_encontrado', 'gastos', 'movimientos', 'notas_turno', 'tipos_gasto', 'lineas_logistica', 'logistica',
    'usuarios', 'nombres_usuario', 'telefonos_usuario', 'titulares_usuario',
    'paneles_x_usuario', 'paneles', 'categorias_usuario', 'categorias_x_usuario', 'subplataformas_x_usuario', 'subobjetivos_x_turno', 'subobjetivos',
    'objetivos', 'fichas', 'plataformas', 'subplataformas', 'cargas_fichas', 'condiciones_bono', 'tipos_estado',
    'estados', 'lineas_estado', 'app_config'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS dev_read_%I ON public.%I', table_name, table_name);
    EXECUTE format('CREATE POLICY dev_read_%I ON public.%I FOR SELECT TO anon USING (true)', table_name, table_name);
  END LOOP;
END $$;

-- InserciÃ³n temporal para el asistente de primer acceso.
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'colores', 'tipos_billetera', 'tipos_cuenta', 'tipos_gasto', 'cajas', 'billeteras', 'titulares',
    'titulares_x_caja', 'billeteras_x_caja', 'tipos_turno', 'dias_turno', 'turnos',
    'cuentas', 'cuentas_x_caja', 'cuentas_x_turno', 'publicidad', 'lineas_publicidad', 'lineas_publicidad_x_caja', 'bonos', 'lineas_bonos', 'tareas', 'tareas_x_turno', 'logistica', 'propinas', 'cargas_ta', 'dinero_encontrado', 'gastos', 'notas_turno', 'condiciones_bono', 'tipos_estado', 'estados', 'lineas_estado', 'subplataformas',
    'usuarios', 'nombres_usuario', 'telefonos_usuario', 'titulares_usuario', 'paneles_x_usuario', 'subplataformas_x_usuario', 'paneles', 'categorias_usuario', 'categorias_x_usuario'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS dev_insert_%I ON public.%I', table_name, table_name);
    EXECUTE format('CREATE POLICY dev_insert_%I ON public.%I FOR INSERT TO anon WITH CHECK (true)', table_name, table_name);
  END LOOP;
END $$;

DROP POLICY IF EXISTS dev_insert_fichas ON public.fichas;
CREATE POLICY dev_insert_fichas ON public.fichas
  FOR INSERT TO anon
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.turnos AS shifts
      JOIN public.plataformas AS platforms
        ON platforms.caja_id = shifts.caja_id
      WHERE shifts.id = fichas.turno_id
        AND platforms.id = fichas.plataforma_id
    )
  );

-- Las lÃ­neas de logÃ­stica solo pueden agregarse a cuentas del turno abierto.
DROP POLICY IF EXISTS dev_insert_lineas_logistica ON public.lineas_logistica;
CREATE POLICY dev_insert_lineas_logistica ON public.lineas_logistica
  FOR INSERT TO anon
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.logistica AS logistics
      JOIN public.turnos AS shifts
        ON shifts.id = logistics.turno_id
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = shifts.id
      WHERE logistics.id = lineas_logistica.logistica_id
        AND account_links.id = lineas_logistica.cuenta_x_turno_id
        AND shifts.abierto IS TRUE
    )
  );

-- Escrituras mÃ­nimas usadas por los controles actuales.
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'cajas', 'turnos', 'dias_turno', 'tipos_turno', 'colores', 'tipos_billetera', 'tipos_cuenta',
    'cuentas_x_turno', 'cuentas', 'titulares', 'billeteras', 'titulares_x_caja', 'billeteras_x_caja',
    'cuentas_x_caja', 'lineas_publicidad', 'lineas_publicidad_x_caja', 'publicidad', 'lineas_bonos', 'bonos', 'tareas', 'tareas_x_turno',
    'propinas', 'cargas_ta', 'dinero_encontrado', 'gastos', 'notas_turno', 'tipos_gasto', 'lineas_logistica', 'logistica', 'usuarios',
    'nombres_usuario', 'telefonos_usuario', 'titulares_usuario', 'paneles_x_usuario', 'paneles', 'categorias_usuario', 'categorias_x_usuario', 'subplataformas_x_usuario',
    'subobjetivos_x_turno', 'subobjetivos', 'objetivos', 'fichas', 'plataformas', 'cargas_fichas',
    'condiciones_bono', 'app_config', 'tipos_estado', 'estados', 'lineas_estado', 'subplataformas'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS dev_update_%I ON public.%I', table_name, table_name);
    EXECUTE format('CREATE POLICY dev_update_%I ON public.%I FOR UPDATE TO anon USING (true) WITH CHECK (true)', table_name, table_name);

    EXECUTE format('DROP POLICY IF EXISTS dev_delete_%I ON public.%I', table_name, table_name);
    EXECUTE format('CREATE POLICY dev_delete_%I ON public.%I FOR DELETE TO anon USING (true)', table_name, table_name);
  END LOOP;
END $$;

DROP POLICY IF EXISTS dev_insert_movimientos ON public.movimientos;
CREATE POLICY dev_insert_movimientos ON public.movimientos
  FOR INSERT TO anon
  WITH CHECK (
    monto > 0
    AND caja_desde_id <> caja_hasta_id
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND (
          (
            movimientos.es_ahorro IS FALSE
            AND movimientos.turno_destino_id IS NOT NULL
            AND movimientos.caja_desde_id = origin_shift.caja_id
            AND EXISTS (
              SELECT 1
              FROM public.turnos AS destination_shift
              WHERE destination_shift.id = movimientos.turno_destino_id
                AND destination_shift.abierto IS TRUE
                AND destination_shift.id <> origin_shift.id
                AND destination_shift.caja_id = movimientos.caja_hasta_id
            )
          )
          OR (
            movimientos.es_ahorro IS TRUE
            AND movimientos.turno_destino_id IS NULL
            AND (
              movimientos.caja_desde_id = origin_shift.caja_id
              OR movimientos.caja_hasta_id = origin_shift.caja_id
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS dev_update_movimientos_ahorro ON public.movimientos;
CREATE POLICY dev_update_movimientos_ahorro ON public.movimientos
  FOR UPDATE TO anon
  USING (
    es_ahorro IS TRUE
    AND turno_destino_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND (
          movimientos.caja_desde_id = origin_shift.caja_id
          OR movimientos.caja_hasta_id = origin_shift.caja_id
        )
    )
  )
  WITH CHECK (
    es_ahorro IS TRUE
    AND turno_destino_id IS NULL
    AND monto > 0
    AND caja_desde_id <> caja_hasta_id
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND (
          movimientos.caja_desde_id = origin_shift.caja_id
          OR movimientos.caja_hasta_id = origin_shift.caja_id
        )
    )
  );

DROP POLICY IF EXISTS dev_delete_movimientos_ahorro ON public.movimientos;
CREATE POLICY dev_delete_movimientos_ahorro ON public.movimientos
  FOR DELETE TO anon
  USING (
    es_ahorro IS TRUE
    AND turno_destino_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND (
          movimientos.caja_desde_id = origin_shift.caja_id
          OR movimientos.caja_hasta_id = origin_shift.caja_id
        )
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.movimientos TO anon;
GRANT SELECT ON public.turnos, public.cuentas_x_turno TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tareas, public.tareas_x_turno TO anon;
GRANT USAGE, SELECT ON SEQUENCE public.tareas_id_seq, public.tareas_x_turno_id_seq TO anon;

-- Bucket pÃºblico para la imagen original y la miniatura de la aplicaciÃ³n.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'app-assets',
  'app-assets',
  TRUE,
  52428800,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'image/avif', 'image/bmp', 'image/tiff']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS dev_app_assets_read ON storage.objects;
CREATE POLICY dev_app_assets_read ON storage.objects
  FOR SELECT TO anon
  USING (
    bucket_id = 'app-assets'
    AND (
      name IN ('app-config/application-original', 'app-config/application-mini.webp')
      OR name LIKE 'estados/%'
    )
  );

DROP POLICY IF EXISTS dev_app_assets_insert ON storage.objects;
CREATE POLICY dev_app_assets_insert ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (
    bucket_id = 'app-assets'
    AND (
      name IN ('app-config/application-original', 'app-config/application-mini.webp')
      OR name LIKE 'estados/%'
    )
  );

DROP POLICY IF EXISTS dev_app_assets_update ON storage.objects;
CREATE POLICY dev_app_assets_update ON storage.objects
  FOR UPDATE TO anon
  USING (
    bucket_id = 'app-assets'
    AND (
      name IN ('app-config/application-original', 'app-config/application-mini.webp')
      OR name LIKE 'estados/%'
    )
  )
  WITH CHECK (
    bucket_id = 'app-assets'
    AND (
      name IN ('app-config/application-original', 'app-config/application-mini.webp')
      OR name LIKE 'estados/%'
    )
  );

DROP POLICY IF EXISTS dev_app_assets_delete ON storage.objects;
CREATE POLICY dev_app_assets_delete ON storage.objects
  FOR DELETE TO anon
  USING (
    bucket_id = 'app-assets'
    AND (
      name IN ('app-config/application-original', 'app-config/application-mini.webp')
      OR name LIKE 'estados/%'
    )
  );

COMMIT;

-- VerificaciÃ³n usando SQL Editor.
SELECT id, nombre FROM cajas ORDER BY id;
SELECT id, abierto, caja_id, dia_turno_id FROM turnos ORDER BY id;

-- <<< Fin: supabase_dev_policies.sql

-- >>> Fuente: supabase_tareas_gastos_setup.sql
BEGIN;

ALTER TABLE public.gastos
  ADD COLUMN IF NOT EXISTS tarea_x_turno_id BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_gastos_tarea_x_turno'
      AND conrelid = 'public.gastos'::regclass
  ) THEN
    ALTER TABLE public.gastos
      ADD CONSTRAINT fk_gastos_tarea_x_turno
      FOREIGN KEY (tarea_x_turno_id)
      REFERENCES public.tareas_x_turno(id)
      ON DELETE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_gastos_tarea_x_turno
  ON public.gastos(tarea_x_turno_id)
  WHERE tarea_x_turno_id IS NOT NULL;

INSERT INTO public.tipos_gasto (nombre, invertir_signo)
SELECT 'Tarea', FALSE
WHERE NOT EXISTS (
  SELECT 1
  FROM public.tipos_gasto
  WHERE lower(btrim(nombre)) = 'tarea'
);

UPDATE public.tipos_gasto
SET invertir_signo = FALSE
WHERE id = (
  SELECT id
  FROM public.tipos_gasto
  WHERE lower(btrim(nombre)) = 'tarea'
  ORDER BY id
  LIMIT 1
);

CREATE OR REPLACE FUNCTION public.sync_task_expense()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  task_expense_type_id BIGINT;
  task_amount NUMERIC(14,2);
BEGIN
  IF NOT NEW.completada OR NEW.ignorada OR NEW.eliminada THEN
    DELETE FROM public.gastos
    WHERE tarea_x_turno_id = NEW.id;
    RETURN NEW;
  END IF;

  task_amount := COALESCE(NEW.monto, NEW.monto_a_transferir);
  IF task_amount IS NULL THEN
    DELETE FROM public.gastos
    WHERE tarea_x_turno_id = NEW.id;
    RETURN NEW;
  END IF;

  IF task_amount < 0 THEN
    RAISE EXCEPTION 'El monto de una tarea no puede ser negativo';
  END IF;

  SELECT id
  INTO task_expense_type_id
  FROM public.tipos_gasto
  WHERE lower(btrim(nombre)) = 'tarea'
  ORDER BY id
  LIMIT 1;

  IF task_expense_type_id IS NULL THEN
    RAISE EXCEPTION 'No existe la categorÃ­a de gasto Tarea';
  END IF;

  INSERT INTO public.gastos (
    tipo_gasto_id,
    monto,
    notas,
    turno_id,
    tarea_x_turno_id
  )
  VALUES (
    task_expense_type_id,
    task_amount,
    NEW.titulo,
    NEW.turno_id,
    NEW.id
  )
  ON CONFLICT (tarea_x_turno_id)
    WHERE tarea_x_turno_id IS NOT NULL
  DO UPDATE SET
    tipo_gasto_id = EXCLUDED.tipo_gasto_id,
    monto = EXCLUDED.monto,
    notas = EXCLUDED.notas,
    turno_id = EXCLUDED.turno_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_task_expense ON public.tareas_x_turno;

CREATE TRIGGER trg_sync_task_expense
AFTER INSERT OR UPDATE OF
  completada,
  ignorada,
  eliminada,
  monto,
  monto_a_transferir,
  titulo,
  turno_id
ON public.tareas_x_turno
FOR EACH ROW
EXECUTE FUNCTION public.sync_task_expense();

COMMIT;

-- <<< Fin: supabase_tareas_gastos_setup.sql

-- >>> Fuente: supabase_tareas_ahorro_setup.sql
BEGIN;

ALTER TABLE public.tareas
  ADD COLUMN IF NOT EXISTS es_ahorro BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cuenta_ahorro_id BIGINT;

ALTER TABLE public.tareas_x_turno
  ADD COLUMN IF NOT EXISTS es_ahorro BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cuenta_ahorro_id BIGINT;

ALTER TABLE public.movimientos
  ADD COLUMN IF NOT EXISTS tarea_x_turno_id BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_tareas_cuenta_ahorro'
      AND conrelid = 'public.tareas'::regclass
  ) THEN
    ALTER TABLE public.tareas
      ADD CONSTRAINT fk_tareas_cuenta_ahorro
      FOREIGN KEY (cuenta_ahorro_id)
      REFERENCES public.cuentas(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_tareas_x_turno_cuenta_ahorro'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT fk_tareas_x_turno_cuenta_ahorro
      FOREIGN KEY (cuenta_ahorro_id)
      REFERENCES public.cuentas(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_tareas_ahorro_cuenta'
      AND conrelid = 'public.tareas'::regclass
  ) THEN
    ALTER TABLE public.tareas
      ADD CONSTRAINT chk_tareas_ahorro_cuenta
      CHECK (NOT es_ahorro OR cuenta_ahorro_id IS NOT NULL);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_tareas_x_turno_ahorro_cuenta'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT chk_tareas_x_turno_ahorro_cuenta
      CHECK (NOT es_ahorro OR cuenta_ahorro_id IS NOT NULL);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_movimientos_tarea_x_turno'
      AND conrelid = 'public.movimientos'::regclass
  ) THEN
    ALTER TABLE public.movimientos
      ADD CONSTRAINT fk_movimientos_tarea_x_turno
      FOREIGN KEY (tarea_x_turno_id)
      REFERENCES public.tareas_x_turno(id)
      ON DELETE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_movimientos_tarea_x_turno
  ON public.movimientos(tarea_x_turno_id)
  WHERE tarea_x_turno_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_sync_task_expense ON public.tareas_x_turno;

CREATE OR REPLACE FUNCTION public.sync_task_expense()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  task_expense_type_id BIGINT;
  task_amount NUMERIC(14,2);
  shift_box_id BIGINT;
  destination_box_id BIGINT;
  savings_account_shift_id BIGINT;
BEGIN
  IF NOT NEW.completada OR NEW.ignorada OR NEW.eliminada THEN
    DELETE FROM public.gastos
    WHERE tarea_x_turno_id = NEW.id;
    DELETE FROM public.movimientos
    WHERE tarea_x_turno_id = NEW.id;
    RETURN NEW;
  END IF;

  task_amount := COALESCE(NEW.monto, NEW.monto_a_transferir);
  IF task_amount IS NULL THEN
    DELETE FROM public.gastos
    WHERE tarea_x_turno_id = NEW.id;
    DELETE FROM public.movimientos
    WHERE tarea_x_turno_id = NEW.id;
    RETURN NEW;
  END IF;

  IF task_amount < 0 THEN
    RAISE EXCEPTION 'El monto de una tarea no puede ser negativo';
  END IF;

  IF NEW.es_ahorro THEN
    DELETE FROM public.gastos
    WHERE tarea_x_turno_id = NEW.id;

    IF task_amount <= 0 THEN
      DELETE FROM public.movimientos
      WHERE tarea_x_turno_id = NEW.id;
      RETURN NEW;
    END IF;

    SELECT caja_id
    INTO shift_box_id
    FROM public.turnos
    WHERE id = NEW.turno_id;

    IF shift_box_id IS NULL THEN
      RAISE EXCEPTION 'No se pudo identificar la caja del turno de la tarea';
    END IF;

    SELECT cuentas_x_turno.id
    INTO savings_account_shift_id
    FROM public.cuentas_x_turno
    JOIN public.cuentas ON cuentas.id = cuentas_x_turno.cuenta_id
    JOIN public.tipos_cuenta ON tipos_cuenta.id = cuentas.tipo_cuenta_id
    WHERE cuentas_x_turno.turno_id = NEW.turno_id
      AND cuentas.id = NEW.cuenta_ahorro_id
      AND tipos_cuenta.ahorro
      AND NOT tipos_cuenta.is_off
      AND (cuentas_x_turno.caja_id = shift_box_id OR cuentas_x_turno.caja_id IS NULL)
    ORDER BY
      CASE WHEN cuentas_x_turno.caja_id = shift_box_id THEN 0 ELSE 1 END,
      cuentas_x_turno.id
    LIMIT 1;

    IF savings_account_shift_id IS NULL THEN
      RAISE EXCEPTION 'La cuenta de ahorro seleccionada no estÃ¡ disponible en este turno';
    END IF;

    SELECT id
    INTO destination_box_id
    FROM public.cajas
    WHERE id <> shift_box_id
    ORDER BY id
    LIMIT 1;

    IF destination_box_id IS NULL THEN
      RAISE EXCEPTION 'Se necesita otra caja para registrar el movimiento de ahorro';
    END IF;

    INSERT INTO public.movimientos (
      turno_id,
      caja_desde_id,
      caja_hasta_id,
      turno_destino_id,
      monto,
      es_ahorro,
      cuenta_x_turno_id,
      notas,
      tarea_x_turno_id
    )
    VALUES (
      NEW.turno_id,
      shift_box_id,
      destination_box_id,
      NULL,
      task_amount,
      TRUE,
      savings_account_shift_id,
      NEW.titulo,
      NEW.id
    )
    ON CONFLICT (tarea_x_turno_id)
      WHERE tarea_x_turno_id IS NOT NULL
    DO UPDATE SET
      turno_id = EXCLUDED.turno_id,
      caja_desde_id = EXCLUDED.caja_desde_id,
      caja_hasta_id = EXCLUDED.caja_hasta_id,
      turno_destino_id = EXCLUDED.turno_destino_id,
      monto = EXCLUDED.monto,
      es_ahorro = EXCLUDED.es_ahorro,
      cuenta_x_turno_id = EXCLUDED.cuenta_x_turno_id,
      notas = EXCLUDED.notas;

    RETURN NEW;
  END IF;

  DELETE FROM public.movimientos
  WHERE tarea_x_turno_id = NEW.id;

  SELECT id
  INTO task_expense_type_id
  FROM public.tipos_gasto
  WHERE lower(btrim(nombre)) = 'tarea'
  ORDER BY id
  LIMIT 1;

  IF task_expense_type_id IS NULL THEN
    RAISE EXCEPTION 'No existe la categorÃ­a de gasto Tarea';
  END IF;

  INSERT INTO public.gastos (
    tipo_gasto_id,
    monto,
    notas,
    turno_id,
    tarea_x_turno_id
  )
  VALUES (
    task_expense_type_id,
    task_amount,
    NEW.titulo,
    NEW.turno_id,
    NEW.id
  )
  ON CONFLICT (tarea_x_turno_id)
    WHERE tarea_x_turno_id IS NOT NULL
  DO UPDATE SET
    tipo_gasto_id = EXCLUDED.tipo_gasto_id,
    monto = EXCLUDED.monto,
    notas = EXCLUDED.notas,
    turno_id = EXCLUDED.turno_id;

  RETURN NEW;
END;
$$;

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
  cuenta_ahorro_id
ON public.tareas_x_turno
FOR EACH ROW
EXECUTE FUNCTION public.sync_task_expense();

COMMIT;

-- <<< Fin: supabase_tareas_ahorro_setup.sql

-- >>> Fuente: supabase_movimientos_ahorro_saldo_setup.sql
BEGIN;

CREATE OR REPLACE FUNCTION public.sync_savings_movement_account_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  shift_box_id BIGINT;
  balance_delta NUMERIC(14,2);
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    IF OLD.es_ahorro THEN
      SELECT caja_id
      INTO shift_box_id
      FROM public.turnos
      WHERE id = OLD.turno_id;

      IF shift_box_id IS NOT NULL THEN
        IF OLD.caja_desde_id = shift_box_id THEN
          balance_delta := OLD.monto;
        ELSIF OLD.caja_hasta_id = shift_box_id THEN
          balance_delta := -OLD.monto;
        ELSE
          RAISE EXCEPTION 'El movimiento de ahorro no estÃ¡ conectado a la caja de su turno';
        END IF;

        UPDATE public.cuentas_x_turno
        SET valor = valor - balance_delta,
            valor_actualizado_en = NOW()
        WHERE id = OLD.cuenta_x_turno_id
          AND turno_id = OLD.turno_id;
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF NEW.es_ahorro THEN
    SELECT caja_id
    INTO shift_box_id
    FROM public.turnos
    WHERE id = NEW.turno_id;

    IF shift_box_id IS NULL THEN
      RAISE EXCEPTION 'No se pudo identificar la caja del turno del movimiento de ahorro';
    END IF;

    IF NEW.caja_desde_id = shift_box_id THEN
      balance_delta := NEW.monto;
    ELSIF NEW.caja_hasta_id = shift_box_id THEN
      balance_delta := -NEW.monto;
    ELSE
      RAISE EXCEPTION 'El movimiento de ahorro debe incluir la caja de su turno';
    END IF;

    UPDATE public.cuentas_x_turno
    SET valor = valor + balance_delta,
        valor_actualizado_en = NOW()
    WHERE id = NEW.cuenta_x_turno_id
      AND turno_id = NEW.turno_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se encontrÃ³ la billetera del movimiento en el turno';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_savings_movement_account_balance ON public.movimientos;

CREATE TRIGGER trg_sync_savings_movement_account_balance
AFTER INSERT OR DELETE OR UPDATE OF
  turno_id,
  caja_desde_id,
  caja_hasta_id,
  monto,
  es_ahorro,
  cuenta_x_turno_id
ON public.movimientos
FOR EACH ROW
EXECUTE FUNCTION public.sync_savings_movement_account_balance();

COMMIT;

-- <<< Fin: supabase_movimientos_ahorro_saldo_setup.sql

-- >>> Fuente: supabase_tareas_turno_anterior_setup.sql
BEGIN;

ALTER TABLE public.tareas_x_turno
  ALTER COLUMN tarea_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS origen_tarea_x_turno_id BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tareas_x_turno_origen_tarea_x_turno_id_fkey'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT tareas_x_turno_origen_tarea_x_turno_id_fkey
      FOREIGN KEY (origen_tarea_x_turno_id)
      REFERENCES public.tareas_x_turno(id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tareas_x_turno_turno_id_origen_tarea_x_turno_id_key'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT tareas_x_turno_turno_id_origen_tarea_x_turno_id_key
      UNIQUE (turno_id, origen_tarea_x_turno_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_tareas_x_turno_tarea_origen'
      AND conrelid = 'public.tareas_x_turno'::regclass
  ) THEN
    ALTER TABLE public.tareas_x_turno
      ADD CONSTRAINT chk_tareas_x_turno_tarea_origen
      CHECK (
        (tarea_id IS NOT NULL AND origen_tarea_x_turno_id IS NULL)
        OR (tarea_id IS NULL AND origen_tarea_x_turno_id IS NOT NULL)
      );
  END IF;
END $$;

COMMIT;

-- <<< Fin: supabase_tareas_turno_anterior_setup.sql

-- >>> Fuente: supabase_tareas_turnos_setup.sql
BEGIN;

ALTER TABLE public.tareas
  ADD COLUMN IF NOT EXISTS tipos_turno_ids BIGINT[];

ALTER TABLE public.tareas_x_turno
  ADD COLUMN IF NOT EXISTS fecha_turno_origen DATE,
  ADD COLUMN IF NOT EXISTS nombre_turno_origen TEXT;

COMMIT;

-- <<< Fin: supabase_tareas_turnos_setup.sql

-- >>> Fuente: supabase_salary_accounts.sql
-- Cuentas de sueldo separadas de las cuentas operativas y asociadas a cada turno.
CREATE TABLE IF NOT EXISTS public.titulares_sueldo (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    orden_num INTEGER,
    is_off BOOLEAN NOT NULL DEFAULT FALSE,
    CHECK (orden_num IS NULL OR orden_num > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_titulares_sueldo_nombre_activo
    ON public.titulares_sueldo (LOWER(TRIM(nombre)))
    WHERE is_off = FALSE;

CREATE TABLE IF NOT EXISTS public.cuentas_sueldo (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    titular_sueldo_id BIGINT NOT NULL UNIQUE
        REFERENCES public.titulares_sueldo(id) ON DELETE CASCADE,
    alias TEXT NOT NULL DEFAULT '',
    cuil TEXT NOT NULL DEFAULT '',
    patron TEXT NOT NULL DEFAULT '',
    notas TEXT NOT NULL DEFAULT '',
    activa BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.cuentas_sueldo_x_turno (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    turno_id BIGINT NOT NULL REFERENCES public.turnos(id) ON DELETE CASCADE,
    cuenta_sueldo_id BIGINT NOT NULL REFERENCES public.cuentas_sueldo(id) ON DELETE CASCADE,
    valor NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
    UNIQUE (turno_id, cuenta_sueldo_id)
);

ALTER TABLE public.titulares_sueldo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cuentas_sueldo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cuentas_sueldo_x_turno ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS salary_holders_select ON public.titulares_sueldo;
CREATE POLICY salary_holders_select ON public.titulares_sueldo
    FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS salary_holders_insert ON public.titulares_sueldo;
CREATE POLICY salary_holders_insert ON public.titulares_sueldo
    FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS salary_holders_update ON public.titulares_sueldo;
CREATE POLICY salary_holders_update ON public.titulares_sueldo
    FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS salary_holders_delete ON public.titulares_sueldo;
CREATE POLICY salary_holders_delete ON public.titulares_sueldo
    FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS salary_accounts_select ON public.cuentas_sueldo;
CREATE POLICY salary_accounts_select ON public.cuentas_sueldo
    FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS salary_accounts_insert ON public.cuentas_sueldo;
CREATE POLICY salary_accounts_insert ON public.cuentas_sueldo
    FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS salary_accounts_update ON public.cuentas_sueldo;
CREATE POLICY salary_accounts_update ON public.cuentas_sueldo
    FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS salary_accounts_delete ON public.cuentas_sueldo;
CREATE POLICY salary_accounts_delete ON public.cuentas_sueldo
    FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS salary_values_select ON public.cuentas_sueldo_x_turno;
CREATE POLICY salary_values_select ON public.cuentas_sueldo_x_turno
    FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS salary_values_insert_open_shift ON public.cuentas_sueldo_x_turno;
CREATE POLICY salary_values_insert_open_shift ON public.cuentas_sueldo_x_turno
    FOR INSERT TO anon, authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.turnos t
            WHERE t.id = turno_id AND t.abierto = TRUE
        )
        AND EXISTS (
            SELECT 1
            FROM public.cuentas_sueldo c
            JOIN public.titulares_sueldo h ON h.id = c.titular_sueldo_id
            WHERE c.id = cuenta_sueldo_id AND c.activa = TRUE AND h.is_off = FALSE
        )
    );
DROP POLICY IF EXISTS salary_values_update_open_shift ON public.cuentas_sueldo_x_turno;
CREATE POLICY salary_values_update_open_shift ON public.cuentas_sueldo_x_turno
    FOR UPDATE TO anon, authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.turnos t
            WHERE t.id = turno_id AND t.abierto = TRUE
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.turnos t
            WHERE t.id = turno_id AND t.abierto = TRUE
        )
    );
DROP POLICY IF EXISTS salary_values_delete_open_shift ON public.cuentas_sueldo_x_turno;
CREATE POLICY salary_values_delete_open_shift ON public.cuentas_sueldo_x_turno
    FOR DELETE TO anon, authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.turnos t
            WHERE t.id = turno_id AND t.abierto = TRUE
        )
    );

GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.titulares_sueldo,
    public.cuentas_sueldo,
    public.cuentas_sueldo_x_turno
TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE
    public.titulares_sueldo_id_seq,
    public.cuentas_sueldo_id_seq,
    public.cuentas_sueldo_x_turno_id_seq
TO anon, authenticated;

-- Keep the full database formatter aware of the new independent tables.
CREATE OR REPLACE FUNCTION public.format_caja_database()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    TRUNCATE TABLE
        historial_vigencias,
        subobjetivos_x_turno,
        subobjetivos,
        subplataformas_x_objetivo,
        objetivos_x_tipo_turno,
        objetivos_x_caja,
        objetivos,
        lineas_estado,
        estados,
        tipos_estado,
        condiciones_bono,
        cargas_fichas,
        fichas,
        subplataformas_x_usuario,
        categorias_x_usuario,
        categorias_usuario,
        paneles_x_usuario,
        paneles,
        titulares_usuario,
        telefonos_usuario,
        nombres_usuario,
        usuarios_vinculados,
        usuarios,
        lineas_logistica,
        logistica,
        lineas_bonos,
        bonos,
        lineas_publicidad_x_caja,
        lineas_publicidad,
        publicidad,
        movimientos,
        dinero_encontrado,
        gastos,
        notas_turno,
        propinas,
        cargas_ta,
        valores_sueldo_compartidos,
        cuentas_sueldo_x_turno,
        cuentas_sueldo,
        titulares_sueldo,
        cuentas_x_turno,
        cuentas_x_caja,
        cuentas,
        turnos,
        dias_turno,
        tipos_turno,
        billeteras_x_caja,
        titulares_x_caja,
        billeteras,
        titulares,
        cajas,
        plataformas,
        tipos_cuenta,
        tipos_billetera,
        tipos_gasto,
        colores,
        cajeros,
        asignaciones_cajero,
        excepciones_cajero,
        app_config
    RESTART IDENTITY CASCADE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.format_caja_database() TO anon, authenticated;

-- <<< Fin: supabase_salary_accounts.sql

-- >>> Fuente: supabase_salary_accounts_shared_values.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.valores_sueldo_compartidos (
    cuenta_sueldo_id BIGINT PRIMARY KEY
        REFERENCES public.cuentas_sueldo(id) ON DELETE CASCADE,
    valor NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.valores_sueldo_compartidos ENABLE ROW LEVEL SECURITY;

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

GRANT SELECT, INSERT, UPDATE, DELETE ON public.valores_sueldo_compartidos
TO anon, authenticated;

INSERT INTO public.valores_sueldo_compartidos (cuenta_sueldo_id, valor, actualizado_en)
SELECT
    links.cuenta_sueldo_id,
    COALESCE((
        SELECT latest.valor
        FROM public.cuentas_sueldo_x_turno AS latest
        WHERE latest.cuenta_sueldo_id = links.cuenta_sueldo_id
        ORDER BY latest.id DESC
        LIMIT 1
    ), 0),
    NOW()
FROM (
    SELECT DISTINCT cuenta_sueldo_id
    FROM public.cuentas_sueldo_x_turno
) AS links
ON CONFLICT (cuenta_sueldo_id) DO NOTHING;

INSERT INTO public.valores_sueldo_compartidos (cuenta_sueldo_id, valor)
SELECT id, 0
FROM public.cuentas_sueldo
ON CONFLICT (cuenta_sueldo_id) DO NOTHING;

UPDATE public.cuentas_sueldo_x_turno AS links
SET valor = shared.valor
FROM public.valores_sueldo_compartidos AS shared
WHERE links.cuenta_sueldo_id = shared.cuenta_sueldo_id;

COMMIT;
-- <<< Fin: supabase_salary_accounts_shared_values.sql

-- >>> Fuente: supabase_salary_payroll_setup.sql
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
    RAISE EXCEPTION 'La cuenta debe configurarse como franquero antes de guardar sus dÃ­as';
  END IF;

  IF NOT NEW.es_franco THEN
    SELECT dia_semana INTO configured_weekday
    FROM public.dias_turno
    WHERE id = NEW.dia_turno_id;

    IF configured_weekday IS NULL OR configured_weekday <> NEW.dia_semana THEN
      RAISE EXCEPTION 'El dÃ­a configurado no coincide con el dÃ­a de la semana';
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
    RAISE EXCEPTION 'Modo de asignaciÃ³n de sueldo invÃ¡lido';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.cuentas_sueldo WHERE id = p_cuenta_sueldo_id) THEN
    RAISE EXCEPTION 'La cuenta de sueldo ya no existe';
  END IF;

  IF p_modo_asignacion = 'fijo' THEN
    IF p_caja_id IS NULL OR p_tipo_turno_id IS NULL THEN
      RAISE EXCEPTION 'SeleccionÃ¡ una caja y un tipo de turno';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.tipos_turno
      WHERE id = p_tipo_turno_id AND caja_id = p_caja_id
    ) THEN
      RAISE EXCEPTION 'El tipo de turno seleccionado no pertenece a la caja';
    END IF;
  ELSIF p_caja_id IS NOT NULL OR p_tipo_turno_id IS NOT NULL THEN
    RAISE EXCEPTION 'La asignaciÃ³n franquero no lleva caja ni tipo de turno fijos';
  END IF;

  IF p_modo_asignacion = 'franquero' THEN
    IF jsonb_typeof(p_dias_franquero) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'La configuraciÃ³n de franquero debe incluir los siete dÃ­as';
    END IF;

    SELECT COUNT(*), COUNT(DISTINCT day_entry.dia_semana)
    INTO schedule_count, schedule_weekdays
    FROM jsonb_to_recordset(p_dias_franquero) AS day_entry(dia_semana SMALLINT, dia_turno_id BIGINT);

    IF schedule_count <> 7 OR schedule_weekdays <> 7 THEN
      RAISE EXCEPTION 'ConfigurÃ¡ exactamente una opciÃ³n para cada dÃ­a de la semana';
    END IF;
  ELSIF jsonb_array_length(COALESCE(p_dias_franquero, '[]'::JSONB)) <> 0 THEN
    RAISE EXCEPTION 'Solo una cuenta franquero puede tener dÃ­as semanales';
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
-- <<< Fin: supabase_salary_payroll_setup.sql

-- >>> Fuente: supabase_shared_account_snapshots_setup.sql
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
    RAISE EXCEPTION 'El saldo compartido debe ser un valor vÃ¡lido, igual o mayor a cero';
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
    RAISE EXCEPTION 'La cuenta no es compartida ni de depÃ³sito';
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
    RAISE EXCEPTION 'La cuenta no es compartida ni de depÃ³sito';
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
    RAISE EXCEPTION 'El turno seleccionado ya no estÃ¡ abierto';
  END IF;
  IF p_started_at IS NULL OR p_expected_amount IS NULL OR p_expected_amount < 0 THEN
    RAISE EXCEPTION 'Faltan datos vÃ¡lidos para cerrar el turno';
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
    RAISE EXCEPTION 'Los saldos cambiaron mientras se preparaba el cierre. SincronizÃ¡ la caja e intentÃ¡ nuevamente';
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
    RAISE EXCEPTION 'Faltan datos vÃ¡lidos para cerrar el turno';
  END IF;

  PERFORM 1
  FROM public.turnos
  WHERE id = p_turno_id
    AND abierto IS TRUE
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El turno seleccionado ya no estÃ¡ abierto';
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
    RAISE EXCEPTION 'No se encontrÃ³ el cierre pendiente para revertir';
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
    RAISE EXCEPTION 'El turno nuevo ya no estÃ¡ disponible para revertir';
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
    RAISE EXCEPTION 'No se encontrÃ³ el cierre pendiente para finalizar';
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

-- <<< Fin: supabase_shared_account_snapshots_setup.sql

-- >>> Fuente: supabase_estados_setup.sql
-- ConfiguraciÃ³n de desarrollo para Estados y sus catÃ¡logos.
-- La app usa el rol anon porque todavÃ­a no tiene autenticaciÃ³n.
-- Se puede volver a ejecutar: las polÃ­ticas y la constraint se reemplazan
-- por nombre, y los cambios de esquema mantienen el mismo resultado.

BEGIN;

-- Normaliza la cantidad de porcentajes y mantiene su restricciÃ³n.
ALTER TABLE public.tipos_estado
  DROP CONSTRAINT IF EXISTS tipos_estado_cantidad_porcentaje_check,
  DROP CONSTRAINT IF EXISTS chk_tipos_estado_cantidad_porcentaje;

ALTER TABLE public.tipos_estado
  ALTER COLUMN cantidad_porcentaje TYPE INTEGER
    USING GREATEST(0, ROUND(COALESCE(cantidad_porcentaje, 1)))::INTEGER,
  ALTER COLUMN cantidad_porcentaje SET DEFAULT 1,
  ALTER COLUMN cantidad_porcentaje SET NOT NULL;

ALTER TABLE public.tipos_estado
  ADD CONSTRAINT chk_tipos_estado_cantidad_porcentaje
  CHECK (cantidad_porcentaje >= 0);

-- Las condiciones sin plataforma permiten lÃ­neas sin subplataforma asociada.
ALTER TABLE public.lineas_estado
  ALTER COLUMN subplataforma_id DROP NOT NULL;

ALTER TABLE public.estados ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lineas_estado ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tipos_estado ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.condiciones_bono ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subplataformas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plataformas ENABLE ROW LEVEL SECURITY;

-- Limpia los nombres histÃ³ricos de las polÃ­ticas especÃ­ficas de Bonos.
DROP POLICY IF EXISTS dev_read_condiciones_bono ON public.condiciones_bono;
DROP POLICY IF EXISTS dev_insert_condiciones_bono ON public.condiciones_bono;
DROP POLICY IF EXISTS dev_update_condiciones_bono ON public.condiciones_bono;
DROP POLICY IF EXISTS dev_delete_condiciones_bono ON public.condiciones_bono;
DROP POLICY IF EXISTS dev_read_tipos_estado ON public.tipos_estado;
DROP POLICY IF EXISTS dev_insert_tipos_estado ON public.tipos_estado;
DROP POLICY IF EXISTS dev_update_tipos_estado ON public.tipos_estado;
DROP POLICY IF EXISTS dev_delete_tipos_estado ON public.tipos_estado;

DROP POLICY IF EXISTS states_catalog_type_read ON public.tipos_estado;
DROP POLICY IF EXISTS states_catalog_condition_read ON public.condiciones_bono;
DROP POLICY IF EXISTS states_catalog_platform_read ON public.plataformas;

DROP POLICY IF EXISTS states_catalog_read ON public.estados;
CREATE POLICY states_catalog_read ON public.estados
  FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS states_catalog_insert ON public.estados;
CREATE POLICY states_catalog_insert ON public.estados
  FOR INSERT TO anon WITH CHECK (true);
DROP POLICY IF EXISTS states_catalog_update ON public.estados;
CREATE POLICY states_catalog_update ON public.estados
  FOR UPDATE TO anon USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS states_catalog_delete ON public.estados;
CREATE POLICY states_catalog_delete ON public.estados
  FOR DELETE TO anon USING (true);

DROP POLICY IF EXISTS state_lines_catalog_read ON public.lineas_estado;
CREATE POLICY state_lines_catalog_read ON public.lineas_estado
  FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS state_lines_catalog_insert ON public.lineas_estado;
CREATE POLICY state_lines_catalog_insert ON public.lineas_estado
  FOR INSERT TO anon WITH CHECK (true);
DROP POLICY IF EXISTS state_lines_catalog_update ON public.lineas_estado;
CREATE POLICY state_lines_catalog_update ON public.lineas_estado
  FOR UPDATE TO anon USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS state_lines_catalog_delete ON public.lineas_estado;
CREATE POLICY state_lines_catalog_delete ON public.lineas_estado
  FOR DELETE TO anon USING (true);

CREATE POLICY states_catalog_type_read ON public.tipos_estado
  FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS states_catalog_type_insert ON public.tipos_estado;
CREATE POLICY states_catalog_type_insert ON public.tipos_estado
  FOR INSERT TO anon WITH CHECK (true);
DROP POLICY IF EXISTS states_catalog_type_update ON public.tipos_estado;
CREATE POLICY states_catalog_type_update ON public.tipos_estado
  FOR UPDATE TO anon USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS states_catalog_type_delete ON public.tipos_estado;
CREATE POLICY states_catalog_type_delete ON public.tipos_estado
  FOR DELETE TO anon USING (true);

CREATE POLICY states_catalog_condition_read ON public.condiciones_bono
  FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS states_catalog_condition_insert ON public.condiciones_bono;
CREATE POLICY states_catalog_condition_insert ON public.condiciones_bono
  FOR INSERT TO anon WITH CHECK (true);
DROP POLICY IF EXISTS states_catalog_condition_update ON public.condiciones_bono;
CREATE POLICY states_catalog_condition_update ON public.condiciones_bono
  FOR UPDATE TO anon USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS states_catalog_condition_delete ON public.condiciones_bono;
CREATE POLICY states_catalog_condition_delete ON public.condiciones_bono
  FOR DELETE TO anon USING (true);

DROP POLICY IF EXISTS state_subplatforms_catalog_read ON public.subplataformas;
CREATE POLICY state_subplatforms_catalog_read ON public.subplataformas
  FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS state_subplatforms_catalog_insert ON public.subplataformas;
CREATE POLICY state_subplatforms_catalog_insert ON public.subplataformas
  FOR INSERT TO anon WITH CHECK (true);
DROP POLICY IF EXISTS state_subplatforms_catalog_update ON public.subplataformas;
CREATE POLICY state_subplatforms_catalog_update ON public.subplataformas
  FOR UPDATE TO anon USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS state_subplatforms_catalog_delete ON public.subplataformas;
CREATE POLICY state_subplatforms_catalog_delete ON public.subplataformas
  FOR DELETE TO anon USING (true);
CREATE POLICY states_catalog_platform_read ON public.plataformas
  FOR SELECT TO anon USING (true);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'app-assets',
  'app-assets',
  TRUE,
  52428800,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']
)
ON CONFLICT (id) DO UPDATE SET public = TRUE;

DROP POLICY IF EXISTS states_catalog_assets_read ON storage.objects;
CREATE POLICY states_catalog_assets_read ON storage.objects
  FOR SELECT TO anon
  USING (bucket_id = 'app-assets' AND name LIKE 'estados/%');
DROP POLICY IF EXISTS states_catalog_assets_insert ON storage.objects;
CREATE POLICY states_catalog_assets_insert ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (bucket_id = 'app-assets' AND name LIKE 'estados/%');
DROP POLICY IF EXISTS states_catalog_assets_update ON storage.objects;
CREATE POLICY states_catalog_assets_update ON storage.objects
  FOR UPDATE TO anon
  USING (bucket_id = 'app-assets' AND name LIKE 'estados/%')
  WITH CHECK (bucket_id = 'app-assets' AND name LIKE 'estados/%');
DROP POLICY IF EXISTS states_catalog_assets_delete ON storage.objects;
CREATE POLICY states_catalog_assets_delete ON storage.objects
  FOR DELETE TO anon
  USING (bucket_id = 'app-assets' AND name LIKE 'estados/%');

COMMIT;

-- <<< Fin: supabase_estados_setup.sql

-- >>> Fuente: supabase_logistica_setup.sql
-- Agrega persistencia para ocultar y restaurar billeteras de logÃ­stica.
-- Se puede ejecutar mÃ¡s de una vez sin afectar registros existentes.

ALTER TABLE public.lineas_logistica
  ADD COLUMN IF NOT EXISTS is_off BOOLEAN NOT NULL DEFAULT FALSE;

-- La app usa anon sin autenticaciÃ³n; limita las altas a cuentas del turno abierto.
ALTER TABLE public.lineas_logistica ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dev_insert_lineas_logistica ON public.lineas_logistica;
CREATE POLICY dev_insert_lineas_logistica ON public.lineas_logistica
  FOR INSERT TO anon
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.logistica AS logistics
      JOIN public.turnos AS shifts
        ON shifts.id = logistics.turno_id
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = shifts.id
      WHERE logistics.id = lineas_logistica.logistica_id
        AND account_links.id = lineas_logistica.cuenta_x_turno_id
        AND shifts.abierto IS TRUE
    )
  );

-- <<< Fin: supabase_logistica_setup.sql

-- >>> Fuente: supabase_movimientos_policy.sql
BEGIN;

ALTER TABLE public.movimientos
  ADD COLUMN IF NOT EXISTS turno_destino_id BIGINT
  REFERENCES public.turnos(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_movimientos_turno_destino
  ON public.movimientos(turno_destino_id);

ALTER TABLE public.movimientos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dev_read_movimientos ON public.movimientos;
CREATE POLICY dev_read_movimientos
  ON public.movimientos
  FOR SELECT TO anon
  USING (true);

DROP POLICY IF EXISTS dev_insert_movimientos ON public.movimientos;
CREATE POLICY dev_insert_movimientos
  ON public.movimientos
  FOR INSERT TO anon
  WITH CHECK (
    monto > 0
    AND caja_desde_id <> caja_hasta_id
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND (
          (
            movimientos.es_ahorro IS FALSE
            AND movimientos.turno_destino_id IS NOT NULL
            AND movimientos.caja_desde_id = origin_shift.caja_id
            AND EXISTS (
              SELECT 1
              FROM public.turnos AS destination_shift
              WHERE destination_shift.id = movimientos.turno_destino_id
                AND destination_shift.abierto IS TRUE
                AND destination_shift.id <> origin_shift.id
                AND destination_shift.caja_id = movimientos.caja_hasta_id
            )
          )
          OR (
            movimientos.es_ahorro IS TRUE
            AND movimientos.turno_destino_id IS NULL
            AND (
              movimientos.caja_desde_id = origin_shift.caja_id
              OR movimientos.caja_hasta_id = origin_shift.caja_id
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS dev_update_movimientos_ahorro ON public.movimientos;
CREATE POLICY dev_update_movimientos_ahorro
  ON public.movimientos
  FOR UPDATE TO anon
  USING (
    es_ahorro IS TRUE
    AND turno_destino_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND (
          movimientos.caja_desde_id = origin_shift.caja_id
          OR movimientos.caja_hasta_id = origin_shift.caja_id
        )
    )
  )
  WITH CHECK (
    es_ahorro IS TRUE
    AND turno_destino_id IS NULL
    AND monto > 0
    AND caja_desde_id <> caja_hasta_id
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND (
          movimientos.caja_desde_id = origin_shift.caja_id
          OR movimientos.caja_hasta_id = origin_shift.caja_id
        )
    )
  );

DROP POLICY IF EXISTS dev_delete_movimientos_ahorro ON public.movimientos;
CREATE POLICY dev_delete_movimientos_ahorro
  ON public.movimientos
  FOR DELETE TO anon
  USING (
    es_ahorro IS TRUE
    AND turno_destino_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND (
          movimientos.caja_desde_id = origin_shift.caja_id
          OR movimientos.caja_hasta_id = origin_shift.caja_id
        )
    )
  );

DROP POLICY IF EXISTS dev_update_movimientos_transfer ON public.movimientos;
CREATE POLICY dev_update_movimientos_transfer
  ON public.movimientos
  FOR UPDATE TO anon
  USING (
    es_ahorro IS FALSE
    AND tarea_x_turno_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND movimientos.caja_desde_id = origin_shift.caja_id
    )
    AND (
      movimientos.turno_destino_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.turnos AS destination_shift
        WHERE destination_shift.id = movimientos.turno_destino_id
          AND destination_shift.caja_id = movimientos.caja_hasta_id
      )
    )
  )
  WITH CHECK (
    es_ahorro IS FALSE
    AND tarea_x_turno_id IS NULL
    AND turno_destino_id IS NOT NULL
    AND monto > 0
    AND caja_desde_id <> caja_hasta_id
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      JOIN public.turnos AS destination_shift
        ON destination_shift.id = movimientos.turno_destino_id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND movimientos.caja_desde_id = origin_shift.caja_id
        AND destination_shift.caja_id = movimientos.caja_hasta_id
    )
  );

DROP POLICY IF EXISTS dev_delete_movimientos_transfer ON public.movimientos;
CREATE POLICY dev_delete_movimientos_transfer
  ON public.movimientos
  FOR DELETE TO anon
  USING (
    es_ahorro IS FALSE
    AND tarea_x_turno_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.turnos AS origin_shift
      JOIN public.cuentas_x_turno AS account_links
        ON account_links.turno_id = origin_shift.id
      WHERE origin_shift.id = movimientos.turno_id
        AND origin_shift.abierto IS TRUE
        AND account_links.id = movimientos.cuenta_x_turno_id
        AND movimientos.caja_desde_id = origin_shift.caja_id
    )
    AND (
      movimientos.turno_destino_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.turnos AS destination_shift
        WHERE destination_shift.id = movimientos.turno_destino_id
          AND destination_shift.caja_id = movimientos.caja_hasta_id
      )
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.movimientos TO anon;
GRANT SELECT ON public.turnos, public.cuentas_x_turno TO anon;

COMMIT;

-- <<< Fin: supabase_movimientos_policy.sql

-- >>> Fuente: supabase_reset_shift_history.sql
-- Ejecutar desde Supabase SQL Editor antes de usar "Reiniciar turnos".
-- Borra el historial operativo de una sola caja y crea un turno limpio
-- segÃºn el dÃ­a configurado, sin heredar datos de turnos anteriores.
-- p_current_shift_id puede ser NULL cuando no hay un turno abierto.

CREATE OR REPLACE FUNCTION public.reset_shift_history(
    p_box_id BIGINT,
    p_current_shift_id BIGINT,
    p_day_id BIGINT,
    p_started_at TIMESTAMPTZ
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    new_shift_id BIGINT;
    new_advertising_id BIGINT;
BEGIN
    IF p_box_id IS NULL OR p_day_id IS NULL OR p_started_at IS NULL THEN
        RAISE EXCEPTION 'Faltan datos para reiniciar los turnos';
    END IF;

    PERFORM 1
    FROM public.cajas
    WHERE id = p_box_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La caja seleccionada no existe';
    END IF;

    IF p_current_shift_id IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM public.turnos
        WHERE id = p_current_shift_id
          AND caja_id = p_box_id
          AND abierto = TRUE
    ) THEN
        RAISE EXCEPTION 'El turno abierto ya no corresponde a esta caja';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.dias_turno AS day
        JOIN public.tipos_turno AS shift_type ON shift_type.id = day.tipo_turno_id
        WHERE day.id = p_day_id
          AND shift_type.caja_id = p_box_id
    ) THEN
        RAISE EXCEPTION 'El turno configurado no pertenece a esta caja';
    END IF;

    -- Estas tablas tienen referencias restrictivas a cuentas_x_turno.
    DELETE FROM public.dinero_encontrado AS found
    WHERE found.cuenta_x_turno_id IN (
        SELECT account_shift.id
        FROM public.cuentas_x_turno AS account_shift
        JOIN public.turnos AS shift ON shift.id = account_shift.turno_id
        WHERE shift.caja_id = p_box_id
    );

    DELETE FROM public.lineas_logistica AS logistics_line
    WHERE logistics_line.cuenta_x_turno_id IN (
        SELECT account_shift.id
        FROM public.cuentas_x_turno AS account_shift
        JOIN public.turnos AS shift ON shift.id = account_shift.turno_id
        WHERE shift.caja_id = p_box_id
    );

    -- Un movimiento ligado a la caja reiniciada no puede conservar referencias
    -- a turnos/cuentas que se van a borrar, aunque su otro extremo sea otra caja.
    DELETE FROM public.movimientos AS movement
    WHERE movement.turno_id IN (
        SELECT id FROM public.turnos WHERE caja_id = p_box_id
    )
       OR movement.turno_destino_id IN (
        SELECT id FROM public.turnos WHERE caja_id = p_box_id
    )
       OR movement.cuenta_x_turno_id IN (
        SELECT account_shift.id
        FROM public.cuentas_x_turno AS account_shift
        JOIN public.turnos AS shift ON shift.id = account_shift.turno_id
        WHERE shift.caja_id = p_box_id
    );

    -- Los registros dependientes restantes se eliminan por ON DELETE CASCADE.
    DELETE FROM public.turnos
    WHERE caja_id = p_box_id;

    INSERT INTO public.turnos (
        dia_turno_id,
        abierto,
        fecha_hora_inicio,
        caja_inicial,
        redondeo
    )
    VALUES (p_day_id, TRUE, p_started_at, 0, 0)
    RETURNING id INTO new_shift_id;

    -- Igual que al abrir un turno normal: solo las cuentas activas, habilitadas
    -- en la caja y asociadas a billeteras activas de esa misma caja.
    INSERT INTO public.cuentas_x_turno (
        turno_id,
        cuenta_id,
        caja_id,
        valor,
        cobros,
        retiros
    )
    SELECT
        new_shift_id,
        account.id,
        p_box_id,
        0,
        FALSE,
        FALSE
    FROM public.cuentas_x_caja AS account_box
    JOIN public.cuentas AS account ON account.id = account_box.cuenta_id
    JOIN public.billeteras AS wallet ON wallet.id = account.billetera_id
    JOIN public.billeteras_x_caja AS wallet_box
      ON wallet_box.billetera_id = wallet.id
     AND wallet_box.caja_id = p_box_id
    WHERE account_box.caja_id = p_box_id
      AND account.activa = TRUE
      AND wallet.is_off = FALSE;

    INSERT INTO public.publicidad (turno_id)
    VALUES (new_shift_id)
    RETURNING id INTO new_advertising_id;

    INSERT INTO public.lineas_publicidad (publicidad_id)
    SELECT new_advertising_id
    FROM generate_series(1, 2);

    INSERT INTO public.fichas (
        fichas_inicial,
        fichas_final,
        turno_id,
        plataforma_id
    )
    SELECT 0, 0, new_shift_id, platform.id
    FROM public.plataformas AS platform
    WHERE platform.caja_id = p_box_id;

    RETURN new_shift_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_shift_history(BIGINT, BIGINT, BIGINT, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_shift_history(BIGINT, BIGINT, BIGINT, TIMESTAMPTZ) TO anon, authenticated;

-- <<< Fin: supabase_reset_shift_history.sql

-- >>> Fuente: supabase_colores_palette.sql
WITH palette(nombre, hex) AS (
  VALUES
    ('Rojo', '#E53935'),
    ('Rosa intenso', '#D81B60'),
    ('PÃºrpura', '#8E24AA'),
    ('Violeta', '#5E35B1'),
    ('Azul Ã­ndigo', '#3949AB'),
    ('Azul', '#1E88E5'),
    ('Celeste', '#039BE5'),
    ('Cian', '#00ACC1'),
    ('Verde petrÃ³leo', '#00897B'),
    ('Verde', '#43A047'),
    ('Verde lima', '#7CB342'),
    ('Lima', '#C0CA33'),
    ('Amarillo', '#FDD835'),
    ('Ãmbar', '#FFB300'),
    ('Naranja', '#FB8C00'),
    ('Naranja rojizo', '#F4511E'),
    ('MarrÃ³n', '#6D4C41'),
    ('Gris', '#757575'),
    ('Azul grisÃ¡ceo', '#546E7A'),
    ('Rosa', '#EC407A'),
    ('Lila', '#AB47BC'),
    ('Lavanda', '#7E57C2'),
    ('Azul lavanda', '#5C6BC0'),
    ('Azul claro', '#42A5F5'),
    ('Turquesa', '#26C6DA'),
    ('Verde azulado', '#26A69A'),
    ('Verde claro', '#66BB6A'),
    ('Verde manzana', '#9CCC65'),
    ('Verde lima claro', '#D4E157'),
    ('Amarillo claro', '#FFEE58'),
    ('Dorado', '#FFCA28'),
    ('Naranja claro', '#FFA726'),
    ('Coral', '#FF7043'),
    ('MarrÃ³n claro', '#8D6E63'),
    ('Gris azulado', '#78909C'),
    ('Rojo claro', '#EF5350'),
    ('Rosa claro', '#F06292'),
    ('Malva', '#BA68C8'),
    ('Violeta claro', '#9575CD'),
    ('Azul violÃ¡ceo', '#7986CB')
),
inserted AS (
  INSERT INTO public.colores (nombre, hex)
  SELECT palette.nombre, palette.hex
  FROM palette
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.colores existing
    WHERE upper(btrim(existing.hex)) = palette.hex
  )
  RETURNING id, nombre, hex
)
SELECT id, nombre, hex
FROM inserted
ORDER BY id;

-- <<< Fin: supabase_colores_palette.sql
