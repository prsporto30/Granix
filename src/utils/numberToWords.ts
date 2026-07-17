/**
 * Converte um número para o seu valor por extenso em reais (Português de Portugal/Brasil).
 */
export function numberToWords(value: number): string {
  if (value === 0) return 'zero reais';

  const units = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  const teens = ['dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const tens = ['', 'dez', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const hundreds = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

  const getIntegerWords = (num: number): string => {
    if (num === 0) return '';
    if (num === 100) return 'cem';
    
    let words = '';
    
    // Centenas
    if (num >= 100) {
      words += hundreds[Math.floor(num / 100)];
      num %= 100;
      if (num > 0) words += ' e ';
    }
    
    // Dezenas e Unidades
    if (num >= 20) {
      words += tens[Math.floor(num / 10)];
      num %= 10;
      if (num > 0) words += ' e ' + units[num];
    } else if (num >= 10) {
      words += teens[num - 10];
    } else if (num > 0) {
      words += units[num];
    }
    
    return words;
  };

  const parts: string[] = [];
  const integerPart = Math.floor(value);
  const centsPart = Math.round((value - integerPart) * 100);

  if (integerPart > 0) {
    let temp = integerPart;
    const groups: number[] = [];
    
    while (temp > 0) {
      groups.push(temp % 1000);
      temp = Math.floor(temp / 1000);
    }

    const scaleSingular = ['', 'mil', 'milhão', 'bilhão'];
    const scalePlural = ['', 'mil', 'milhões', 'bilhões'];

    for (let i = groups.length - 1; i >= 0; i--) {
      const g = groups[i];
      if (g === 0) continue;

      let groupWords = getIntegerWords(g);
      
      // Ajuste especial para "um mil" -> "mil"
      if (i === 1 && g === 1) {
        groupWords = '';
      }

      const scale = g === 1 ? scaleSingular[i] : scalePlural[i];
      
      if (groupWords || scale) {
        let partStr = groupWords;
        if (scale) {
          partStr += (partStr ? ' ' : '') + scale;
        }
        parts.push(partStr);
      }
    }

    // Junção com "e" para grupos menores ou centenas
    let wordsStr = parts.join(', ');
    if (parts.length > 1) {
      const lastGroup = groups[0];
      if (lastGroup > 0 && (lastGroup < 100 || lastGroup % 100 === 0)) {
        const lastPart = parts[parts.length - 1];
        const allButLast = parts.slice(0, -1).join(', ');
        wordsStr = `${allButLast} e ${lastPart}`;
      }
    }

    const currencySuffix = integerPart === 1 ? ' real' : ' reais';
    // Se terminar em milhões/bilhões sem centenas/dezenas/unidades intermediárias, adiciona "de" antes de reais (ex: um milhão de reais)
    const needsDe = integerPart >= 1000000 && (integerPart % 1000000 === 0);
    wordsStr += (needsDe ? ' de' : '') + currencySuffix;
    
    if (centsPart > 0) {
      const centWords = centsPart === 1 ? 'um centavo' : `${getIntegerWords(centsPart)} centavos`;
      wordsStr += ` e ${centWords}`;
    }
    
    return wordsStr;
  } else if (centsPart > 0) {
    return centsPart === 1 ? 'um centavo' : `${getIntegerWords(centsPart)} centavos`;
  }

  return 'zero reais';
}
