import { normalizeStored, safeSpreadsheetValue, type Row } from './importPipeline';
import { exportCompetencies, resumirCompetencias, type GraduateScope } from './competencies';
import { resumirEmpleabilidad } from './employability';
import { filasCruceFinanciamiento, resumirFinanciamiento, resumirFormacion } from './postgraduate';
import { calcularDistribucionFrecuencias } from './statistics';
import { describirCuantitativa } from './statistics';
import { buildCrossAnalyses } from './crossAnalysis';
import { dataDictionary, variableCoverage } from './dataDictionary';
import { emergingRules, summarizeThemesForField } from './emergingAreas';
import { summarizeEmployerRoles } from './employerRoles';

export const REPORT_VERSION = '2026-12-19.4';
export type ReportCell = string | number | null;
export type ReportTable = { nombre: string; descripcion: string; columnas: string[]; filas: ReportCell[][] };
export type ReportParameters = { scope: GraduateScope; corte: number };

export function parseReportParameters(params: URLSearchParams): ReportParameters {
    const scope = params.get('scope') ?? 'experiencia';
    const value = params.get('corte') ?? '3';
    if (!['experiencia', 'todos'].includes(scope) || !/^\d{1,2}$/.test(value) || Number(value) > 30) throw new Error('INVALID_REPORT_PARAMETERS');
    return { scope: scope as GraduateScope, corte: Number(value) };
}

const cell = (value: unknown): ReportCell => value == null ? null : typeof value === 'number' ? Number.isFinite(value) ? value : null : String(value);
const round2 = (value: number | null) => value === null ? null : Number(value.toFixed(2));
const table = (nombre: string, descripcion: string, rows: Row[], fallback: string[] = []): ReportTable => {
    const columnas = [...new Set(rows.flatMap(r => Object.keys(r)))];
    return { nombre, descripcion, columnas: columnas.length ? columnas : fallback, filas: rows.map(r => columnas.map(k => cell(r[k]))) };
};

function sources(rows: Row[], tipo: string) {
    const groups = new Map<string, Row>();
    for (const r of rows) {
        const data = {
            tipo, archivo: cell(r.archivo_nombre) ?? 'Sin nombre registrado',
            sha256_archivo: cell(r.archivo_sha256), hoja: cell(r.hoja_origen),
            instrumento: cell(r.instrumento_origen), version_instrumento: cell(r.version_instrumento),
            version_mapeo: cell(r.version_mapeo), importacion_id: cell(r.importacion_id),
        };
        const key = JSON.stringify(data);
        const entry = groups.get(key) ?? { ...data, respuestas: 0 };
        entry.respuestas = Number(entry.respuestas) + 1; groups.set(key, entry);
    }
    return [...groups.values()];
}

