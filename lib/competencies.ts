import { codigoOrdinal, normalizarTexto } from './dataMappers';
import { cleanString, employerScales, normalizarSituacion, splitSelections, type Row } from './importPipeline';
import { calcularEstadisticasUnivariadas } from './statistics';
import { fieldLabel } from './surveyFields';
import { summarizeThemesForField, emergingRules, type ThemeField } from './emergingAreas';

export type GraduateScope = 'experiencia' | 'todos';
const object = (value: unknown): Row => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const graduateCategories = ['Totalmente en desacuerdo', 'En desacuerdo', 'De acuerdo', 'Totalmente de acuerdo'];
const employerCategories = ['Totalmente en desacuerdo', 'Parcialmente de acuerdo', 'Totalmente de acuerdo'];
const employerFindingFields = ['evidencia_competencias_laborales', 'valores_etica_responsabilidad', 'consulta_procesos_autoevaluacion'];

/** Distribución íntegra del instrumento empleador; No sabe forma parte de la base, no de los vacíos. */
export function summarizeEmployerFinding(rows: Row[], campo: string) {
    const labels = ['Totalmente de acuerdo', 'Parcialmente de acuerdo', 'Totalmente en desacuerdo', 'No sabe'];
    const counts = new Map(labels.map(label => [label, 0]));
    let sinRespuesta = 0, invalida = 0;
    for (const row of rows) {
        const original = object(row.respuestas_originales);
        const value = Object.hasOwn(original, campo) ? original[campo] : row[campo];
        const normalized = normalizarTexto(value);
        const category = normalized === 'totalmente de acuerdo' ? labels[0]
            : normalized === 'parcialmente de acuerdo' ? labels[1]
            : normalized === 'totalmente en desacuerdo' || normalized === 'totalmente desacuerdo' ? labels[2]
            : normalized === 'no sabe' ? labels[3] : null;
        if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
        else if (!cleanString(value)) sinRespuesta++;
        else invalida++;
    }
    const total = rows.length;
    const categorias = labels.map(nombre => ({ nombre, cantidad: counts.get(nombre) ?? 0, porcentaje: total ? Number(((counts.get(nombre) ?? 0) / total * 100).toFixed(2)) : 0 }));
    const acuerdo = (counts.get(labels[0]) ?? 0) + (counts.get(labels[1]) ?? 0);
    return { campo, titulo: fieldLabel(campo), base: total, total, sinRespuesta, invalida, noSabe: counts.get(labels[3]) ?? 0, opinionesDefinidas: total - (counts.get(labels[3]) ?? 0) - sinRespuesta - invalida, acuerdo, porcentajeAcuerdo: total ? Number((acuerdo / total * 100).toFixed(2)) : 0, categorias,
        interpretacion: `El acuerdo total o parcial es de ${acuerdo} de ${total} empleadores (${total ? (acuerdo / total * 100).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0,00'} %); “No sabe” se conserva en la distribución completa.` };
}
export const hasWorkExperience = (row: Row) => {
    const status = normalizarSituacion(row.situacion_laboral_actual);
    return status === 'Empleado en Organización' || status === 'Emprendimiento Propio' ||
        normalizarTexto(row.ha_trabajado_antes) === 'si' ||
        (typeof row.anios_vida_profesional_normalizados === 'number' && Number.isFinite(row.anios_vida_profesional_normalizados) && row.anios_vida_profesional_normalizados > 0);
};

