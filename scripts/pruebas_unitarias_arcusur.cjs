const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
const X = require('xlsx');
const { PGlite } = require('@electric-sql/pglite');
require.extensions['.ts'] = (m, f) => m._compile(ts.transpileModule(fs.readFileSync(f, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, f);
const stats = require('../lib/statistics.ts');
const pipeline = require('../lib/importPipeline.ts');
const { codigoOrdinal, normalizarTexto } = require('../lib/dataMappers.ts');
const { buildCrossAnalyses } = require('../lib/crossAnalysis.ts');
const { classifyEmerging, summarizeEmerging } = require('../lib/emergingAreas.ts');
const { dataDictionary, variableCoverage } = require('../lib/dataDictionary.ts');
const { buildReport, tableToCsv } = require('../lib/reports.ts');
const { reportToWorkbook, uniqueSheetName } = require('../lib/excelExport.ts');
const cleanDataset = require('../lib/cleanDatasetExport.ts');
const postgraduate = require('../lib/postgraduate.ts');
const { buildFormationReportProfiles } = require('../lib/reportMultivariate.ts');
const { fieldLabel } = require('../lib/surveyFields.ts');
const { academicReportToPdf } = require('../lib/academicPdf.ts');
const { dashboardAnalysisColumns } = require('../lib/dashboardSurveyDto.ts');
const near = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) < tolerance, `${a} ≠ ${b}`);
const read = file => { const b = X.readFile(file); return X.utils.sheet_to_json(b.Sheets[b.SheetNames[0]], { defval: '' }); };

