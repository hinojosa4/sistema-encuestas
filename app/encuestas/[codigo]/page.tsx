import ConsentScreen from '@/components/encuestas/ConsentScreen';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';
export default async function PublicSurveyPage({ params }: { params: Promise<{ codigo: string }> }) {
    const { codigo } = await params;
    if (codigo === 'demo-titulados' || codigo === 'prueba-titulados') redirect('/encuestas/encuesta-titulados');
    if (codigo === 'demo-empleadores') redirect('/encuestas/encuesta-empleadores');
    return <ConsentScreen codigo={codigo} />;
}
