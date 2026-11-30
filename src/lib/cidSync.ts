import { prisma } from './prisma';
import { getGrupoOmsFromCidCode } from './cidUtils';

export { getGrupoOmsFromCidCode };

/**
 * Automatizador de CIDs: Varre os atestados lançados e classifica automaticamente
 * qualquer CID inédito no catálogo Cid10Referencia para zerar pendências.
 */
export async function autoResolvePendingCids(): Promise<{ resolved: number; remaining: number }> {
  try {
    // 1. Obter todos os códigos CIDs presentes nos atestados
    const atestadosCids = await prisma.atestado.groupBy({
      by: ['cid'],
      where: { cid: { not: null } },
      _count: { id: true },
    });

    const candidateCodes = atestadosCids
      .map(item => (item.cid || '').trim().toUpperCase())
      .filter(raw => raw && !['-', '0', 'NAO INFORMADO', 'N/A'].includes(raw))
      .map(raw => raw.replace(/[^A-Z0-9.]/g, ''))
      .filter(sanitizedCheck);

    if (candidateCodes.length === 0) {
      return { resolved: 0, remaining: 0 };
    }

    // Verificar rapidamente quais códigos exatos já existem no catálogo (evita carregar 12.560 linhas quando tudo já está resolvido)
    const existingExact = await prisma.cid10Referencia.findMany({
      where: { codigo: { in: candidateCodes } },
      select: { codigo: true },
    });
    const exactSet = new Set(existingExact.map(r => r.codigo.toUpperCase().trim()));
    const missingCodes = Array.from(new Set(candidateCodes.filter(c => !exactSet.has(c))));

    if (missingCodes.length === 0) {
      return { resolved: 0, remaining: 0 };
    }

    // Só carrega categorias relacionadas (3 primeiros caracteres) para os códigos realmente pendentes
    const prefixes = Array.from(new Set(missingCodes.map(c => c.slice(0, 3))));
    const referenciados = await prisma.cid10Referencia.findMany({
      where: {
        OR: prefixes.map(p => ({ codigo: { startsWith: p, mode: 'insensitive' as const } })),
      },
    });

    const mapNoDot = new Map<string, { descricao: string; grupo: string }>();
    const mapCat3 = new Map<string, { descricao: string; grupo: string }>();

    referenciados.forEach(r => {
      const code = r.codigo.toUpperCase().trim();
      const item = { descricao: r.descricao, grupo: r.grupo };
      mapNoDot.set(code.replace('.', ''), item);
      if (code.length >= 3 && !mapCat3.has(code.slice(0, 3))) {
        mapCat3.set(code.slice(0, 3), item);
      }
    });

    let resolvedCount = 0;

    for (const sanitized of missingCodes) {
      const noDotMatch = mapNoDot.get(sanitized.replace('.', ''));
      const cat3Match = mapCat3.get(sanitized.slice(0, 3));

      const descricao = noDotMatch?.descricao || cat3Match?.descricao || `Diagnóstico referente ao CID ${sanitized}`;
      const grupo = noDotMatch?.grupo || cat3Match?.grupo || getGrupoOmsFromCidCode(sanitized);

      await prisma.cid10Referencia.upsert({
        where: { codigo: sanitized },
        update: { descricao, grupo },
        create: {
          codigo: sanitized,
          descricao,
          grupo,
        },
      });

      resolvedCount++;
    }

    return { resolved: resolvedCount, remaining: 0 };
  } catch (error) {
    console.error('Erro na resolução automática de CIDs:', error);
    return { resolved: 0, remaining: 0 };
  }
}

function sanitizedCheck(c: string): boolean {
  return c.length >= 2 && /[A-Z]/.test(c.charAt(0));
}