test('descriptivos: n−1, cuantiles tipo 7, modas, ausencias y nominales sin media', () => {
  const s = stats.describirCuantitativa([0, 1, 2, 2, 5, null, '', 'No sabe', NaN, Infinity]);
  assert.equal(s.total, 5); assert.equal(s.excluidos, 5); near(s.media, 2); near(s.varianzaMuestral, 3.5);
  near(s.desviacionMuestral, Math.sqrt(3.5)); assert.equal(s.q1, 1); assert.equal(s.q3, 2); assert.equal(s.rango, 5); assert.deepEqual(s.modas, [2]);
  assert.equal(stats.describirCuantitativa([]).media, null); assert.equal(stats.describirCuantitativa([1]).varianzaMuestral, null);
  assert.equal(stats.describirCuantitativa([0,0]).coeficienteVariacion, null);
  const n = stats.describirNominal(['A','B','B','',null]); assert.deepEqual(n.modas, ['B']); near(n.frecuencias[1].frecuenciaRelativa, 2/3); assert.equal(n.media, undefined);
  assert.deepEqual(stats.describirOrdinal(['Alto','Bajo','Medio','inválido'],['Bajo','Medio','Alto']).medianas,['Medio']);
});
test('Fisher: bilateral de referencia, márgenes degenerados, Pearson y tamaño de efecto', () => {
  near(stats.fisherExacta([[6,2],[1,4]]), 0.10256410256410256);
  // Controles independientes: probabilidades hipergeométricas con math.comb y Fraction de Python.
  near(stats.fisherExacta([[63,3],[27,5]]), 0.10888588107006804, 1e-10);
  near(stats.fisherExacta([[54,9],[12,5]]), 0.16203178498185952, 1e-10);
  assert.equal(stats.fisherExacta([[0,0],[1,2]]), null); assert.equal(stats.fisherExacta([[1.1,0],[1,2]]), null);
  const rows = [[54,9],[12,5]].flatMap((row,i)=>row.flatMap((n,j)=>Array.from({length:n},()=>({varX:String(i),varY:String(j)}))));
  const s=stats.calcularChiCuadrada(rows); assert.equal(s.estado,'frecuencias_bajas'); assert.equal(s.pValor,null); near(s.chi2,2.121575903088508,1e-8); near(s.vCramer,Math.sqrt(s.chi2/80));
});
test('temas: varias etiquetas, tildes, abreviaturas, negación, ambigüedad y revisiones vinculadas al original', () => {
  assert.deepEqual(classifyEmerging('IA e inteligencia artificial').etiquetas,['ia']);
  assert.deepEqual(classifyEmerging('CIBERSEGURIDAD; analítica; IoT y nube').etiquetas,['seguridad','datos','nube','automatizacion']);
  assert.equal(classifyEmerging('Ingeniería de sistemas').etiquetas.length,0);
  assert.equal(classifyEmerging('').estado,'sin_respuesta');
  const denied=classifyEmerging('No necesitamos IA; ciberseguridad'); assert.deepEqual(denied.etiquetas,['seguridad']); assert.equal(denied.requiereRevision,true);
  assert.deepEqual(classifyEmerging('No solo IA, también blockchain').etiquetas,['ia','blockchain']);
  const override={original:'Texto ambiguo',etiquetas:['ia','ia'],nota:'Revisado en contexto'};
  assert.deepEqual(classifyEmerging('Texto ambiguo',override).etiquetas,['ia']); assert.deepEqual(classifyEmerging('Otro texto',override).etiquetas,[]);
  const s=summarizeEmerging([{areas_emergentes_importantes:'IA y nube'},{areas_emergentes_importantes:''},{areas_emergentes_importantes:'???'}]);
  assert.equal(s.total,3); assert.equal(s.clasificables,1); assert.equal(s.sinRespuesta,1); assert.equal(s.sinClasificar,1); near(s.categorias.find(r=>r.id==='ia').porcentajeTotal,50);
});
test('diccionario y bases: encabezados exactos, rutas, No sabe y No aplica separados', () => {
  assert.equal(dataDictionary.length,81); assert.ok(dataDictionary.every(v=>v.encabezados_excel.length));
  const rows=[{ha_realizado_posgrado:'NO'},{ha_realizado_posgrado:'SI',nivel_posgrado_cursado:'Diplomado'},{ha_realizado_posgrado:'SI',nivel_posgrado_cursado:null}];
  const b=variableCoverage(rows,'nivel_posgrado_cursado'); assert.equal(b.total,3); assert.equal(b.aplicable,2); assert.equal(b.noAplica,1); assert.equal(b.validas,1); assert.equal(b.sinRespuesta,1);
  const row=pipeline.prepareRow({confianza_carrera_formadora:'No aplica',consistencia_titulo_competencias:'No sabe'},'encuesta_empleadores');
  assert.equal(variableCoverage([row],'confianza_carrera_formadora').noAplica,1); assert.equal(variableCoverage([row],'consistencia_titulo_competencias').noSabe,1);
  const confirmed=pipeline.prepareRow({tiempo_desempleado:'2',anios_vida_profesional:'10'},'encuesta_titulados','anios');
  assert.equal(pipeline.normalizeStored({...confirmed,version_mapeo:2},'encuesta_titulados').tiempo_desempleado_meses,2);
});
test('I4.9: la consulta analítica selecciona columnas mínimas y omite fila original/contactos', () => {
  const graduates = dashboardAnalysisColumns('encuesta_titulados').split(',');
  const employers = dashboardAnalysisColumns('encuesta_empleadores').split(',');
  for (const columns of [graduates, employers]) {
    assert.ok(columns.includes('id'));
    assert.ok(columns.includes('respuestas_originales'));
    assert.equal(columns.includes('raw_data'), false);
    assert.equal(columns.includes('respuesta_origen_id'), false);
  }
  assert.equal(graduates.includes('email_contacto'), false);
  assert.equal(graduates.includes('telefono_contacto'), false);
  assert.equal(employers.includes('correo_electronico'), false);
  assert.equal(employers.includes('nombre_empresa'), false);
});
test('Excel: colisiones reales de Metodologia y nombres largos, inválidos, duplicados y vacíos', () => {
  const used=new Set(); const names=['Metodologia','metodologia','a'.repeat(50),'a'.repeat(50),'[]:*?/\\',"'"].map(n=>uniqueSheetName(n,used));
  assert.equal(new Set(names.map(n=>n.toLowerCase())).size,names.length); assert.ok(names.every(n=>n.length<=31&&!/[\\/?:*\[\]]/.test(n)));
  const r={...buildReport([],[],{scope:'todos',corte:5},'2026-10-29T12:00:00Z'),huella:'test'};
  r.tablas.push({nombre:'HU4_Metodologia',descripcion:'',columnas:['Texto','Número','Ausente'],filas:[['=secreto',0,null]]});
  const b=reportToWorkbook(r); const bytes=X.write(b,{type:'buffer',bookType:'xlsx'}), opened=X.read(bytes,{type:'buffer'});
  assert.equal(opened.SheetNames.length,r.tablas.length+1); assert.equal(new Set(opened.SheetNames.map(n=>n.toLowerCase())).size,opened.SheetNames.length);
  const sheet=opened.Sheets[opened.SheetNames.at(-1)]; assert.equal(sheet.A2.v,"'=secreto"); assert.equal(sheet.B2.v,0); assert.equal(sheet.C2,undefined);
  assert.ok(tableToCsv(r.tablas.at(-1)).startsWith('\ufeff')); assert.ok(tableToCsv(r.tablas.at(-1)).includes("'=secreto"));
});
const graduatesSource=process.env.I32_GRADUATES_XLSX;
const employersSource=process.env.I312_EMPLOYERS_XLSX;
const stage2GraduateSource=process.env.I310_GRADUATES_XLSX;
const stage2EmployerSource=process.env.I312_EMPLOYERS_XLSX;
const officialRows=(path,type)=>pipeline.inspectRows(read(path),type).rows;

