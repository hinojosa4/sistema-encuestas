-- C4 / 2.1. Additive architecture only. Apply after the existing survey and
-- administrator setup scripts. This file does not backfill or delete answers.
BEGIN;
SET LOCAL lock_timeout = '10s';

DO $$
BEGIN
    IF to_regclass('public.encuesta_titulados') IS NULL
       OR to_regclass('public.encuesta_empleadores') IS NULL
       OR to_regprocedure('public.es_administrador()') IS NULL THEN
        RAISE EXCEPTION 'Apply the existing survey schemas and administrator setup before this migration.';
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.estudios_encuesta (
    id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    nombre TEXT NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 160),
    descripcion TEXT,
    gestion INTEGER CHECK (gestion IS NULL OR gestion BETWEEN 1900 AND 2200),
    creado_por UUID NOT NULL REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.instrumentos_encuesta (
    id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    poblacion TEXT NOT NULL CHECK (poblacion IN ('encuesta_titulados','encuesta_empleadores')),
    nombre TEXT NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 160),
    creado_por UUID NOT NULL REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.instrumentos_encuesta_versiones (
    id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    instrumento_id UUID NOT NULL REFERENCES public.instrumentos_encuesta(id) ON DELETE RESTRICT,
    numero_version INTEGER NOT NULL CHECK (numero_version > 0),
    estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicada','retirada')),
    definicion JSONB NOT NULL CHECK (jsonb_typeof(definicion) = 'object'),
    consentimiento_version TEXT NOT NULL CHECK (length(btrim(consentimiento_version)) BETWEEN 1 AND 80),
    creado_por UUID NOT NULL REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    publicada_at TIMESTAMPTZ,
    UNIQUE (instrumento_id, numero_version),
    CHECK ((estado = 'publicada') = (publicada_at IS NOT NULL))
);

CREATE OR REPLACE FUNCTION public.bloquear_version_instrumento_publicada()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF OLD.estado = 'publicada' THEN
        RAISE EXCEPTION 'Una versión publicada es inmutable; crea una versión nueva.' USING ERRCODE = '55000';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS instrumento_version_publicada_inmutable ON public.instrumentos_encuesta_versiones;
CREATE TRIGGER instrumento_version_publicada_inmutable
    BEFORE UPDATE OR DELETE ON public.instrumentos_encuesta_versiones
    FOR EACH ROW EXECUTE FUNCTION public.bloquear_version_instrumento_publicada();

CREATE TABLE IF NOT EXISTS public.levantamientos_encuesta (
    id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    estudio_id UUID NOT NULL REFERENCES public.estudios_encuesta(id) ON DELETE RESTRICT,
    instrumento_version_id UUID NOT NULL REFERENCES public.instrumentos_encuesta_versiones(id) ON DELETE RESTRICT,
    nombre TEXT NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 160),
    descripcion TEXT,
    gestion INTEGER CHECK (gestion IS NULL OR gestion BETWEEN 1900 AND 2200),
    poblacion TEXT NOT NULL CHECK (poblacion IN ('encuesta_titulados','encuesta_empleadores')),
    origen TEXT NOT NULL CHECK (origen IN ('excel_importado','formulario_web')),
    estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','activo','cerrado','archivado')),
    codigo_publico TEXT UNIQUE,
    fecha_apertura TIMESTAMPTZ,
    fecha_cierre TIMESTAMPTZ,
    creado_por UUID NOT NULL REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (fecha_apertura IS NULL OR fecha_cierre IS NULL OR fecha_cierre > fecha_apertura),
    CHECK ((origen = 'formulario_web') OR codigo_publico IS NULL)
);
CREATE INDEX IF NOT EXISTS levantamientos_estudio_estado_idx ON public.levantamientos_encuesta(estudio_id, estado, poblacion);

