'use client';

import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import { detectarReenvios, inspectRows, isPersonalHeader, minimizeOriginalRow, MAX_ROWS, sha256, safeSpreadsheetValue, type Row, type SurveyType } from '@/lib/importPipeline';
import { readCsv, readSheet } from '@/lib/readSurveyFile';
import { validarArchivo } from '@/lib/fileValidation';
import { TableSelector } from '@/components/upload/TableSelector';
import { DropZone } from '@/components/upload/DropZone';
import { DataPreviewTable } from '@/components/upload/DataPreviewTable';
import { UserFacingError, fileErrorMessage } from '@/lib/userMessages';
import { fieldLabel } from '@/lib/surveyFields';
import { graduateScales, employerScales } from '@/lib/importPipeline';

export default function UploadScreen() {
    const [target, setTarget] = useState<SurveyType>('encuesta_titulados');
    const [rows, setRows] = useState<Row[]>([]);
    const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
    const [sheetName, setSheetName] = useState('');
    const [source, setSource] = useState({ name: '', hash: '' });
    const [loading, setLoading] = useState(false);
    const [originalView, setOriginalView] = useState(false);
    const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
    const generation = useRef(0);
    const result = useMemo(() => inspectRows(rows, target), [rows, target]);
    const reenvios = useMemo(() => detectarReenvios(rows, target), [rows, target]);
    const hasWarnings = result.issues.length > 0 || result.unknownHeaders.length > 0;
    const hasObservations = hasWarnings || result.errors.length > 0;
    const canSave = result.rows.length > 0 && result.errors.length === 0;
    const rowsWithWarnings = new Set(result.issues.map(issue => issue.fila)).size;
    const reset = (clearMessage = true) => { generation.current++; setRows([]); setWorkbook(null); setSource({ name: '', hash: '' }); setSheetName(''); if (clearMessage) setMessage(null); };

    const openFile = async (file: File) => {
        reset();
        const request = generation.current;
        const validation = validarArchivo(file);
        if (!validation.isValid) { setMessage({ error: true, text: validation.errorMessage! }); return; }
        setLoading(true);
        try {
            const bytes = await file.arrayBuffer();
            const hash = await sha256(bytes);
            if (request !== generation.current) return;
            if (file.name.toLowerCase().endsWith('.csv')) {
                setRows(readCsv(bytes)); setSheetName('CSV');
            } else {
                const book = XLSX.read(bytes, { type: 'array', sheetRows: MAX_ROWS + 2 });
                const name = book.SheetNames[0];
                if (!name) throw new UserFacingError('El archivo no contiene hojas. Selecciona otro archivo de respuestas.');
                const data = readSheet(book, name);
                setWorkbook(book); setSheetName(name); setRows(data);
            }
            setSource({ name: file.name, hash });
        } catch (error) {
            setRows([]); setWorkbook(null); setSource({ name: '', hash: '' });
            setMessage({ error: true, text: fileErrorMessage(error) });
        } finally { if (request === generation.current) setLoading(false); }
    };

    const save = async () => {
        if (!canSave || loading) return;
        setLoading(true); setMessage(null);
        try {
            const response = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
                body: JSON.stringify({ target, rows: result.rows, reenvios, sourceHeaders: Object.keys(rows[0] ?? {}), fileHash: source.hash, fileName: source.name, sheetName }) });
            const resultBody = await response.json() as { inserted?: number | null; skipped?: number | null; warnings?: number; error?: string };
            if (!response.ok) throw new UserFacingError(resultBody.error ?? 'No se pudo validar la carga en el servidor.');
            const count = resultBody.inserted;
            setMessage({ error: false, text: count == null ? 'La carga se completó y los registros anteriores se conservaron.' :
                `${count} respuestas nuevas guardadas; ${resultBody.skipped ?? 0} ya existentes omitidas. Los registros anteriores se conservaron.` });
            reset(false);
        } catch (error) { setMessage({ error: true, text: error instanceof UserFacingError ? error.message : 'No se pudo validar o guardar la carga. Comprueba tu conexión e inténtalo nuevamente.' }); }
        finally { setLoading(false); }
    };
    const downloadIssues = () => {
        const report = result.issues.map(i => Object.fromEntries(Object.entries({ ...i, campo: fieldLabel(i.campo) }).map(([k, v]) => [k, safeSpreadsheetValue(v)])));
        const blob = new Blob(['\ufeff', Papa.unparse(report)], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob), link = document.createElement('a');
        link.href = url; link.download = 'observaciones_carga.csv'; link.click(); URL.revokeObjectURL(url);
    };
    const preparedPreview = result.rows.map(row => {
        const display: Row = { ...row };
        const originals = row.respuestas_originales && typeof row.respuestas_originales === 'object' ? row.respuestas_originales as Row : {};
        const codes = row.codigos_ordinales && typeof row.codigos_ordinales === 'object' ? row.codigos_ordinales as Row : {};
        for (const [field, code] of Object.entries(codes)) {
            display[`${field}_codigo_original`] = code;
            display[`${field}_etiqueta_original`] = originals[field] ?? null;
            display[`${field}_escala_origen`] = field in graduateScales ? graduateScales[field] : employerScales.includes(field) || field === 'participacion_plan_estrategico' ? 'empleador' : 'no_identificada';
            display[`${field}_valor_transformado`] = row[field] ?? null;
            delete display[field];
        }
        return display;
    });
    const preview = originalView ? rows.map(minimizeOriginalRow) : preparedPreview;
    const hiddenPreviewFields = new Set(['raw_data', 'respuestas_originales', 'calidad_datos', 'codigos_ordinales', 'selecciones_multiples', 'version_mapeo', 'respuesta_origen_id', 'correo_microsoft', 'nombre_microsoft', 'email_contacto', 'telefono_contacto', 'linkedin_url', 'correo_electronico', 'marca_temporal_original', 'empresa_trabajo_actual', 'nombre_empresa', 'nombre_empresa_normalizado']);
    const previewHeaders = Object.keys(preview[0] ?? {}).filter(k => !hiddenPreviewFields.has(k) && !isPersonalHeader(k));

    return <div className="max-w-6xl mx-auto py-8 px-4"><div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-8 space-y-5">
        <div><h1 className="text-2xl font-bold text-umss-azul">Cargar y revisar respuestas</h1>
            <p className="text-sm text-slate-600 mt-2">Selecciona el instrumento y el archivo. El sistema limpia y transforma las respuestas automáticamente; revisa el resumen antes de guardarlas.</p></div>
        <TableSelector targetTable={target} setTargetTable={t => { reset(); setTarget(t); }} disabled={loading} />
        <DropZone fileName={source.name} disabled={loading} onFileDrop={openFile} onFileSelected={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void openFile(file); }} />
        {workbook && <label className="block text-sm font-medium">Hoja del libro
            <select disabled={loading} value={sheetName} onChange={e => {
                setSheetName(e.target.value); setMessage(null);
                try { setRows(readSheet(workbook, e.target.value)); } catch (err) { setRows([]); setMessage({ error: true, text: fileErrorMessage(err) }); }
            }} className="block border border-slate-300 rounded-lg p-2 mt-1 w-full">{workbook.SheetNames.map(n => <option key={n}>{n}</option>)}</select></label>}
        {loading && <p role="status" className="text-sm text-umss-azul">Procesando la carga…</p>}
        {message && <p role={message.error ? 'alert' : 'status'} className={`p-4 rounded-lg text-sm ${message.error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{message.text}</p>}
        {source.name && <>
            <p className="text-sm text-slate-600">Preparación automática: se conservan las respuestas necesarias para el análisis; contactos e identificadores directos se excluyen de nuevas cargas. Los valores ambiguos se mantienen para revisión y fuera de los indicadores.</p>
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-4">
                <p><span className="block text-xs text-slate-500">Registros leídos</span><strong>{rows.length}</strong></p>
                <p><span className="block text-xs text-slate-500">Válidos para carga</span><strong>{result.rows.length}</strong></p>
                <p><span className="block text-xs text-slate-500">Con advertencias</span><strong>{rowsWithWarnings + (result.unknownHeaders.length ? 1 : 0)}</strong></p>
                <p><span className="block text-xs text-slate-500">Errores críticos</span><strong className={result.errors.length ? 'text-red-700' : ''}>{result.errors.length}</strong></p>
            </div>
            <p className="text-xs text-slate-500">Tipo: {target === 'encuesta_titulados' ? 'Titulados' : 'Empleadores'} · Hoja: {sheetName} · Variables identificadas: {result.recognizedFields} de {result.expectedFields}{result.emptyRows > 0 && ` · ${result.emptyRows} filas vacías`}{result.duplicates > 0 && ` · ${result.duplicates} identificadores repetidos`}</p>
            <p className="text-sm text-slate-600">{result.exactDuplicates} coincidencias exactas de contenido · {result.repeatedOrganizations} nombres de organización repetidos. Las organizaciones repetidas no se eliminan; cada envío puede ser válido.</p>
            {rows.length > 0 && target === 'encuesta_titulados' && <p className="text-sm text-slate-600">{reenvios.length === 0 ? 'No se encontraron envíos repetidos con el mismo correo y teléfono.' : <><strong>Envíos repetidos: {reenvios.length}</strong> (mismo correo y teléfono). Se usa el más reciente de cada persona; los anteriores se guardan marcados y no entran en los análisis. Respuestas para análisis: <strong>{result.rows.length - reenvios.length}</strong>.</>} Sin un correo y un teléfono válidos no se puede comprobar.</p>}
            {rows.length > 0 && <p className="text-sm text-slate-600">Preguntas reconocidas: {result.recognizedFields} de {result.expectedFields}. Las columnas auxiliares de puntuación y comentarios no se cuentan como preguntas.</p>}
            {result.errors.map(e => <p role="alert" key={e} className="text-red-700 text-sm">{e}</p>)}
            {hasObservations && <details className="rounded-lg border border-slate-200 p-3 text-sm text-slate-600"><summary className="cursor-pointer font-medium text-slate-700">Ver observaciones</summary><p className="mt-3 text-xs">Las advertencias no descartan automáticamente respuestas opcionales ni posibles duplicados.</p>
            {result.unknownHeaders.length > 0 && <div className="mt-3 text-sm">Columnas adicionales conservadas ({result.unknownHeaders.length}):
                <ul className="list-disc pl-5">{result.unknownHeaders.map(h => <li key={h}><strong>{h}</strong> · Advertencia · Comprueba que no corresponda a una pregunta faltante o a una columna auxiliar.</li>)}</ul></div>}
            {result.errors.length > 0 && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800"><p className="font-semibold">Errores críticos · la carga está bloqueada</p><ul className="mt-2 list-disc pl-5">{result.errors.map((e, i) => <li key={i}><strong>Archivo</strong> · Error crítico · {e} · Acción: corrige la estructura o el identificador en una copia de trabajo y vuelve a revisar.</li>)}</ul></div>}
            {result.issues.length > 0 && <div className="mt-3 text-sm"><div className="flex flex-wrap justify-between gap-3"><p>{result.issues.length} notas sobre valores o rutas del cuestionario.</p><button disabled={loading} onClick={downloadIssues} className="text-umss-azul underline shrink-0">Descargar detalle</button></div>
                <div className="overflow-auto max-h-56 mt-2"><table className="w-full min-w-[640px] text-xs text-left"><thead><tr><th>Fila de origen</th><th>Variable</th><th>Tipo</th><th>Explicación</th><th>Acción recomendada</th></tr></thead><tbody>{result.issues.slice(0, 100).map((i, n) => <tr key={n}><td className="p-1">{i.fila}</td><td className="p-1">{fieldLabel(i.campo)}</td><td className="p-1">{i.tipo}</td><td className="p-1">{i.mensaje}</td><td className="p-1">{i.recomendacion}</td></tr>)}</tbody></table></div>
                {result.issues.length > 100 && <p>Se muestran 100; el archivo descargado contiene todas.</p>}</div>}
            </details>}
            <button disabled={loading} onClick={() => setOriginalView(!originalView)} className="text-sm text-umss-azul underline">{originalView ? 'Ver datos transformados' : 'Comparar con datos originales'}</button>
            <DataPreviewTable headers={previewHeaders} dataPreview={preview} loading={loading} canSave={canSave} onConfirm={save} />
        </>}
    </div></div>;
}