test('I4.5: códigos ordinales, etiquetas, estados y valores derivados cotejados con los dos Excel oficiales', {skip:!stage2GraduateSource||!stage2EmployerSource||!fs.existsSync(stage2GraduateSource)||!fs.existsSync(stage2EmployerSource)}, () => {
  const groups=[
    {rows:officialRows(stage2GraduateSource,'encuesta_titulados'),scales:pipeline.graduateScales},
    {rows:officialRows(stage2EmployerSource,'encuesta_empleadores'),scales:Object.fromEntries(pipeline.employerScales.map(field=>[field,'empleador']))},
  ];
  let totalCodes=0,noSabe=0,totalmenteEnDesacuerdo=0;
  const nativeCodesByScale={acuerdo:new Set(),empleador:new Set(),satisfaccion:new Set(),importancia:new Set()};
  for(const {rows,scales} of groups) for(const field of Object.keys(scales)) for(const row of rows) {
    const original=row.respuestas_originales[field],state=row.calidad_datos[field]?.estado;
    if(original===undefined||String(original).trim()==='') { assert.ok(['sin_respuesta','no_aplica','ruta_desconocida'].includes(state),`${field}: blank state was ${state}`); continue; }
    if(normalizarTexto(original)==='no sabe') { assert.equal(row.codigos_ordinales[field],null); assert.equal(row[field],null); assert.equal(state,'no_sabe'); noSabe++; continue; }
    const code=codigoOrdinal(original,scales[field]);
    if(code===null) { assert.equal(state,'invalida',`${field}: ${original}`); continue; }
    const levels=scales[field]==='empleador'||scales[field]==='satisfaccion'?3:4;
    assert.equal(row.codigos_ordinales[field],code); assert.equal(row[field],Number((1+(code-1)*4/(levels-1)).toFixed(4)));
    nativeCodesByScale[scales[field]].add(code);
    assert.equal(state,'respondida'); totalCodes++;
    if(['totalmente en desacuerdo','totalmente desacuerdo'].includes(normalizarTexto(original))) { assert.equal(code,1);totalmenteEnDesacuerdo++; }
  }
  assert.ok(totalCodes>0&&noSabe>0&&totalmenteEnDesacuerdo>0);
  assert.deepEqual([...nativeCodesByScale.acuerdo].sort(),[1,2,3,4]);
  assert.deepEqual([...nativeCodesByScale.empleador].sort(),[1,2,3]);
  for(const scale of ['acuerdo','empleador','satisfaccion','importancia']) for(let code=1;code<=(scale==='empleador'||scale==='satisfaccion'?3:4);code++) assert.equal(codigoOrdinal(code,scale),codigoOrdinal(String(code),scale));
  assert.equal(codigoOrdinal('No sabe','empleador'),null);
});

test('I4.7: perfil Área-financiamiento-experiencia usa exactamente 103 elegibles, sin afectar otros perfiles', {skip:!stage2GraduateSource||!fs.existsSync(stage2GraduateSource)}, () => {
  const g=officialRows(stage2GraduateSource,'encuesta_titulados');
  const profile=buildFormationReportProfiles(g).find(item=>item.id==='area-financiamiento-experiencia');
  const eligible=g.filter(row=>normalizarTexto(row.interes_futuro_posgrado)==='si'
    &&Boolean(postgraduate.normalizarAreaPosgrado(row.area_interes_posgrado))
    &&Boolean(postgraduate.normalizarFinanciamiento(row.financiamiento_posgrado_cursado))
    &&typeof row.anios_vida_profesional_normalizados==='number'&&Number.isFinite(row.anios_vida_profesional_normalizados));
  assert.ok(profile);assert.equal(profile.total,103);assert.equal(profile.excluded,81);assert.equal(eligible.length,103);
  const crosses=buildCrossAnalyses(g,[]);
  assert.equal(crosses.find(item=>item.id==='B').chi.total,151);
  assert.equal(crosses.find(item=>item.id==='C').chi.total,180);
  assert.equal(postgraduate.resumirFinanciamiento(g).fuentesValidas,119);
  assert.equal(postgraduate.resumirFormacion(g).redEgresados.si,103);
  const quality=variableCoverage([
    {x:null,calidad_datos:{x:{estado:'no_aplica'}}},{x:null,calidad_datos:{x:{estado:'sin_respuesta'}}},
    {x:null,calidad_datos:{x:{estado:'no_sabe'}}},{x:null,calidad_datos:{x:{estado:'invalida'}}},
    {x:'retained',calidad_datos:{x:{estado:'ruta_desconocida'}}},
  ],'x');
  assert.deepEqual([quality.noAplica,quality.sinRespuesta,quality.noSabe,quality.noInterpretable,quality.rutaNoConfirmada,quality.validas],[1,1,1,1,1,0]);
});

