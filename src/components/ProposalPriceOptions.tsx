import React from 'react';
import { formatCurrency } from '../utils/currency';
import { ProposalPrices } from '../utils/proposalPrices';

// Quadro de preços da proposta. Usa só classes que também funcionam na janela de
// impressão (que carrega outra versão do Tailwind).
const ProposalPriceOptions: React.FC<{ prices: ProposalPrices }> = ({ prices }) => (
  <div className="space-y-3">
    {prices.hasDiscount ? (
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-emerald-50 border-2 border-emerald-300 rounded-xl p-3 text-center">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-800">À vista no PIX</span>
          <div className="text-lg sm:text-2xl font-bold text-emerald-950 whitespace-nowrap my-1">{formatCurrency(prices.pixTotal)}</div>
          <p className="text-[11px] font-medium text-emerald-800">Preço com desconto</p>
        </div>
        <div className="bg-white border-2 border-slate-300 rounded-xl p-3 text-center">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-600">Parcelado em até 10x</span>
          <div className="text-lg sm:text-2xl font-bold text-slate-900 whitespace-nowrap my-1">{formatCurrency(prices.installmentTotal)}</div>
          <p className="text-[11px] font-medium text-slate-600">Consulte as condições de parcelamento</p>
        </div>
      </div>
    ) : (
      <div className="bg-emerald-50 border-2 border-emerald-300 rounded-xl p-3 text-center">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-800">Valor do investimento</span>
        <div className="text-2xl font-bold text-emerald-950 my-1">{formatCurrency(prices.pixTotal)}</div>
        <p className="text-[11px] font-medium text-emerald-800">Consulte as condições de parcelamento em até 10x</p>
      </div>
    )}

    {prices.assemblyPrice > 0 && (
      <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg flex justify-between items-center gap-3 text-amber-900">
        <strong className="font-bold text-[11px]">Montagem e instalação (valor adicional)</strong>
        <span className="text-sm font-bold text-amber-950 whitespace-nowrap">+ {formatCurrency(prices.assemblyPrice)}</span>
      </div>
    )}
  </div>
);

export default ProposalPriceOptions;