export function summarizeRating(rows: Row[], campo: string, fuente: 'Titulados' | 'Empleadores') {
    const isEmployer = fuente === 'Empleadores';
    const labels = isEmployer ? employerCategories : graduateCategories;
    const counts = labels.map(() => 0);
    const excluded = { sinRespuesta: 0, noSabe: 0, noAplica: 0, invalida: 0, rutaDesconocida: 0 };
    for (const row of rows) {
        const state = object(object(row.calidad_datos)[campo]).estado;
        if (campo === 'pertinencia_laboral_carrera' && normalizarSituacion(row.situacion_laboral_actual) !== 'Empleado en Organización') { excluded.noAplica++; continue; }
        if (state === 'no_aplica') { excluded.noAplica++; continue; }
        if (state === 'ruta_desconocida') { excluded.rutaDesconocida++; continue; }
        const originals = object(row.respuestas_originales);
        const original = Object.hasOwn(originals, campo) ? originals[campo] : row[campo];
        if (normalizarTexto(original) === 'no sabe' || state === 'no_sabe') { excluded.noSabe++; continue; }
        if (state === 'invalida') { excluded.invalida++; continue; }
        const nativeCode = object(row.codigos_ordinales)[campo];
        let code = codigoOrdinal(original, isEmployer ? 'empleador' : 'acuerdo');
        // El instrumento empleador escribe "Totalmente desacuerdo"; se acepta
        // también la variante gramatical, conservando su significado de código 1.
        if (code === null && isEmployer && normalizarTexto(original) === 'totalmente en desacuerdo') code = 1;
        if (code === null && typeof nativeCode === 'number' && Number.isInteger(nativeCode) && nativeCode >= 1 && nativeCode <= labels.length) code = nativeCode;
        if (code === null) {
            if (original == null || cleanString(original) === '') excluded.sinRespuesta++;
            else excluded.invalida++;
            continue;
        }
        counts[code - 1]++;
    }
    const values = counts.flatMap((count, i) => Array<number>(count).fill(i + 1));
    const stats = calcularEstadisticasUnivariadas(values);
    const disagree = counts.slice(0, isEmployer ? 1 : 2).reduce((a, b) => a + b, 0);
    return {
        campo, titulo: fieldLabel(campo), fuente, base: rows.length, maximo: labels.length,
        validas: stats.total, media: stats.total ? stats.media : null,
        mediana: stats.total ? stats.mediana : null,
        desviacion: stats.total > 1 ? stats.desviacionEstandar : null,
        desacuerdo: disagree, porcentajeDesacuerdo: stats.total ? disagree / stats.total * 100 : null,
        ...excluded,
        categorias: labels.map((nombre, i) => ({ nombre, codigo: i + 1, cantidad: counts[i], porcentaje: stats.total ? counts[i] / stats.total * 100 : 0 })),
    };
}
export type RatingSummary = ReturnType<typeof summarizeRating>;

export type MultipleSummary = {
    campo: string; titulo: string; fuente: string; base: number; respondieron: number;
    sinRespuesta: number; noAplica: number; sinClasificar: number;
    totalSelecciones: number; interpretacion?: string;
    opciones: { nombre: string; cantidad: number; porcentaje: number }[];
};

const curricularImprovementName = (value: string) => {
    const key = normalizarTexto(value);
    if (key.startsWith('actualizacion constante del plan de estudios')) return 'Actualización constante del plan de estudios';
    if (key.startsWith('mayor relacionamiento del estudiante con las empresas')) return 'Mayor vinculación con empresas mediante prácticas';
    if (key.startsWith('mayor integracion de la teoria')) return 'Integración de teoría y práctica';
    if (key.startsWith('ofrecimiento de mas opciones de especializacion')) return 'Más opciones de especialización';
    if (key.startsWith('incremento de actividades extracurriculares')) return 'Incremento de actividades extracurriculares';
    if (key.startsWith('la distribucion de horarios')) return 'Distribución de horarios';
    return cleanString(value);
};

function interpretCurricularImprovements(options: MultipleSummary['opciones'], respondieron: number) {
    if (!options.length || !respondieron) return 'No hay respuestas válidas para interpretar las mejoras curriculares.';
    const pct = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const phrase = (name: string) => {
        const key = normalizarTexto(name);
        if (key.startsWith('actualizacion constante')) return 'actualización constante del plan de estudios';
        if (key.startsWith('mayor vinculacion')) return 'una mayor vinculación con empresas';
        if (key.startsWith('integracion de teoria')) return 'una mayor integración entre teoría y práctica';
        if (key.startsWith('mas opciones')) return 'más opciones de especialización';
        if (key.startsWith('incremento de actividades')) return 'más actividades extracurriculares';
        if (key.startsWith('distribucion de horarios')) return 'una mejor distribución de horarios';
        return name.toLocaleLowerCase('es-BO');
    };
    const ranked = options.slice(0, 3);
    const first = ranked[0];
    const lead = normalizarTexto(first.nombre).startsWith('actualizacion constante')
        ? `La ${phrase(first.nombre)} constituye la principal demanda de los titulados`
        : `La principal demanda de los titulados es ${phrase(first.nombre)}`;
    const detail = `, con ${first.cantidad} de ${respondieron} respuestas (${pct(first.porcentaje)} %)`;
    if (ranked.length === 1) return `${lead}${detail}.`;
    if (ranked.length === 2) return `${lead}${detail}, seguida de ${phrase(ranked[1].nombre)} (${pct(ranked[1].porcentaje)} %).`;
    return `${lead}${detail}, seguida de ${phrase(ranked[1].nombre)} (${pct(ranked[1].porcentaje)} %) y ${phrase(ranked[2].nombre)} (${pct(ranked[2].porcentaje)} %).`;
}