test('I4.10/I4.11: históricos C3 y libros/CSV limpios oficiales sobreviven generación y reapertura', {skip:!stage2GraduateSource||!stage2EmployerSource||!fs.existsSync(stage2GraduateSource)||!fs.existsSync(stage2EmployerSource)}, () => {
  const g=officialRows(stage2GraduateSource,'encuesta_titulados'),e=officialRows(stage2EmployerSource,'encuesta_empleadores');
  const hu1=require('../lib/employability.ts').resumirEmpleabilidad(g,3,2026),funding=postgraduate.resumirFinanciamiento(g);
  const officialReport=buildReport(g,e,{scope:'todos',corte:5},'2026-12-23T12:00:00.000Z');
  assert.equal(g.length,184);assert.equal(e.length,80);
  assert.equal(hu1.experiencia.total,180);near(hu1.experiencia.media,9.03,.01);assert.equal(hu1.desempleo.total,182);near(hu1.desempleo.media,2.74,.01);
  assert.ok(g.some(row=>row.anios_vida_profesional_original==='Dos años'&&row.anios_vida_profesional_normalizados===2));
  assert.ok(g.some(row=>row.tiempo_desempleado_original==='0'&&row.tiempo_desempleado_meses===0));
  assert.equal(hu1.cantidadEmpleos.validas,134);assert.equal(hu1.antiguedadLaboral.validas,139);assert.equal(hu1.emprendimientos.cantidad,17);
  assert.equal(funding.fuentesValidas,119);assert.equal(funding.distribucion.find(row=>row.nombre==='Recursos propios').cantidad,111);
  assert.equal(funding.distribucion.find(row=>row.nombre==='Recursos propios').porcentaje,93.28);
  near(funding.distribucion.filter(row=>row.nombre.startsWith('Beca')).reduce((n,row)=>n+row.porcentaje,0),6.72,1e-8);
  assert.equal(postgraduate.resumirFormacion(g).redEgresados.si,103);
  assert.ok(officialReport.tablas.find(table=>table.nombre==='HU4_Mejoras').filas.some(row=>row[2]===134&&row[4]===184));
  assert.equal(require('../lib/employerRoles.ts').summarizeEmployerRoles(e).seleccionesValidas,205);
  const rubros=new Set(e.map(row=>row.rubro_sector).filter(Boolean));assert.equal(rubros.size,15);
  assert.equal(pipeline.normalizeEmployerSector([...rubros].find(value=>/an[aá]lisis de datos/i.test(value))),'ANÁLISIS DE DATOS');
  assert.equal(pipeline.normalizeEmployerSector([...rubros].find(value=>/servicios de tecnologías|desarrollo de software/i.test(value))),'TECNOLOGÍA');
  assert.equal(pipeline.normalizeEmployerSector('OTROS'),'OTROS');

  const outDir='tmp/i4-verificacion';fs.mkdirSync(outDir,{recursive:true});
  const xlsxPath=`${outDir}/dataset-oficial-limpio.xlsx`;
  X.writeFile(cleanDataset.createCleanDatasetWorkbook(g,e),xlsxPath);
  const reopened=X.readFile(xlsxPath);
  assert.deepEqual(reopened.SheetNames,['Titulados_Limpios','Empleadores_Limpios','Metadatos_Limpieza','Guia_de_datos']);
  const gx=X.utils.sheet_to_json(reopened.Sheets.Titulados_Limpios,{defval:''}),ex=X.utils.sheet_to_json(reopened.Sheets.Empleadores_Limpios,{defval:''});
  assert.equal(gx.length,184);assert.equal(ex.length,80);
  for(const [source,exported,scales] of [[g,gx,pipeline.graduateScales],[e,ex,Object.fromEntries(pipeline.employerScales.map(field=>[field,'empleador']))]]) for(let i=0;i<source.length;i++) for(const field of Object.keys(scales)) {
    const code=source[i].codigos_ordinales[field];if(code===null||code===undefined)continue;
    assert.equal(exported[i][`${field}_codigo_original`],code);assert.equal(exported[i][`${field}_etiqueta_original`],source[i].respuestas_originales[field]);
    assert.equal(exported[i][`${field}_escala_origen`],scales[field]);assert.equal(exported[i][`${field}_valor_transformado`],source[i][field]);
    assert.equal(exported[i][`${field}_estado`],source[i].calidad_datos[field]?.estado);
  }
  const originalRubros=[...rubros].sort();
  assert.deepEqual([...new Set(ex.map(row=>row.rubro_sector).filter(Boolean))].sort(),originalRubros);
  assert.ok(ex.every(row=>row.rubro_sector_categoria===pipeline.normalizeEmployerSector(row.rubro_sector)));
  for(const rows of [gx,ex]) for(const row of rows) for(const key of Object.keys(row)) assert.doesNotMatch(key,/correo|telefono|linkedin|nombre_empresa|empresa_trabajo_actual/i);
  const gCsvPath=`${outDir}/titulados-limpios.csv`,eCsvPath=`${outDir}/empleadores-limpios.csv`;
  fs.writeFileSync(gCsvPath,cleanDataset.cleanRowsToCsv(g));fs.writeFileSync(eCsvPath,cleanDataset.cleanRowsToCsv(e));
  const parseCsv=file=>require('papaparse').parse(fs.readFileSync(file,'utf8'),{header:true,skipEmptyLines:true}).data;
  const gc=parseCsv(gCsvPath),ec=parseCsv(eCsvPath);assert.equal(gc.length,184);assert.equal(ec.length,80);
  assert.ok(Object.keys(gc[0]).some(key=>key.includes('código original')),'CSV parse must preserve named headers');
  assert.deepEqual([...new Set(ec.map(row=>row['Rubro original de la organización']).filter(Boolean))].sort(),originalRubros);
  assert.ok(Object.keys(gc[0]).some(key=>key.includes('código original')&&/posgrado/i.test(key)));
  for(const [source,exported,scales] of [[g,gc,pipeline.graduateScales],[e,ec,Object.fromEntries(pipeline.employerScales.map(field=>[field,'empleador']))]]) for(let i=0;i<source.length;i++) for(const field of Object.keys(scales)) {
    const code=source[i].codigos_ordinales[field];if(code===null||code===undefined)continue;
    const label=fieldLabel(field);
    assert.equal(Number(exported[i][`${label} (código original)`]),code,`${field} row ${i}: CSV header '${label} (código original)' absent`);
    assert.equal(exported[i][`${label} (etiqueta original)`],source[i].respuestas_originales[field]);
    assert.equal(exported[i][`${label} (escala de origen)`],scales[field]);
    assert.equal(Number(exported[i][`${label} (valor derivado explícito)`]),source[i][field]);
    assert.equal(exported[i][`${label} (estado de respuesta)`],source[i].calidad_datos[field]?.estado);
  }
  for(const rows of [gc,ec]) for(const key of Object.keys(rows[0])) assert.doesNotMatch(key,/correo|telefono|linkedin|nombre_empresa|empresa_trabajo_actual/i);
  assert.ok(!JSON.stringify(gx).match(/@|linkedin\.com/i));
});

