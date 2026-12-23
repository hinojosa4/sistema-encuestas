-- PREPARACIÃ“N BLOQUEADA: completar exclusivamente con aprobaciÃ³n institucional real.
-- Usa las RPC oficiales; crea nuevas versiones desde los borradores existentes.
-- No cambia ni elimina versiones anteriores, levantamientos ni respuestas.
-- No activa levantamientos ni la compuerta global.
BEGIN;
SET LOCAL lock_timeout='10s';
SELECT pg_advisory_xact_lock(hashtextextended('publicar_instrumentos_web_umss_v1',0));

DO $$
DECLARE
    -- Completar despuÃ©s de recibir la aprobaciÃ³n institucional; NULL bloquea el script.
    admin_user_id UUID := NULL;
    approved_consent_version TEXT := NULL;
    responsible TEXT := NULL;
    treatment_purpose TEXT := NULL;
    retention_period TEXT := NULL;
    institutional_contact TEXT := NULL;
    consent_text TEXT := NULL;
    academic_review_complete BOOLEAN := FALSE;
    study_id UUID;
    graduate_instrument_id UUID;
    employer_instrument_id UUID;
    base_definition JSONB;
    approved_definition JSONB;
    questions JSONB;
    result JSONB;
    version_id UUID;
    version_state TEXT;
    matches INTEGER;
