import { codigoOrdinal } from '../dataMappers';
import { dataDictionary } from '../dataDictionary';
import { employerScales, graduateScales } from '../importPipeline';
import type { DefinicionInstrumento, PoblacionEncuesta, PreguntaInstrumento, ReglaVisibilidad } from './tipos';

const privados = new Set(['correo_electronico', 'email_contacto', 'telefono_contacto', 'linkedin_url']);
const obligatorias: Record<PoblacionEncuesta, Set<string>> = {
    encuesta_titulados: new Set(['anios_vida_profesional', 'situacion_laboral_actual', 'sector_empresa_trabajo']),
    encuesta_empleadores: new Set(['nombre_empresa', 'tipo_organizacion', 'confianza_carrera_formadora']),
};

function visibility(field: string, rule: string): ReglaVisibilidad | undefined {
    if (rule === 'Formación complementaria = Sí') return { campo: 'ha_realizado_posgrado', es: 'SI' };
    if (rule === 'Interés en posgrado = Sí') return { campo: 'interes_futuro_posgrado', es: 'SI' };
    if (rule === 'Trabaja en una organización') return { campo: 'situacion_laboral_actual', es: 'Empleado en Organización' };
    if (rule === 'Según ruta y calidad registradas; consultar bases' || field === 'ha_realizado_posgrado') return undefined;
    return undefined;
}

function typeOf(item: (typeof dataDictionary)[number]): PreguntaInstrumento['tipo'] {
    if (item.tipo === 'selección múltiple') return 'opciones';
    if (item.nivel === 'cuantitativo') return 'numero';
    if (item.nivel === 'ordinal' || item.tipo === 'binaria' || item.tipo === 'escala ordinal') return 'opcion';
    return 'texto';
}

/** Builds a draftable immutable snapshot from the existing statistical dictionary. */
export function instrumentoDesdeDiccionario(poblacion: PoblacionEncuesta, consentimientoVersion: string): DefinicionInstrumento {
    if (!consentimientoVersion.trim() || consentimientoVersion.length > 80) throw new Error('Indica una versión de consentimiento válida.');
    const scales = poblacion === 'encuesta_titulados' ? graduateScales : Object.fromEntries(
        [...employerScales, 'participacion_plan_estrategico'].map(field => [field, 'empleador' as const]),
    );
    const preguntas: PreguntaInstrumento[] = dataDictionary
        .filter(item => item.encuesta === poblacion && !privados.has(item.id))
        .map(item => {
            const tipo = typeOf(item);
            const opciones = ['opcion', 'opciones'].includes(tipo)
                ? item.categorias.filter(category => !category.startsWith('Categorías declaradas'))
                    .map(valor => {
                        const code = item.id in scales ? codigoOrdinal(valor, scales[item.id]) : null;
                        return { valor, etiqueta: valor, ...(code === null ? {} : { codigoOrdinal: code }) };
                    })
                : [];
            const unit = item.id === 'anios_vida_profesional' ? 'años' : item.id === 'tiempo_desempleado' ? 'meses' : undefined;
            return {
                campo: item.id,
                etiqueta: item.nombre,
                preguntaOriginal: item.pregunta_original,
                tipo,
                nivel: item.nivel === 'cuantitativo' ? 'cuantitativo' : item.nivel === 'ordinal' ? 'ordinal' : 'nominal',
                obligatoria: obligatorias[poblacion].has(item.id),
                opciones,
                ...(visibility(item.id, item.aplicabilidad) ? { visibleCuando: visibility(item.id, item.aplicabilidad) } : {}),
                ...(unit ? { unidad: unit } : {}),
                ...(tipo === 'texto' ? { maxCaracteres: 2000 } : {}),
            };
        });
    return { poblacion, versionEsquema: 1, preguntas, consentimientoVersion };
}

export function assertInstrumentDefinition(value: unknown): asserts value is DefinicionInstrumento {
    if (!value || typeof value !== 'object') throw new Error('La definición del instrumento es inválida.');
    const definition = value as Partial<DefinicionInstrumento>;
    if (!['encuesta_titulados', 'encuesta_empleadores'].includes(String(definition.poblacion)) ||
        definition.versionEsquema !== 1 || !Array.isArray(definition.preguntas) || !definition.preguntas.length ||
        typeof definition.consentimientoVersion !== 'string' || !definition.consentimientoVersion.trim()) {
        throw new Error('La definición del instrumento no tiene población, preguntas o consentimiento válidos.');
    }
}