test('fuentes reales: controles, cruces A–D, agregados privados y PDF/Excel del mismo reporte', {skip:!graduatesSource||!employersSource||!fs.existsSync(graduatesSource)||!fs.existsSync(employersSource)}, async () => {
  const g=pipeline.inspectRows(read(graduatesSource),'encuesta_titulados').rows;
  const inspection=pipeline.inspectRows(read(employersSource),'encuesta_empleadores');
  const e=inspection.rows;
  assert.equal(g.length,184); assert.equal(e.length,80); assert.equal(inspection.recognizedFields,30); assert.equal(inspection.exactDuplicates,0);
  const crosses=buildCrossAnalyses(g,e); const find=id=>crosses.find(c=>c.id===id).chi;
  // Crosses A–D use official originals. Reference counts/matrices were
  // independently tabulated from the raw response fields (not from this module).
  assert.deepEqual([find('A').filas,find('A').columnas,find('A').matriz,find('A').total],[
    ['Diplomado','Posgrado superior'],['Recursos propios','Con beca'],[[77,3],[34,5]],119,
  ]);
  assert.deepEqual([find('B').filas,find('B').columnas,find('B').matriz,find('B').total],[
    ['IA','Ingeniería de Software','Redes de Datos y Seguridad','Otras áreas'],['Más de 5 años','Hasta 5 años'],[[46,23],[10,26],[15,16],[9,6]],151,
  ]);
  assert.deepEqual([find('C').filas,find('C').columnas,find('C').matriz,find('C').total],[
    ['Más de 5 años','Hasta 5 años'],['Sí','No'],[[69,27],[48,36]],180,
  ]);
  assert.deepEqual([find('D').filas,find('D').columnas,find('D').matriz,find('D').total],[
    ['Público','Privado'],['Sí','No'],[[12,5],[54,9]],80,
  ]);
  near(find('A').esperadas[0][0],74.6218487394958); near(find('A').esperadas[1][1],2.6218487394957983);
  near(find('A').chi2,3.4399511290136298); assert.equal(find('A').pValor,null); near(find('A').fisherP,0.11207426412599385);
  near(find('B').chi2,14.926638522893636); near(find('B').pValor,0.0018804267754828352); assert.equal(find('B').fisherP,null);
  near(find('C').chi2,4.273940345368919); near(find('C').pValor,0.03870108757194801); near(find('C').fisherP,0.04297127920131345);
  near(find('D').chi2,2.1215759030885084); assert.equal(find('D').pValor,null); near(find('D').fisherP,0.16203178498185952);
  const d=find('D'); assert.deepEqual(d.matriz[d.filas.indexOf('Privado')], d.columnas[0]==='Sí'?[54,9]:[9,54]);
  const r={...buildReport(g,e,{scope:'todos',corte:5},'2026-10-29T12:00:00Z'),huella:'validacion-local-80'};
  const contrasts=r.tablas.find(t=>t.nombre==='Cruces_Contrastes');
  assert.equal(contrasts.filas.length,7);
  assert.ok(contrasts.filas.some(item=>item[0]==='A_original' && item[12]==='Fisher–Freeman–Halton exacto'));
  for (const [id,base,stat,pearson,fisher] of [
    ['A',119,3.4399511290136298,null,0.11207426412599385],
    ['B',151,14.926638522893636,0.0018804267754828352,null],
    ['C',180,4.273940345368919,0.03870108757194801,0.04297127920131345],
    ['D',80,2.1215759030885084,null,0.16203178498185952],
  ]) {
    const row=contrasts.filas.find(item=>item[0]===id); assert.equal(row[5],base); near(row[7],stat);
    assert.equal(row[10],pearson); if(fisher===null) assert.equal(row[11],null); else near(row[11],fisher);
  }
  for (const [id,totalSurvey,observed] of [
    ['A',184,[[77,3],[34,5]]],
    ['B',184,[[46,23],[10,26],[15,16],[9,6]]],
    ['C',184,[[69,27],[48,36]]],
    ['D',80,[[12,5],[54,9]]],
  ]) {
    const cellTable=r.tablas.find(t=>t.nombre===`Cruce_${id}_Celdas`);
    assert.ok(cellTable,`falta el detalle de celdas ${id}`);
    const base=observed.flat().reduce((sum,value)=>sum+value,0);
    const rowTotals=observed.map(row=>row.reduce((sum,value)=>sum+value,0));
    const colTotals=observed[0].map((_,column)=>observed.reduce((sum,row)=>sum+row[column],0));
    assert.equal(cellTable.filas.length,observed.length*observed[0].length);
    cellTable.filas.forEach((cell,index)=>{
      const i=Math.floor(index/observed[0].length),j=index%observed[0].length;
      assert.equal(cell[2],observed[i][j]);
      near(cell[3],rowTotals[i]*colTotals[j]/base);
      near(cell[4],observed[i][j]/rowTotals[i]*100);
      assert.deepEqual(cell.slice(5),[totalSurvey,base,totalSurvey-base]);
    });
  }
  assert.ok(!JSON.stringify(r).includes(e[0].nombre_empresa));
  const bytes=await academicReportToPdf(r); assert.equal(Buffer.from(bytes).subarray(0,5).toString(),'%PDF-');
  fs.mkdirSync('tmp/arcusur',{recursive:true}); fs.writeFileSync('tmp/arcusur/reporte-verificado.pdf',bytes);
  X.writeFile(reportToWorkbook(r),'tmp/arcusur/reporte-verificado.xlsx');
  fs.writeFileSync('tmp/arcusur/control.json',JSON.stringify({cruces:crosses.map(c=>({id:c.id,...c.chi})),areas:summarizeEmerging(e).categorias,bases:{total:e.length,clasificables:summarizeEmerging(e).clasificables,sinRespuesta:summarizeEmerging(e).sinRespuesta,sinClasificar:summarizeEmerging(e).sinClasificar,noSabe:summarizeEmerging(e).noSabe,noInterpretable:summarizeEmerging(e).noInterpretable}},null,2));
});