BEGIN
    IF admin_user_id IS NULL OR approved_consent_version IS NULL OR responsible IS NULL OR treatment_purpose IS NULL
       OR retention_period IS NULL OR institutional_contact IS NULL OR consent_text IS NULL
       OR length(btrim(approved_consent_version)) NOT BETWEEN 1 AND 80
       OR length(btrim(responsible))=0 OR length(btrim(treatment_purpose))=0 OR length(btrim(retention_period))=0
       OR length(btrim(institutional_contact))=0 OR length(btrim(consent_text))=0 THEN
        RAISE EXCEPTION 'Bloqueado: complete los seis campos institucionales aprobados y el UUID de administraciÃ³n en este archivo.';
    END IF;
    IF NOT academic_review_complete THEN
        RAISE EXCEPTION 'Bloqueado: confirme la revisiÃ³n acadÃ©mica de las preguntas pendientes antes de publicar.';
    END IF;
    IF to_regclass('public.configuracion_recoleccion_web') IS NULL
       OR (SELECT count(*) FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE) <> 1
       OR (SELECT habilitada FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Bloqueado: la compuerta pÃºblica debe existir y permanecer apagada durante publicaciÃ³n.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.administradores_sistema WHERE usuario_id=admin_user_id AND habilitado IS TRUE) THEN
        RAISE EXCEPTION 'El UUID indicado no corresponde a una cuenta administradora habilitada.';
    END IF;
    PERFORM set_config('request.jwt.claim.sub',admin_user_id::text,true);
    IF NOT public.es_administrador() THEN RAISE EXCEPTION 'La verificaciÃ³n de sesiÃ³n administradora fallÃ³.'; END IF;

    SELECT (array_agg(id))[1] INTO study_id FROM public.estudios_encuesta WHERE nombre LIKE 'Estudio de mercado laboral%';
    IF study_id IS NULL THEN RAISE EXCEPTION 'No existe el estudio inicial esperado.'; END IF;
    -- instrumentos_encuesta no referencia estudios; poblaciÃ³n/nombre identifica el instrumento.
    SELECT (array_agg(id))[1] INTO graduate_instrument_id FROM public.instrumentos_encuesta WHERE poblacion='encuesta_titulados';
    SELECT (array_agg(id))[1] INTO employer_instrument_id FROM public.instrumentos_encuesta WHERE poblacion='encuesta_empleadores';
    IF graduate_instrument_id IS NULL OR employer_instrument_id IS NULL THEN RAISE EXCEPTION 'Falta uno de los dos instrumentos iniciales.'; END IF;

    -- Titulados: base snapshot exacto y revisiÃ³n aprobada de las ampliaciones C4.
    SELECT count(*), (array_agg(definicion))[1] INTO matches, base_definition
      FROM public.instrumentos_encuesta_versiones
     WHERE instrumento_id=graduate_instrument_id AND consentimiento_version='BORRADOR-PENDIENTE-APROBACION' AND estado='borrador';
    IF matches <> 1 OR jsonb_array_length(base_definition->'preguntas') <> 48 THEN
        RAISE EXCEPTION 'Se requiere exactamente un borrador inicial de titulados con 48 preguntas.';
    END IF;
    SELECT jsonb_agg(CASE WHEN q->>'aprobacionAcademica'='pendiente'
                     THEN jsonb_set(q,'{aprobacionAcademica}','"verificada"'::jsonb)
                     ELSE q END ORDER BY ordinal)
      INTO questions
      FROM jsonb_array_elements(base_definition->'preguntas') WITH ORDINALITY AS items(q,ordinal);
    approved_definition := jsonb_set(jsonb_set(base_definition,'{preguntas}',questions),'{consentimientoVersion}',to_jsonb(approved_consent_version));
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(approved_definition->'preguntas') AS q(question) WHERE question->>'aprobacionAcademica'='pendiente') THEN
        RAISE EXCEPTION 'Quedan preguntas de titulados marcadas como acadÃ©micamente pendientes.';
    END IF;
    SELECT count(*), (array_agg(id))[1], (array_agg(estado))[1]
      INTO matches, version_id, version_state FROM public.instrumentos_encuesta_versiones
     WHERE instrumento_id=graduate_instrument_id AND consentimiento_version=approved_consent_version;
    IF matches > 1 THEN RAISE EXCEPTION 'Versiones de titulados duplicadas para el consentimiento aprobado.'; END IF;
    IF matches=1 THEN
        IF NOT EXISTS (SELECT 1 FROM public.instrumentos_encuesta_versiones WHERE id=version_id AND definicion=approved_definition) THEN
            RAISE EXCEPTION 'La versiÃ³n de titulados con ese consentimiento tiene definiciÃ³n distinta.';
        END IF;
        IF version_state='borrador' THEN PERFORM public.publicar_version_instrumento(version_id); END IF;
        IF version_state NOT IN ('borrador','publicada') THEN RAISE EXCEPTION 'Estado de versiÃ³n de titulados no publicable.'; END IF;
    ELSE
        result := public.crear_version_instrumento_borrador('encuesta_titulados','Instrumento de titulados â€” mercado laboral UMSS',approved_definition,approved_consent_version,graduate_instrument_id);
        version_id := (result->>'version_id')::uuid;
        PERFORM public.publicar_version_instrumento(version_id);
    END IF;

    -- Empleadores: preservar las mismas 29 preguntas/options/routes del snapshot existente.
    SELECT count(*), (array_agg(definicion))[1] INTO matches, base_definition
      FROM public.instrumentos_encuesta_versiones
     WHERE instrumento_id=employer_instrument_id AND consentimiento_version='BORRADOR-PENDIENTE-APROBACION' AND estado='borrador';
    IF matches <> 1 OR jsonb_array_length(base_definition->'preguntas') <> 29 THEN
        RAISE EXCEPTION 'Se requiere exactamente un borrador inicial de empleadores con 29 preguntas.';
    END IF;
    SELECT jsonb_agg(CASE WHEN q->>'aprobacionAcademica'='pendiente'
                     THEN jsonb_set(q,'{aprobacionAcademica}','"verificada"'::jsonb)
                     ELSE q END ORDER BY ordinal)
      INTO questions
      FROM jsonb_array_elements(base_definition->'preguntas') WITH ORDINALITY AS items(q,ordinal);
    approved_definition := jsonb_set(jsonb_set(base_definition,'{preguntas}',questions),'{consentimientoVersion}',to_jsonb(approved_consent_version));
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(approved_definition->'preguntas') AS q(question) WHERE question->>'aprobacionAcademica'='pendiente') THEN
        RAISE EXCEPTION 'Quedan preguntas de empleadores marcadas como acadÃ©micamente pendientes.';
    END IF;
    SELECT count(*), (array_agg(id))[1], (array_agg(estado))[1]
      INTO matches, version_id, version_state FROM public.instrumentos_encuesta_versiones
     WHERE instrumento_id=employer_instrument_id AND consentimiento_version=approved_consent_version;
    IF matches > 1 THEN RAISE EXCEPTION 'Versiones de empleadores duplicadas para el consentimiento aprobado.'; END IF;
    IF matches=1 THEN
        IF NOT EXISTS (SELECT 1 FROM public.instrumentos_encuesta_versiones WHERE id=version_id AND definicion=approved_definition) THEN
            RAISE EXCEPTION 'La versiÃ³n de empleadores con ese consentimiento tiene definiciÃ³n distinta.';
        END IF;
        IF version_state='borrador' THEN PERFORM public.publicar_version_instrumento(version_id); END IF;
        IF version_state NOT IN ('borrador','publicada') THEN RAISE EXCEPTION 'Estado de versiÃ³n de empleadores no publicable.'; END IF;
    ELSE
        result := public.crear_version_instrumento_borrador('encuesta_empleadores','Instrumento de empleadores â€” mercado laboral UMSS',approved_definition,approved_consent_version,employer_instrument_id);
        version_id := (result->>'version_id')::uuid;
        PERFORM public.publicar_version_instrumento(version_id);
    END IF;
END $$;
COMMIT;

-- Resultado compacto: no emite el texto institucional ni respuestas.
SELECT i.poblacion,v.id AS version_id,v.numero_version,v.estado,
       v.consentimiento_version,jsonb_array_length(v.definicion->'preguntas') AS preguntas
FROM public.instrumentos_encuesta i JOIN public.instrumentos_encuesta_versiones v ON v.instrumento_id=i.id
WHERE i.nombre IN ('Instrumento de titulados â€” mercado laboral UMSS','Instrumento de empleadores â€” mercado laboral UMSS')
  AND v.estado='publicada'
ORDER BY i.poblacion,v.numero_version DESC;