export function summarizeSelections(rows: Row[], campo: string): MultipleSummary {
    const counts = new Map<string, { nombre: string; cantidad: number }>();
    let respondieron = 0, noAplica = 0;
    for (const row of rows) {
        if (['no_aplica', 'ruta_desconocida'].includes(String(object(object(row.calidad_datos)[campo]).estado))) { noAplica++; continue; }
        const structured = object(row.selecciones_multiples)[campo];
        const value = Array.isArray(structured) ? structured : object(row.respuestas_originales)[campo] ?? row[campo];
        const options = splitSelections(value);
        if (!options.length) continue;
        respondieron++;
        // Una persona solo cuenta una vez por opción, aunque cambien acentos o espacios.
        const seen = new Set<string>();
        for (const option of options) {
            const displayName = campo === 'aspectos_mejora' ? curricularImprovementName(option) : cleanString(option);
            const key = normalizarTexto(displayName);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            const entry = counts.get(key) ?? { nombre: displayName, cantidad: 0 };
            entry.cantidad++; counts.set(key, entry);
        }
    }
    const opciones = [...counts.values()].sort((a, b) => b.cantidad - a.cantidad)
        .map(r => ({ ...r, porcentaje: respondieron ? Number((r.cantidad / respondieron * 100).toFixed(2)) : 0 }));
    const totalSelecciones = opciones.reduce((sum, row) => sum + row.cantidad, 0);
    return {
        campo, titulo: fieldLabel(campo), fuente: 'Titulados', base: rows.length,
        respondieron, noAplica, sinRespuesta: rows.length - respondieron - noAplica, sinClasificar: 0,
        totalSelecciones, interpretacion: campo === 'aspectos_mejora' ? interpretCurricularImprovements(opciones, respondieron) : undefined,
        opciones,
    };
}

// Clasificación reproducible de menciones, no de suficiencia ni de brechas.
// Una respuesta puede pertenecer a varios temas. No se publican textos individuales.
export const themeRules = emergingRules.map(r => ({ ...r, pattern: r.patron }));
const skillThemeRules = [
    { nombre: 'Comunicación efectiva', pattern: /\b(comunicacion|comunicativas|comunicarse|communication|expresion|presentacion de ideas|asertiva)\b/ },
    { nombre: 'Trabajo en equipo', pattern: /\b(trabajo en equipo|trabajar en equipo|trabajo en grupo|equipos interdisciplinarios|colaboracion|colaborativo|colaborativa)\b/ },
    { nombre: 'Liderazgo', pattern: /\b(liderazgo|liderar|lider)\b/ },
    { nombre: 'Pensamiento crítico', pattern: /\b(pensamiento critico|criterio tecnico|criterio profesional)\b/ },
    { nombre: 'Resolución de problemas', pattern: /\b(resolucion de problemas|resolver problemas|solucion de problemas|solucionar problemas|diagnostico|analisis de problemas)\b/ },
    { nombre: 'Adaptabilidad', pattern: /\b(adaptacion|adaptabilidad|adaptarse|versatilidad|flexibilidad)\b/ },
    { nombre: 'Responsabilidad y ética', pattern: /\b(responsabilidad|responsable|compromiso|confiabilidad|disciplina|etica|etico|honestidad)\b/ },
    { nombre: 'Creatividad e innovación', pattern: /\b(creatividad|creativo|innovacion|innovar|diseno de soluciones)\b/ },
    { nombre: 'Aprendizaje continuo e iniciativa', pattern: /\b(aprendizaje|aprender|autoaprendizaje|autodidacta|formacion continua|actualizacion|iniciativa|proactividad|investigacion)\b/ },
    { nombre: 'Inteligencia artificial', pattern: /\b(ia|inteligencia artificial|machine learning|deep learning|aprendizaje automatico)\b/ },
    { nombre: 'Desarrollo de software', pattern: /\b(software|programacion|desarrollo web|desarrollo movil|python|java|javascript|typescript|react|angular|flutter|spring|net)\b/ },
    { nombre: 'Datos y bases de datos', pattern: /\b(datos|data|sql|bases de datos|base de datos|power bi|tableau)\b/ },
    { nombre: 'Seguridad informática', pattern: /\b(seguridad|ciberseguridad|cybersecurity)\b/ },
    { nombre: 'Redes e infraestructura', pattern: /\b(redes|infraestructura|servidores|linux|telecomunicaciones)\b/ },
    { nombre: 'Nube y DevOps', pattern: /\b(nube|cloud|aws|azure|gcp|devops|docker|kubernetes|ci cd)\b/ },
    { nombre: 'Gestión de proyectos', pattern: /\b(gestion de proyectos|scrum|agil|agiles|kanban|planificacion)\b/ },
    { nombre: 'Comunicación', pattern: /\b(comunicacion|comunicativas|comunicarse|communication)\b/ },
    { nombre: 'Trabajo en equipo', pattern: /\b(trabajo en equipo|trabajar en equipo|colaboracion|colaborativo|colaborativa)\b/ },
    { nombre: 'Análisis y resolución de problemas', pattern: /\b(analisis|analitico|analitica|resolucion de problemas|resolver problemas|solucion de problemas|pensamiento critico)\b/ },
    { nombre: 'Aprendizaje y adaptación', pattern: /\b(aprendizaje|aprender|adaptacion|adaptabilidad|autodidacta|actualizacion continua)\b/ },
    { nombre: 'Ética y responsabilidad', pattern: /\b(etica|etico|responsabilidad|responsable|honestidad)\b/ },
    { nombre: 'Liderazgo', pattern: /\b(liderazgo|liderar|lider)\b/ },
];
const activeSkillThemeRules = skillThemeRules.filter(rule => !new Set(['comunicacion','trabajo en equipo','liderazgo','analisis y resolucion de problemas','aprendizaje y adaptacion','etica y responsabilidad']).has(normalizarTexto(rule.nombre)));

