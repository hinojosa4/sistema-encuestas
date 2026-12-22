import { codigoOrdinal } from '../dataMappers';
import { instrumentoDesdeDiccionario } from './instrumentos';
import type { DefinicionInstrumento, OpcionInstrumento, PreguntaInstrumento } from './tipos';

const categories: Record<string, string[]> = {
    tipo_organizacion: ['Privado', 'Público'],
    tamano_organizacion: ['Micro (hasta 10 funcionarios)', 'Pequeña (entre 11 a 30 funcionarios)', 'Mediana (entre 31 a 99 funcionarios)', 'Grande (100 funcionarios o más)'],
    rubro_sector: [
        'Análisis de datos / inteligencia de negocios', 'Banca y servicios financieros', 'Comercio y comercio electrónico',
        'Consultoría en sistemas / transformación digital', 'Desarrollo de software', 'Educación e investigación',
        'Industria y manufactura', 'Instituciones públicas / gobierno', 'Otros', 'Salud',
        'Seguridad informática / ciberseguridad', 'Servicios de tecnologías de información (TI)',
        'Soporte técnico y mantenimiento de sistemas', 'Startups o emprendimientos tecnológicos', 'Telecomunicaciones y redes',
    ],
    probabilidad_incorporacion_futura: [
        'No se tiene prevista la contratación actualmente', 'Sí',
        'Dependiendo del crecimiento o nuevos proyectos de la organización', 'Existe una alta probabilidad de contratación',
    ],
    nivel_formacion_demandado: ['Licenciatura', 'Diplomado', 'Especialidad', 'Maestría'],
    medio_convocatoria: [
        'Internet y Redes sociales', 'Medios escritos y audiovisuales', 'Oferta profesional personal', 'Otros',
        'Postulación competitiva (convocatorias públicas y privadas)', 'Recomendación de terceros',
    ],
    cargos_desempenados: [
        'Técnico', 'Analista', 'Especialista', 'Apoyo o asistencia tecnológica', 'Supervisor o coordinador',
        'Jefatura o gerencial', 'Consultor tecnológico', 'Docentes', 'Control de calidad de software',
    ],
};

const code = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
const likertFields = new Set([
    'confianza_carrera_formadora', 'consistencia_titulo_competencias', 'consulta_regular_opinion', 'conocimiento_perfil_egreso',
    'coherencia_perfil_desempeno', 'formacion_desempeno_destacado', 'incorporacion_necesidades_practicas',
    'evidencia_competencias_laborales', 'valores_etica_responsabilidad', 'participacion_evaluacion_desempeno',
    'vinculos_oportunidades_laborales', 'participacion_vinculacion_entorno', 'participacion_difusion_pasantias',
    'participacion_intercambio_conocimiento', 'consulta_retroalimentacion_plan', 'consulta_pertinencia_formacion',
    'busqueda_talento_umss', 'consulta_procesos_autoevaluacion',
]);
const optionFields = new Set(['tipo_organizacion', 'tamano_organizacion', 'rubro_sector', 'ha_contratado_sistemas', 'probabilidad_incorporacion_futura', 'nivel_formacion_demandado', 'medio_convocatoria', ...likertFields]);

function questionOptions(field: string, question: PreguntaInstrumento): OpcionInstrumento[] {
    if (field === 'ha_contratado_sistemas') return [{ valor: 'Sí', codigo: 'SI', etiqueta: 'Sí' }, { valor: 'No', codigo: 'NO', etiqueta: 'No' }];
    const values = categories[field] ?? (likertFields.has(field) ? question.opciones.map(option => option.valor) : []);
    return values.map(value => {
        const ordinal = likertFields.has(field) ? codigoOrdinal(value, 'empleador') : null;
        return { valor: value, codigo: code(value), etiqueta: value, ...(ordinal === null ? {} : { codigoOrdinal: ordinal }) };
    });
}

/** Demo-only snapshot of verifiable employer questions. No private contact fields or source rows. */
export function instrumentoEmpleadoresDemo(consentimientoVersion: string): DefinicionInstrumento {
    const source = instrumentoDesdeDiccionario('encuesta_empleadores', consentimientoVersion);
    const excluded = new Set(['correo_electronico', 'nombre_empresa']);
    const questions = source.preguntas.filter(question => !excluded.has(question.campo)).map(question => ({
        ...question,
        tipo: question.campo === 'cargos_desempenados' ? 'opciones' as const : optionFields.has(question.campo) ? 'opcion' as const : 'texto' as const,
        obligatoria: false,
        opciones: questionOptions(question.campo, question),
        origen: 'original_docente' as const,
        aprobacionAcademica: 'verificada' as const,
    }));
    return { ...source, preguntas: questions };
}

export const employerDemoSections = [
    { title: 'Organización', fields: ['tipo_organizacion', 'tamano_organizacion', 'rubro_sector'] },
    { title: 'Contratación y formación', fields: ['ha_contratado_sistemas', 'probabilidad_incorporacion_futura', 'nivel_formacion_demandado', 'medio_convocatoria'] },
    { title: 'Cargos y áreas de conocimiento', fields: ['cargos_desempenados', 'areas_emergentes_importantes', 'herramientas_tecnologicas_demandadas'] },
    { title: 'Competencias y habilidades', fields: ['habilidades_fundamentales', 'evidencia_competencias_laborales', 'valores_etica_responsabilidad'] },
    { title: 'Formación profesional', fields: ['confianza_carrera_formadora', 'consistencia_titulo_competencias', 'conocimiento_perfil_egreso', 'coherencia_perfil_desempeno', 'formacion_desempeno_destacado', 'incorporacion_necesidades_practicas'] },
    { title: 'Vinculación con la universidad', fields: ['consulta_regular_opinion', 'participacion_evaluacion_desempeno', 'vinculos_oportunidades_laborales', 'participacion_vinculacion_entorno', 'participacion_difusion_pasantias', 'participacion_intercambio_conocimiento', 'consulta_retroalimentacion_plan', 'consulta_pertinencia_formacion', 'busqueda_talento_umss', 'consulta_procesos_autoevaluacion'] },
] as const;
