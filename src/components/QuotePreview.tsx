
import React, { useMemo, useState, useEffect } from 'react';
import { Quote, User, Architect, TechnicalItem, Material, RegistryItem } from '../types';
import { formatCurrency, maskCurrency, parseCurrencyInput } from '../utils/currency';
import { calculateFinalPrice, PricingResult, getItemPricing, getFinishPricing, getServicePricing } from '../utils/finance';
import { DataService, STORAGE_KEYS } from '../services/dataService';

interface QuotePreviewProps {
  quote: Quote;
  onUpdateQuote: (updated: Quote) => void;
  onValidationChange?: (isValid: boolean) => void;
  onAddQuickArchitect?: () => void;
  isAdminAudit?: boolean;
}

const QuotePreview: React.FC<QuotePreviewProps> = ({ 
  quote, 
  onUpdateQuote, 
  onValidationChange,
  onAddQuickArchitect
}) => {
  const [financeConfig, setFinanceConfig] = useState<any>(null);
  const [architects, setArchitects] = useState<Architect[]>([]);
  const [sellerRegistry, setSellerRegistry] = useState<User[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [registryItems, setRegistryItems] = useState<RegistryItem[]>([]);
  const [isCalculationMemoryExpanded, setIsCalculationMemoryExpanded] = useState(false);
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [localEntryValue, setLocalEntryValue] = useState<number | null>(null);

  const allItemIdsWithPieces = useMemo(() => {
    const ids: string[] = [];
    (quote.environments || []).forEach(env => {
      (env.items || []).forEach(it => {
        if (it.pieces && it.pieces.length > 0) ids.push(it.id);
      });
    });
    return ids;
  }, [quote.environments]);

  const areAllPiecesExpanded =
    allItemIdsWithPieces.length > 0 &&
    allItemIdsWithPieces.every(id => !!expandedItems[id]);

  const handleToggleAllPieces = () => {
    if (areAllPiecesExpanded) {
      setExpandedItems({});
    } else {
      const next: Record<string, boolean> = {};
      allItemIdsWithPieces.forEach(id => {
        next[id] = true;
      });
      setExpandedItems(next);
    }
  };

  const toggleItemPieces = (itemId: string) => {
    setExpandedItems(prev => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  useEffect(() => {
    const loadParams = async () => {
      const [f, a, u, m, i] = await Promise.all([
        DataService.getDoc(STORAGE_KEYS.FINANCE, 'default', {}),
        DataService.getCollection<Architect>(STORAGE_KEYS.ARCHITECTS),
        DataService.getCollection<User>(STORAGE_KEYS.USERS),
        DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS),
        DataService.getCollection<RegistryItem>(STORAGE_KEYS.ITEMS)
      ]);
      setFinanceConfig(f);
      setArchitects(a);
      setSellerRegistry(u || []);
      setMaterials(m);
      setRegistryItems(i || []);
    };
    loadParams();
  }, []);

  const cardFeesTable = useMemo(() => {
    if (!financeConfig?.cardFees) return [];
    const fees = financeConfig.cardFees;
    return [
      { id: 'pix', label: 'PIX / Dinheiro', fee: fees.pix || 0, installments: 1 },
      { id: 'debito', label: 'Débito', fee: fees.debito || 0, installments: 1 },
      { id: 'credit1', label: 'Crédito 1x', fee: fees.credit1 || 0, installments: 1 },
      { id: 'credit2', label: 'Crédito 2x', fee: fees.credit2 || 0, installments: 2 },
      { id: 'credit3', label: 'Crédito 3x', fee: fees.credit3 || 0, installments: 3 },
      { id: 'credit4', label: 'Crédito 4x', fee: fees.credit4 || 0, installments: 4 },
      { id: 'credit5', label: 'Crédito 5x', fee: fees.credit5 || 0, installments: 5 },
      { id: 'credit6', label: 'Crédito 6x', fee: fees.credit6 || 0, installments: 6 },
      { id: 'credit7', label: 'Crédito 7x', fee: fees.credit7 || 0, installments: 7 },
      { id: 'credit8', label: 'Crédito 8x', fee: fees.credit8 || 0, installments: 8 },
      { id: 'credit9', label: 'Crédito 9x', fee: fees.credit9 || 0, installments: 9 },
      { id: 'credit10', label: 'Crédito 10x', fee: fees.credit10 || 0, installments: 10 },
    ];
  }, [financeConfig]);

  const pricing: PricingResult = useMemo(() => {
    let matCost = 0, consCost = 0, labCost = 0;
    quote.environments.forEach(env => {
      env.items.forEach(item => {
        const reg = materials.find(m => m.id === item.materialId);
        const cost = reg ? reg.costPerM2 : item.materialCost;
        matCost += (item.area * cost);
      });
      env.finishes.forEach(f => {
        const reg = registryItems.find(ri => ri.id === f.registryId || ri.name === f.description);
        const cost = reg ? reg.cost : f.costPerMeter;
        consCost += (f.linearMeters * cost);
      });
      env.services.forEach(s => {
        const reg = registryItems.find(ri => ri.id === s.registryId || ri.name === s.description);
        const cost = reg ? reg.cost : s.costPerUnit;
        labCost += (s.quantity * cost);
      });
    });

    const tax = quote.salesParams.includeTax ? (financeConfig?.taxRate || 4.5) / 100 : 0;
    const archComm = quote.salesParams.payArchitect 
      ? (architects.find(a => a.id === quote.architectId)?.commissionRate || 5) / 100 
      : 0;
    
    const sellerData = sellerRegistry.find(u => u.id === quote.sellerId);
    const sellComm = quote.salesParams.paySeller ? (sellerData?.commissionRate || 3) / 100 : 0;

    const pricingResult = calculateFinalPrice({
      materialCost: matCost,
      materialLossRate: 0.10,
      servicesCost: consCost + labCost,
      profitMargin: (financeConfig?.targetProfitMargin || 20) / 100,
      taxRate: tax,
      commissionRate: archComm + sellComm,
      entryPercent: quote.salesParams.entryPercent,
      deliveryPercent: quote.salesParams.deliveryPercent,
      entryFee: quote.salesParams.entryCardConfig?.fee || 0,
      deliveryFee: quote.salesParams.deliveryCardConfig?.fee || 0,
      fixedCostRatio: (financeConfig?.fixedMonthlyCost || 0) / (financeConfig?.monthlySalesTarget || 1)
    });

    return pricingResult;
  }, [quote.environments, quote.salesParams, quote.architectId, quote.sellerId, financeConfig, architects, sellerRegistry]);

  const totalItemsValue = useMemo(() => {
    let sum = 0;
    quote.environments.forEach(env => {
      env.items.forEach(it => {
        sum += getItemPricing(it, pricing.markupDivisor, materials).practicedUnitPrice * (it.area || 1);
      });
      env.finishes.forEach(f => {
        sum += f.linearMeters * getFinishPricing(f, pricing.markupDivisor, registryItems).practicedUnitPrice;
      });
      env.services.forEach(s => {
        sum += s.quantity * getServicePricing(s, pricing.markupDivisor, registryItems).practicedUnitPrice;
      });
    });
    return sum;
  }, [quote.environments, pricing.markupDivisor, materials, registryItems]);

  const grandTotal = totalItemsValue - (quote.manualDiscount || 0);
  const assemblyPrice = quote.assemblyPrice || 0;

  useEffect(() => {
    if (localEntryValue !== null && grandTotal > 0) {
      let val = localEntryValue;
      if (val > grandTotal) {
        val = grandTotal;
        setLocalEntryValue(val);
      }
      let percent = (val / grandTotal) * 100;
      if (percent >= 99.9 || val >= grandTotal - 0.01) {
        percent = 100;
      } else if (percent <= 0.1 || val <= 0.01) {
        percent = 0;
      } else {
        percent = Math.round(percent * 10) / 10;
      }
      const delivery = percent === 100 ? 0 : (percent === 0 ? 100 : Math.round((100 - percent) * 10) / 10);
      if (Math.abs(percent - quote.salesParams.entryPercent) > 0.05 || Math.abs(delivery - quote.salesParams.deliveryPercent) > 0.05) {
        onUpdateQuote({...quote, salesParams: {...quote.salesParams, entryPercent: percent, deliveryPercent: delivery}});
      }
    }
  }, [grandTotal, localEntryValue, quote, onUpdateQuote]);

  const validation = useMemo(() => {
    let isValid = true;
    const itemsBelowMarkup: string[] = [];
    const isBelowBreakEven = grandTotal < pricing.breakEvenPrice - 0.01;
    
    if (isBelowBreakEven) {
      isValid = false;
    }

    quote.environments.forEach(env => {
      env.items.forEach(it => {
        const { suggestedUnitPrice, practicedUnitPrice } = getItemPricing(it, pricing.markupDivisor, materials);
        if (practicedUnitPrice < suggestedUnitPrice - 0.01) {
          // Individual item below suggested is a warning, but below break-even is critical
          itemsBelowMarkup.push(it.description || 'Item sem descrição');
        }
      });
      env.finishes.forEach(f => {
        const { suggestedUnitPrice, practicedUnitPrice } = getFinishPricing(f, pricing.markupDivisor, registryItems);
        if (practicedUnitPrice < suggestedUnitPrice - 0.01) {
          itemsBelowMarkup.push(f.description);
        }
      });
      env.services.forEach(s => {
        const { suggestedUnitPrice, practicedUnitPrice } = getServicePricing(s, pricing.markupDivisor, registryItems);
        if (practicedUnitPrice < suggestedUnitPrice - 0.01) {
          itemsBelowMarkup.push(s.description);
        }
      });
    });
    
    return { isValid, itemsBelowMarkup, isBelowBreakEven };
  }, [quote.environments, pricing.markupDivisor, pricing.breakEvenPrice, grandTotal, materials, registryItems]);

  useEffect(() => {
    if (onValidationChange) {
      onValidationChange(validation.isValid);
    }
  }, [validation.isValid, onValidationChange]);

  const rates = useMemo(() => {
    const taxRate = quote.salesParams.includeTax ? (financeConfig?.taxRate || 4.5) / 100 : 0;
    const archCommRate = quote.salesParams.payArchitect 
      ? (architects.find(a => a.id === quote.architectId)?.commissionRate || 5) / 100 
      : 0;
    const sellerData = sellerRegistry.find(u => u.id === quote.sellerId);
    const sellCommRate = quote.salesParams.paySeller ? (sellerData?.commissionRate || 3) / 100 : 0;
    
    const otherRates = taxRate + archCommRate + sellCommRate + pricing.weightedCardFee;
    return { taxRate, archCommRate, sellCommRate, otherRates };
  }, [quote.salesParams, quote.architectId, quote.sellerId, financeConfig, architects, sellerRegistry, pricing]);

  const initialProfit = useMemo(() => {
    // Profit = PracticedPrice - (DirectCost + FixedContribution) - (PracticedPrice * otherRates)
    // This represents the "Net Profit" available at the practiced price.
    const netProfit = totalItemsValue - (pricing.directCost + pricing.fixedContribution) - (totalItemsValue * rates.otherRates);
    return Math.max(0, netProfit);
  }, [totalItemsValue, rates, pricing]);

  const effectiveProfit = useMemo(() => {
    // Rule: Discount reduces only the profit. 
    // Provision (taxes/commissions) is calculated on the full Practiced Price and remains fixed.
    const discount = quote.manualDiscount || 0;
    return initialProfit - discount;
  }, [initialProfit, quote.manualDiscount]);

  const handleUnitPriceChange = (envIdx: number, type: 'items' | 'finishes' | 'services', itemIdx: number, newValue: number) => {
    const newEnvs = JSON.parse(JSON.stringify(quote.environments));
    newEnvs[envIdx][type][itemIdx].finalUnitPrice = newValue;
    
    let newTotalItemsValue = 0;
    newEnvs.forEach((env: any) => {
      env.items.forEach((it: any) => {
        newTotalItemsValue += getItemPricing(it, pricing.markupDivisor, materials).practicedUnitPrice * (it.area || 1);
      });
      env.finishes.forEach((f: any) => {
        newTotalItemsValue += f.linearMeters * getFinishPricing(f, pricing.markupDivisor, registryItems).practicedUnitPrice;
      });
      env.services.forEach((s: any) => {
        newTotalItemsValue += s.quantity * getServicePricing(s, pricing.markupDivisor, registryItems).practicedUnitPrice;
      });
    });

    const newGrandTotal = newTotalItemsValue - (quote.manualDiscount || 0);
    const newInitialProfit = newTotalItemsValue - (pricing.directCost + pricing.fixedContribution) - (newTotalItemsValue * rates.otherRates);
    const newEffectiveProfit = newInitialProfit - (quote.manualDiscount || 0);

    onUpdateQuote({ 
      ...quote, 
      environments: newEnvs, 
      totalValue: newGrandTotal,
      effectiveProfit: newEffectiveProfit 
    });
  };

  const handleManualDiscount = (value: number) => {
    // The maximum discount is strictly limited by the available profit
    const maxDiscount = Math.max(0, initialProfit);
    
    // If the discount exceeds the profit, reset to the maximum allowed
    const discount = value > maxDiscount ? maxDiscount : value;
    
    const newGrandTotal = totalItemsValue - discount;
    const newEffectiveProfit = initialProfit - discount;

    onUpdateQuote({ 
      ...quote, 
      manualDiscount: discount,
      totalValue: newGrandTotal,
      effectiveProfit: newEffectiveProfit
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20 text-left">
      {/* 01. PREVIEW DO ORÇAMENTO (ENGENHARIA DE PREÇOS) */}
      <div className="space-y-3">
         <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="text-sm font-semibold text-slate-800 uppercase tracking-wider border-l-4 border-emerald-600 pl-3 ml-1">01. Preview do Orçamento (Engenharia de Preços)</h5>
            {allItemIdsWithPieces.length > 0 && (
              <button
                type="button"
                onClick={handleToggleAllPieces}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              >
                <svg
                  className={`w-3.5 h-3.5 text-slate-500 transition-transform ${areAllPiecesExpanded ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
                {areAllPiecesExpanded ? 'Recolher Construção das Peças' : 'Expandir Construção das Peças'}
              </button>
            )}
         </div>
         <div className="space-y-3">
            {quote.environments?.map((env, eIdx) => {
               const itemsByMaterial = (env.items || []).reduce((acc, item) => {
                  const key = item.materialId || 'unselected';
                  if (!acc[key]) acc[key] = [];
                  acc[key].push(item);
                  return acc;
               }, {} as Record<string, TechnicalItem[]>);

               // Calculate environment subtotal
               let envSubtotal = 0;
               env.items?.forEach(it => {
                  envSubtotal += it.area * getItemPricing(it, pricing.markupDivisor, materials).practicedUnitPrice;
               });
               env.finishes?.forEach(f => {
                  envSubtotal += f.linearMeters * getFinishPricing(f, pricing.markupDivisor, registryItems).practicedUnitPrice;
               });
               env.services?.forEach(s => {
                  envSubtotal += s.quantity * getServicePricing(s, pricing.markupDivisor, registryItems).practicedUnitPrice;
               });

               return (
                  <div key={env.id} className="bg-white rounded-md border border-slate-200 overflow-hidden shadow-sm">
                     <div className="bg-slate-50 px-4 py-2 border-b border-slate-200 flex justify-between items-center">
                        <span className="font-semibold text-xs uppercase text-slate-600 tracking-wider">{env.name}</span>
                        <span className="font-bold text-xs uppercase text-emerald-600 tracking-wider">Subtotal: {formatCurrency(envSubtotal)}</span>
                     </div>
                     <div className="p-0 overflow-x-auto">
                        <table className="w-full text-left min-w-[800px] border-collapse">
                           <thead>
                              <tr className="bg-slate-100 text-[10px] font-semibold uppercase text-slate-600 tracking-wider border-b border-slate-200">
                                 <th className="py-2 px-4">Descrição do Item / Material</th>
                                 <th className="py-2 px-4 text-center">Área Total (Σ Peças)</th>
                                 <th className="py-2 px-4 text-center">Preço Unitário (M²)</th>
                                 <th className="py-2 px-4 text-right">Subtotal</th>
                              </tr>
                           </thead>
                           <tbody className="divide-y divide-slate-100">
                              {(Object.entries(itemsByMaterial) as [string, TechnicalItem[]][]).map(([matId, items]) => {
                                 const materialName = materials.find(m => m.id === matId)?.name || 'Material não selecionado';
                                 return (
                                    <React.Fragment key={matId}>
                                       <tr className="bg-slate-50">
                                          <td colSpan={4} className="py-1.5 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Material: {materialName}</td>
                                       </tr>
                                       {items.map((item) => {
                                          const iIdx = (env.items || []).findIndex(orig => orig.id === item.id);
                                          const currentUnit = getItemPricing(item, pricing.markupDivisor, materials).practicedUnitPrice;
                                          const pieces = item.pieces || [];
                                          const hasPieces = pieces.length > 0;
                                          const isExpanded = !!expandedItems[item.id];
                                          const partCount = pieces.reduce(
                                            (acc, p) => acc + (p.compositionItems && p.compositionItems.length > 0 ? p.compositionItems.length : 1),
                                            0
                                          );
                                          return (
                                             <React.Fragment key={item.id}>
                                                <tr className="hover:bg-slate-50 transition-colors">
                                                   <td className="py-2 px-4 pl-8 font-medium text-slate-800 text-xs">
                                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                                         <span>{item.description || 'Sem descrição'}</span>
                                                         {hasPieces && (
                                                            <button
                                                               type="button"
                                                               onClick={() => toggleItemPieces(item.id)}
                                                               className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 transition-colors"
                                                               title="Ver memória de cálculo e composição desta peça"
                                                            >
                                                               <svg
                                                                  className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-90 text-slate-800' : ''}`}
                                                                  fill="none"
                                                                  viewBox="0 0 24 24"
                                                                  stroke="currentColor"
                                                               >
                                                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                                               </svg>
                                                               <span>
                                                                  {isExpanded ? 'Ocultar construção' : `Ver construção (${partCount} ${partCount === 1 ? 'parte' : 'partes'})`}
                                                               </span>
                                                            </button>
                                                         )}
                                                      </div>
                                                   </td>
                                                   <td className="py-2 px-4 text-center font-mono tabular-nums font-medium text-slate-600 text-xs">{item.area.toFixed(3)} m²</td>
                                                   <td className="py-2 px-4 text-center">
                                                      <input className="bg-white border border-slate-300 rounded px-2 py-1 font-medium text-center w-28 text-xs focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none transition-all" 
                                                        value={maskCurrency(currentUnit)} 
                                                        onChange={e => handleUnitPriceChange(eIdx, 'items', iIdx, parseCurrencyInput(e.target.value))} />
                                                   </td>
                                                   <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 text-xs">{formatCurrency(item.area * currentUnit)}</td>
                                                </tr>
                                                {hasPieces && isExpanded && (
                                                   <tr className="bg-slate-50/75">
                                                      <td colSpan={4} className="px-6 py-3 pl-10 border-t border-slate-100">
                                                         <div className="bg-white rounded border border-slate-200 overflow-hidden">
                                                            <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                                                               <span className="font-semibold text-slate-700">Memória de Construção da Peça</span>
                                                               <span className="font-mono tabular-nums text-slate-600">
                                                                  Líquido: <strong className="text-slate-900">{item.area.toFixed(3)} m²</strong> · c/ 10% perda: <strong className="text-slate-900">{(item.area * 1.1).toFixed(3)} m²</strong>
                                                               </span>
                                                            </div>
                                                            <table className="w-full text-left border-collapse">
                                                               <thead>
                                                                  <tr className="border-b border-slate-100 text-[10px] font-semibold uppercase tracking-wider text-slate-500 bg-white">
                                                                     <th className="py-1.5 px-3">Parte / Componente</th>
                                                                     <th className="py-1.5 px-3 text-right">Comprimento</th>
                                                                     <th className="py-1.5 px-3 text-right">Largura</th>
                                                                     <th className="py-1.5 px-3 text-center">Qtd</th>
                                                                     <th className="py-1.5 px-3 text-right">Subtotal</th>
                                                                  </tr>
                                                               </thead>
                                                               <tbody className="divide-y divide-slate-100 text-xs">
                                                                  {pieces.flatMap((piece, pIdx) => {
                                                                     const piecePrefix = pieces.length > 1 ? `Peça #${pIdx + 1}` : '';
                                                                     const comps = piece.compositionItems || [];
                                                                     if (comps.length > 0) {
                                                                        return comps.map((comp, cIdx) => (
                                                                           <tr key={`${piece.id}-${comp.id || cIdx}`} className="hover:bg-slate-50/60">
                                                                              <td className="py-1.5 px-3 text-slate-700 font-medium">
                                                                                 {piecePrefix && <span className="text-slate-400 mr-1.5">{piecePrefix} ·</span>}
                                                                                 {comp.description || 'Parte'}
                                                                              </td>
                                                                              <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                                                                 {Number(comp.length || 0).toFixed(2)} m
                                                                              </td>
                                                                              <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                                                                 {Number(comp.width || 0).toFixed(2)} m
                                                                              </td>
                                                                              <td className="py-1.5 px-3 text-center font-mono tabular-nums text-slate-600">
                                                                                 {comp.quantity || 1}x
                                                                              </td>
                                                                              <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                                                                                 {Number(comp.area || 0).toFixed(3)} m²
                                                                              </td>
                                                                           </tr>
                                                                        ));
                                                                     }
                                                                     return (
                                                                        <tr key={piece.id} className="hover:bg-slate-50/60">
                                                                           <td className="py-1.5 px-3 text-slate-700 font-medium">
                                                                              {piecePrefix || 'Peça simples'}
                                                                           </td>
                                                                           <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                                                              {Number(piece.length || 0).toFixed(2)} m
                                                                           </td>
                                                                           <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                                                              {Number(piece.width || 0).toFixed(2)} m
                                                                           </td>
                                                                           <td className="py-1.5 px-3 text-center font-mono tabular-nums text-slate-600">
                                                                              1x
                                                                           </td>
                                                                           <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                                                                              {Number(piece.area || 0).toFixed(3)} m²
                                                                           </td>
                                                                        </tr>
                                                                     );
                                                                  })}
                                                               </tbody>
                                                            </table>
                                                         </div>
                                                      </td>
                                                   </tr>
                                                )}
                                             </React.Fragment>
                                          );
                                       })}
                                    </React.Fragment>
                                 );
                              })}
                              {env.finishes?.length > 0 && (
                                 <>
                                    <tr className="bg-slate-50">
                                       <td colSpan={4} className="py-1.5 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Acabamentos</td>
                                    </tr>
                                    {env.finishes?.map((f, fIdx) => {
                                       const currentUnit = getFinishPricing(f, pricing.markupDivisor, registryItems).practicedUnitPrice;
                                       return (
                                          <tr key={f.id} className="hover:bg-slate-50 transition-colors">
                                             <td className="py-2 px-4 pl-8 font-medium text-slate-800 text-xs">{f.description}</td>
                                             <td className="py-2 px-4 text-center font-medium text-slate-600 text-xs">{f.linearMeters.toFixed(2)} {f.unit || 'ML'}</td>
                                             <td className="py-2 px-4 text-center">
                                                <input className="bg-white border border-slate-300 rounded px-2 py-1 font-medium text-center w-28 text-xs focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all" 
                                                  value={maskCurrency(currentUnit)} 
                                                  onChange={e => handleUnitPriceChange(eIdx, 'finishes', fIdx, parseCurrencyInput(e.target.value))} />
                                             </td>
                                             <td className="py-2 px-4 text-right font-semibold text-slate-900 text-xs">{formatCurrency(f.linearMeters * currentUnit)}</td>
                                          </tr>
                                       );
                                    })}
                                 </>
                              )}
                              {env.services?.length > 0 && (
                                 <>
                                    <tr className="bg-slate-50">
                                       <td colSpan={4} className="py-1.5 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Mercadorias e Acessórios</td>
                                    </tr>
                                    {env.services?.map((s, sIdx) => {
                                       const currentUnit = getServicePricing(s, pricing.markupDivisor, registryItems).practicedUnitPrice;
                                       return (
                                          <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                                             <td className="py-2 px-4 pl-8 font-medium text-slate-800 text-xs">{s.description}</td>
                                             <td className="py-2 px-4 text-center font-medium text-slate-600 text-xs">{s.quantity} UND</td>
                                             <td className="py-2 px-4 text-center">
                                                <input className="bg-white border border-slate-300 rounded px-2 py-1 font-medium text-center w-28 text-xs focus:border-amber-500 focus:ring-1 focus:ring-amber-500 outline-none transition-all" 
                                                  value={maskCurrency(currentUnit)} 
                                                  onChange={e => handleUnitPriceChange(eIdx, 'services', sIdx, parseCurrencyInput(e.target.value))} />
                                             </td>
                                             <td className="py-2 px-4 text-right font-semibold text-slate-900 text-xs">{formatCurrency(s.quantity * currentUnit)}</td>
                                          </tr>
                                       );
                                    })}
                                 </>
                              )}
                           </tbody>
                        </table>
                     </div>
                  </div>
               );
            })}
         </div>
      </div>

      {/* 02. PARÂMETROS DA VENDA & FECHAMENTO */}
      <section className="bg-white rounded-md border border-slate-200 p-5 shadow-sm space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Coluna 1: Responsáveis */}
          <div className="space-y-3">
             <h5 className="text-xs font-semibold text-slate-700 uppercase tracking-wider border-l-2 border-slate-400 pl-2">Responsáveis</h5>
             <div className="space-y-3">
                <div className="space-y-1">
                   <label className="text-[10px] font-semibold text-slate-500 uppercase ml-1">Vendedor Responsável</label>
                   <select 
                     className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-slate-700 text-xs uppercase outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all appearance-none cursor-pointer"
                     value={quote.sellerId}
                     onChange={e => {
                       const sellerId = e.target.value;
                       onUpdateQuote({
                         ...quote, 
                         sellerId,
                         salesParams: {
                           ...quote.salesParams,
                           paySeller: !!sellerId
                         }
                       });
                     }}
                   >
                     <option value="">Selecione o vendedor...</option>
                     {sellerRegistry.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                   </select>
                </div>
                <div className="space-y-1">
                   <div className="flex justify-between items-end mb-1">
                     <label className="text-[10px] font-semibold text-slate-500 uppercase ml-1">Arquiteto (RT)</label>
                     {onAddQuickArchitect && (
                       <button type="button" onClick={onAddQuickArchitect} className="text-[10px] font-semibold text-emerald-600 hover:text-emerald-700 uppercase tracking-wider hover:underline">+ Novo Arquiteto</button>
                     )}
                   </div>
                   <select 
                     className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-slate-700 text-xs uppercase outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all appearance-none cursor-pointer"
                     value={quote.architectId}
                     onChange={e => {
                       const architectId = e.target.value;
                       onUpdateQuote({
                         ...quote, 
                         architectId,
                         salesParams: {
                           ...quote.salesParams,
                           payArchitect: !!architectId
                         }
                       });
                     }}
                   >
                     <option value="">Selecione o arquiteto...</option>
                     {architects.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                   </select>
                </div>
             </div>
          </div>

          {/* Coluna 2: Tributação & Comissões */}
          <div className="space-y-3">
             <h5 className="text-xs font-semibold text-slate-700 uppercase tracking-wider border-l-2 border-slate-400 pl-2">Tributação & Comissões</h5>
             <div className="space-y-2">
                <label className="flex items-center p-2 bg-slate-50 rounded border border-slate-200 cursor-pointer hover:bg-slate-100 has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50/50 transition-all">
                   <input type="checkbox" className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" 
                     checked={quote.salesParams.includeTax} onChange={e => onUpdateQuote({...quote, salesParams: {...quote.salesParams, includeTax: e.target.checked}})} />
                   <span className="ml-2 text-xs font-medium text-slate-700 uppercase">Impostos ({financeConfig?.taxRate}%)</span>
                </label>
                <label className="flex items-center p-2 bg-slate-50 rounded border border-slate-200 cursor-pointer hover:bg-slate-100 has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50/50 transition-all">
                   <input type="checkbox" className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" 
                     checked={quote.salesParams.payArchitect} onChange={e => onUpdateQuote({...quote, salesParams: {...quote.salesParams, payArchitect: e.target.checked}})} />
                   <span className="ml-2 text-xs font-medium text-slate-700 uppercase">RT Arquiteto</span>
                </label>
                <label className="flex items-center p-2 bg-slate-50 rounded border border-slate-200 cursor-pointer hover:bg-slate-100 has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50/50 transition-all">
                   <input type="checkbox" className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" 
                     checked={quote.salesParams.paySeller} onChange={e => onUpdateQuote({...quote, salesParams: {...quote.salesParams, paySeller: e.target.checked}})} />
                   <span className="ml-2 text-xs font-medium text-slate-700 uppercase">Minha Comissão</span>
                </label>
             </div>
          </div>

          {/* Coluna 3: Forma de Pagamento Principal */}
          <div className="space-y-3">
             <h5 className="text-xs font-semibold text-slate-700 uppercase tracking-wider border-l-2 border-slate-400 pl-2">Forma de Pagamento</h5>
             <div className="space-y-4 bg-slate-50 p-4 rounded border border-slate-200">
                <div className="space-y-2">
                   <div className="flex justify-between items-center px-1">
                      <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">01. Entrada (R$)</label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setLocalEntryValue(grandTotal);
                            onUpdateQuote({
                              ...quote,
                              salesParams: {
                                ...quote.salesParams,
                                entryPercent: 100,
                                deliveryPercent: 0
                              }
                            });
                          }}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase transition-all ${
                            quote.salesParams.entryPercent >= 99.9
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                          }`}
                          title="Definir 100% na entrada"
                        >
                          100% À Vista
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const half = Math.round((grandTotal / 2) * 100) / 100;
                            setLocalEntryValue(half);
                            onUpdateQuote({
                              ...quote,
                              salesParams: {
                                ...quote.salesParams,
                                entryPercent: 50,
                                deliveryPercent: 50
                              }
                            });
                          }}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase transition-all ${
                            Math.abs(quote.salesParams.entryPercent - 50) < 0.2
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                          }`}
                          title="Definir 50% entrada e 50% saldo"
                        >
                          50/50
                        </button>
                        <span className="text-xs font-bold text-emerald-600">
                          {quote.salesParams.entryPercent >= 99.9 ? '100%' : `${quote.salesParams.entryPercent.toFixed(1)}%`}
                        </span>
                      </div>
                   </div>
                   <input 
                     className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-semibold text-slate-800 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" 
                     value={maskCurrency(localEntryValue !== null ? localEntryValue : grandTotal * (quote.salesParams.entryPercent / 100))} 
                     onChange={e => {
                       let val = parseCurrencyInput(e.target.value);
                       if (val > grandTotal) val = grandTotal;
                       setLocalEntryValue(val);
                       if (grandTotal > 0) {
                         let percent = (val / grandTotal) * 100;
                         if (percent >= 99.9 || val >= grandTotal - 0.01) {
                           percent = 100;
                         } else if (percent <= 0.1 || val <= 0.01) {
                           percent = 0;
                         } else {
                           percent = Math.round(percent * 10) / 10;
                         }
                         const delivery = percent === 100 ? 0 : (percent === 0 ? 100 : Math.round((100 - percent) * 10) / 10);
                         onUpdateQuote({...quote, salesParams: {...quote.salesParams, entryPercent: percent, deliveryPercent: delivery}});
                       }
                     }} 
                   />
                   <select className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-slate-700 text-xs uppercase outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all appearance-none cursor-pointer"
                     value={quote.salesParams.entryCardConfig?.id} onChange={e => onUpdateQuote({...quote, salesParams: {...quote.salesParams, entryCardConfig: cardFeesTable.find(c => c.id === e.target.value)}})}>
                     {cardFeesTable.map(c => <option key={c.id} value={c.id}>{c.label} ({c.fee}%)</option>)}
                   </select>

                   {quote.salesParams.entryCardConfig?.installments && quote.salesParams.entryCardConfig.installments > 1 && (
                     <div className="bg-emerald-50/80 border border-emerald-200 rounded p-2 text-[10px] text-emerald-950 font-medium flex justify-between items-center">
                       <span>💳 Parcelamento em {quote.salesParams.entryCardConfig.installments}x no Cartão:</span>
                       <strong className="text-emerald-900 font-bold">
                         {quote.salesParams.entryCardConfig.installments}x de {formatCurrency((grandTotal * (quote.salesParams.entryPercent / 100)) / quote.salesParams.entryCardConfig.installments)}
                       </strong>
                     </div>
                   )}
                </div>

                {quote.salesParams.deliveryPercent > 0.01 && (
                  <div className="space-y-2 pt-3 border-t border-slate-200">
                     <div className="flex justify-between items-center px-1">
                        <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">02. Saldo na Entrega</p>
                        <div className="text-right">
                           <p className="text-xs font-bold text-slate-800">{formatCurrency(grandTotal * (quote.salesParams.deliveryPercent / 100))}</p>
                           <p className="text-[10px] font-semibold text-slate-500">{quote.salesParams.deliveryPercent.toFixed(1)}%</p>
                        </div>
                     </div>
                     <select className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-slate-700 text-xs uppercase outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all appearance-none cursor-pointer"
                       value={quote.salesParams.deliveryCardConfig?.id} onChange={e => onUpdateQuote({...quote, salesParams: {...quote.salesParams, deliveryCardConfig: cardFeesTable.find(c => c.id === e.target.value)}})}>
                       {cardFeesTable.map(c => <option key={c.id} value={c.id}>{c.label} ({c.fee}%)</option>)}
                     </select>
                     {quote.salesParams.deliveryCardConfig?.installments && quote.salesParams.deliveryCardConfig.installments > 1 && (
                       <div className="bg-emerald-50/80 border border-emerald-200 rounded p-2 text-[10px] text-emerald-950 font-medium flex justify-between items-center">
                         <span>💳 Parcelamento do Saldo ({quote.salesParams.deliveryCardConfig.installments}x):</span>
                         <strong className="text-emerald-900 font-bold">
                           {quote.salesParams.deliveryCardConfig.installments}x de {formatCurrency((grandTotal * (quote.salesParams.deliveryPercent / 100)) / quote.salesParams.deliveryCardConfig.installments)}
                         </strong>
                       </div>
                     )}
                  </div>
                )}
             </div>
          </div>
        </div>
      </section>

      {/* 03. MARKUP DIVISOR */}
      <div className="bg-slate-50 rounded-md border border-slate-200 p-5 shadow-sm relative overflow-hidden flex flex-col md:flex-row justify-between items-center">
        <div className="text-left space-y-2">
           <div className="border-l-4 border-emerald-600 pl-4">
              <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">03. Markup Divisor</h5>
              <p className="text-2xl font-bold text-slate-900">Divisor: {pricing.markupDivisor.toFixed(3)}</p>
           </div>
           <p className="text-[10px] text-slate-500 font-medium uppercase ml-5">Este markup é usado para sugerir o preço unitário dividindo o custo pelo fator divisor.</p>
            {validation.isBelowBreakEven && (
             <div className="ml-5 mt-4 bg-red-50 border border-red-200 p-3 rounded">
                <p className="text-xs font-bold text-red-600 uppercase tracking-wider">Venda abaixo do custo!</p>
                <p className="text-[10px] text-red-500 font-medium uppercase mt-1">O preço final está abaixo do ponto de equilíbrio financeiro.</p>
             </div>
           )}
           {!validation.isBelowBreakEven && !validation.isValid && (
             <div className="ml-5 mt-4 bg-amber-50 border border-amber-200 p-3 rounded">
                <p className="text-xs font-bold text-amber-600 uppercase tracking-wider">Atenção: Itens abaixo do preço sugerido</p>
                <p className="text-[10px] text-amber-500 font-medium uppercase mt-1">Alguns itens estão com margem reduzida, mas a venda ainda é permitida.</p>
             </div>
           )}
        </div>
        <div className="mt-6 md:mt-0 flex gap-4">
          <div className="bg-white p-4 rounded border border-slate-200 text-center shadow-sm">
             <p className="text-[10px] font-semibold uppercase text-slate-500 mb-1 tracking-wider">Custo Direto (MAT+PERDA+SV)</p>
             <p className="text-lg font-bold text-slate-800">{formatCurrency(pricing.directCost)}</p>
          </div>
          <div className="bg-white p-4 rounded border border-slate-200 text-center shadow-sm">
             <p className="text-[10px] font-semibold uppercase text-slate-500 mb-1 tracking-wider">Preço Sugerido (Engenharia)</p>
             <p className="text-lg font-bold text-emerald-600">{formatCurrency(pricing.suggestedPrice)}</p>
          </div>
        </div>
      </div>

      {/* 04. FECHAMENTO & DESCONTO BLINDADO */}
      <div className="bg-white p-6 rounded-md border border-slate-200 shadow-sm space-y-6">
         <div className="flex flex-col md:flex-row gap-8 items-center">
            <div className="flex-1 space-y-4 w-full text-left">
               <div className="space-y-2">
                  <div className="flex justify-between items-end">
                     <div>
                        <h5 className="text-sm font-semibold text-slate-800 uppercase tracking-wider border-l-4 border-emerald-600 pl-3">04. Fechamento & Desconto Blindado</h5>
                        <p className="text-xs font-medium text-slate-500 uppercase mt-1">Desconto Máximo Permitido: <span className="text-red-600 font-bold">{formatCurrency(Math.max(0, initialProfit))}</span></p>
                     </div>
                     <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">O desconto reduz apenas o lucro alvo (20%)</span>
                  </div>
                  <input className="w-full bg-white border border-slate-300 rounded px-4 py-3 font-bold text-red-600 text-lg outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 shadow-sm transition-all" 
                    value={maskCurrency(quote.manualDiscount || 0)} 
                    onChange={e => handleManualDiscount(parseCurrencyInput(e.target.value))} />
               </div>
            </div>

            <div className="w-full md:w-auto text-right space-y-1 shrink-0">
               <div className="mb-3">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Preço Praticado (Engenharia)</p>
                  <p className="text-2xl font-bold text-slate-800">{formatCurrency(totalItemsValue)}</p>
               </div>
               <p className="text-xs font-bold text-emerald-600 uppercase tracking-wider mb-1">Preço Final (Com Desconto)</p>
               <p className="text-5xl font-bold text-slate-900 tracking-tight leading-none">{formatCurrency(grandTotal)}</p>
               <div className="flex items-center justify-end gap-2 text-[10px] font-semibold text-slate-500 uppercase tracking-wider mt-2">
                  <span>Pendente de Aprovação Master</span>
                  <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
               </div>

               <div className="flex justify-end gap-6 pt-4 border-t border-slate-200 mt-4">
                  <div className="text-right">
                     <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Desconto Aplicado</p>
                     <p className="text-base font-bold text-red-600">
                        {totalItemsValue > 0 ? ((quote.manualDiscount || 0) / totalItemsValue * 100).toFixed(2) : '0.00'}%
                     </p>
                  </div>
                  <div className="text-right">
                     <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Lucro Efetivo</p>
                     <p className="text-base font-bold text-emerald-600">
                        {grandTotal > 0 ? ((effectiveProfit / grandTotal) * 100).toFixed(2) : '0.00'}%
                     </p>
                  </div>
               </div>
            </div>
         </div>
      </div>

      {/* 05. MONTAGEM OPCIONAL */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
         <h5 className="text-[11px] font-black text-slate-950 uppercase tracking-widest italic border-l-4 border-slate-900 pl-3 mb-4">05. Montagem Opcional</h5>
         <div className="max-w-md space-y-2">
            <p className="text-[10px] font-black text-slate-400 uppercase italic">Valor da Montagem (R$)</p>
            <input className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 font-black text-slate-950 text-lg outline-none focus:border-amber-500 shadow-sm" 
              value={maskCurrency(quote.assemblyPrice || 0)} 
              onChange={e => onUpdateQuote({...quote, assemblyPrice: parseCurrencyInput(e.target.value)})} />
            {assemblyPrice > 0 && (
              <p className="text-xs font-black text-amber-600 italic mt-1">+ {formatCurrency(assemblyPrice)} Adicionado ao valor final para o cliente</p>
            )}
         </div>
      </div>

      {/* 06. MEMÓRIA DE CÁLCULO */}
      <div className="bg-slate-50 p-6 rounded-xl border border-slate-200">
         <div className="flex items-center justify-between mb-3">
            <h5 className="text-[11px] font-black text-slate-950 uppercase tracking-widest italic border-l-4 border-slate-900 pl-3">06. Memória de Cálculo</h5>
            <button 
              onClick={() => setIsCalculationMemoryExpanded(!isCalculationMemoryExpanded)}
              className="flex items-center gap-2 text-[9px] font-black uppercase text-slate-400 hover:text-slate-600 transition-all tracking-widest italic"
            >
              <svg className={`w-3 h-3 transition-transform ${isCalculationMemoryExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7" /></svg>
              {isCalculationMemoryExpanded ? 'Ocultar Detalhes' : 'Ver Detalhamento Completo'}
            </button>
         </div>

         {isCalculationMemoryExpanded && (
            <div className="bg-white rounded-lg p-4 space-y-2 animate-in fade-in slide-in-from-top-2 duration-300 border border-slate-100 shadow-inner">
                  {(() => {
                    const taxRate = quote.salesParams.includeTax ? (financeConfig?.taxRate || 4.5) / 100 : 0;
                    const archCommRate = quote.salesParams.payArchitect 
                      ? (architects.find(a => a.id === quote.architectId)?.commissionRate || 5) / 100 
                      : 0;
                    const sellerData = sellerRegistry.find(u => u.id === quote.sellerId);
                    const sellCommRate = quote.salesParams.paySeller ? (sellerData?.commissionRate || 3) / 100 : 0;
                    
                    // The memory of calculation should follow the requested lines:
                    // (+) Custo Direto (MAT + SV + Mercadorias)
                    // (+) Rateio de Custos Fixos (30%)
                    // (+) Provisão de Impostos/Comissões/Taxas
                    // (+) Lucro Operacional (20%)
                    // (-) Desconto Aplicado (Se houver)
                    // (=) Valor Final da Venda

                    const directCost = pricing.directCost;
                    const fixedContribution = pricing.fixedContribution;
                    
                    // Provision of taxes/commissions/fees is calculated over the Practiced Price (totalItemsValue)
                    // and remains fixed even when discount is applied (rule: discount only reduces profit)
                    const provisions = (taxRate + archCommRate + sellCommRate + pricing.weightedCardFee) * totalItemsValue;
                    
                    const currentProfit = initialProfit;
                    const discountValue = quote.manualDiscount || 0;

                    const rows = [
                      { label: '(+) Custo Direto (MAT + SV + Mercadorias)', value: directCost, type: 'plus', percent: totalItemsValue > 0 ? (directCost / totalItemsValue * 100) : 0 },
                      { label: '(+) Rateio de Custos Fixos (30%)', value: fixedContribution, type: 'plus', percent: totalItemsValue > 0 ? (fixedContribution / totalItemsValue * 100) : 0 },
                      { label: '(+) Provisão de Impostos/Comissões/Taxas', value: provisions, type: 'plus', percent: totalItemsValue > 0 ? (provisions / totalItemsValue * 100) : 0 },
                      { label: '(+) Lucro Operacional (Praticado)', value: currentProfit, type: 'plus', percent: totalItemsValue > 0 ? (currentProfit / totalItemsValue * 100) : 0 },
                      { label: '(=) Preço Praticado (Engenharia)', value: totalItemsValue, type: 'header' },
                      { label: '(-) Desconto Aplicado', value: discountValue, type: 'minus', percent: totalItemsValue > 0 ? (discountValue / totalItemsValue * 100) : 0 },
                      { label: `(=) Valor Final da Venda (Lucro Efetivo: ${grandTotal > 0 ? ((effectiveProfit / grandTotal) * 100).toFixed(2) : '0.00'}%)`, value: grandTotal, type: 'total' },
                    ];

                    return (
                      <div className="space-y-2">
                        {rows.map((row, idx) => (
                          <div key={idx} className={`flex justify-between items-center text-[10px] font-bold uppercase tracking-tight 
                            ${row.type === 'header' ? 'pt-2 border-t border-slate-200 mt-2 text-slate-400' : ''} 
                            ${row.type === 'total' ? 'pt-2 border-t-2 border-slate-900 mt-2 text-slate-950' : ''}
                            ${row.type === 'minus' ? 'text-red-500 italic' : ''}
                          `}>
                            <span className={row.type === 'total' ? 'text-slate-950 font-black' : 'text-slate-500'}>
                              {row.label}
                              {row.percent !== undefined && row.type !== 'header' && row.type !== 'total' && (
                                <span className="ml-2 text-[8px] opacity-60">({row.percent.toFixed(2)}%)</span>
                              )}
                            </span>
                            <span className={row.type === 'total' ? 'font-black text-sm' : (row.type === 'minus' ? 'text-red-500' : 'text-slate-900')}>
                              {formatCurrency(row.value)}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
               </div>
            )}
         </div>

         {/* 07. OBSERVAÇÕES ESPECÍFICAS */}
         <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <h5 className="text-[11px] font-black text-slate-950 uppercase tracking-widest italic border-l-4 border-slate-900 pl-3 mb-4">07. Observações Específicas para este Orçamento</h5>
            <div className="space-y-2">
               <textarea 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 font-medium text-slate-800 text-xs outline-none focus:border-emerald-500 shadow-sm min-h-[100px] resize-none"
                  placeholder="Digite aqui observações importantes que devem aparecer no PDF da proposta..."
                  value={quote.observations || ''}
                  onChange={e => onUpdateQuote({...quote, observations: e.target.value})}
               />
               <p className="text-[9px] font-bold text-slate-400 uppercase italic">Este texto será exibido no PDF logo abaixo da lista de itens.</p>
            </div>
         </div>
      </div>
   );
};

export default QuotePreview;