ALTER TABLE public.encuesta_titulados
    ADD COLUMN IF NOT EXISTS levantamiento_id UUID REFERENCES public.levantamientos_encuesta(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS source_kind TEXT CHECK (source_kind IS NULL OR source_kind IN ('excel_importado','formulario_web')),
    ADD COLUMN IF NOT EXISTS instrumento_version_id UUID REFERENCES public.instrumentos_encuesta_versiones(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS envio_id UUID,
    ADD COLUMN IF NOT EXISTS nivel_posgrado_deseado TEXT,
    ADD COLUMN IF NOT EXISTS interes_credito_educativo TEXT,
    ADD COLUMN IF NOT EXISTS estado_procedencia TEXT NOT NULL DEFAULT 'pendiente_revision' CHECK (estado_procedencia IN ('pendiente_revision','verificada')),
    ADD COLUMN IF NOT EXISTS estado_validacion TEXT NOT NULL DEFAULT 'pendiente_revision' CHECK (estado_validacion IN ('pendiente_revision','validada'));
ALTER TABLE public.encuesta_empleadores
    ADD COLUMN IF NOT EXISTS levantamiento_id UUID REFERENCES public.levantamientos_encuesta(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS source_kind TEXT CHECK (source_kind IS NULL OR source_kind IN ('excel_importado','formulario_web')),
    ADD COLUMN IF NOT EXISTS instrumento_version_id UUID REFERENCES public.instrumentos_encuesta_versiones(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS envio_id UUID,
    ADD COLUMN IF NOT EXISTS estado_procedencia TEXT NOT NULL DEFAULT 'pendiente_revision' CHECK (estado_procedencia IN ('pendiente_revision','verificada')),
    ADD COLUMN IF NOT EXISTS estado_validacion TEXT NOT NULL DEFAULT 'pendiente_revision' CHECK (estado_validacion IN ('pendiente_revision','validada'));
CREATE INDEX IF NOT EXISTS titulados_levantamiento_origen_idx ON public.encuesta_titulados(levantamiento_id, source_kind, id);
CREATE INDEX IF NOT EXISTS empleadores_levantamiento_origen_idx ON public.encuesta_empleadores(levantamiento_id, source_kind, id);
CREATE UNIQUE INDEX IF NOT EXISTS titulados_levantamiento_envio_uidx ON public.encuesta_titulados(levantamiento_id, source_kind, envio_id) WHERE envio_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS empleadores_levantamiento_envio_uidx ON public.encuesta_empleadores(levantamiento_id, source_kind, envio_id) WHERE envio_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.envios_encuesta (
    levantamiento_id UUID NOT NULL REFERENCES public.levantamientos_encuesta(id) ON DELETE RESTRICT,
    submission_id UUID NOT NULL,
    poblacion TEXT NOT NULL CHECK (poblacion IN ('encuesta_titulados','encuesta_empleadores')),
    source_kind TEXT NOT NULL CHECK (source_kind IN ('excel_importado','formulario_web')),
    response_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (levantamiento_id, submission_id)
);

CREATE TABLE IF NOT EXISTS public.consentimientos_encuesta (
    id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    levantamiento_id UUID NOT NULL REFERENCES public.levantamientos_encuesta(id) ON DELETE RESTRICT,
    instrumento_version_id UUID NOT NULL REFERENCES public.instrumentos_encuesta_versiones(id) ON DELETE RESTRICT,
    poblacion TEXT NOT NULL CHECK (poblacion IN ('encuesta_titulados','encuesta_empleadores')),
    respuesta_titulado_id BIGINT REFERENCES public.encuesta_titulados(id) ON DELETE RESTRICT,
    respuesta_empleador_id BIGINT REFERENCES public.encuesta_empleadores(id) ON DELETE RESTRICT,
    consentimiento_version TEXT NOT NULL,
    aceptado BOOLEAN NOT NULL CHECK (aceptado = true),
    aceptado_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((poblacion = 'encuesta_titulados' AND respuesta_titulado_id IS NOT NULL AND respuesta_empleador_id IS NULL)
        OR (poblacion = 'encuesta_empleadores' AND respuesta_empleador_id IS NOT NULL AND respuesta_titulado_id IS NULL)),
    UNIQUE (respuesta_titulado_id),
    UNIQUE (respuesta_empleador_id)
);

-- Private tables stay inaccessible to anon/authenticated except administrators.
DO $$ DECLARE table_name TEXT; BEGIN
    FOREACH table_name IN ARRAY ARRAY['estudios_encuesta','instrumentos_encuesta','instrumentos_encuesta_versiones','levantamientos_encuesta','envios_encuesta','consentimientos_encuesta'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
        EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', table_name);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', table_name);
        EXECUTE format('DROP POLICY IF EXISTS c4_admin_all ON public.%I', table_name);
        EXECUTE format('CREATE POLICY c4_admin_all ON public.%I FOR ALL TO authenticated USING ((SELECT public.es_administrador())) WITH CHECK ((SELECT public.es_administrador()))', table_name);
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.crear_estudio_encuesta(p_nombre TEXT, p_descripcion TEXT DEFAULT NULL, p_gestion INTEGER DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE created public.estudios_encuesta;
BEGIN
    IF NOT public.es_administrador() THEN RAISE EXCEPTION 'Se requiere permiso de administrador.' USING ERRCODE='42501'; END IF;
    INSERT INTO public.estudios_encuesta(nombre,descripcion,gestion,creado_por)
    VALUES (btrim(p_nombre),NULLIF(btrim(p_descripcion),''),p_gestion,auth.uid()) RETURNING * INTO created;
    RETURN pg_catalog.jsonb_build_object('id',created.id,'nombre',created.nombre);
END $$;
REVOKE ALL ON FUNCTION public.crear_estudio_encuesta(TEXT,TEXT,INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_estudio_encuesta(TEXT,TEXT,INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.crear_version_instrumento_borrador(
    p_poblacion TEXT,p_nombre TEXT,p_definicion JSONB,p_consentimiento_version TEXT,p_instrumento_id UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE instrument public.instrumentos_encuesta; version_row public.instrumentos_encuesta_versiones; next_number INTEGER;
BEGIN
    IF NOT public.es_administrador() THEN RAISE EXCEPTION 'Se requiere permiso de administrador.' USING ERRCODE='42501'; END IF;
    IF p_poblacion NOT IN ('encuesta_titulados','encuesta_empleadores') OR jsonb_typeof(p_definicion) <> 'object'
       OR p_definicion->>'poblacion' <> p_poblacion OR p_definicion->>'consentimientoVersion' <> p_consentimiento_version
       OR jsonb_typeof(p_definicion->'preguntas') <> 'array' OR jsonb_array_length(p_definicion->'preguntas') = 0 THEN
        RAISE EXCEPTION 'La definición de instrumento no es válida.' USING ERRCODE='22023';
    END IF;
    IF p_instrumento_id IS NULL THEN
        INSERT INTO public.instrumentos_encuesta(poblacion,nombre,creado_por) VALUES (p_poblacion,btrim(p_nombre),auth.uid()) RETURNING * INTO instrument;
    ELSE
        SELECT * INTO instrument FROM public.instrumentos_encuesta WHERE id=p_instrumento_id AND poblacion=p_poblacion FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Instrumento inexistente o de población incompatible.' USING ERRCODE='22023'; END IF;
    END IF;
    SELECT COALESCE(max(numero_version),0)+1 INTO next_number FROM public.instrumentos_encuesta_versiones WHERE instrumento_id=instrument.id;
    INSERT INTO public.instrumentos_encuesta_versiones(instrumento_id,numero_version,definicion,consentimiento_version,creado_por)
    VALUES (instrument.id,next_number,p_definicion,p_consentimiento_version,auth.uid()) RETURNING * INTO version_row;
    RETURN pg_catalog.jsonb_build_object('instrumento_id',instrument.id,'version_id',version_row.id,'numero_version',next_number,'estado',version_row.estado);
END $$;
REVOKE ALL ON FUNCTION public.crear_version_instrumento_borrador(TEXT,TEXT,JSONB,TEXT,UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_version_instrumento_borrador(TEXT,TEXT,JSONB,TEXT,UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.publicar_version_instrumento(p_version_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE version_row public.instrumentos_encuesta_versiones; population TEXT; question JSONB; field_name TEXT;
BEGIN
    IF NOT public.es_administrador() THEN RAISE EXCEPTION 'Se requiere permiso de administrador.' USING ERRCODE='42501'; END IF;
    SELECT v.* INTO version_row
      FROM public.instrumentos_encuesta_versiones v
      WHERE v.id=p_version_id FOR UPDATE;
    SELECT i.poblacion INTO population FROM public.instrumentos_encuesta i WHERE i.id=version_row.instrumento_id;
    IF NOT FOUND OR version_row.estado <> 'borrador' THEN RAISE EXCEPTION 'Solo se puede publicar una versión borrador.' USING ERRCODE='55000'; END IF;
    IF version_row.definicion->>'poblacion' <> population OR version_row.definicion->>'consentimientoVersion' <> version_row.consentimiento_version THEN
        RAISE EXCEPTION 'La población o consentimiento no coincide con la versión.' USING ERRCODE='22023';
    END IF;
    FOR question IN SELECT value FROM jsonb_array_elements(version_row.definicion->'preguntas') LOOP
        field_name := question->>'campo';
        IF field_name IS NULL OR field_name !~ '^[a-z][a-z0-9_]{0,62}$'
           OR field_name IN ('id','created_at','raw_data','respuestas_originales','codigos_ordinales','selecciones_multiples','calidad_datos','respuesta_hash','respuesta_origen_id','instrumento_origen','archivo_sha256','archivo_nombre','hoja_origen','fila_origen','version_mapeo','version_instrumento','levantamiento_id','source_kind','instrumento_version_id','envio_id','estado_procedencia','estado_validacion')
           OR field_name IN ('correo_electronico','email_contacto','telefono_contacto','linkedin_url')
           OR NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name=population AND c.column_name=field_name) THEN
            RAISE EXCEPTION 'La versión contiene un campo no permitido: %.',field_name USING ERRCODE='22023';
        END IF;
    END LOOP;
    UPDATE public.instrumentos_encuesta_versiones SET estado='publicada',publicada_at=now() WHERE id=p_version_id RETURNING * INTO version_row;
    RETURN pg_catalog.jsonb_build_object('id',version_row.id,'numero_version',version_row.numero_version,'estado',version_row.estado);
END $$;
REVOKE ALL ON FUNCTION public.publicar_version_instrumento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publicar_version_instrumento(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.crear_levantamiento_encuesta(
    p_estudio_id UUID,p_instrumento_version_id UUID,p_nombre TEXT,p_descripcion TEXT,p_gestion INTEGER,p_origen TEXT,p_fecha_apertura TIMESTAMPTZ,p_fecha_cierre TIMESTAMPTZ)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE population TEXT; created public.levantamientos_encuesta;
BEGIN
    IF NOT public.es_administrador() THEN RAISE EXCEPTION 'Se requiere permiso de administrador.' USING ERRCODE='42501'; END IF;
    SELECT i.poblacion INTO population FROM public.instrumentos_encuesta_versiones v JOIN public.instrumentos_encuesta i ON i.id=v.instrumento_id WHERE v.id=p_instrumento_version_id;
    IF population IS NULL OR p_origen NOT IN ('excel_importado','formulario_web') THEN RAISE EXCEPTION 'Instrumento u origen inválido.' USING ERRCODE='22023'; END IF;
    INSERT INTO public.levantamientos_encuesta(estudio_id,instrumento_version_id,nombre,descripcion,gestion,poblacion,origen,codigo_publico,fecha_apertura,fecha_cierre,creado_por)
    VALUES (p_estudio_id,p_instrumento_version_id,btrim(p_nombre),NULLIF(btrim(p_descripcion),''),p_gestion,population,p_origen,
        CASE WHEN p_origen='formulario_web' THEN pg_catalog.replace(pg_catalog.gen_random_uuid()::text,'-','') ELSE NULL END,
        p_fecha_apertura,p_fecha_cierre,auth.uid()) RETURNING * INTO created;
    RETURN pg_catalog.to_jsonb(created);
END $$;
REVOKE ALL ON FUNCTION public.crear_levantamiento_encuesta(UUID,UUID,TEXT,TEXT,INTEGER,TEXT,TIMESTAMPTZ,TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_levantamiento_encuesta(UUID,UUID,TEXT,TEXT,INTEGER,TEXT,TIMESTAMPTZ,TIMESTAMPTZ) TO authenticated;

CREATE OR REPLACE FUNCTION public.cambiar_estado_levantamiento(p_levantamiento_id UUID,p_estado TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE current_row public.levantamientos_encuesta; instrument_state TEXT;
BEGIN
    IF NOT public.es_administrador() THEN RAISE EXCEPTION 'Se requiere permiso de administrador.' USING ERRCODE='42501'; END IF;
    SELECT * INTO current_row FROM public.levantamientos_encuesta WHERE id=p_levantamiento_id FOR UPDATE;
    IF NOT FOUND OR p_estado NOT IN ('activo','cerrado','archivado') THEN RAISE EXCEPTION 'Estado o levantamiento inválido.' USING ERRCODE='22023'; END IF;
    IF p_estado='activo' THEN
        SELECT estado INTO instrument_state FROM public.instrumentos_encuesta_versiones WHERE id=current_row.instrumento_version_id;
        IF instrument_state <> 'publicada' THEN RAISE EXCEPTION 'Publica el instrumento antes de activar el levantamiento.' USING ERRCODE='55000'; END IF;
        IF current_row.fecha_cierre IS NOT NULL AND current_row.fecha_cierre <= now() THEN RAISE EXCEPTION 'La fecha de cierre ya pasó.' USING ERRCODE='22023'; END IF;
    ELSIF p_estado='archivado' AND current_row.estado='activo' THEN
        RAISE EXCEPTION 'Cierra el levantamiento antes de archivarlo.' USING ERRCODE='55000';
    END IF;
    UPDATE public.levantamientos_encuesta SET estado=p_estado,updated_at=now() WHERE id=p_levantamiento_id RETURNING * INTO current_row;
    RETURN pg_catalog.to_jsonb(current_row);
END $$;
REVOKE ALL ON FUNCTION public.cambiar_estado_levantamiento(UUID,TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cambiar_estado_levantamiento(UUID,TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.obtener_instrumento_publico(p_codigo_publico TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT pg_catalog.jsonb_build_object(
        'codigo_publico',l.codigo_publico,'levantamiento_id',l.id,'nombre',l.nombre,'poblacion',l.poblacion,
        'fecha_cierre',l.fecha_cierre,'instrumento_version_id',v.id,'numero_version',v.numero_version,
        'consentimiento_version',v.consentimiento_version,'definicion',v.definicion)
    FROM public.levantamientos_encuesta l JOIN public.instrumentos_encuesta_versiones v ON v.id=l.instrumento_version_id
    WHERE l.codigo_publico=p_codigo_publico AND l.origen='formulario_web' AND l.estado='activo' AND v.estado='publicada'
      AND (l.fecha_apertura IS NULL OR l.fecha_apertura <= now()) AND (l.fecha_cierre IS NULL OR l.fecha_cierre > now())
    LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.obtener_instrumento_publico(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obtener_instrumento_publico(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_respuesta_encuesta_publica(
    p_codigo_publico TEXT,p_submission_id UUID,p_consent_version TEXT,p_consent_accepted BOOLEAN,p_answers JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE l public.levantamientos_encuesta; v public.instrumentos_encuesta_versiones; question JSONB; option_row JSONB;
    field_name TEXT; question_type TEXT; answer_value JSONB; stored_value JSONB; stored_answers JSONB := '{}'::jsonb;
    native_codes JSONB := '{}'::jsonb; multiple_values JSONB := '{}'::jsonb; quality JSONB := '{}'::jsonb;
    allowed_count INTEGER; total_columns INTEGER; columns_sql TEXT; select_sql TEXT; population_table TEXT;
    created_response_id BIGINT; existing_id BIGINT; response_raw JSONB; option_code INTEGER; code_count INTEGER; transformed NUMERIC;
    route_field TEXT; route_expected TEXT; route_actual TEXT;
BEGIN
    IF p_submission_id IS NULL OR p_consent_accepted IS DISTINCT FROM TRUE OR jsonb_typeof(p_answers) <> 'object'
       OR pg_catalog.octet_length(p_answers::text) > 65536 THEN
        RAISE EXCEPTION 'El envío, consentimiento o tamaño no son válidos.' USING ERRCODE='22023';
    END IF;
    SELECT * INTO l FROM public.levantamientos_encuesta WHERE codigo_publico=p_codigo_publico AND origen='formulario_web' FOR SHARE;
    IF NOT FOUND OR l.estado <> 'activo' OR (l.fecha_apertura IS NOT NULL AND l.fecha_apertura > now()) OR (l.fecha_cierre IS NOT NULL AND l.fecha_cierre <= now()) THEN
        RAISE EXCEPTION 'El levantamiento no está abierto.' USING ERRCODE='55000';
    END IF;
    SELECT * INTO v FROM public.instrumentos_encuesta_versiones WHERE id=l.instrumento_version_id AND estado='publicada';
    IF NOT FOUND OR v.consentimiento_version <> p_consent_version THEN RAISE EXCEPTION 'La versión publicada o consentimiento no coincide.' USING ERRCODE='22023'; END IF;
    IF (SELECT count(*) FROM jsonb_object_keys(p_answers)) <> (SELECT count(*) FROM jsonb_object_keys(p_answers) AS answer_keys(answer_key) WHERE EXISTS (
        SELECT 1 FROM jsonb_array_elements(v.definicion->'preguntas') AS questions(q) WHERE q->>'campo'=answer_key)) THEN
        RAISE EXCEPTION 'El envío contiene campos no declarados en la versión.' USING ERRCODE='22023';
    END IF;

    FOR question IN SELECT q FROM jsonb_array_elements(v.definicion->'preguntas') AS questions(q) LOOP
        field_name := question->>'campo'; question_type := question->>'tipo'; answer_value := p_answers->field_name;
        route_field := question->'visibleCuando'->>'campo';
        route_expected := question->'visibleCuando'->>'es';
        route_actual := p_answers->>route_field;
        IF route_field IS NOT NULL AND pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(route_actual)), 'áéíóúüñ', 'aeiouun')
            IS DISTINCT FROM pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(route_expected)), 'áéíóúüñ', 'aeiouun') THEN
            IF answer_value IS NOT NULL AND answer_value <> 'null'::jsonb AND answer_value <> '""'::jsonb THEN RAISE EXCEPTION 'Respuesta fuera de la ruta del cuestionario.' USING ERRCODE='22023'; END IF;
            quality := quality || jsonb_build_object(field_name,jsonb_build_object('estado',CASE WHEN route_actual IS NULL THEN 'ruta_desconocida' ELSE 'no_aplica' END));
            CONTINUE;
        END IF;
        IF COALESCE((question->>'obligatoria')::boolean,false) AND (answer_value IS NULL OR answer_value='null'::jsonb OR answer_value='""'::jsonb) THEN
            RAISE EXCEPTION 'Falta un campo obligatorio.' USING ERRCODE='22023';
        END IF;
        IF answer_value IS NULL OR answer_value='null'::jsonb OR answer_value='""'::jsonb THEN
            quality := quality || jsonb_build_object(field_name,jsonb_build_object('estado','sin_respuesta'));
            CONTINUE;
        END IF;
        IF question_type='numero' THEN
            IF jsonb_typeof(answer_value) <> 'number' OR (answer_value::text)::numeric < 0 THEN RAISE EXCEPTION 'Tipo numérico inválido.' USING ERRCODE='22023'; END IF;
            stored_value := answer_value;
        ELSIF question_type='opciones' THEN
            IF jsonb_typeof(answer_value) <> 'array' THEN RAISE EXCEPTION 'Selección múltiple inválida.' USING ERRCODE='22023'; END IF;
            IF EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(question->'opciones','[]'::jsonb)) option_def WHERE option_def->>'excluyente'='true' AND answer_value ? (option_def->>'valor')) AND jsonb_array_length(answer_value) > 1 THEN
                RAISE EXCEPTION 'La opción indicada es excluyente.' USING ERRCODE='22023';
            END IF;
            FOR option_row IN SELECT item FROM jsonb_array_elements(answer_value) AS selected_options(item) LOOP
                IF jsonb_typeof(option_row) <> 'string' OR (jsonb_array_length(COALESCE(question->'opciones','[]'::jsonb)) > 0 AND NOT EXISTS (
                    SELECT 1 FROM jsonb_array_elements(question->'opciones') o WHERE o->>'valor'=option_row#>>'{}' OR (o->>'codigo'='OTRO' AND option_row#>>'{}' LIKE 'OTRO::%' AND length(btrim(substr(option_row#>>'{}',7))) > 0))) THEN
                    RAISE EXCEPTION 'Selección fuera del instrumento.' USING ERRCODE='22023';
                END IF;
            END LOOP;
            stored_value := to_jsonb((SELECT string_agg(selected.answer_value,'; ' ORDER BY selected.ordinal) FROM (SELECT item#>>'{}' AS answer_value,ordinality AS ordinal FROM jsonb_array_elements(answer_value) WITH ORDINALITY AS selected_items(item,ordinality)) selected));
            multiple_values := multiple_values || jsonb_build_object(field_name,answer_value);
        ELSE
            IF jsonb_typeof(answer_value) <> 'string' OR length(answer_value#>>'{}') > 2000 THEN RAISE EXCEPTION 'Texto inválido o demasiado largo.' USING ERRCODE='22023'; END IF;
            IF question_type='opcion' AND jsonb_array_length(COALESCE(question->'opciones','[]'::jsonb)) > 0 AND NOT EXISTS (
                SELECT 1 FROM jsonb_array_elements(question->'opciones') o WHERE o->>'valor'=answer_value#>>'{}' OR (o->>'codigo'='OTRO' AND answer_value#>>'{}' LIKE 'OTRO::%' AND length(btrim(substr(answer_value#>>'{}',7))) > 0)) THEN
                RAISE EXCEPTION 'Opción fuera del instrumento.' USING ERRCODE='22023';
            END IF;
            stored_value := answer_value;
            SELECT
                (SELECT (choice->>'codigoOrdinal')::integer
                   FROM jsonb_array_elements(COALESCE(question->'opciones','[]'::jsonb)) AS choices(choice)
                  WHERE choice->>'valor'=answer_value#>>'{}' AND choice ? 'codigoOrdinal'),
                (SELECT max((scale_option->>'codigoOrdinal')::integer)
                   FROM jsonb_array_elements(COALESCE(question->'opciones','[]'::jsonb)) AS scale_options(scale_option)
                  WHERE scale_option ? 'codigoOrdinal')
              INTO option_code,code_count;
            IF option_code IS NOT NULL THEN
                stored_value := to_jsonb(round((1 + (option_code-1)::numeric*4/greatest(code_count-1,1)),4));
                native_codes := native_codes || jsonb_build_object(field_name,option_code);
            END IF;
        END IF;
        stored_answers := stored_answers || jsonb_build_object(field_name,stored_value);
        quality := quality || jsonb_build_object(field_name,jsonb_build_object('estado','respuesta_valida'));
    END LOOP;

    INSERT INTO public.envios_encuesta(levantamiento_id,submission_id,poblacion,source_kind)
    VALUES (l.id,p_submission_id,l.poblacion,'formulario_web') ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
        SELECT response_id INTO existing_id FROM public.envios_encuesta WHERE levantamiento_id=l.id AND submission_id=p_submission_id;
        IF existing_id IS NULL THEN RAISE EXCEPTION 'El envío previo está incompleto; inténtalo más tarde.' USING ERRCODE='55000'; END IF;
        IF l.poblacion='encuesta_titulados' THEN SELECT raw_data INTO response_raw FROM public.encuesta_titulados WHERE id=existing_id;
        ELSE SELECT raw_data INTO response_raw FROM public.encuesta_empleadores WHERE id=existing_id; END IF;
        IF response_raw IS DISTINCT FROM p_answers THEN RAISE EXCEPTION 'El identificador de envío ya fue usado para otras respuestas.' USING ERRCODE='23505'; END IF;
        RETURN pg_catalog.jsonb_build_object('response_id',existing_id,'duplicate',true);
    END IF;

    population_table := l.poblacion;
    SELECT count(*),pg_catalog.string_agg(pg_catalog.format('%I',q->>'campo'),',' ORDER BY q->>'campo'),
           pg_catalog.string_agg(pg_catalog.format('mapped.%I',q->>'campo'),',' ORDER BY q->>'campo')
      INTO total_columns,columns_sql,select_sql
      FROM jsonb_array_elements(v.definicion->'preguntas') AS questions(q)
     WHERE stored_answers ? (q->>'campo');
    IF total_columns=0 THEN RAISE EXCEPTION 'El envío no contiene respuestas reconocidas.' USING ERRCODE='22023'; END IF;
    EXECUTE pg_catalog.format(
        'INSERT INTO public.%I (%s,raw_data,respuestas_originales,codigos_ordinales,selecciones_multiples,calidad_datos,version_mapeo,version_instrumento,instrumento_origen,respuesta_origen_id,levantamiento_id,source_kind,instrumento_version_id,envio_id,estado_procedencia,estado_validacion) '
        'SELECT %s,$1,$1,$2,$3,$4,NULL,$5,$6,$7,$8,''formulario_web'',$9,$11,''verificada'',''validada'' FROM jsonb_populate_record(NULL::public.%I,$10) AS mapped RETURNING id',
        population_table,columns_sql,select_sql,population_table)
      INTO created_response_id USING p_answers,native_codes,multiple_values,quality,v.numero_version::text,'formulario_web:'||l.id::text,p_submission_id::text,l.id,v.id,stored_answers,p_submission_id;
    UPDATE public.envios_encuesta e SET response_id=created_response_id WHERE e.levantamiento_id=l.id AND e.submission_id=p_submission_id;
    IF l.poblacion='encuesta_titulados' THEN
        INSERT INTO public.consentimientos_encuesta(levantamiento_id,instrumento_version_id,poblacion,respuesta_titulado_id,consentimiento_version,aceptado)
        VALUES(l.id,v.id,l.poblacion,created_response_id,v.consentimiento_version,true);
    ELSE
        INSERT INTO public.consentimientos_encuesta(levantamiento_id,instrumento_version_id,poblacion,respuesta_empleador_id,consentimiento_version,aceptado)
        VALUES(l.id,v.id,l.poblacion,created_response_id,v.consentimiento_version,true);
    END IF;
    RETURN pg_catalog.jsonb_build_object('response_id',created_response_id,'duplicate',false);
END $$;
REVOKE ALL ON FUNCTION public.registrar_respuesta_encuesta_publica(TEXT,UUID,TEXT,BOOLEAN,JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_respuesta_encuesta_publica(TEXT,UUID,TEXT,BOOLEAN,JSONB) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.asociar_respuestas_historicas(
    p_poblacion TEXT,p_levantamiento_id UUID,p_response_ids BIGINT[],p_expected_count INTEGER)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE l public.levantamientos_encuesta; updated_count INTEGER; table_name TEXT;
BEGIN
    IF NOT public.es_administrador() THEN RAISE EXCEPTION 'Se requiere permiso de administrador.' USING ERRCODE='42501'; END IF;
    IF p_poblacion NOT IN ('encuesta_titulados','encuesta_empleadores') OR p_response_ids IS NULL
       OR p_expected_count IS DISTINCT FROM pg_catalog.cardinality(p_response_ids) OR p_expected_count < 1
       OR (SELECT count(DISTINCT id) FROM unnest(p_response_ids) ids(id)) <> p_expected_count THEN
        RAISE EXCEPTION 'La lista de respuestas verificadas no coincide con la cantidad esperada.' USING ERRCODE='22023';
    END IF;
    SELECT * INTO l FROM public.levantamientos_encuesta WHERE id=p_levantamiento_id AND poblacion=p_poblacion AND origen='excel_importado' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Levantamiento Excel incompatible.' USING ERRCODE='22023'; END IF;
    table_name := p_poblacion;
    EXECUTE pg_catalog.format(
        'UPDATE public.%I SET levantamiento_id=$1,source_kind=''excel_importado'',instrumento_version_id=$2,estado_procedencia=''verificada'',instrumento_origen=COALESCE(instrumento_origen,''excel_importado'')||'':levantamiento:''||$1::text '
        'WHERE id=ANY($3) AND levantamiento_id IS NULL AND source_kind IS NULL AND estado_procedencia=''pendiente_revision''',table_name)
      USING l.id,l.instrumento_version_id,p_response_ids;
    GET DIAGNOSTICS updated_count=ROW_COUNT;
    IF updated_count <> p_expected_count THEN RAISE EXCEPTION 'No todas las respuestas estaban pendientes de verificación; no se asoció ninguna.' USING ERRCODE='40001'; END IF;
    RETURN updated_count;
END $$;
REVOKE ALL ON FUNCTION public.asociar_respuestas_historicas(TEXT,UUID,BIGINT[],INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asociar_respuestas_historicas(TEXT,UUID,BIGINT[],INTEGER) TO authenticated;

COMMENT ON TABLE public.estudios_encuesta IS 'Agrupa levantamientos de titulados y empleadores de un mismo estudio.';
COMMENT ON TABLE public.instrumentos_encuesta_versiones IS 'Snapshots inmutables al publicarse; preguntas en JSONB derivadas del diccionario versionado.';
COMMENT ON TABLE public.levantamientos_encuesta IS 'Cada levantamiento tiene una población, origen y versión de instrumento explícitos.';
COMMENT ON COLUMN public.encuesta_titulados.estado_procedencia IS 'Los registros existentes se conservan pendientes hasta revisar una lista explícita de IDs.';
COMMENT ON COLUMN public.encuesta_empleadores.estado_procedencia IS 'Los registros existentes se conservan pendientes hasta revisar una lista explícita de IDs.';
COMMIT;
