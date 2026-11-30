import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuth } from '@/lib/auth';
import { getGrupoOmsFromCidCode } from '@/lib/cidUtils';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getAuth();
  if (!session) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  try {
    // 1. Executar auto-resolução otimizada de CIDs pendentes
    try {
      const { autoResolvePendingCids } = await import('@/lib/cidSync');
      await autoResolvePendingCids();
    } catch (e) {
      console.warn('Erro na auto-resolução de CIDs:', e);
    }

    // 2. Agrupar atestados por CID
    const atestadosCids = await prisma.atestado.groupBy({
      by: ['cid'],
      where: { cid: { not: null } },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
    });

    const validEntries = atestadosCids
      .map(item => ({
        raw: (item.cid || '').trim().toUpperCase(),
        count: item._count.id,
      }))
      .filter(
        x => x.raw && !['-', '0', 'NAO INFORMADO', 'N/A'].includes(x.raw)
      );

    if (validEntries.length === 0) {
      return NextResponse.json([]);
    }

    // 3. Consultar apenas os códigos existentes (sem carregar os 12.560 CIDs da tabela)
    const rawCodes = validEntries.map(x => x.raw);
    const exactRefs = await prisma.cid10Referencia.findMany({
      where: { codigo: { in: rawCodes } },
      select: { codigo: true },
    });
    const setReferenciados = new Set(exactRefs.map(r => r.codigo.toUpperCase().trim()));

    const missingEntries = validEntries.filter(x => !setReferenciados.has(x.raw));
    if (missingEntries.length === 0) {
      return NextResponse.json([]);
    }

    // Só carrega sugestões por prefixo para os que realmente faltam
    const prefixes = Array.from(new Set(missingEntries.map(x => x.raw.slice(0, 3))));
    const prefixRefs = await prisma.cid10Referencia.findMany({
      where: {
        OR: prefixes.map(p => ({ codigo: { startsWith: p, mode: 'insensitive' as const } })),
      },
    });

    const mapNoDot = new Map<string, { descricao: string; grupo: string }>();
    const mapCategory3 = new Map<string, { descricao: string; grupo: string }>();
    prefixRefs.forEach(r => {
      const code = r.codigo.toUpperCase().trim();
      const noDot = code.replace('.', '');
      if (!mapNoDot.has(noDot)) mapNoDot.set(noDot, { descricao: r.descricao, grupo: r.grupo });
      if (code.length >= 3 && !mapCategory3.has(code.slice(0, 3))) {
        mapCategory3.set(code.slice(0, 3), { descricao: r.descricao, grupo: r.grupo });
      }
    });

    const pendentes = missingEntries.map(item => {
      const raw = item.raw;
      const noDotMatch = mapNoDot.get(raw.replace('.', ''));
      const catMatch = mapCategory3.get(raw.slice(0, 3));

      return {
        codigo: raw,
        ocorrencias: item.count,
        sugestaoDescricao:
          noDotMatch?.descricao || catMatch?.descricao || `Diagnóstico referente ao CID ${raw}`,
        sugestaoGrupo:
          noDotMatch?.grupo || catMatch?.grupo || getGrupoOmsFromCidCode(raw),
      };
    });

    return NextResponse.json(pendentes);
  } catch (error) {
    return NextResponse.json(
      { error: 'Erro ao buscar CIDs pendentes: ' + String(error) },
      { status: 500 }
    );
  }
}
