/**
 * Utilitários centralizados para formatação e parsing de datas em UTC.
 * Garante que nenhuma data sofra deslocamento de fuso horário (ex: fuso UTC-3 Brasil exibindo dia anterior).
 */

export function formatDisplayDate(val: string | Date | null | undefined): string {
  if (!val) return '—';

  if (typeof val === 'string') {
    const s = val.trim();
    if (!s || s === '—') return '—';

    // Se vier no formato ISO ou YYYY-MM-DD
    const matchIso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (matchIso) {
      return `${matchIso[3]}/${matchIso[2]}/${matchIso[1]}`;
    }

    // Se já estiver em DD/MM/AAAA
    const matchBr = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s);
    if (matchBr) return s;
  }

  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return '—';
    // Extrai os componentes UTC para evitar shift de fuso horário
    const day = String(d.getUTCDate()).padStart(2, '0');
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const year = d.getUTCFullYear();
    return `${day}/${month}/${year}`;
  } catch {
    return '—';
  }
}

/**
 * Converte uma string YYYY-MM-DD para Date em UTC 12:00:00 (meio-dia UTC),
 * idêntico à normalização das planilhas importadas, evitando deslocamento de dia em qualquer fuso.
 */
export function parseIsoDateUtcNoon(val: string | null | undefined): Date | null {
  if (!val || typeof val !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val.trim());
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
  if (
    isNaN(d.getTime()) ||
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return d;
}

/**
 * Retorna os limites padrão do ano corrente (YYYY-01-01 e YYYY-12-31).
 */
export function getCurrentYearDateBounds(): { defaultStart: string; defaultEnd: string } {
  const year = new Date().getFullYear();
  return {
    defaultStart: `${year}-01-01`,
    defaultEnd: `${year}-12-31`,
  };
}
