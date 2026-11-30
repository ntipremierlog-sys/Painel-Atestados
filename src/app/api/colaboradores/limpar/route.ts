import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';

export async function POST() {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.atestado.deleteMany({});
      const colaboradores = await tx.colaborador.deleteMany({});
      await tx.importacaoLog.deleteMany({});
      // Desvincula tarifas antes de apagar seções para evitar erro de chave estrangeira
      await tx.tarifaFaturamento.updateMany({
        where: { secao_padrao_id: { not: null } },
        data: { secao_padrao_id: null },
      });
      await tx.secaoDePara.deleteMany({});
      return colaboradores;
    });

    return NextResponse.json({
      success: true,
      message: `Base de colaboradores limpa com sucesso. ${result.count} registros apagados.`,
    });
  } catch (error) {
    console.error('Erro ao limpar base de colaboradores:', error);
    return NextResponse.json(
      { success: false, error: 'Erro ao limpar a base de dados de colaboradores.' },
      { status: 500 }
    );
  }
}
