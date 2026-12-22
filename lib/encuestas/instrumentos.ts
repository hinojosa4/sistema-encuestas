import { codigoOrdinal } from '../dataMappers';
import { dataDictionary } from '../dataDictionary';
import { employerScales, graduateScales } from '../importPipeline';
import type { DefinicionInstrumento, PoblacionEncuesta, PreguntaInstrumento, ReglaVisibilidad } from './tipos';

const privados = new Set(['correo_electronico', 'email_contacto', 'telefono_contacto', 'linkedin_url', 'empresa_trabajo_actual']);
const obligatorias: Record<PoblacionEncuesta, Set<string>> = { encuesta_titulados: new Set(), encuesta_empleadores: new Set() };
const textoVisible = (value: string) => value.replaceAll('Â¿', '¿').replaceAll('Â¡', '¡').replaceAll('Ã¡', 'á').replaceAll('Ã©', 'é').replaceAll('Ã­', 'í').replaceAll('Ã³', 'ó').replaceAll('Ãº', 'ú').replaceAll('Ã±', 'ñ').replaceAll('Ã¼', 'ü');

function visibility(field: string, rule: string): ReglaVisibilidad | undefined {
    if (rule === 'FormaciÃ³n complementaria = SÃ­') return { campo: 'ha_realizado_posgrado', es: 'SI' };
    if (rule === 'InterÃ©s en posgrado = SÃ­') return { campo: 'interes_futuro_posgrado', es: 'SI' };
    if (rule === 'Trabaja en una organizaciÃ³n') return { campo: 'situacion_laboral_actual', es: 'Empleado en OrganizaciÃ³n' };
    if (['institucion_posgrado_cursado', 'financiamiento_posgrado_cursado', 'nivel_posgrado_cursado', 'nombre_programa_cursado'].includes(field)) return { campo: 'ha_realizado_posgrado', es: 'SI' };
    if (['area_interes_posgrado', 'institucion_optaria_posgrado', 'financiamiento_posgrado_futuro'].includes(field)) return { campo: 'interes_futuro_posgrado', es: 'SI' };
    if (['origen_emprendimiento', 'tipo_entregable_negocio', 'financiamiento_negocio', 'satisfaccion_negocio', 'importancia_formacion_negocio'].includes(field)) return { campo: 'situacion_laboral_actual', es: 'Emprendimiento Propio' };
    if (['empresa_trabajo_actual', 'rubro_empresa_trabajo', 'otro_rubro_trabajo', 'sector_empresa_trabajo', 'departamento_trabajo', 'area_empresa_trabajo', 'otra_area_trabajo', 'cargo_actual', 'otro_cargo_actual', 'antiguedad_trabajo_actual', 'remuneracion_mensual', 'medio_obtencion_trabajo', 'pertinencia_laboral_carrera', 'es_primer_empleo'].includes(field)) return { campo: 'situacion_laboral_actual', es: 'Empleado en OrganizaciÃ³n' };
    if (rule === 'SegÃºn ruta y calidad registradas; consultar bases' || field === 'ha_realizado_posgrado') return undefined;
    return undefined;
}

function typeOf(item: (typeof dataDictionary)[number]): PreguntaInstrumento['tipo'] {
    if (item.id === 'edad') return 'numero';
    if (item.tipo === 'selecciÃ³n mÃºltiple') return 'opciones';
    if (item.nivel === 'cuantitativo') return 'numero';
    if (item.nivel === 'ordinal' || item.tipo === 'binaria' || item.tipo === 'escala ordinal') return 'opcion';
    return 'texto';
}

