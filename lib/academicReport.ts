import type { AnalysisReport, ReportCell } from './reports';

export const UMSS_COLORS = { azul: '#003770', rojo: '#E30613', blanco: '#FFFFFF' };
export type AcademicMetadata = { autores: string; docente: string; periodo: string };
export type AcademicBlock =
    | { tipo: 'texto'; texto: string }
    | { tipo: 'subtitulo'; texto: string }
    | { tipo: 'tabla'; titulo: string; columnas: string[]; filas: ReportCell[][]; nota: string; anchos?: number[] }
    | { tipo: 'barras'; titulo: string; categorias: { nombre: string; cantidad: number; porcentaje: number; etiqueta?: string }[]; nota: string }
    | { tipo: 'paneles'; titulo: string; paneles: { nombre: string; color: string; puntos: { periodo: number; media: number; p5: number; p95: number; referencia: number }[] }[]; nota: string }
    | { tipo: 'radar'; titulo: string; grupo: AnalysisReport['radares'][number]; nota: string };
export type AcademicSection = { titulo: string; bloques: AcademicBlock[] };
const text = (texto: string): AcademicBlock => ({ tipo: 'texto', texto });
const sub = (texto: string): AcademicBlock => ({ tipo: 'subtitulo', texto });
const value = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null;
export const formatAcademicNumber = (v: unknown, digits = 1) => value(v) === null ? 'No disponible' : Number(v).toLocaleString('es-BO',{maximumFractionDigits:digits});
const pct = (v: unknown) => value(v) === null ? 'No disponible' : `${Number(v).toLocaleString('es-BO',{minimumFractionDigits:2,maximumFractionDigits:2})}%`;

export function academicRows(report: AnalysisReport, name: string) {
    const t = report.tablas.find(t=>t.nombre===name);
    return t ? t.filas.map(row=>Object.fromEntries(t.columnas.map((k,i)=>[k,row[i]]))) : [];
}
const frequencies = (report: AnalysisReport,name: string) => academicRows(report,name).map(r=>({nombre:String(r.nombre ?? '').replace(/^1 meses$/,'1 mes').replace(/^1 años$/,'1 año'),cantidad:Number(r.cantidad),porcentaje:Number(r.porcentaje)}));

