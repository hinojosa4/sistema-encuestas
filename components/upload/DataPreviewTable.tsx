// components/upload/DataPreviewTable.tsx
import React from 'react';
import { Upload, Loader2 } from 'lucide-react';
import { fieldLabel } from '@/lib/surveyFields';

const labels: Record<string, string> = {
    anios_vida_profesional_normalizados: 'Experiencia válida (años)', tiempo_desempleado_meses: 'Desempleo válido (meses)',
    anios_vida_profesional: 'Experiencia (años)', tiempo_desempleado: 'Desempleo (meses)',
    anios_vida_profesional_original: 'Experiencia original', tiempo_desempleado_original: 'Desempleo original',
    situacion_laboral_actual: 'Situación laboral', sector_empresa_trabajo: 'Sector de trabajo',
    empresa_trabajo_actual: 'Empresa', rubro_empresa_trabajo: 'Rubro', respuesta_origen_id: 'Identificador original', fila_origen: 'Fila de origen',
};

function columnLabel(header: string) {
    const suffixes: Array<[string, string]> = [
        ['_codigo_original', 'código original'], ['_etiqueta_original', 'etiqueta original'],
        ['_escala_origen', 'escala de origen'], ['_valor_transformado', 'valor derivado para análisis'],
    ];
    for (const [suffix, description] of suffixes) if (header.endsWith(suffix)) return `${fieldLabel(header.slice(0, -suffix.length))} · ${description}`;
    return labels[header] ?? fieldLabel(header);
}

interface DataPreviewTableProps {
    headers: string[];
    dataPreview: Record<string, unknown>[];
    loading: boolean;
    onConfirm: () => void;
    canSave?: boolean;
}

export const DataPreviewTable: React.FC<DataPreviewTableProps> = ({
    headers,
    dataPreview,
    loading,
    onConfirm,
    canSave = true,
}) => {
    if (dataPreview.length === 0) return null;

    return (
        <div className="mt-6 sm:mt-8 border-t border-slate-100 pt-5 sm:pt-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                    <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                        Vista Previa de Datos ({dataPreview.length} registros detectados)
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-500">
                        Primeras 5 respuestas. Los valores vacíos no se convierten en cero.
                    </p>
                </div>

                <button
                    onClick={onConfirm}
                    disabled={loading || !canSave}
                    className="w-full sm:w-auto bg-umss-azul hover:bg-blue-900 text-white font-medium px-5 py-2.5 rounded-lg shadow transition-colors flex items-center justify-center gap-2 text-xs sm:text-sm disabled:opacity-50"
                >
                    {loading ? (
                        <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Procesando registros...</span>
                        </>
                    ) : (
                        <>
                            <Upload className="h-4 w-4" />
                            <span>Agregar respuestas validadas</span>
                        </>
                    )}
                </button>
            </div>

            <div className="overflow-x-auto max-h-72 border border-slate-200 rounded-lg w-full">
                <table className="min-w-full divide-y divide-slate-200 text-[11px] sm:text-xs text-left">
                    <thead className="bg-slate-100 sticky top-0 font-semibold text-slate-700">
                        <tr>
                            {headers.map((h, idx) => (
                                <th key={idx} className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                                    {columnLabel(h)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                        {dataPreview.slice(0, 5).map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-slate-50">
                                {headers.map((h, cIdx) => (
                                    <td key={cIdx} className="px-3 py-2 border-r border-slate-100 whitespace-nowrap text-slate-600">
                                        {String(row[h] ?? '')}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
