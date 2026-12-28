import type { Metadata } from 'next';
import { AdminSessionGuard } from '@/components/auth/AdminSessionGuard';
import { SimulationScreen } from '@/components/simulacion/SimulationScreen';
import { requireAdministrator } from '@/lib/auth/server';
import { cargarBaseActual } from '@/lib/simulacion/baseActual';

export const metadata: Metadata = { title: 'Simulación - UMSS ARCUSUR' };

export default async function SimulationPage() {
    const { client } = await requireAdministrator('/simulacion');
    return <AdminSessionGuard><SimulationScreen baseActual={await cargarBaseActual(client)} /></AdminSessionGuard>;
}