test('SQL: respaldo atómico 53→80, reimportación, rollback, concurrencia, permisos y conservación de 148 titulados', async () => {
  const db=new PGlite(); const admin='00000000-0000-0000-0000-000000000001';
  try {
    await db.exec(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY); INSERT INTO auth.users VALUES('${admin}');
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;`);
    for(const name of ['mejorar_base_datos.sql','habilitar_carga_validada.sql','configurar_acceso_administrador.sql','reemplazo_seguro_empleadores.sql','reemplazo_seguro_empleadores.sql']) await db.exec(fs.readFileSync('scripts/'+name,'utf8'));
    await db.query('INSERT INTO public.administradores_sistema(usuario_id) VALUES($1)',[admin]);
    await db.exec("INSERT INTO public.encuesta_titulados(edad) SELECT 'test' FROM generate_series(1,148); INSERT INTO public.encuesta_empleadores(nombre_empresa) SELECT 'anterior' FROM generate_series(1,53)");
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[admin]);
    const original=(await db.query('SELECT * FROM public.encuesta_titulados ORDER BY id')).rows;
    const before=async()=>(await db.query('SELECT public.previsualizar_reemplazo_empleadores() r')).rows[0].r;
    const preview=await before(); assert.equal(preview.empleadores,53); assert.equal(preview.titulados,148);
    const payload=Array.from({length:80},(_,i)=>({archivo_sha256:'a'.repeat(64),hoja_origen:'Respuestas',archivo_nombre:'fixture.xlsx',fila_origen:i+2,version_mapeo:3,raw_data:{indice:i},respuesta_hash:i.toString(16).padStart(64,'0'),areas_emergentes_importantes:'IA',herramientas_tecnologicas_demandadas:'Original M'}));
    // Error en la última fila revierte también las 79 anteriores y el respaldo.
    await assert.rejects(db.query('SELECT public.reemplazar_encuesta_empleadores($1,$2)',[JSON.stringify(payload.map((r,i)=>i===79?{...r,fila_origen:1}:r)),preview.version]));
    assert.equal((await before()).empleadores,53); assert.equal((await db.query('SELECT * FROM public.respaldos_empleadores')).rows.length,0);
    const replace=async(version,rows=payload)=>(await db.query('SELECT public.reemplazar_encuesta_empleadores($1,$2) r',[JSON.stringify(rows),version])).rows[0].r;
    const result=await replace(preview.version); assert.equal(result.inserted,80); assert.equal(result.sin_cambios,false); assert.ok(result.respaldo_id);
    assert.equal((await before()).empleadores,80); assert.deepEqual((await db.query('SELECT * FROM public.encuesta_titulados ORDER BY id')).rows,original);
    const backup=(await db.query('SELECT * FROM public.respaldos_empleadores')).rows[0]; assert.equal(backup.datos.length,53);
    await assert.rejects(replace(preview.version),e=>e.code==='40001');
    const second=await replace((await before()).version); assert.equal(second.sin_cambios,true); assert.equal((await db.query('SELECT * FROM public.respaldos_empleadores')).rows.length,1);
    const id=(await db.query('SELECT min(id)::int id FROM public.encuesta_empleadores')).rows[0].id;
    const review=(await db.query("SELECT public.revisar_areas_empleador($1,'IA',ARRAY['ia','ia'],'Confirmado') r",[id])).rows[0].r; assert.deepEqual(review.etiquetas,['ia']); assert.equal(review.revisado_por,admin);
    await assert.rejects(db.query("SELECT public.revisar_areas_empleador($1,'otro texto',ARRAY['ia'],'Confirmado')",[id]),e=>e.code==='40001');
    await assert.rejects(db.query("SELECT public.revisar_areas_empleador($1,'IA',ARRAY['etiqueta-inventada'],'Confirmado')",[id]),e=>e.code==='22023');
    assert.equal((await db.query('SELECT * FROM public.revisiones_areas_empleadores')).rows.length,1);
    const reviewTools=(await db.query("SELECT public.revisar_temas_empleador($1,'herramientas_tecnologicas_demandadas','Original M',ARRAY['ia','ia'],'Ajuste tras leer el contexto',false,NULL) r",[id])).rows[0].r;
    assert.deepEqual(reviewTools.etiquetas,['ia']); assert.equal(reviewTools.revisado_por,admin);
    const custom=(await db.query("SELECT public.agregar_categoria_tema_empleador('herramientas_tecnologicas_demandadas','custom_frameworks_emergentes','Frameworks emergentes') r")).rows[0].r; assert.equal(custom.id,'custom_frameworks_emergentes');
    const customReview=(await db.query("SELECT public.revisar_temas_empleador($1,'herramientas_tecnologicas_demandadas','Original M',ARRAY['custom_frameworks_emergentes'],'Añadido al nuevo catálogo',false,NULL) r",[id])).rows[0].r; assert.deepEqual(customReview.etiquetas,['custom_frameworks_emergentes']);
    const remapped=payload.map(r=>({...r,version_mapeo:4})); await replace((await before()).version,remapped);
    const persisted=(await db.query("SELECT clasificacion_areas,clasificacion_herramientas FROM public.encuesta_empleadores WHERE respuesta_hash=$1",['0'.repeat(64)])).rows[0];
    assert.deepEqual(persisted.clasificacion_areas.etiquetas,['ia']); assert.deepEqual(persisted.clasificacion_herramientas.etiquetas,['custom_frameworks_emergentes']);
    const currentId=(await db.query("SELECT id FROM public.encuesta_empleadores WHERE respuesta_hash=$1",['0'.repeat(64)])).rows[0].id;
    const restored=(await db.query("SELECT public.restaurar_tema_automatico_empleador($1,'herramientas_tecnologicas_demandadas','Original M','Se verificó que correspondía al clasificador automático') r",[currentId])).rows[0].r;
    assert.equal(restored.restaurada_clasificacion_automatica,true);
    const afterRestore=(await db.query("SELECT clasificacion_herramientas,herramientas_tecnologicas_demandadas FROM public.encuesta_empleadores WHERE id=$1",[currentId])).rows[0];
    assert.equal(afterRestore.clasificacion_herramientas,null); assert.equal(afterRestore.herramientas_tecnologicas_demandadas,'Original M');
    await assert.rejects(db.query("SELECT public.restaurar_tema_automatico_empleador($1,'herramientas_tecnologicas_demandadas','Original M','Segunda restauración')",[currentId]),e=>e.code==='22023');
    await db.query("SELECT set_config('request.jwt.claim.sub','',false)");
    await assert.rejects(db.query("SELECT public.restaurar_tema_automatico_empleador($1,'herramientas_tecnologicas_demandadas','Original M','No autorizado')",[currentId]),e=>e.code==='42501');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[admin]);
    await assert.rejects(db.query("SELECT public.revisar_temas_empleador($1,'herramientas_tecnologicas_demandadas','incorrecto',ARRAY['ia'],'Nota',false,NULL)",[id]),e=>e.code==='40001');
    await assert.rejects(db.query("SELECT public.revisar_temas_empleador($1,'herramientas_tecnologicas_demandadas','Original M',ARRAY[]::text[],'Nota',true,NULL)",[id]),e=>e.code==='22023');
    assert.equal((await db.query('SELECT * FROM public.revisiones_temas_empleadores')).rows.length,3);
    await db.query("SELECT set_config('request.jwt.claim.sub','',false)"); await db.exec('SET ROLE authenticated');
    await assert.rejects(before(),e=>e.code==='42501'); await assert.rejects(replace('x'),e=>e.code==='42501');
    await assert.rejects(db.query("SELECT public.agregar_categoria_tema_empleador('areas_emergentes_importantes','custom_no_autorizada','No autorizada')"),e=>e.code==='42501');
    await assert.rejects(db.query("SELECT public.revisar_temas_empleador($1,'areas_emergentes_importantes','IA',ARRAY['ia'],'Nota',false,NULL)",[id]),e=>e.code==='42501');
    assert.equal((await db.query('SELECT * FROM public.respaldos_empleadores')).rows.length,0);
    await db.exec('RESET ROLE'); await db.exec('SET ROLE anon'); await assert.rejects(before(),e=>e.code==='42501');
  } finally { await db.close(); }
});
