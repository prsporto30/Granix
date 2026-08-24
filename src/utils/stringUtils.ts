export const toTitleCase = (text: string | undefined): string => {
  if (!text) return '';
  const prepositions = ['da', 'de', 'do', 'dos', 'das', 'e'];
  return text
    .toLowerCase()
    .split(' ')
    .map((word, index) => {
      if (index !== 0 && prepositions.includes(word)) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
};
