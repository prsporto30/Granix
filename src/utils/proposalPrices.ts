import { Quote } from '../types';
import { formatCurrency } from './currency';

// Regra única dos preços mostrados ao cliente, usada nos dois quadros da proposta
// e na mensagem de WhatsApp, para os três nunca divergirem:
// - PIX: valor final do orçamento (com desconto). Vale também para entrada + entrega no PIX.
// - Parcelado em até 10x: valor antes do desconto.
// - Montagem: pagamento à parte; não entra em nenhum dos dois valores.
export interface ProposalPrices {
  pixTotal: number;
  installmentTotal: number;
  hasDiscount: boolean;
  assemblyPrice: number;
}

export const getProposalPrices = (
  quote: Pick<Quote, 'totalValue' | 'manualDiscount' | 'assemblyPrice'>
): ProposalPrices => {
  const pixTotal = quote.totalValue;
  const manualDiscount = quote.manualDiscount || 0;
  return {
    pixTotal,
    installmentTotal: pixTotal + manualDiscount,
    hasDiscount: manualDiscount > 0.01,
    assemblyPrice: quote.assemblyPrice || 0,
  };
};

export const getProposalWhatsappPriceLines = (prices: ProposalPrices): string => {
  const priceLines = prices.hasDiscount
    ? `💰 *À vista no PIX (preço com desconto):* ${formatCurrency(prices.pixTotal)}\n` +
      `💳 *Parcelado em até 10x:* ${formatCurrency(prices.installmentTotal)}\n` +
      `_Consulte as condições de parcelamento._\n`
    : `💰 *Valor do investimento:* ${formatCurrency(prices.pixTotal)}\n` +
      `_Consulte as condições de parcelamento em até 10x._\n`;

  const assemblyLine = prices.assemblyPrice > 0
    ? `🔧 *Montagem e instalação (valor adicional):* + ${formatCurrency(prices.assemblyPrice)}\n`
    : '';

  return `${priceLines}${assemblyLine}\n`;
};