export function buildAcademicReport(r: AnalysisReport) {
    const metric = (name: string) => academicRows(r,'Resumen').find(row=>row.indicador===name);
    const c = r.cruce;
    const areas = frequencies(r,'HU2_Areas').sort((a,b)=>b.cantidad-a.cantidad);
    const funding = frequencies(r,'HU3_Fuentes').sort((a,b)=>b.cantidad-a.cantidad);
    const futureFundingSummary = academicRows(r,'HU3_Financiamiento_Resumen')[0] ?? {};
    const employerRolesSummary = academicRows(r,'Sector_Cargos_Resumen')[0] ?? {};
    const stats = academicRows(r,'HU4_Estadisticos');
    const ratings = stats.filter(row=>row.fuente==='Titulados');
    const improvements = frequencies(r,'HU4_Aspectos_Mejora').sort((a,b)=>b.cantidad-a.cantidad);
    const improvementSummary = academicRows(r,'HU4_Mejora_Resumen')[0] ?? {};
    const topics = academicRows(r,'Areas_Emergentes').map(row => ({ nombre: row.nombre, cantidad: row.cantidad, porcentaje: row.porcentajeTotal })).sort((a,b)=>Number(b.cantidad)-Number(a.cantidad));
    const requestedTools = frequencies(r,'Herramientas_Solicitadas').sort((a,b)=>b.cantidad-a.cantidad);
    const areasBase = academicRows(r,'Areas_Bases')[0] ?? {};
    const toolsBase = academicRows(r,'Herramientas_Bases')[0] ?? {};
    const themeInterpretations = academicRows(r,'Temas_Interpretaciones');
    const areaInterpretation = String(themeInterpretations.find(row=>String(row.pregunta).includes('(L)'))?.interpretacion ?? 'Sin interpretación disponible.');
    const toolInterpretation = String(themeInterpretations.find(row=>String(row.pregunta).includes('(M)'))?.interpretacion ?? 'Sin interpretación disponible.');
    const occupation = metric('Ocupación actual (%)');
    const interest = metric('Interesados en posgrado');
    const experience = metric('Experiencia profesional: media (años)');
    const experienceStats = academicRows(r,'Experiencia_Descriptiva')[0] ?? {};
    const unemployment = academicRows(r,'HU1_Desempleo')[0] ?? {};
    const unemploymentMedianUnit = Number(unemployment.mediana_meses) === 1 ? 'mes' : 'meses';
    const employmentCount = academicRows(r,'HU1_Cantidad_Empleos')[0] ?? {};
    const entrepreneurship = academicRows(r,'HU1_Negocio_Resumen');
    const graduation = academicRows(r,'Egreso_Estadisticos')[0];
    const graduationDistribution = academicRows(r,'Egreso_Distribucion');
    const graduationCohorts = academicRows(r,'Egreso_Ocupacion');
    const methodology = academicRows(r,'Metodologia');
    const cohort = r.parametros.scope==='experiencia'?'titulados con experiencia laboral declarada':'todos los titulados, como contexto general';
    const table = (titulo: string,columnas: string[],filas: ReportCell[][],nota: string,anchos?: number[]): AcademicBlock => ({tipo:'tabla',titulo,columnas,filas,nota,anchos});
    const number2 = (v: unknown) => value(v) === null ? 'No disponible' : Number(v).toLocaleString('es-BO',{minimumFractionDigits:2,maximumFractionDigits:2});
    const frequencyTable = (titulo: string,name: string,nota: string) => {
        const rows=frequencies(r,name);
        if(name==='Perfil_Edad') rows.sort((a,b)=>(parseFloat(a.nombre)||Infinity)-(parseFloat(b.nombre)||Infinity));
        if(name==='HU2_Niveles_Cursados') {
            const order=['Diplomado','Especialidad','Maestría','Doctorado','Posdoctorado'];
            rows.sort((a,b)=>order.indexOf(a.nombre)-order.indexOf(b.nombre));
        }
        return table(titulo,['Categoría','Respuestas','Porcentaje'],rows.map(v=>[v.nombre,v.cantidad,pct(v.porcentaje)]),nota,[0.64,0.16,0.2]);
    };
    const barChart = (titulo: string,name: string,nota: string): AcademicBlock => ({ tipo:'barras', titulo, categorias:frequencies(r,name), nota });
    const sections: AcademicSection[] = [
        { titulo:'1 Introducción y justificación', bloques:[
            text('El presente análisis de mercado caracteriza la experiencia profesional, la formación continua y las percepciones sobre la preparación laboral de titulados de Ingeniería en Sistemas, junto con las valoraciones y necesidades expresadas por empleadores. Su propósito es aportar evidencia descriptiva para la revisión curricular y la gestión académica en el marco del trabajo de autoevaluación planteado en la guía de la asignatura.'),
            text('La evidencia procede de encuestas realizadas por el docente y suministradas al equipo. El análisis no acredita un nuevo levantamiento de campo ni una evaluación formal de acreditación. Las acciones propuestas se presentan para revisión académica; su ejecución exige contrastarlas con costos, capacidad institucional y demanda efectiva.'),
            sub('Objetivo general'), text('Describir el perfil laboral y las preferencias de formación de las personas que respondieron, e identificar oportunidades de mejora a partir de las opiniones de titulados y empleadores.'),
            sub('Objetivos específicos'),
            text('Caracterizar experiencia, ocupación y sector de desempeño; describir las áreas de interés y el financiamiento de programas cursados; examinar percepciones de formación y requerimientos laborales; y sintetizar propuestas que puedan ser verificadas antes de su incorporación al Plan de Desarrollo Estratégico.'),
        ]},
        { titulo:'2 Marco metodológico', bloques:[
            sub('Numeración de tablas'), text('Las tablas se numeran consecutivamente en este documento. Esta numeración es propia y no equivale a la de Actividades II o III; las vistas del dashboard usan títulos descriptivos.'),
            text(`Se realizó un análisis secundario, cuantitativo, descriptivo y exploratorio de ${r.titulados} respuestas de titulados y ${r.empleadores} de empleadores visibles en la base al generar este informe. La población de interés son los titulados de Ingeniería en Sistemas y las organizaciones vinculadas a su ejercicio profesional. No se cuenta con un marco muestral ni un diseño probabilístico documentados que permitan generalizar los porcentajes a toda esa población.`),
            text('La herramienta importa archivos Excel o CSV, identifica preguntas, conserva respuestas originales y revisa categorías y unidades. Conserva respuestas iguales de distintos envíos; evita reimportaciones identificables por ID y formulario o por fila del mismo archivo. Sin procedencia confiable no elimina coincidencias por contenido. Los saltos del cuestionario se distinguen de las ausencias. Para reproducir la convención de la Actividad III, los valores numéricos sin unidad del desempleo acumulado se interpretan como meses; años explícitos se convierten a meses. Cero es válido; solo se excluyen vacíos e ininterpretables. Un identificador de envío no demuestra una única respuesta independiente por persona.'),
            text(`Las bases cambian por pregunta. El análisis de competencias utiliza ${cohort}; el filtro considera trabajo actual, emprendimiento, trabajo previo declarado o experiencia profesional positiva. La experiencia se usa únicamente para describir la muestra y no identifica cargos, jerarquías ni año de egreso. La pertinencia del puesto se restringe a quienes trabajan en una organización.`),
            text('Las valoraciones de titulados conservan cuatro categorías de acuerdo y las de empleadores tres categorías, además de No sabe sin puntaje. Las medias y desviaciones muestrales resumen códigos ordinales; se acompañan de frecuencias y medianas, y no equivalen a niveles de dominio ni a distancias psicológicas demostradas. Las preguntas de selección múltiple usan personas que respondieron como denominador y pueden sumar más de 100%.'),
            text('Se construye una tabla de contingencia entre nivel cursado y financiamiento utilizado. La aproximación de Pearson se interpreta solo si satisface los criterios de frecuencias esperadas descritos en el diagnóstico (National Institute of Standards and Technology [NIST], s. f.). Las menciones abiertas de empleadores se clasifican mediante palabras clave; se informa la cantidad sin coincidencias y se requiere revisión humana para sustentar decisiones.'),
            text('La fecha de generación no es la fecha de aplicación de las encuestas. El periodo de recolección, el procedimiento de selección y la independencia de las respuestas deben documentarse con el docente. La lectura de la base es paginada y no constituye una instantánea transaccional; los formatos exportados de una misma generación comparten sus valores.'),
        ]},
        { titulo:'3 Demanda educativa y perfil de los titulados', bloques:[
            sub('Perfil de las respuestas'),
            frequencyTable('Tabla 1 Edad declarada','Perfil_Edad','Base: respuestas no vacías de edad. Se conservan categorías declaradas; no se estima una edad exacta a partir de intervalos.'),
            frequencyTable('Tabla 2 Género declarado','Perfil_Genero','Base: respuestas no vacías de género. Describe la composición de la muestra.'),
            text(`La experiencia profesional media es ${formatAcademicNumber(experience?.valor,2)} años, sobre ${formatAcademicNumber(experience?.base_valida,0)} respuestas válidas; se excluyen ${formatAcademicNumber(Number(experience?.base_total ?? r.titulados)-Number(experience?.base_valida ?? 0),0)} respuestas. La ocupación actual alcanza ${pct(occupation?.valor)} entre ${formatAcademicNumber(occupation?.base_valida,0)} situaciones reconocidas. Son indicadores de la muestra; la experiencia no permite calcular automáticamente antigüedad desde la titulación ni inserción por cohorte.`),
            table('Tabla 3a Estadísticos de experiencia profesional',['Indicador','Valor'],[
                ['Respuestas válidas',cellNumber(experienceStats.total)], ['Respuestas excluidas',Math.max(0,r.titulados-Number(experienceStats.total ?? 0))], ['Media (años)',formatAcademicNumber(experienceStats.media,2)],
                ['Mediana (años)',formatAcademicNumber(experienceStats.mediana,2)], ['Moda (años)',String(experienceStats.modas ?? 'No disponible')],
                ['Mínimo (años)',formatAcademicNumber(experienceStats.minimo,2)], ['Máximo (años)',formatAcademicNumber(experienceStats.maximo,2)],
                ['Rango (años)',formatAcademicNumber(experienceStats.rango,2)], ['Varianza muestral',formatAcademicNumber(experienceStats.varianzaMuestral,2)],
                ['Desviación estándar muestral (años)',formatAcademicNumber(experienceStats.desviacionMuestral,2)],
            ],'Valores originales conservados; vacíos e ininterpretables se excluyen y se informan por separado.'),
            barChart('Figura 3b Frecuencias de experiencia profesional','HU1_Experiencia_Frecuencias',`Base: ${formatAcademicNumber(experienceStats.total,0)} respuestas válidas; valores numéricos sin unidad se interpretan como años.`),
            frequencyTable('Tabla 3b Frecuencias exactas de experiencia','HU1_Experiencia_Frecuencias','Base: respuestas válidas en años; valores numéricos sin unidad se interpretan como años.'),
            frequencyTable('Tabla 3f Antigüedad en el trabajo actual','HU1_Antiguedad_Laboral','Intervalos declarados por quienes trabajan actualmente. Frecuencias y porcentajes sobre respuestas válidas; no se estima una media con puntos medios.'),
            ...(graduationDistribution.length ? [table('Tabla 3g Distribución por cohorte de egreso',['Año de egreso','Respuestas','Porcentaje','Base válida'],graduationDistribution.map(row=>[cellNumber(row.nombre),cellNumber(row.cantidad),pct(row.porcentaje),cellNumber(row.total_respuestas_validas)]),'Años explícitos válidos ordenados cronológicamente. No se infiere el año desde experiencia profesional.',[.25,.2,.25,.3])] : []),
            frequencyTable('Tabla 3 Situación laboral','HU1_Ocupacion','Ocupación actual incluye trabajo en organización o emprendimiento. No es una tasa de inserción longitudinal.'),
            sub('Cantidad de empleos desde la titulación'),
            text(`Se registran ${formatAcademicNumber(employmentCount.respuestas_validas,0)} respuestas válidas de ${formatAcademicNumber(employmentCount.base_total,0)}; ${formatAcademicNumber(employmentCount.sin_respuesta,0)} sin respuesta. ${String(employmentCount.interpretacion ?? 'No hay interpretación disponible.')}`),
            barChart('Figura 3e Cantidad de empleos desde la titulación','HU1_Empleos_Frecuencias',`Base: ${formatAcademicNumber(employmentCount.respuestas_validas,0)} respuestas válidas de ${formatAcademicNumber(employmentCount.base_total,0)}; ${formatAcademicNumber(employmentCount.sin_respuesta,0)} sin respuesta. La categoría “Más de 3” se conserva abierta, no se interpreta como 4.`),
            frequencyTable('Tabla 3e Cantidad de empleos desde la titulación','HU1_Empleos_Frecuencias',`Frecuencias absolutas y porcentajes sobre respuestas válidas; el orden ordinal se conserva. “Más de 3 empleos” es una categoría abierta y no se interpreta como 4.`),
            sub('Caracterización de emprendimientos'),
            table('Tabla 13 Indicadores de emprendimientos',['Pregunta','Emprendedores','Válidas','Sin respuesta','Interpretación'],entrepreneurship.map(row=>[
                String(row.pregunta ?? ''), cellNumber(row.total_emprendedores), cellNumber(row.respuestas_validas), cellNumber(row.sin_respuesta), String(row.interpretacion ?? ''),
            ]),'Las características específicas usan como base solo a quienes declararon emprendimiento propio; Spin-off se diferencia de StartUp y no se imputan respuestas.'),
            barChart('Figura 4a Origen del emprendimiento','HU1_Negocio_Origen','Porcentaje sobre respuestas válidas de emprendedores; StartUp y Spin-off son categorías diferentes.'),
            frequencyTable('Tabla 13a Origen del emprendimiento','HU1_Negocio_Origen','Frecuencias y porcentajes sobre emprendedores con respuesta válida; StartUp y Spin-off son categorías diferentes.'),
            barChart('Figura 4b Tipo de entregable','HU1_Negocio_Entregable','Porcentaje sobre respuestas válidas de emprendedores.'),
            frequencyTable('Tabla 13b Tipo de entregable','HU1_Negocio_Entregable','Frecuencias y porcentajes sobre emprendedores con respuesta válida.'),
            barChart('Figura 4c Financiamiento del negocio','HU1_Negocio_Financiamiento','Porcentaje sobre respuestas válidas de emprendedores.'),
            frequencyTable('Tabla 13c Financiamiento del negocio','HU1_Negocio_Financiamiento','Frecuencias y porcentajes sobre emprendedores con respuesta válida.'),
            barChart('Figura 4d Satisfacción del negocio','HU1_Negocio_Satisfaccion','Porcentaje sobre respuestas válidas de emprendedores.'),
            frequencyTable('Tabla 13d Satisfacción del negocio','HU1_Negocio_Satisfaccion','Frecuencias y porcentajes sobre emprendedores con respuesta válida.'),
            frequencyTable('Tabla 3c Tiempo hasta el primer empleo relacionado','HU1_Plazos','Plazo categórico hasta el primer empleo relacionado con la carrera; no es desempleo acumulado ni se promedia como si fueran duraciones exactas.'),
            text(`El desempleo acumulado suma ${number2(unemployment.suma_meses)} meses; su media es ${number2(unemployment.media_meses)} meses y su mediana ${formatAcademicNumber(unemployment.mediana_meses,2)} ${unemploymentMedianUnit}. La base es ${formatAcademicNumber(unemployment.base_valida_meses,0)} respuestas válidas de ${formatAcademicNumber(unemployment.base_total,0)}, con ${formatAcademicNumber(unemployment.excluidas_sin_unidad_o_invalidas,0)} excluidas. ${formatAcademicNumber(unemployment.personas_cero_meses,0)} personas (${number2(unemployment.porcentaje_cero_meses)}%) reportan cero meses y ${formatAcademicNumber(unemployment.personas_menos_3_meses,0)} (${number2(unemployment.porcentaje_menos_3_meses)}%) menos de tres meses. Este acumulado es distinto del tiempo hasta el primer empleo relacionado, que se informa por separado.`),
            table('Tabla 3d Estadisticos de desempleo acumulado (meses)',['Indicador','Valor'],[
                ['Respuestas validas',cellNumber(unemployment.base_valida_meses)], ['Respuestas excluidas',cellNumber(unemployment.excluidas_sin_unidad_o_invalidas)],
                ['Suma de meses',number2(unemployment.suma_meses)], ['Media (meses)',formatAcademicNumber(unemployment.media_meses,2)],
                ['Mediana (meses)',formatAcademicNumber(unemployment.mediana_meses,2)], ['Personas con cero meses',cellNumber(unemployment.personas_cero_meses)],
                ['Personas con menos de 3 meses',cellNumber(unemployment.personas_menos_3_meses)],
            ],`Base: ${formatAcademicNumber(unemployment.base_valida_meses,0)} respuestas validas de ${formatAcademicNumber(unemployment.base_total,0)}; ${number2(unemployment.porcentaje_cero_meses)}% reporta cero meses y ${number2(unemployment.porcentaje_menos_3_meses)}% menos de tres meses. Es desempleo acumulado, distinto del tiempo hasta el primer empleo relacionado de la Tabla 3c.`),
            barChart('Figura 3d Frecuencias de desempleo acumulado (meses)','HU1_Desempleo_Frecuencias',`Base: ${formatAcademicNumber(unemployment.base_valida_meses,0)} respuestas válidas de ${formatAcademicNumber(unemployment.base_total,0)}; ${formatAcademicNumber(unemployment.excluidas_sin_unidad_o_invalidas,0)} excluidas. Números sin unidad se interpretan como meses.`),
            frequencyTable('Tabla 3e Frecuencias de desempleo acumulado (meses)','HU1_Desempleo_Frecuencias','Números sin unidad interpretados como meses según Actividad III; años explícitos convertidos a meses; base válida y excluidas indicadas en el resumen.'),
            ...(graduationCohorts.length ? [
                text(`Se dispone de ${formatAcademicNumber(graduation?.base,0)} años de egreso válidos. Al año de referencia ${formatAcademicNumber(graduation?.anio_referencia,0)}, el tiempo medio transcurrido es ${formatAcademicNumber(graduation?.media)} años, la mediana ${formatAcademicNumber(graduation?.mediana)} y la desviación muestral ${formatAcademicNumber(graduation?.desviacion_muestral)}. Se excluyen ${formatAcademicNumber(graduation?.excluidos,0)} respuestas sin año válido. Son diferencias entre años calendario, no fechas exactas de titulación.`),
                table('Tabla 3a Ocupación actual por cohorte de egreso',['Egreso','Ocupados','Estado válido','Sin estado válido','Ocupación'],graduationCohorts.map(row=>[cellNumber(row.anio),cellNumber(row.ocupados),cellNumber(row.base),cellNumber(row.excluidos),pct(row.porcentaje)]),'Comparación entre quienes respondieron. No mide inserción dentro de un plazo ni seguimiento longitudinal.',[.16,.18,.22,.24,.2]),
            ] : []),
            frequencyTable('Tabla 4 Sector de desempeño','HU1_Sectores','Solo quienes trabajan en una organización y declaran un sector reconocido.'),
            sub('Preferencias de formación continua'),
            text(`${formatAcademicNumber(interest?.valor,0)} de ${formatAcademicNumber(interest?.base_valida,0)} respuestas Sí o No válidas declaran interés en realizar un posgrado. Los porcentajes temáticos se calculan entre interesados con área declarada. El nivel ya cursado se conserva como antecedente y no se utiliza como nivel deseado.`),
            {tipo:'barras',titulo:'Figura 1 Áreas de interés entre titulados interesados',categorias:areas,nota:'Fuente: elaboración propia a partir de las encuestas suministradas. La longitud representa el porcentaje de respuestas con área declarada.'},
            text(areas.length?`El área con más preferencias es ${areas[0].nombre}, con ${areas[0].cantidad} respuestas (${pct(areas[0].porcentaje)}). Las dos primeras reúnen ${pct(metric('Concentración de dos áreas (%)')?.valor)}. El umbral orientativo de 70% no es una meta a alcanzar ni demuestra viabilidad financiera.`:'No hay áreas válidas para priorizar una oferta. Se requiere revisar la disponibilidad de respuestas antes de formular propuestas.'),
            frequencyTable('Tabla 5 Nivel de posgrado cursado o en curso','HU2_Niveles_Cursados','Antecedentes de quienes confirman formación complementaria. No informa qué nivel desean estudiar.'),
        ]},
        { titulo:'4 Oferta laboral y requerimientos del sector productivo', bloques:[
            text(`La encuesta de empleadores contiene ${r.empleadores} respuestas. Permite conocer la composición de las organizaciones y sus percepciones; no constituye un censo de vacantes ni permite cuantificar contrataciones efectivas futuras.`),
            frequencyTable('Tabla 6 Tipo de organización','Sector_Tipo_Organizacion','Base: organizaciones con tipo declarado. La presencia de una respuesta pública o privada no acredita por sí sola el trabajo de campo del equipo.'),
            frequencyTable('Tabla 7 Nivel de formación demandado por organizaciones','Sector_Formacion','La demanda de un empleador no sustituye el nivel de posgrado deseado por un titulado.'),
            text(String(employerRolesSummary.interpretacion ?? 'No hay cargos válidos para describir.')),
            barChart('Figura 4e Cargos desempeñados por profesionales titulados','Sector_Cargos','Porcentaje sobre empleadores que respondieron; las respuestas son múltiples y el total puede superar 100%.'),
            frequencyTable('Tabla 7a Cargos desempeñados','Sector_Cargos','La pregunta permite respuestas múltiples; porcentajes sobre empleadores que respondieron y pueden superar conjuntamente 100%.'),
            {tipo:'barras',titulo:'Figura 4f Áreas emergentes mencionadas (L)',categorias:frequencies(r,'Areas_Emergentes').sort((a,b)=>b.cantidad-a.cantidad),nota:`${areaInterpretation} Denominador: ${areasBase.respuestas_validas ?? 'No disponible'} respuestas válidas; se conserva la multietiqueta.`},
            table('Tabla 8 Áreas emergentes mencionadas',['Tema','Menciones','% de respuestas válidas'],topics.map(t=>[String(t.nombre),cellNumber(t.cantidad),pct(t.porcentaje)]),`${areaInterpretation} Base válida: ${areasBase.respuestas_validas ?? 'No disponible'}; sin respuesta: ${areasBase.sin_respuesta ?? 'No disponible'}; sin clasificar: ${areasBase.sin_clasificar ?? 'No disponible'}.`,[0.64,0.16,0.2]),
            table('Tabla 8a Bases de áreas emergentes',['Total','Contenido','Válidas','Temáticas','Sin resp.','Sin clas.','Revisar'],[[areasBase.total,Math.max(0,Number(areasBase.total ?? r.empleadores)-Number(areasBase.sin_respuesta ?? 0)),areasBase.respuestas_validas,areasBase.clasificables_con_coincidencia,areasBase.sin_respuesta,areasBase.sin_clasificar,areasBase.requieren_revision]],`Sin clasificar incluye No sabe (${areasBase.no_sabe ?? 0}) y no interpretable (${areasBase.no_interpretable ?? 0}).`,[.12,.14,.13,.17,.13,.16,.15]),
            {tipo:'barras',titulo:'Figura 4g Herramientas tecnológicas solicitadas (M)',categorias:requestedTools,nota:`${toolInterpretation} Denominador: ${toolsBase.respuestas_validas ?? 'No disponible'} respuestas válidas; se conserva la multietiqueta.`},
            table('Tabla 8b Herramientas solicitadas',['Tema','Menciones','% de respuestas válidas'],requestedTools.map(t=>[t.nombre,t.cantidad,pct(t.porcentaje)]),`${toolInterpretation} Base válida: ${toolsBase.respuestas_validas ?? 'No disponible'}; sin respuesta: ${toolsBase.sin_respuesta ?? 'No disponible'}; sin coincidencia: ${toolsBase.sin_coincidencia_tematica ?? 'No disponible'}.`,[0.64,0.16,0.2]),
            table('Tabla 8c Bases de herramientas solicitadas',['Emplead.','Cont.','Válidas','Invál.','Sin resp.','Sin coin.','Selecciones','Revisar'],[[toolsBase.total_empleadores,toolsBase.respuestas_con_contenido,toolsBase.respuestas_validas,toolsBase.respuestas_excluidas_invalidas,toolsBase.sin_respuesta,toolsBase.sin_coincidencia_tematica,toolsBase.selecciones_tematicas,toolsBase.requieren_revision]],toolInterpretation,[.14,.1,.1,.1,.11,.11,.22,.12]),
            text(methodology.filter(row=>String(row.indicador).startsWith('Base temática:')).map(row=>`${row.indicador}: ${row.valor}`).join(' ') || 'No hay bases temáticas disponibles. La ausencia de coincidencias no equivale a ausencia de necesidades.'),
            sub('Percepción de la formación y competencias'),
            table('Tabla 9 Valoración de titulados sobre su formación',['Pregunta','n válido','Media','Mediana','Desv.'],ratings.map(t=>[String(t.pregunta),cellNumber(t.validas),formatAcademicNumber(t.media,2),formatAcademicNumber(t.mediana,2),formatAcademicNumber(t.desviacion_muestral,2)]),'Escala nativa de acuerdo 1 a 4. Desviación muestral solo con al menos dos respuestas. No comparar directamente con la escala 1 a 3 de empleadores.',[0.5,0.12,0.12,0.13,0.13]),
            {tipo:'radar',titulo:'Figura 2 Percepción de empleadores sobre perfil y competencias',grupo:r.radares[0],nota:'Medias nativas de acuerdo 1 a 3, con bases por eje en la tabla. No son una medición separada de cada competencia técnica y transversal.'},
            {tipo:'radar',titulo:'Figura 3 Vinculación institucional con la UMSS',grupo:r.radares[1],nota:'Medias nativas de acuerdo 1 a 3, con bases por eje en la tabla. Describe la percepción de vinculación institucional y no representa una medición de desempeño.'},
        ]},
        { titulo:'5 Competencias, habilidades blandas y vinculación de egresados', bloques:[
            sub('Competencias laborales y ética profesional'),
            ...(['I315_Competencias_Laborales','I315_Etica_Profesional'] as const).flatMap((name,index)=>{
                const rows=academicRows(r,name); const label=index===0?'Competencias laborales':'Ética profesional';
                const cats=rows.map(row=>({nombre:String(row.nombre),cantidad:Number(row.cantidad),porcentaje:Number(row.porcentaje)}));
                const base=Number(rows[0]?.total_empleadores ?? r.empleadores); const agreement=Number(rows[0]?.acuerdo_total_parcial ?? 0); const agreementPct=Number(rows[0]?.porcentaje_acuerdo_total ?? 0);
                return [text(`${label}: ${agreement} de ${base} empleadores muestran acuerdo total o parcial (${pct(agreementPct)}). La distribución completa conserva “No sabe”; los porcentajes de categoría usan como denominador el total de empleadores.`),{tipo:'barras' as const,titulo:`Figura ${index+7} ${label}`,categorias:cats,nota:`Escala porcentual 0–100. Base: ${base} empleadores.`},table(`Tabla ${index+7} ${label}`,['Respuesta','Frecuencia','Porcentaje'],cats.map(row=>[row.nombre,row.cantidad,pct(row.porcentaje)]),`Base: ${base} empleadores. Opiniones definidas: ${rows[0]?.opiniones_definidas ?? 0}; acuerdo total/parcial: ${agreement}/${base} (${pct(agreementPct)}).`,[.58,.2,.22])];
            }),
            sub('Habilidades blandas mencionadas'),
            {tipo:'barras',titulo:'Figura 9 Habilidades y competencias mencionadas por empleadores',categorias:frequencies(r,'I315_Habilidades_Blandas'),nota:'Clasificación temática multietiqueta de la pregunta abierta; las menciones no miden nivel de dominio.'},
            frequencyTable('Tabla 9 Habilidades blandas mencionadas','I315_Habilidades_Blandas','Base de respuestas abiertas con contenido. Una persona puede mencionar varias habilidades; no equivale a evaluación del dominio.'),
            sub('Consulta durante la autoevaluación'),
            {tipo:'barras',titulo:'Figura 10 Consulta a empleadores durante la autoevaluación',categorias:frequencies(r,'I316_Consulta_Autoevaluacion'),nota:`Distribución completa sobre ${r.empleadores} empleadores. Las opiniones definidas y “No sabe” se distinguen.`},
            frequencyTable('Tabla 10 Consulta durante la autoevaluación','I316_Consulta_Autoevaluacion',`Base total: ${r.empleadores} empleadores. Opiniones definidas: ${Number(academicRows(r,'I316_Consulta_Autoevaluacion')[0]?.opiniones_definidas ?? 0)}.`),
            sub('Red oficial de egresados'),
            {tipo:'barras',titulo:'Figura 11 Interés en la red oficial de egresados',categorias:frequencies(r,'I316_Red_Egresados'),nota:'Interés declarado, no participación real ni membresía.'},
            frequencyTable('Tabla 11 Interés en la red de egresados','I316_Red_Egresados','Respuestas Sí/No válidas; no significa que las personas ya integren la red.'),
            text(String(academicRows(r,'I316_Red_Egresados')[0]?.interpretacion ?? 'No hay respuestas disponibles para interpretar el interés en la red.')),
            table('Participación en el Plan Estratégico',['Estado','Preparación futura'],academicRows(r,'I316_Plan_Estrategico').map(row=>[String(row.estado),String(row.preparado_para_importacion_futura)]),'No hay pregunta específica en la encuesta actual; no se reutilizan datos de autoevaluación.',[.7,.3]),
        ]},
        { titulo:'6 Diagnóstico y síntesis de resultados', bloques:[
            sub('Financiamiento de programas cursados'),
            text(String(futureFundingSummary.interpretacion_historica ?? (funding.length?`La fuente más declarada es ${funding[0].nombre.toLowerCase()}, con ${funding[0].cantidad} respuestas (${pct(funding[0].porcentaje)}).`:'No hay fuentes reconocidas para describir antecedentes de financiamiento.'))),
            barChart('Figura 5 Fuentes históricas de financiamiento de estudios','HU3_Fuentes','Porcentajes sobre respuestas válidas; categorías históricas del instrumento.'),
            frequencyTable('Tabla 10 Fuentes utilizadas','HU3_Fuentes','Categorías del instrumento: recursos propios, beca parcial y beca total. No distingue al otorgante de las becas.'),
            frequencyTable('Tabla 10a Financiamiento agrupado','HU3_Fuentes_Agrupadas','Recursos propios frente a becas parciales y totales, calculado sobre la misma base válida.'),
            text(String(futureFundingSummary.nota_financiamiento_futuro ?? 'La encuesta actual no dispone de información específica sobre el financiamiento previsto para futuros estudios de posgrado')),
            table('Tabla 11 Cruce de nivel cursado y financiamiento utilizado',['Nivel cursado',...c.columnas,'Total'],[...c.filas.map((name,i)=>[name,...c.observadas[i],c.totalesFila[i]]),['Total',...c.columnas.map((_,j)=>c.observadas.reduce((n,row)=>n+row[j],0)),c.total]],'Cantidades observadas. El color de las celdas destaca su proporción por fila y no representa significancia.'),
            text(contrastText(r)),
            text(String(improvementSummary.interpretacion ?? 'No hay respuestas válidas para interpretar las mejoras curriculares.')),
            barChart('Figura 6 Aspectos por mejorar en el currículo','HU4_Aspectos_Mejora','Porcentajes sobre quienes respondieron la pregunta; se permite seleccionar varias opciones.'),
            table('Tabla 12 Aspectos por mejorar',['Aspecto','Personas','Porcentaje'],improvements.map(t=>[t.nombre,t.cantidad,pct(t.porcentaje)]),`Base: ${improvementSummary.participantes_respondieron ?? 0} participantes que respondieron. Total de selecciones: ${improvementSummary.total_selecciones ?? 0}. Se permiten respuestas múltiples y los porcentajes pueden sumar más de 100%.`,[0.64,0.16,0.2]),
            text('La convergencia entre preferencias temáticas, mejoras curriculares y menciones de empleadores orienta temas para estudio, pero no identifica una brecha causal ni autoriza eliminar asignaturas por su posición en un ranking. Las muestras no están pareadas y sus medias no deben restarse como formación recibida menos requerida.'),
        ]},
        { titulo:'6 Conclusiones y propuestas estratégicas', bloques:[
            text(r.titulados?`Los indicadores describen una muestra con ${pct(occupation?.valor)} de ocupación actual entre situaciones reconocidas y preferencias de posgrado concentradas principalmente en ${areas[0]?.nombre ?? 'áreas aún no identificadas'}. La información permite priorizar estudios complementarios, pero no estimar demanda efectiva de matrícula, inserción por cohorte ni rentabilidad de programas.`:'La generación no contiene respuestas de titulados visibles. No es posible sostener conclusiones sobre su perfil o demanda; se requiere revisar cargas y permisos.'),
            text('Se propone estudiar programas modulares en las áreas con mayor preferencia, contrastando nivel deseado, disponibilidad de pago, modalidad, costos y cupos. Antes de abrir una oferta, validar esos supuestos con un instrumento complementario y con la unidad académica responsable.'),
            text('Las fuentes históricas de financiamiento justifican investigar mecanismos de becas, crédito o convenios empresariales, sin asumir que los mismos mecanismos se repetirán. Para revisar el currículo, contrastar las mejoras señaladas con resultados de aprendizaje, contenidos y evidencia de desempeño. La valoración por competencia debe recogerse individualmente frente al puesto.'),
            sub('Estado del producto final solicitado'),
            table('Tabla 13 Cumplimiento y pendientes',['Componente','Estado','Pendiente verificable'],[
                ['Documento académico','Generado para revisión','Completar autoría, periodo, revisión docente y respaldo del levantamiento.'],
                ['Herramienta de recolección','Parcial','El sistema importa respuestas de formularios externos. No incorpora captura directa propia.'],
                ['Análisis y reportes','Implementado','Validar resultados y archivos exportados con el comité. Persisten las limitaciones de datos descritas.'],
                ['Experimentación de escenarios','Implementado','Los escenarios se prueban y descargan en el apartado Simulación. Las probabilidades son supuestos del equipo.'],
                ['Simulación de sistemas','Implementado','El apartado Simulación ejecuta los modelos de movilidad laboral y contratación. Estimar transiciones reales exige observaciones longitudinales.'],
            ],'La generación de un PDF no sustituye la experimentación ni acredita por sí sola el cumplimiento integral de la guía.',[0.25,0.2,0.55]),
            text('Para la fase de simulación puede estudiarse la matrícula de un programa bajo distintos cupos, aranceles y apoyos. Esa propuesta requiere estimar probabilidades de inscripción y abandono, costos y efectos de las ayudas; tales parámetros no están disponibles en las encuestas actuales. Los resultados hipotéticos deben identificarse como escenarios y separarse de las respuestas observadas.'),
        ]},
        { titulo:'7 Referencias bibliográficas', bloques:[
            text('Carrera de Ingeniería en Sistemas, Universidad Mayor de San Simón. (s. f.-a). Encuesta de opinión a titulados de Ingeniería en Sistemas [Conjunto de datos no publicado proporcionado por el docente].'),
            text('Carrera de Ingeniería en Sistemas, Universidad Mayor de San Simón. (s. f.-b). Encuesta empleadores II Sistemas [Conjunto de datos no publicado proporcionado por el docente].'),
            text('Actividad II. Análisis de mercado y herramienta de recolección de datos (enfoque ARCUSUR). (s. f.). [Informe académico proporcionado para contraste; archivo Actividad II TSS Actualizada.pdf].'),
            text('National Institute of Standards and Technology. (s. f.). Chi-square independence test. Dataplot. https://itl.nist.gov/div898/software/dataplot/refman1/auxillar/chistest.htm'),
            text('SciPy. (s. f.). fisher_exact. Definición bilateral de la prueba exacta con márgenes fijos. https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.fisher_exact.html'),
            text('Universidad Mayor de San Simón. (s. f.). Escudo UMSS. https://www.umss.edu.bo/escudo-umss/'),
        ]},
        { titulo:'Anexo Trazabilidad y alcance', bloques:[
            sub('Cruces exploratorios A, B, C y D'),
            ...academicRows(r,'Cruces_Contrastes').flatMap(row => [
                text(`${row.titulo}. ${row.reglas} Base: ${row.base_valida} de ${row.total}; excluidos: ${row.excluidos}.`),
                table(`Matriz ${row.cruce}`,['Fila','Columna','Observado','Esperado'],academicRows(r,`Cruce_${row.cruce}_Celdas`).map(c=>[c.fila,c.columna,c.observada,formatAcademicNumber(c.esperada,3)]),'Solo pares válidos; las frecuencias esperadas son teóricas.'),
                text(`Pearson sin Yates: chi²=${formatAcademicNumber(row.chi2,4)}, gl=${row.gl}; estado: ${row.estado_pearson}; p de Pearson=${formatAcademicNumber(row.p_pearson_valido,6)}. Fisher 2×2=${formatAcademicNumber(row.p_fisher_bilateral,6)}. Método aplicado: ${row.metodo_preferido}; p seleccionado=${formatAcademicNumber(row.p_metodo_preferido,6)}. Interpretación: ${row.interpretacion_metodo}. Tablas exactas enumeradas=${row.tablas_enumeradas}; simulaciones=${row.simulaciones}; semilla=${row.semilla}; error estándar Monte Carlo=${formatAcademicNumber(row.error_estandar_monte_carlo,6)}; IC95%=[${formatAcademicNumber(row.intervalo_95_inferior,6)}, ${formatAcademicNumber(row.intervalo_95_superior,6)}]. V de Cramér=${formatAcademicNumber(row.v_cramer,4)}. Mínima esperada=${formatAcademicNumber(row.esperada_minima,3)}; celdas <5: ${row.esperadas_menor5}. Alfa=${row.alfa}. Sin causalidad; no rechazar no demuestra independencia.`),
            ]),
            text(`Generado en UTC: ${r.generadoUTC}. Versión de método: ${r.version}. Huella SHA-256 del contenido analítico: ${r.huella}. Identifica la generación de datos, no el archivo PDF ni la autoría académica. No es una firma institucional.`),
            text(`Versión de datos (SHA-256): ${r.datosVersion ?? 'No registrada en esta generación local'}. Las tres exportaciones generales se derivan del mismo reporte.`),
            text(`Población de competencias: ${cohort}. El detalle completo de frecuencias, exclusiones, escalas y reglas de clasificación se conserva en el Excel de análisis de la misma generación.`),
            table('Tabla A1 Procedencia registrada',['Origen','Archivo','Respuestas'],academicRows(r,'Procedencia').map(row=>[String(row.tipo),String(row.archivo),cellNumber(row.respuestas)]),'Se presenta lo registrado en la base. Los nombres o huellas ausentes no se inventan.',[0.2,0.65,0.15]),
        ]},
    ];
    let tableNumber = 0;
    const numberedSections = sections.map(section => ({
        ...section,
        bloques: section.bloques.map(block => block.tipo !== 'tabla' ? block : {
            ...block,
            titulo: `Tabla ${++tableNumber}. ${block.titulo.replace(/^Tabla\s+(?:\d+[a-z]?|A1)\s+/i, '')}`,
        }),
    }));
    const resumen = `Este informe analiza ${r.titulados} respuestas de titulados y ${r.empleadores} de empleadores. ${occupation?.base_valida ? `La ocupación actual declarada alcanza ${pct(occupation.valor)} en su base válida.` : 'No hay una base válida para informar ocupación.'} ${areas.length ? `La mayor preferencia temática de posgrado corresponde a ${areas[0].nombre}.` : 'No hay preferencias temáticas utilizables.'} Los resultados permiten un diagnóstico descriptivo; faltan datos para evaluar preferencias de nivel y financiamiento futuro y suficiencia por competencia. La simulación de escenarios se presenta por separado en el apartado Simulación.`;
    return { titulo:'Análisis de mercado de titulados de Ingeniería en Sistemas', subtitulo:'Perfil profesional y formación continua frente a los requerimientos del sector productivo', resumen, sections: numberedSections };
}
const cellNumber = (v: unknown): number | null => value(v);