/** Builds a draftable immutable snapshot from the existing statistical dictionary. */
export function instrumentoDesdeDiccionario(poblacion: PoblacionEncuesta, consentimientoVersion: string): DefinicionInstrumento {
    if (!consentimientoVersion.trim() || consentimientoVersion.length > 80) throw new Error('Indica una versiÃ³n de consentimiento vÃ¡lida.');
    const scales = poblacion === 'encuesta_titulados' ? graduateScales : Object.fromEntries(
        [...employerScales, 'participacion_plan_estrategico'].map(field => [field, 'empleador' as const]),
    );
    const preguntas: PreguntaInstrumento[] = dataDictionary
        .filter(item => item.encuesta === poblacion && item.encabezados_excel.length > 0 && !privados.has(item.id))
        .map(item => {
            const tipo = typeOf(item);
            const opciones = ['opcion', 'opciones'].includes(tipo)
                ? item.categorias.filter(category => !category.startsWith('CategorÃ­as declaradas'))
                    .map(valor => {
                        const code = item.id in scales ? codigoOrdinal(valor, scales[item.id]) : null;
                        return { valor, etiqueta: valor, ...(code === null ? {} : { codigoOrdinal: code }) };
                    })
                : [];
            const unit = item.id === 'anios_vida_profesional' ? 'aÃ±os' : item.id === 'tiempo_desempleado' ? 'meses' : undefined;
            const futureFundingOptions = item.id === 'financiamiento_posgrado_futuro' ? [
                ['RECURSOS_PROPIOS', 'Recursos propios'], ['BECA_TOTAL', 'Beca total'], ['BECA_PARCIAL', 'Beca parcial'],
                ['CREDITO_EDUCATIVO', 'CrÃ©dito educativo'], ['FINANCIAMIENTO_EMPLEADOR', 'Financiamiento del empleador'],
                ['APOYO_INSTITUCIONAL', 'Apoyo institucional'], ['APOYO_FAMILIAR', 'Apoyo familiar'],
                ['OTRO', 'Otro'], ['NO_DECIDIDO', 'AÃºn no lo he decidido'],
            ].map(([codigo, etiqueta]) => ({ codigo, valor: codigo, etiqueta, ...(codigo === 'NO_DECIDIDO' ? { excluyente: true } : {}) })) : opciones;
            return {
                campo: item.id,
                etiqueta: item.nombre,
                preguntaOriginal: item.pregunta_original,
                tipo: item.id === 'financiamiento_posgrado_futuro' ? 'opciones' : tipo,
                nivel: item.nivel === 'cuantitativo' ? 'cuantitativo' : item.nivel === 'ordinal' ? 'ordinal' : 'nominal',
                obligatoria: obligatorias[poblacion].has(item.id),
                opciones: futureFundingOptions,
                ...(item.id === 'financiamiento_posgrado_futuro' ? { origen: 'ampliacion_c4' as const, aprobacionAcademica: 'pendiente' as const, preguntaOriginal: 'Â¿QuÃ© fuentes de financiamiento considerarÃ­a para realizar estudios de posgrado en el futuro?' } : {}),
                ...(visibility(item.id, item.aplicabilidad) ? { visibleCuando: visibility(item.id, item.aplicabilidad) } : {}),
                ...(unit ? { unidad: unit } : {}),
                ...(item.id === 'edad' ? { validacion: { entero: true, minimo: 0 } } : tipo === 'numero' ? { validacion: { minimo: 0, unidad: unit } } : {}),
                ...(tipo === 'texto' ? { maxCaracteres: 2000 } : {}),
            };
        });
    if (poblacion === 'encuesta_titulados') {
        const interest = { campo: 'interes_futuro_posgrado', es: 'SI' } as const;
        preguntas.push({ campo: 'nivel_posgrado_deseado', etiqueta: 'Nivel de posgrado deseado', preguntaOriginal: 'Â¿QuÃ© nivel de formaciÃ³n de posgrado le gustarÃ­a cursar en el futuro?', tipo: 'opcion', nivel: 'ordinal', obligatoria: false, visibleCuando: interest, origen: 'ampliacion_c4', aprobacionAcademica: 'pendiente', opciones: [
            ['DIPLOMADO', 'Diplomado'], ['ESPECIALIDAD', 'Especialidad'], ['MAESTRIA', 'MaestrÃ­a'], ['DOCTORADO', 'Doctorado'], ['OTRO', 'Otro'], ['NO_DECIDIDO', 'AÃºn no lo he decidido'],
        ].map(([codigo, etiqueta]) => ({ codigo, valor: codigo, etiqueta })) });
        preguntas.push({ campo: 'interes_credito_educativo', etiqueta: 'DisposiciÃ³n a solicitar crÃ©dito educativo', preguntaOriginal: 'Â¿EstarÃ­a dispuesto a solicitar un crÃ©dito educativo para financiar sus estudios de posgrado?', tipo: 'opcion', nivel: 'nominal', obligatoria: false, visibleCuando: interest, origen: 'ampliacion_c4', aprobacionAcademica: 'pendiente', opciones: [
            { codigo: 'SI', valor: 'SI', etiqueta: 'SÃ­' }, { codigo: 'NO', valor: 'NO', etiqueta: 'No' }, { codigo: 'TAL_VEZ', valor: 'TAL_VEZ', etiqueta: 'Tal vez' },
        ] });
    }
    const preguntasVisibles = preguntas.map(question => ({
        ...question,
        etiqueta: textoVisible(question.etiqueta),
        preguntaOriginal: textoVisible(question.preguntaOriginal),
        opciones: question.opciones.map(option => ({ ...option, etiqueta: textoVisible(option.etiqueta) })),
    }));
    return { poblacion, versionEsquema: 1, preguntas: preguntasVisibles, consentimientoVersion };
}

export function assertInstrumentDefinition(value: unknown): asserts value is DefinicionInstrumento {
    if (!value || typeof value !== 'object') throw new Error('La definiciÃ³n del instrumento es invÃ¡lida.');
    const definition = value as Partial<DefinicionInstrumento>;
    if (!['encuesta_titulados', 'encuesta_empleadores'].includes(String(definition.poblacion)) ||
        definition.versionEsquema !== 1 || !Array.isArray(definition.preguntas) || !definition.preguntas.length ||
        typeof definition.consentimientoVersion !== 'string' || !definition.consentimientoVersion.trim()) {
        throw new Error('La definiciÃ³n del instrumento no tiene poblaciÃ³n, preguntas o consentimiento vÃ¡lidos.');
    }
}