export function summarizeThemes(rows: Row[], campo: string): MultipleSummary {
    if (!['areas_emergentes_importantes', 'herramientas_tecnologicas_demandadas'].includes(campo)) {
        let respondieron = 0, sinClasificar = 0;
        const counts = activeSkillThemeRules.map(() => 0);
        for (const row of rows) {
            const value = cleanString(object(row.respuestas_originales)[campo] ?? row[campo]);
            if (!value) continue;
            respondieron++;
            const text = normalizarTexto(value);
            let matched = false;
            activeSkillThemeRules.forEach((rule, i) => { if (rule.pattern.test(text)) { counts[i]++; matched = true; } });
            if (!matched) sinClasificar++;
        }
        return { campo, titulo: fieldLabel(campo), fuente: 'Empleadores', base: rows.length, respondieron, totalSelecciones: counts.reduce((a,b)=>a+b,0), sinRespuesta: rows.length-respondieron, noAplica:0, sinClasificar,
            opciones: activeSkillThemeRules.map((r,i)=>({nombre:r.nombre,cantidad:counts[i],porcentaje:respondieron?counts[i]/respondieron*100:0})).filter(r=>r.cantidad>0) };
    }
    const field = campo as ThemeField;
    const s = summarizeThemesForField(rows, field);
    return { campo, titulo: fieldLabel(campo), fuente: 'Empleadores', base: s.total, respondieron: s.validas,
        totalSelecciones: s.totalSelecciones, sinRespuesta: s.sinRespuesta, noAplica: s.invalidas, sinClasificar: s.sinCoincidencia,
        interpretacion: s.interpretacion,
        opciones: s.categorias.filter(c => c.cantidad > 0).map(c => ({ nombre: c.nombre, cantidad: c.cantidad, porcentaje: c.porcentaje })) };
}

const graduateItems = ['satisfaccion_global_carrera', 'concordancia_formacion_requerimientos', 'pertinencia_laboral_carrera'];
const selectionItems = ['aspectos_mejora', 'aspectos_utilidad', 'asignaturas_ventaja_competitiva', 'asignaturas_menos_utiles'];
const employerProfileItems = new Set(['confianza_carrera_formadora', 'consistencia_titulo_competencias', 'conocimiento_perfil_egreso', 'coherencia_perfil_desempeno', 'formacion_desempeno_destacado', 'incorporacion_necesidades_practicas', 'evidencia_competencias_laborales', 'valores_etica_responsabilidad']);