export function buildResultsReport(r: AnalysisReport) {
    const academic = buildAcademicReport(r);
    const publishedInterpretations = new Set([
        ...academicRows(r,'I316_Red_Egresados').map(row=>String(row.interpretacion ?? '')),
        ...academicRows(r,'Sector_Cargos_Resumen').map(row=>String(row.interpretacion ?? '')),
        ...academicRows(r,'HU4_Mejora_Resumen').map(row=>String(row.interpretacion ?? '')),
        ...academicRows(r,'HU3_Financiamiento_Resumen').flatMap(row=>[String(row.interpretacion_historica ?? ''),String(row.nota_financiamiento_futuro ?? '')]),
    ]);
    const sections = academic.sections
        .map(section => ({
            titulo: section.titulo.replace(/^\d+\s+/, ''),
            bloques: section.bloques.filter(block => block.tipo === 'tabla' || block.tipo === 'barras' || block.tipo === 'radar' ||
                (block.tipo === 'texto' && (block.texto.startsWith('El desempleo acumulado suma') || block.texto.startsWith('Se registran') || block.texto.startsWith('La fuente más declarada') || block.texto.includes('empleadores muestran acuerdo total o parcial') || publishedInterpretations.has(block.texto)))) as AcademicBlock[],
        }))
        .filter(section => section.bloques.length > 0);
    return {
        titulo: 'Resultados estadísticos del sistema',
        subtitulo: 'Tablas y gráficos descriptivos generados a partir de las encuestas',
        resumen: `Resultados procesados a partir de ${r.titulados} respuestas de titulados y ${r.empleadores} respuestas de empleadores. Estos resultados requieren interpretación y contexto por parte del equipo académico.`,
        sections,
    };
    /*
    const dataBlocks = academic.sections.flatMap(section => section.bloques)
        .filter(block => block.tipo === 'tabla' || block.tipo === 'barras' || block.tipo === 'radar')
        .filter(block => !(block.tipo === 'tabla' && String(block.titulo ?? '').toLowerCase().includes('corte')));
    const tablesAndBars = dataBlocks.filter(block => block.tipo !== 'radar');
    const radars = dataBlocks.filter(block => block.tipo === 'radar');
    return {
        titulo: 'Resultados estadísticos para el informe',
        subtitulo: 'Tablas, cruces y visualizaciones generadas a partir de las encuestas importadas',
        resumen: `Generación de resultados con ${r.titulados} respuestas de titulados y ${r.empleadores} respuestas de empleadores. Este archivo contiene evidencia estadística para apoyar el informe del equipo; no sustituye su estructura, interpretación ni redacción final.`,
        sections: [
            { titulo: 'Tablas y distribuciones', bloques: tablesAndBars },
            { titulo: 'Diagramas de radar', bloques: radars.length ? radars : [text('No hay suficientes valoraciones válidas para generar un diagrama de radar.')] },
            { titulo: 'Trazabilidad de la generación', bloques: [text(`Generado en UTC: ${r.generadoUTC}. Versión del método: ${r.version}. Huella SHA-256 del reporte: ${r.huella}. Las tablas y gráficos corresponden a esta generación de datos y deben revisarse antes de incorporarse al informe final.`)] },
        ],
    };
    */
}

