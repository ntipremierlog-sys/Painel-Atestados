import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { syncColaboradoresSecoes } from '@/lib/secaoSync';

export async function POST() {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const res = await syncColaboradoresSecoes();
    return NextResponse.json({
      success: true,
      resumo: res,
    });
  } catch (error) {
    return NextResponse.json({ error: 'Erro ao sincronizar seções: ' + String(error) }, { status: 500 });
  }
}
