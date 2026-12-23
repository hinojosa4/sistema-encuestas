const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);

const { instrumentoDesdeDiccionario } = require('../lib/encuestas/instrumentos.ts');
const { instrumentoEmpleadoresDemo } = require('../lib/encuestas/demoEmpleadores.ts');
const consentVersion = 'BORRADOR-PENDIENTE-APROBACION';
const graduate = instrumentoDesdeDiccionario('encuesta_titulados', consentVersion);
const employer = instrumentoEmpleadoresDemo(consentVersion);
if (graduate.preguntas.length !== 48 || employer.preguntas.length !== 29) {
  throw new Error(`Generadores inesperados: titulados=${graduate.preguntas.length}, empleadores=${employer.preguntas.length}; esperado 48/29.`);
}

const json = (value) => {
  const text = JSON.stringify(value);
  if (text.includes('$survey_json$')) throw new Error('El JSON incluye el delimitador reservado $survey_json$.');
  return `$survey_json$${text}$survey_json$::jsonb`;
};
const definitions = `
    graduate_definition CONSTANT JSONB := ${json(graduate)};
    employer_definition CONSTANT JSONB := ${json(employer)};`;
const output = `-- Generado desde los instrumentos TypeScript actuales; no editar las definiciones JSON manualmente.
-- Regenerar con: node scripts/generar_inicializador_encuestas_web.cjs
-- Requiere que las migraciones C4 y hardening ya estén aplicadas.
-- Solo crea configuración en borrador. No publica, activa ni habilita recolección.
-- El consentimiento se identifica como borrador pendiente; no representa un texto aprobado.
BEGIN;
SET LOCAL lock_timeout = '10s';
SELECT pg_advisory_xact_lock(hashtextextended('inicializar_encuestas_web_umss_v1', 0));

DO $$
DECLARE
    creator UUID;
    study_id UUID;
    graduate_instrument_id UUID;
    employer_instrument_id UUID;
    graduate_version_id UUID;
    employer_version_id UUID;
    graduate_lifting_id UUID;
    employer_lifting_id UUID;
    row_count INTEGER;
    ${definitions}
BEGIN
    IF to_regclass('public.estudios_encuesta') IS NULL
       OR to_regclass('public.instrumentos_encuesta') IS NULL
       OR to_regclass('public.instrumentos_encuesta_versiones') IS NULL
       OR to_regclass('public.levantamientos_encuesta') IS NULL
       OR to_regclass('public.configuracion_recoleccion_web') IS NULL THEN
        RAISE EXCEPTION 'Faltan migraciones requeridas; aplicar C4 y hardening primero.';
    END IF;
    IF (SELECT count(*) FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE) <> 1 THEN
        RAISE EXCEPTION 'Debe existir exactamente una fila de configuración web.';
    END IF;
    IF (SELECT habilitada FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE) THEN
        RAISE EXCEPTION 'La recolección pública está habilitada; desactívela antes de inicializar borradores.';
    END IF;
    IF jsonb_array_length(graduate_definition->'preguntas') <> 48
       OR graduate_definition->>'poblacion' <> 'encuesta_titulados'
       OR jsonb_array_length(employer_definition->'preguntas') <> 29
       OR employer_definition->>'poblacion' <> 'encuesta_empleadores' THEN
        RAISE EXCEPTION 'Las definiciones generadas no coinciden con las poblaciones/cantidades esperadas.';
    END IF;
    SELECT usuario_id INTO creator FROM public.administradores_sistema
     WHERE habilitado IS TRUE ORDER BY created_at, usuario_id LIMIT 1;
    IF creator IS NULL THEN RAISE EXCEPTION 'No hay una cuenta administradora habilitada para registrar created_by.'; END IF;

    SELECT count(*), (array_agg(id))[1] INTO row_count, study_id FROM public.estudios_encuesta
     WHERE nombre = 'Estudio de mercado laboral de Ingeniería de Sistemas UMSS';
    IF row_count > 1 THEN RAISE EXCEPTION 'Hay estudios duplicados con el nombre reservado; revisar manualmente.'; END IF;
    IF row_count = 0 THEN
        INSERT INTO public.estudios_encuesta(nombre, descripcion, gestion, creado_por)
        VALUES ('Estudio de mercado laboral de Ingeniería de Sistemas UMSS',
                'Estudio para organizar instrumentos y levantamientos de titulados y empleadores.', NULL, creator)
        RETURNING id INTO study_id;
    END IF;

    SELECT count(*), (array_agg(id))[1] INTO row_count, graduate_instrument_id FROM public.instrumentos_encuesta
     WHERE poblacion='encuesta_titulados' AND nombre='Instrumento de titulados — mercado laboral UMSS';
    IF row_count > 1 THEN RAISE EXCEPTION 'Hay instrumentos de titulados duplicados con el nombre reservado.'; END IF;
    IF row_count = 0 THEN
        INSERT INTO public.instrumentos_encuesta(poblacion,nombre,creado_por)
        VALUES ('encuesta_titulados','Instrumento de titulados — mercado laboral UMSS',creator)
        RETURNING id INTO graduate_instrument_id;
    END IF;

    SELECT count(*), (array_agg(id))[1] INTO row_count, employer_instrument_id FROM public.instrumentos_encuesta
     WHERE poblacion='encuesta_empleadores' AND nombre='Instrumento de empleadores — mercado laboral UMSS';
    IF row_count > 1 THEN RAISE EXCEPTION 'Hay instrumentos de empleadores duplicados con el nombre reservado.'; END IF;
    IF row_count = 0 THEN
        INSERT INTO public.instrumentos_encuesta(poblacion,nombre,creado_por)
        VALUES ('encuesta_empleadores','Instrumento de empleadores — mercado laboral UMSS',creator)
        RETURNING id INTO employer_instrument_id;
    END IF;

    SELECT count(*), (array_agg(id))[1] INTO row_count, graduate_version_id FROM public.instrumentos_encuesta_versiones
     WHERE instrumento_id=graduate_instrument_id AND consentimiento_version='BORRADOR-PENDIENTE-APROBACION';
    IF row_count > 1 THEN RAISE EXCEPTION 'Hay versiones de titulados duplicadas para el identificador de borrador.'; END IF;
    IF row_count = 0 THEN
        INSERT INTO public.instrumentos_encuesta_versiones(instrumento_id,numero_version,estado,definicion,consentimiento_version,creado_por)
        SELECT graduate_instrument_id, COALESCE(max(numero_version),0)+1, 'borrador', graduate_definition, 'BORRADOR-PENDIENTE-APROBACION', creator
          FROM public.instrumentos_encuesta_versiones WHERE instrumento_id=graduate_instrument_id
        RETURNING id INTO graduate_version_id;
    ELSE
        IF NOT EXISTS (SELECT 1 FROM public.instrumentos_encuesta_versiones WHERE id=graduate_version_id AND estado='borrador' AND definicion=graduate_definition) THEN
            RAISE EXCEPTION 'La versión de titulados existente difiere del generador o ya no es borrador; no se modificó.';
        END IF;
    END IF;

    SELECT count(*), (array_agg(id))[1] INTO row_count, employer_version_id FROM public.instrumentos_encuesta_versiones
     WHERE instrumento_id=employer_instrument_id AND consentimiento_version='BORRADOR-PENDIENTE-APROBACION';
    IF row_count > 1 THEN RAISE EXCEPTION 'Hay versiones de empleadores duplicadas para el identificador de borrador.'; END IF;
    IF row_count = 0 THEN
        INSERT INTO public.instrumentos_encuesta_versiones(instrumento_id,numero_version,estado,definicion,consentimiento_version,creado_por)
        SELECT employer_instrument_id, COALESCE(max(numero_version),0)+1, 'borrador', employer_definition, 'BORRADOR-PENDIENTE-APROBACION', creator
          FROM public.instrumentos_encuesta_versiones WHERE instrumento_id=employer_instrument_id
        RETURNING id INTO employer_version_id;
    ELSE
        IF NOT EXISTS (SELECT 1 FROM public.instrumentos_encuesta_versiones WHERE id=employer_version_id AND estado='borrador' AND definicion=employer_definition) THEN
            RAISE EXCEPTION 'La versión de empleadores existente difiere del generador o ya no es borrador; no se modificó.';
        END IF;
    END IF;

    SELECT count(*), (array_agg(id))[1] INTO row_count, graduate_lifting_id FROM public.levantamientos_encuesta
     WHERE estudio_id=study_id AND instrumento_version_id=graduate_version_id AND poblacion='encuesta_titulados' AND origen='formulario_web'
       AND nombre='Levantamiento web de titulados — estudio de mercado laboral UMSS';
    IF row_count > 1 THEN RAISE EXCEPTION 'Hay levantamientos de titulados duplicados con las claves reservadas.'; END IF;
    IF row_count = 0 THEN
        INSERT INTO public.levantamientos_encuesta(estudio_id,instrumento_version_id,nombre,descripcion,gestion,poblacion,origen,estado,codigo_publico,creado_por)
        VALUES (study_id,graduate_version_id,'Levantamiento web de titulados — estudio de mercado laboral UMSS',NULL,NULL,'encuesta_titulados','formulario_web','borrador',replace(gen_random_uuid()::text,'-',''),creator)
        RETURNING id INTO graduate_lifting_id;
    ELSE
        IF NOT EXISTS (SELECT 1 FROM public.levantamientos_encuesta WHERE id=graduate_lifting_id AND estado='borrador') THEN
            RAISE EXCEPTION 'El levantamiento de titulados existente no está en borrador; no se modificó.';
        END IF;
    END IF;

    SELECT count(*), (array_agg(id))[1] INTO row_count, employer_lifting_id FROM public.levantamientos_encuesta
     WHERE estudio_id=study_id AND instrumento_version_id=employer_version_id AND poblacion='encuesta_empleadores' AND origen='formulario_web'
       AND nombre='Levantamiento web de empleadores — estudio de mercado laboral UMSS';
    IF row_count > 1 THEN RAISE EXCEPTION 'Hay levantamientos de empleadores duplicados con las claves reservadas.'; END IF;
    IF row_count = 0 THEN
        INSERT INTO public.levantamientos_encuesta(estudio_id,instrumento_version_id,nombre,descripcion,gestion,poblacion,origen,estado,codigo_publico,creado_por)
        VALUES (study_id,employer_version_id,'Levantamiento web de empleadores — estudio de mercado laboral UMSS',NULL,NULL,'encuesta_empleadores','formulario_web','borrador',replace(gen_random_uuid()::text,'-',''),creator)
        RETURNING id INTO employer_lifting_id;
    ELSE
        IF NOT EXISTS (SELECT 1 FROM public.levantamientos_encuesta WHERE id=employer_lifting_id AND estado='borrador') THEN
            RAISE EXCEPTION 'El levantamiento de empleadores existente no está en borrador; no se modificó.';
        END IF;
    END IF;
END $$;
COMMIT;

-- Resumen agregado: nombres/estados/cantidades, sin devolver respuestas individuales.
SELECT e.nombre AS estudio, i.poblacion, i.nombre AS instrumento,
       v.numero_version, v.estado AS estado_version,
       jsonb_array_length(v.definicion->'preguntas') AS preguntas,
       l.nombre AS levantamiento, l.origen, l.estado AS estado_levantamiento,
       c.habilitada AS recopilacion_habilitada
FROM public.estudios_encuesta e
JOIN public.levantamientos_encuesta l ON l.estudio_id=e.id
JOIN public.instrumentos_encuesta_versiones v ON v.id=l.instrumento_version_id
JOIN public.instrumentos_encuesta i ON i.id=v.instrumento_id AND i.poblacion=l.poblacion
CROSS JOIN public.configuracion_recoleccion_web c
WHERE e.nombre='Estudio de mercado laboral de Ingeniería de Sistemas UMSS'
ORDER BY i.poblacion;
`;

const target = path.join(__dirname, 'inicializar_encuestas_web.sql');
fs.writeFileSync(target, output, 'utf8');
console.log(`Generado ${target}: titulados=${graduate.preguntas.length}, empleadores=${employer.preguntas.length}.`);