function contrastText(r: AnalysisReport) {
    const rows = academicRows(r,'HU3_Contraste');
    const get = (key: string) => rows.find(row=>row.indicador===key)?.valor;
    if(r.cruce.estado==='frecuencias_bajas') return `El estadístico de Pearson es ${formatAcademicNumber(get('Chi-cuadrada'),3)}, con ${formatAcademicNumber(get('Grados de libertad'),0)} grados de libertad. ${formatAcademicNumber(get('Esperadas menores de 5'),0)} de ${r.cruce.filas.length*r.cruce.columnas.length} esperadas son menores de 5; la mínima es ${formatAcademicNumber(get('Mínima esperada'),3)}. La aproximación asintótica no cumple los criterios adoptados, por lo que no se presenta un p-valor interpretable ni una conclusión de asociación. Se requiere un método exacto o de permutación (NIST, s. f.).`;
    if(r.cruce.estado==='calculada') return `Pearson: ${formatAcademicNumber(get('Chi-cuadrada'),3)}, grados de libertad ${formatAcademicNumber(get('Grados de libertad'),0)} y p-valor ${Number(get('p-valor asintótico'))<0.0001?'< 0,0001':formatAcademicNumber(get('p-valor asintótico'),4)}. Con alfa ${formatAcademicNumber(get('Alfa'),2)}, ${Number(get('p-valor asintótico'))<Number(get('Alfa'))?'se encuentra evidencia de asociación':'no se encuentra evidencia suficiente de asociación'}. Esto no demuestra causalidad ni permite inferir intenciones futuras.`;
    return 'No hay condiciones suficientes para emitir una conclusión inferencial. La tabla y sus conteos permanecen disponibles como descripción; no se reemplaza la falta de un contraste válido por una afirmación de independencia.';
}
