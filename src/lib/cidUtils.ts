/**
 * Classificação oficial dos Capítulos do CID-10 OMS por faixa de códigos.
 * Módulo puro (client-safe): não importa banco de dados nem variáveis sensíveis.
 */
export function getGrupoOmsFromCidCode(cidCode: string): string {
  const clean = cidCode.toUpperCase().trim().replace(/[^A-Z0-9]/g, '');
  if (!clean) return 'Outros CIDs / Não Classificados';

  const letter = clean.charAt(0);
  const num = parseInt(clean.slice(1, 3), 10);

  if (letter === 'A' || letter === 'B') return 'Doenças Infecciosas e Parasitárias';
  if (letter === 'C' || (letter === 'D' && !isNaN(num) && num <= 48)) return 'Neoplasias (Tumores)';
  if (letter === 'D' && !isNaN(num) && num >= 50) return 'Doenças do Sangue e Órgãos Hematopoéticos';
  if (letter === 'E') return 'Doenças Endócrinas, Nutricionais e Metabólicas';
  if (letter === 'F') return 'Transtornos Mentais e Comportamentais';
  if (letter === 'G') return 'Doenças do Sistema Nervoso';
  if (letter === 'H' && !isNaN(num) && num <= 59) return 'Doenças do Olho e Anexos';
  if (letter === 'H' && !isNaN(num) && num >= 60) return 'Doenças do Ouvido e da Apófise Mastóide';
  if (letter === 'I') return 'Doenças do Aparelho Circulatório';
  if (letter === 'J') return 'Doenças do Aparelho Respiratório';
  if (letter === 'K') return 'Doenças do Aparelho Digestivo';
  if (letter === 'L') return 'Doenças da Pele e do Tecido Subcutâneo';
  if (letter === 'M') return 'Doenças do Sistema Osteomuscular e Tecido Conjuntivo';
  if (letter === 'N') return 'Doenças do Sistema Geniturinário';
  if (letter === 'O') return 'Gravidez, Parto e Puerpério';
  if (letter === 'P') return 'Algumas Afecções Originadas no Período Perinatal';
  if (letter === 'Q') return 'Malformações Congênitas e Anomalias Cromossômicas';
  if (letter === 'R') return 'Sintomas, Sinais e Achados Anormais';
  if (letter === 'S' || letter === 'T') return 'Lesões, Envenenamento e Causas Externas';
  if (letter === 'V' || letter === 'W' || letter === 'X' || letter === 'Y') return 'Causas Externas de Morbidade e Mortalidade';
  if (letter === 'Z') return 'Fatores que Influenciam o Estado de Saúde';
  if (letter === 'U') return 'Códigos para Fins Especiais / Emergências (COVID)';

  return 'Outros CIDs / Não Classificados';
}