export function resumirCompetencias(titulados: Row[], empleadores: Row[], scope: GraduateScope = 'experiencia') {
    const experienced = titulados.filter(hasWorkExperience);
    const graduates = scope === 'experiencia' ? experienced : titulados;
    const employerRatings = employerScales.map(field => summarizeRating(empleadores, field, 'Empleadores'));
    return {
        scope, totalTitulados: titulados.length, conExperiencia: experienced.length,
        tituladosAnalizados: graduates.length, totalEmpleadores: empleadores.length,
        titulados: graduateItems.map(field => summarizeRating(graduates, field, 'Titulados')),
        mejoras: selectionItems.map(field => summarizeSelections(graduates, field)),
        perfilEmpleadores: employerRatings.filter(r => employerProfileItems.has(r.campo)),
        vinculacion: employerRatings.filter(r => !employerProfileItems.has(r.campo)),
        demanda: ['areas_emergentes_importantes', 'herramientas_tecnologicas_demandadas', 'habilidades_fundamentales'].map(field => summarizeThemes(empleadores, field)),
        hallazgosI315: employerFindingFields.slice(0, 2).map(field => summarizeEmployerFinding(empleadores, field)),
        habilidadesBlandas: summarizeThemes(empleadores, 'habilidades_fundamentales'),
        consultaAutoevaluacion: summarizeEmployerFinding(empleadores, employerFindingFields[2]),
        redEgresados: summarizeSelections(titulados, 'interes_red_contactos'),
    };
}
export type CompetencySummary = ReturnType<typeof resumirCompetencias>;

export function exportCompetencies(s: CompetencySummary) {
    const items = [...s.titulados, ...s.perfilEmpleadores, ...s.vinculacion];
    return {
        estadisticas: items.map(r => ({
            campo: r.campo, pregunta: r.titulo, fuente: r.fuente,
            base: r.base, validas: r.validas, escala_maxima: r.maximo,
            media: r.media, mediana: r.mediana, desviacion_muestral: r.desviacion,
            desacuerdo: r.desacuerdo, porcentaje_desacuerdo: r.porcentajeDesacuerdo,
            sin_respuesta: r.sinRespuesta, no_sabe: r.noSabe, no_aplica: r.noAplica,
            invalida: r.invalida, ruta_desconocida: r.rutaDesconocida,
            poblacion: r.fuente === 'Titulados' ? s.scope : 'Todas las respuestas de empleadores',
        })),
        categorias: items.flatMap(r => r.categorias.map(c => ({ fuente: r.fuente, pregunta: r.titulo, campo: r.campo, ...c, base_valida: r.validas, escala_maxima: r.maximo }))),
        selecciones: s.mejoras.flatMap(r => r.opciones.map(o => ({ pregunta: r.titulo, ...o, base_respondieron: r.respondieron, sin_respuesta: r.sinRespuesta, fuera_ruta: r.noAplica }))),
        temas: s.demanda.flatMap(r => r.opciones.map(o => ({ pregunta: r.titulo, ...o, base_respondieron: r.respondieron, sin_clasificar: r.sinClasificar, metodo: 'Menciones por palabras clave; no mide suficiencia.' }))),
        metodologia: [
            { indicador: 'Población titulados', valor: s.scope === 'experiencia' ? 'Experiencia laboral declarada' : 'Todos, como contexto' },
            { indicador: 'Titulados analizados', valor: s.tituladosAnalizados },
            { indicador: 'Respuestas de empleadores', valor: s.totalEmpleadores },
            { indicador: 'Escalas', valor: 'Titulados: acuerdo 1-4. Empleadores: acuerdo 1-3. No sabe sin puntaje.' },
            { indicador: 'Estadísticos', valor: 'Índices ordinales descriptivos; desviación muestral; vacía si n < 2. No son niveles de dominio.' },
            { indicador: 'Selección múltiple y temas', valor: 'Porcentajes sobre personas que respondieron la pregunta; pueden sumar más de 100%.' },
            { indicador: 'Alcance', valor: 'No hay evaluación individual de suficiencia por hard/soft skill ni mediciones pareadas requerido/recibido; no se calcula una brecha numérica.' },
            ...s.demanda.map(r => ({ indicador: `Base temática: ${r.titulo}`, valor: `${r.respondieron} respondieron; ${r.sinRespuesta} sin respuesta; ${r.sinClasificar} sin coincidencia en el catálogo.` })),
            ...themeRules.map(r => ({ indicador: `Regla temática: ${r.nombre}`, valor: r.pattern.source })),
            ...emergingRules.map(r => ({ indicador: `Regla áreas emergentes: ${r.nombre}`, valor: r.patron.source })),
        ],
    };
}
