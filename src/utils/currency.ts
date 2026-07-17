
export const formatCurrency = (value: number): string => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
};

export const maskCurrency = (value: string | number): string => {
  const stringValue = typeof value === 'number' ? (value * 100).toFixed(0) : value;
  const cleanValue = stringValue.replace(/\D/g, '');
  const numberValue = Number(cleanValue) / 100;
  return formatCurrency(numberValue);
};

export const parseCurrencyInput = (value: string): number => {
  const cleanValue = value.replace(/\D/g, '');
  return Number(cleanValue) / 100;
};