export function buildReport(rawGraduates: Row[], rawEmployers: Row[], params: ReportParameters, generatedAt = new Date().toISOString(), customThemeCategories: { id: string; nombre: string; campo: 'areas_emergentes_importantes' | 'herramientas_tecnologicas_demandadas' }[] = []) {
    const g = rawGraduates.map(r => normalizeStored(r, 'encuesta_titulados'));
    const e = rawEmployers.map(r => normalizeStored(r, 'encuesta_empleadores'));
    const hu1 = resumirEmpleabilidad(g, params.corte, new Date(generatedAt).getUTCFullYear());
    const hu2 = resumirFormacion(g);
    const hu3 = resumirFinanciamiento(g);
    const hu4 = resumirCompetencias(g, e, params.scope);
    const curricularImprovements = hu4.mejoras.find(item => item.campo === 'aspectos_mejora');
    const exported = exportCompetencies(hu4);
    const c = hu3.chi;
    const experienceStats = describirCuantitativa(g.map(r => r.anios_vida_profesional_normalizados));
    const cruces = buildCrossAnalyses(g, e, true);
    const emerging = summarizeThemesForField(e, 'areas_emergentes_importantes', customThemeCategories.filter(c=>c.campo==='areas_emergentes_importantes'));
    const requestedTools = summarizeThemesForField(e, 'herramientas_tecnologicas_demandadas', customThemeCategories.filter(c=>c.campo==='herramientas_tecnologicas_demandadas'));
    const employerRoles = summarizeEmployerRoles(e);
    const tables: ReportTable[] = [
        table('Resumen', 'Indicadores y sus bases. Los ceros reales se conservan; ausencias numéricas quedan vacías.', [
            { indicador: 'Experiencia profesional: media (años)', valor: hu1.experiencia.total ? hu1.experiencia.media : null, base_valida: hu1.experiencia.total, excluidas: hu1.experienciaExcluidos },
            { indicador: 'Experiencia: mediana (años)', valor: hu1.experiencia.total ? hu1.experiencia.mediana : null, base_valida: hu1.experiencia.total },
            { indicador: 'Experiencia: desviación muestral', valor: hu1.experiencia.total > 1 ? hu1.experiencia.desviacionEstandar : null, base_valida: hu1.experiencia.total },
            { indicador: 'Ocupación actual (%)', valor: hu1.ocupacion.porcentaje, base_valida: hu1.ocupacion.validos, excluidas: hu1.ocupacion.excluidos },
            { indicador: 'Primer empleo temprano (%)', valor: hu1.insercion.porcentaje, base_valida: hu1.insercion.validos, excluidas: hu1.insercion.excluidos },
            { indicador: 'Cantidad de empleos desde la titulación: respuestas válidas', valor: hu1.cantidadEmpleos.validas, base_total: hu1.cantidadEmpleos.total, sin_respuesta: hu1.cantidadEmpleos.sinRespuesta },
            { indicador: 'Emprendimientos propios (%)', valor: hu1.emprendimientos.porcentaje, cantidad: hu1.emprendimientos.cantidad, base_total: hu1.emprendimientos.totalTitulados },
            { indicador: 'Interesados en posgrado', valor: hu2.interesados, base_valida: hu2.interesados + hu2.sinInteres, excluidas: hu2.interesNoUtilizable },
            { indicador: 'Concentración de dos áreas (%)', valor: hu2.concentracion.total ? hu2.concentracion.porcentaje : null, base_valida: hu2.concentracion.total },
            { indicador: 'Financiamiento con beca total/parcial (%)', valor: hu3.porcentajeBeca, base_valida: hu3.fuentesValidas },
            { indicador: 'Financiamiento histórico de estudios: interpretación', valor: hu3.interpretacion, base_valida: hu3.fuentesValidas },
            { indicador: 'Financiamiento futuro de estudios: respuestas válidas', valor: hu3.financiamientoFuturoValidas, base_total: g.length },
        ]),
        table('HU1_Ocupacion', 'Situaciones laborales reconocidas.', hu1.situaciones, ['nombre','cantidad','porcentaje']),
        table('HU1_Plazos', 'Plazos declarados hasta el primer empleo; no seguimiento de cohortes.', hu1.plazos, ['nombre','cantidad','porcentaje']),
        table('HU1_Cantidad_Empleos', 'Cantidad de empleos desde la titulación, incluyendo el actual si corresponde. “Más de 3 empleos” es una categoría abierta y no se convierte a un valor numérico. Base total, válida y sin respuesta.', [{
            base_total: hu1.cantidadEmpleos.total,
            respuestas_validas: hu1.cantidadEmpleos.validas,
            sin_respuesta: hu1.cantidadEmpleos.sinRespuesta,
            interpretacion: hu1.cantidadEmpleos.interpretacion,
        }], ['base_total','respuestas_validas','sin_respuesta','interpretacion']),
        table('HU1_Empleos_Frecuencias', 'Frecuencias absolutas y porcentajes sobre las respuestas válidas, conservando el orden ordinal. “Más de 3 empleos” se conserva como categoría abierta; no se calcula media.', hu1.cantidadEmpleos.distribucion, ['nombre','cantidad','porcentaje']),
        table('HU1_Negocio_Resumen', 'Indicadores generales de emprendimiento y bases válidas por pregunta, calculados solo entre quienes declararon emprendimiento propio. Spin-off se normaliza por separado de StartUp.', [
            { pregunta: 'Indicador general', total_emprendedores: hu1.emprendimientos.cantidad, respuestas_validas: hu1.emprendimientos.cantidad, sin_respuesta: null, interpretacion: `${hu1.emprendimientos.porcentaje?.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) ?? 'Sin datos'}% de ${hu1.emprendimientos.totalTitulados} titulados.` },
            ...(['origen', 'entregable', 'financiamiento', 'satisfaccion'] as const).map(key => ({
                pregunta: key,
                total_emprendedores: hu1.emprendimientos.cantidad,
                respuestas_validas: hu1.emprendimientos[key].validas,
                sin_respuesta: hu1.emprendimientos[key].sinRespuesta,
                interpretacion: hu1.emprendimientos[key].interpretacion,
            })),
            { pregunta: 'Spin-off históricos', total_emprendedores: hu1.emprendimientos.cantidad, respuestas_validas: hu1.emprendimientos.spinOffCount, sin_respuesta: null, interpretacion: hu1.emprendimientos.spinOffEstado },
        ], ['pregunta','total_emprendedores','respuestas_validas','sin_respuesta','interpretacion']),
        table('HU1_Negocio_Origen', 'Origen del emprendimiento entre emprendedores con respuesta válida. StartUp y Spin-off son categorías diferenciadas.', hu1.emprendimientos.origen.distribucion, ['nombre','cantidad','porcentaje']),
        table('HU1_Negocio_Entregable', 'Tipo de entregable entre emprendedores con respuesta válida.', hu1.emprendimientos.entregable.distribucion, ['nombre','cantidad','porcentaje']),
        table('HU1_Negocio_Financiamiento', 'Financiamiento del negocio entre emprendedores con respuesta válida.', hu1.emprendimientos.financiamiento.distribucion, ['nombre','cantidad','porcentaje']),
        table('HU1_Negocio_Satisfaccion', 'Satisfacción con el rendimiento del negocio entre emprendedores con respuesta válida.', hu1.emprendimientos.satisfaccion.distribucion, ['nombre','cantidad','porcentaje']),
        table('Sector_Cargos', 'Cargos desempeñados por titulados en organizaciones empleadoras. Selección múltiple; porcentaje sobre empleadores que respondieron, puede superar 100% acumulado.', employerRoles.distribucion.map(role => ({
            nombre: role.nombre, cantidad: role.cantidad, porcentaje: role.porcentaje,
            base_empleadores_respondieron: employerRoles.respondieron,
            selecciones_validas: employerRoles.seleccionesValidas,
        })), ['nombre','cantidad','porcentaje','base_empleadores_respondieron','selecciones_validas']),
        table('Sector_Cargos_Resumen', 'Bases y lectura dinámica de la pregunta de cargos desempeñados.', [{
            total_empleadores: employerRoles.totalEmpleadores, empleadores_respondieron: employerRoles.respondieron,
            sin_respuesta: employerRoles.sinRespuesta, selecciones_validas: employerRoles.seleccionesValidas,
            categorias_no_reconocidas: employerRoles.noReconocidas, interpretacion: employerRoles.interpretacion,
            nota: employerRoles.nota,
        }]),
        table('HU1_Desempleo', 'Tiempo acumulado sin empleo en meses. Los valores numéricos sin unidad se interpretan como meses según la convención metodológica de la Actividad III; años explícitos se convierten a meses. Cero se conserva; solo se excluyen vacíos e ininterpretables.', [{
            base_total: g.length,
            base_valida_meses: hu1.desempleo.total,
            excluidas_sin_unidad_o_invalidas: hu1.desempleoExcluidos,
            suma_meses: hu1.desempleoSuma,
            media_meses: hu1.desempleo.total ? hu1.desempleo.media : null,
            mediana_meses: hu1.desempleo.total ? hu1.desempleo.mediana : null,
            desviacion_muestral_meses: hu1.desempleo.total > 1 ? hu1.desempleo.desviacionEstandar : null,
            personas_cero_meses: hu1.desempleoCero.cantidad,
            porcentaje_cero_meses: hu1.desempleoCero.porcentaje,
            personas_menos_3_meses: hu1.desempleoMenosTres.cantidad,
            porcentaje_menos_3_meses: hu1.desempleoMenosTres.porcentaje,
        }], ['base_total','base_valida_meses','excluidas_sin_unidad_o_invalidas','suma_meses','media_meses','mediana_meses','desviacion_muestral_meses','personas_cero_meses','porcentaje_cero_meses','personas_menos_3_meses','porcentaje_menos_3_meses']),
        table('HU1_Sectores', 'Solo quienes trabajan en organización y declaran sector reconocido.', hu1.sectores, ['nombre','cantidad','porcentaje']),
        table('HU1_Experiencia', 'Grupos fijos; el corte exploratorio se exporta aparte.', hu1.experienciaGrupos, ['nombre','cantidad']),
        table('HU1_Experiencia_Frecuencias', 'Frecuencias de cada valor válido de experiencia en años; los valores numéricos sin unidad se interpretan como años. Los originales y motivos de exclusión permanecen en las respuestas fuente.', hu1.experienciaFrecuencias, ['nombre','cantidad','porcentaje']),
        table('HU1_Desempleo_Frecuencias', 'Frecuencias de meses de desempleo acumulado; números sin unidad se interpretan como meses según la convención de la Actividad III. No representa el tiempo hasta el primer empleo.', hu1.desempleoDistribucion, ['nombre','cantidad','porcentaje']),
        table('HU1_Antiguedad_Laboral', 'Intervalos ordinales declarados en el trabajo actual. No se calculan medias a partir de puntos medios.', hu1.antiguedadLaboral.distribucion.map(row => ({ ...row, base_valida: hu1.antiguedadLaboral.validas, base_total: hu1.antiguedadLaboral.total, sin_respuesta: hu1.antiguedadLaboral.sinRespuesta })), ['nombre','cantidad','porcentaje','base_valida','base_total','sin_respuesta']),
        table('Egreso_Distribucion', 'Años explícitos válidos; no se infieren desde la experiencia laboral. Base total de esta variable incluida en cada cohorte; orden cronológico.', [...hu1.cohortes].sort((a,b)=>Number(a.nombre)-Number(b.nombre)).map(row => ({ ...row, total_respuestas_validas: hu1.egreso.estadisticas.total })), ['nombre','cantidad','porcentaje','total_respuestas_validas']),
        table('Egreso_Ocupacion', 'Ocupación actual por cohorte entre quienes respondieron. No es seguimiento longitudinal.', hu1.ocupacionPorCohorte, ['anio','respuestas','ocupados','base','excluidos','porcentaje']),
        table('Egreso_Estadisticos', 'Diferencias entre años calendario; no antigüedad exacta desde una fecha de titulación.', [{
            anio_referencia: hu1.egreso.anioReferencia, base: hu1.egreso.estadisticas.total, excluidos: hu1.egreso.excluidos,
            media: hu1.egreso.estadisticas.total ? hu1.egreso.estadisticas.media : null,
            mediana: hu1.egreso.estadisticas.total ? hu1.egreso.estadisticas.mediana : null,
            desviacion_muestral: hu1.egreso.estadisticas.total>1 ? hu1.egreso.estadisticas.desviacionEstandar : null,
        }]),
        table('HU1_Corte', `Segmentación descriptiva con corte de ${params.corte} años. No identifica cargos.`, [
            { grupo: `Hasta ${params.corte} años`, cantidad: hu1.segmentacion.juniorCount, porcentaje: hu1.experiencia.total ? hu1.segmentacion.juniorPct : null },
            { grupo: `Más de ${params.corte} años`, cantidad: hu1.segmentacion.consolidadoCount, porcentaje: hu1.experiencia.total ? hu1.segmentacion.consolidadoPct : null },
        ]),
        table('HU2_Areas', 'Áreas declaradas solo entre interesados; porcentajes sobre quienes respondieron área.', hu2.areas, ['nombre','cantidad','porcentaje']),
        table('HU2_Niveles_Cursados', 'Antecedentes: no niveles deseados.', hu2.niveles, ['nombre','cantidad','porcentaje']),
        table('HU3_Fuentes', 'Fuentes utilizadas; no financiamiento futuro.', hu3.distribucion, ['nombre','cantidad','porcentaje']),
        table('HU3_Fuentes_Agrupadas', 'Agrupación de recursos propios frente a becas parciales o totales; misma base válida que HU3_Fuentes.', hu3.distribucionAgrupada, ['nombre','cantidad','porcentaje']),
        table('HU3_Financiamiento_Resumen', 'Interpretación calculada desde las mismas frecuencias del financiamiento histórico. Financiamiento futuro se registra por separado.', [{
            total_titulados: g.length, respuestas_validas_historicas: hu3.fuentesValidas,
            sin_respuesta_historica: g.length - hu3.fuentesValidas, interpretacion_historica: hu3.interpretacion,
            respuestas_validas_futuras: hu3.financiamientoFuturoValidas,
            nota_financiamiento_futuro: hu3.notaFinanciamientoFuturo,
        }]),
        table('HU3_Financiamiento_Futuro', hu3.notaFinanciamientoFuturo, hu3.financiamientoFuturo, ['nombre','cantidad','porcentaje']),
        table('HU3_Celdas', 'Tabla larga: observadas, porcentajes por nivel, esperadas y bases.', filasCruceFinanciamiento(hu3), ['nivel_cursado','financiamiento_utilizado','cantidad','porcentaje_del_nivel','frecuencia_esperada','base_cruce']),
    ];
    tables.push(table('Bases_por_variable', 'N total, población aplicable, válidos y exclusiones. Denominador por pregunta; empleadores sin filtro de titulados.', dataDictionary.map(v => ({
        encuesta: v.encuesta, campo: v.id, pregunta: v.nombre,
        ...variableCoverage(v.encuesta === 'encuesta_titulados' ? g : e, v.id),
        filtro: 'Todos los registros del instrumento; aplica ruta por pregunta',
    }))));
    tables.push(table('Diccionario', 'Encabezados originales e identificadores estables; las matrices empleadoras contienen ítems ordinales.', dataDictionary.map(v => ({ ...v, encabezados_excel: v.encabezados_excel.join(' | '), categorias: v.categorias.join(' | ') }))));
    tables.push(table('Experiencia_Descriptiva', 'Años finitos válidos, varianza y desviación n−1; cuantiles tipo 7. CV solo con media positiva y valores no negativos.', [{
        ...experienceStats,
        media: round2(experienceStats.media), mediana: round2(experienceStats.mediana),
        varianzaMuestral: round2(experienceStats.varianzaMuestral), desviacionMuestral: round2(experienceStats.desviacionMuestral),
        coeficienteVariacion: round2(experienceStats.coeficienteVariacion), q1: round2(experienceStats.q1), q3: round2(experienceStats.q3),
        p10: round2(experienceStats.p10), p90: round2(experienceStats.p90), modas: experienceStats.modas.join('; '),
    }]));
    for (const cross of cruces) {
        const chi = cross.chi;
        tables.push(table(`Cruce_${cross.id}_Celdas`, cross.regla, chi.filas.flatMap((fila, i) => chi.columnas.map((columna, j) => ({
            fila, columna, observada: chi.matriz[i][j], esperada: chi.esperadas[i][j], porcentaje_fila: chi.matriz[i][j] / chi.totalesFila[i] * 100,
            total_encuesta: cross.totalEncuesta, base_pares: chi.total, excluidos: chi.excluidos,
        }))), ['fila', 'columna', 'observada', 'esperada', 'base_pares']));
    }
    tables.push(table('Cruces_Contrastes', 'Pearson sin Yates; p asintótico solo con supuestos. Fisher bilateral en 2×2; V de Cramér descriptiva. Sin interpretación causal.', cruces.map(cross => ({
        cruce: cross.id, titulo: cross.titulo, origen: cross.origen, reglas: cross.regla,
        total: cross.totalEncuesta, base_valida: cross.chi.total, excluidos: cross.chi.excluidos,
        chi2: cross.chi.chi2, gl: cross.chi.gradosLibertad, estado_pearson: cross.chi.estado,
        p_pearson_valido: cross.chi.pValor, p_fisher_bilateral: cross.chi.fisherP,
        metodo_preferido: cross.chi.estado === 'frecuencias_bajas' && cross.chi.filas.length === 2 && cross.chi.columnas.length === 2 && cross.chi.fisherP !== null ? 'Fisher bilateral 2×2' : cross.chi.estado === 'frecuencias_bajas' && cross.chi.exactTest.pValue !== null ? cross.chi.exactTest.method === 'fisher_freeman_halton_exact' ? 'Fisher–Freeman–Halton exacto' : 'Fisher–Freeman–Halton Monte Carlo' : cross.chi.estado === 'calculada' ? 'Pearson' : 'Descripción; sin inferencia válida',
        p_metodo_preferido: cross.chi.estado === 'frecuencias_bajas' && cross.chi.filas.length === 2 && cross.chi.columnas.length === 2 ? cross.chi.fisherP : cross.chi.estado === 'frecuencias_bajas' ? cross.chi.exactTest.pValue : cross.chi.pValor,
        interpretacion_metodo: (cross.chi.estado === 'frecuencias_bajas' && cross.chi.filas.length === 2 && cross.chi.columnas.length === 2 ? cross.chi.fisherP : cross.chi.estado === 'frecuencias_bajas' ? cross.chi.exactTest.pValue : cross.chi.pValor) === null ? 'Sin inferencia válida' : (cross.chi.estado === 'frecuencias_bajas' && cross.chi.filas.length === 2 && cross.chi.columnas.length === 2 ? cross.chi.fisherP! : cross.chi.estado === 'frecuencias_bajas' ? cross.chi.exactTest.pValue! : cross.chi.pValor!) < cross.chi.alfa ? 'Evidencia estadística de asociación; no implica causalidad' : 'No se encontró evidencia suficiente de asociación; no demuestra independencia',
        criterio_exactitud: cross.chi.exactTest.reason, tablas_enumeradas: cross.chi.exactTest.enumeratedTables,
        simulaciones: cross.chi.exactTest.simulations, semilla: cross.chi.exactTest.seed,
        error_estandar_monte_carlo: cross.chi.exactTest.standardError, intervalo_95_inferior: cross.chi.exactTest.interval95?.[0] ?? null, intervalo_95_superior: cross.chi.exactTest.interval95?.[1] ?? null,
        v_cramer: cross.chi.vCramer, esperadas_menor5: cross.chi.celdasMenor5, esperada_minima: cross.chi.minimaEsperada, alfa: cross.chi.alfa,
    }))));
    tables.push(table('Areas_Emergentes', 'Multietiqueta; porcentaje sobre total real de empleadores y sobre respuestas clasificables. No son organizaciones únicas.', emerging.categorias));
    tables.push(table('Areas_Bases', 'Clasificación preliminar revisable, sin textos individuales en informes generales.', [{
        total: emerging.total, respuestas_validas: emerging.respuestasValidas, clasificables_con_coincidencia: emerging.clasificables, sin_respuesta: emerging.sinRespuesta,
        sin_clasificar: emerging.sinClasificar, no_sabe: emerging.noSabe, no_interpretable: emerging.noInterpretable, requieren_revision: emerging.requierenRevision, interpretacion: emerging.interpretacion, version: emerging.version,
    }]));
    tables.push(table('Areas_Reglas', 'Reglas orientativas; coincidencias negadas se marcan para revisión manual. Etiquetas manuales solo si el texto original coincide.', emergingRules.map(r => ({ id: r.id, categoria: r.nombre, patron: r.patron.source }))));
    tables.push(table('Herramientas_Solicitadas', 'Actividad III tabla 10; multietiqueta. Porcentajes sobre respuestas válidas, incluidos los casos sin coincidencia temática.', requestedTools.categorias));
    tables.push(table('Herramientas_Bases', 'Bases y estados de clasificación de herramientas solicitadas.', [{ total_empleadores: requestedTools.total, respuestas_con_contenido: requestedTools.respondieron, respuestas_validas: requestedTools.validas, respuestas_excluidas_invalidas: requestedTools.invalidas, sin_respuesta: requestedTools.sinRespuesta, sin_coincidencia_tematica: requestedTools.sinCoincidencia, selecciones_tematicas: requestedTools.totalSelecciones, requieren_revision: requestedTools.requierenRevision, version: requestedTools.version }]));
    tables.push(table('Temas_Interpretaciones', 'Interpretaciones dinámicas calculadas con la misma base y frecuencias que las tablas de áreas y herramientas.', [
        { pregunta: 'Áreas emergentes (L)', base_valida: emerging.validas, interpretacion: emerging.interpretacion },
        { pregunta: 'Herramientas solicitadas (M)', base_valida: requestedTools.validas, interpretacion: requestedTools.interpretacion },
    ]));
    for (const finding of hu4.hallazgosI315) {
        const name = finding.campo === 'evidencia_competencias_laborales' ? 'I315_Competencias_Laborales' : 'I315_Etica_Profesional';
        tables.push(table(name, `Distribución completa sobre ${finding.total} empleadores; No sabe se conserva como categoría y se diferencia de vacíos e inválidos. Acuerdo total/parcial: ${finding.acuerdo}/${finding.total} (${finding.porcentajeAcuerdo.toFixed(2)}%).`, finding.categorias.map(row => ({ ...row, total_empleadores: finding.total, opiniones_definidas: finding.opinionesDefinidas, acuerdo_total_parcial: finding.acuerdo, porcentaje_acuerdo_total: finding.porcentajeAcuerdo, sin_respuesta: finding.sinRespuesta, invalida: finding.invalida })), ['nombre','cantidad','porcentaje','total_empleadores','opiniones_definidas','acuerdo_total_parcial','porcentaje_acuerdo_total','sin_respuesta','invalida']));
    }
    tables.push(table('I315_Habilidades_Blandas', 'Menciones temáticas abiertas (columna N); una respuesta puede mencionar varias categorías. Son menciones de empleadores, no mediciones directas de dominio.', hu4.habilidadesBlandas.opciones.map(row => ({ ...row, base_respuestas: hu4.habilidadesBlandas.respondieron, sin_clasificar: hu4.habilidadesBlandas.sinClasificar, metodo: 'Clasificación temática de menciones; no mide dominio' })), ['nombre','cantidad','porcentaje','base_respuestas','sin_clasificar','metodo']));
    tables.push(table('I316_Consulta_Autoevaluacion', 'Columna AF; distribución completa y opiniones definidas separadas.', hu4.consultaAutoevaluacion.categorias.map(row => ({ ...row, total_empleadores: hu4.consultaAutoevaluacion.total, opiniones_definidas: hu4.consultaAutoevaluacion.opinionesDefinidas, no_sabe: hu4.consultaAutoevaluacion.noSabe, sin_respuesta: hu4.consultaAutoevaluacion.sinRespuesta, invalida: hu4.consultaAutoevaluacion.invalida })), ['nombre','cantidad','porcentaje','total_empleadores','opiniones_definidas','no_sabe','sin_respuesta','invalida']));
    tables.push(table('I316_Red_Egresados', 'Interés declarado en una red oficial (columna EZ); no acredita participación real ni membresía.', hu2.redEgresados.distribucion.map(row => ({ ...row, total_titulados: hu2.redEgresados.total, respuestas_validas: hu2.redEgresados.validas, sin_respuesta: hu2.redEgresados.sinRespuesta, interpretacion: `El ${hu2.redEgresados.porcentajeSi.toFixed(2)} % de los titulados manifestó interés en formar parte de una red oficial de contactos de la carrera.` })), ['nombre','cantidad','porcentaje','total_titulados','respuestas_validas','sin_respuesta','interpretacion']));
    tables.push(table('I316_Plan_Estrategico', 'La encuesta actual no contiene una pregunta específica que mida participación en el Plan Estratégico. No se imputan ni reutilizan respuestas de autoevaluación.', [{ estado: 'Información no disponible en la encuesta actual', preparado_para_importacion_futura: true }], ['estado','preparado_para_importacion_futura']));
    for (const view of ['observadas', 'porcentajes', 'esperadas'] as const) {
        tables.push({
            nombre: `HU3_Matriz_${view}`, descripcion: view === 'observadas' ? 'Matriz de doble entrada. Totales en personas.' : view === 'porcentajes' ? 'Porcentajes por fila; los totales del borde siguen siendo cantidades de personas.' : 'Valores teóricos bajo independencia. No son personas adicionales.',
            columnas: ['Nivel cursado', ...c.columnas, 'Total (personas)'],
            filas: [...c.filas.map((nivel, i) => [nivel, ...c.columnas.map((_, j) => view === 'observadas' ? c.matriz[i][j] : view === 'porcentajes' ? c.matriz[i][j] / c.totalesFila[i] * 100 : c.esperadas[i][j]), c.totalesFila[i]]),
                ['Total (personas)', ...c.totalesColumna, c.total]],
        });
    }
    tables.push(table('HU3_Contraste', 'Pearson sin Yates. No se publica p asintótico si hay esperadas bajas.', [
        { indicador: 'Estado', valor: c.estado }, { indicador: 'Base', valor: c.total },
        { indicador: 'Chi-cuadrada', valor: c.chi2 }, { indicador: 'Grados de libertad', valor: c.gradosLibertad },
        { indicador: 'p-valor asintótico', valor: c.pValor }, { indicador: 'Alfa', valor: c.alfa },
        { indicador: 'Esperadas menores de 5', valor: c.celdasMenor5 }, { indicador: 'Mínima esperada', valor: c.minimaEsperada },
        ...Object.entries(hu3.exclusiones).map(([k,v])=>({ indicador: `Exclusión: ${k}`, valor: v })),
    ]));
    for (const [key, name] of [['estadisticas','HU4_Estadisticos'],['categorias','HU4_Categorias'],['selecciones','HU4_Mejoras'],['temas','HU4_Demanda']] as const) {
        tables.push(table(name, 'HU4 conserva escalas nativas y población seleccionada; consultar metodología.', exported[key], ['Sin filas disponibles']));
    }
    tables.push(table('Procedencia', 'Procedencia registrada por respuesta. No prueba una auditoría independiente del archivo.', [...sources(rawGraduates,'titulados'), ...sources(rawEmployers,'empleadores')], ['tipo','archivo','respuestas']));
    tables.push(table('Metodologia', 'Parámetros, bases y limitaciones de esta generación, incluidas reglas de competencias y clasificación temática.', [
        { indicador: 'Versión del reporte', valor: REPORT_VERSION }, { indicador: 'Generado (UTC)', valor: generatedAt },
        { indicador: 'Titulados leídos', valor: g.length }, { indicador: 'Empleadores leídos', valor: e.length },
        { indicador: 'Corte de experiencia (años)', valor: params.corte }, { indicador: 'Población HU4', valor: params.scope },
        { indicador: 'Interesados sin área', valor: hu2.sinArea }, { indicador: 'Áreas fuera de ruta', valor: hu2.areasFueraRuta },
        { indicador: 'Alcance', valor: 'Análisis descriptivo de quienes respondieron; no prueba causalidad ni representatividad.' },
        { indicador: 'Años de egreso válidos', valor: hu1.egreso.estadisticas.total },
        { indicador: 'Respuestas sin año de egreso válido', valor: hu1.egreso.excluidos },
        { indicador: 'Datos no recogidos por el instrumento original', valor: 'Nivel deseado, financiamiento futuro y suficiencia por competencia.' },
        { indicador: 'Concurrencia', valor: 'Lectura paginada de dos tablas; no es una instantánea transaccional. Evitar cambios durante la generación.' },
        ...exported.metodologia,
    ]));
    for (const [rows, field, name] of [
        [g,'edad','Perfil_Edad'], [g,'genero','Perfil_Genero'],
        [e,'tipo_organizacion','Sector_Tipo_Organizacion'], [e,'tamano_organizacion','Sector_Tamano'],
        [e,'rubro_sector','Sector_Rubro'], [e,'nivel_formacion_demandado','Sector_Formacion'],
        [e,'probabilidad_incorporacion_futura','Sector_Contratacion'],
        [e,'ha_contratado_sistemas','Sector_Historico_Contratacion'],
        [e,'medio_convocatoria','Sector_Medio_Convocatoria'],
    ] as const) {
        tables.push(table(name, 'Distribución de respuestas declaradas no vacías; no representa estimaciones de toda la población.', calcularDistribucionFrecuencias(rows.map(r=>String(r[field] ?? '').trim()).filter(Boolean)), ['nombre','cantidad','porcentaje']));
    }
    tables.push(table('HU4_Mejora_Resumen', 'Base e interpretación calculadas desde las mismas frecuencias de aspectos por mejorar; selección múltiple.', [{
        poblacion: params.scope, titulados_analizados: hu4.tituladosAnalizados,
        participantes_respondieron: curricularImprovements?.respondieron ?? 0,
        sin_respuesta: curricularImprovements?.sinRespuesta ?? hu4.tituladosAnalizados,
        total_selecciones: curricularImprovements?.totalSelecciones ?? 0,
        interpretacion: curricularImprovements?.interpretacion ?? 'No hay respuestas válidas para interpretar las mejoras curriculares.',
        nota: 'Selección múltiple; porcentajes sobre participantes que respondieron y pueden superar 100% en conjunto.',
    }]));
    tables.push(table('HU4_Aspectos_Mejora', 'Frecuencias de todas las categorías de aspectos por mejorar. Porcentaje sobre participantes que respondieron; selección múltiple.', (curricularImprovements?.opciones ?? []).map(row => ({
        nombre: row.nombre, cantidad: row.cantidad, porcentaje: row.porcentaje,
        base_participantes: curricularImprovements?.respondieron ?? 0,
        total_selecciones: curricularImprovements?.totalSelecciones ?? 0,
    })), ['aspecto','cantidad','porcentaje','base_participantes','total_selecciones']));
    tables.push(table('Perfil_Remuneracion', 'Remuneración promedio mensual declarada por titulados empleados en organizaciones.', hu1.remuneracion, ['nombre','cantidad','porcentaje']));
    tables.push(table('HU2_Lugares_Cursados', 'Institución donde cursó estudios de posgrado.', hu2.lugaresCursados, ['nombre','cantidad','porcentaje']));
    tables.push(table('HU2_Lugares_Preferidos', 'Organización educativa por la que optaría para futuros posgrados.', hu2.lugaresPreferidos, ['nombre','cantidad','porcentaje']));
    const radarGroups = [
        { titulo: 'Perfil y competencias laborales', items: hu4.perfilEmpleadores.filter(r => ['confianza_carrera_formadora','consistencia_titulo_competencias','coherencia_perfil_desempeno','evidencia_competencias_laborales','valores_etica_responsabilidad'].includes(r.campo)) },
        { titulo: 'Vinculación institucional', items: hu4.vinculacion.filter(r => ['busqueda_talento_umss','vinculos_oportunidades_laborales','participacion_difusion_pasantias','consulta_retroalimentacion_plan','consulta_procesos_autoevaluacion'].includes(r.campo)) },
    ];
    return {
        version: REPORT_VERSION, generadoUTC: generatedAt, parametros: params,
        titulados: g.length, empleadores: e.length, tablas: tables,
        cruce: { filas: c.filas, columnas: c.columnas, observadas: c.matriz, esperadas: c.esperadas, totalesFila: c.totalesFila, total: c.total, estado: c.estado },
        radares: radarGroups.map(group => ({ titulo: group.titulo, ejes: group.items.map(r => ({ nombre: r.titulo, media: r.media, validas: r.validas })), maximo: 3 })),
    };
}
export type AnalysisReport = ReturnType<typeof buildReport> & { huella: string; datosVersion?: string };

export function tableToCsv(t: ReportTable) {
    const escape = (value: ReportCell) => `"${String(safeSpreadsheetValue(value) ?? '').replace(/"/g, '""')}"`;
    return '\ufeff' + [t.columnas, ...t.filas].map(row => row.map(escape).join(',')).join('\r\n');
}
