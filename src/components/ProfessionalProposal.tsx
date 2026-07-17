
import React, { useState, useEffect } from 'react';
import { Quote, Client, CompanyData, User, TechnicalItem, Material, RegistryItem } from '../types';
import { PricingResult } from '../utils/finance';
import { formatCurrency } from '../utils/currency';
import { DataService, STORAGE_KEYS } from '../services/dataService';

interface ProfessionalProposalProps {
  quote: Quote;
  client?: Client;
  seller?: User;
  pricing: PricingResult;
  onClose: () => void;
}

const ProfessionalProposal: React.FC<ProfessionalProposalProps> = ({ quote, client, seller, pricing, onClose }) => {
  const [companyData, setCompanyData] = useState<CompanyData>({
    name: "GRANIX E EMBOÇO",
    cnpj: "",
    address: "",
    contact: "",
    policy: ""
  });
  const [materials, setMaterials] = useState<Material[]>([]);
  const [registryItems, setRegistryItems] = useState<RegistryItem[]>([]);

  useEffect(() => {
    const loadData = async () => {
      const [cData, mData, rData] = await Promise.all([
        DataService.getDoc(STORAGE_KEYS.COMPANY, 'default', companyData),
        DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS),
        DataService.getCollection<RegistryItem>(STORAGE_KEYS.ITEMS)
      ]);
      setCompanyData(cData);
      setMaterials(mData);
      setRegistryItems(rData);
    };
    loadData();
  }, []);

  const assemblyPrice = quote.assemblyPrice || 0;
  const productsTotal = quote.totalValue;
  const totalBeforeDiscount = productsTotal + (quote.manualDiscount || 0);

  const handlePrint = () => {
    const printContent = document.getElementById('printable-proposal');
    if (!printContent) return;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="pt-BR">
          <head>
            <meta charset="UTF-8">
            <title>Proposta Granix - ${quote.id}</title>
            <script src="https://cdn.tailwindcss.com"></script>
            <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
            <style>
              body { 
                font-family: 'Inter', sans-serif; 
                background-color: white !important;
                margin: 0;
                padding: 0;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              @page { 
                size: A4; 
                margin: 0; 
              }
              @media print {
                .no-print { display: none !important; }
                #print-root { width: 210mm; margin: 0 auto; padding: 5mm 10mm; }
                .page-break-avoid { page-break-inside: avoid; }
                .page-break-after { page-break-after: always; }
                .env-block { border-top: 1px solid #f1f5f9; padding-top: 10px; margin-top: 15px; }
              }
              * { color-adjust: exact !important; -webkit-print-color-adjust: exact !important; }
              table { width: 100%; border-collapse: collapse; }
              th, td { text-align: left; }
            </style>
          </head>
          <body>
            <div id="print-root">
              ${printContent.innerHTML}
            </div>
            <script>
              window.onload = () => {
                setTimeout(() => {
                  window.focus();
                  window.print();
                }, 1500);
              };
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    }
  };

  return (
    <div id="proposal-container" className="fixed inset-0 bg-slate-900/95 backdrop-blur-2xl z-[250] flex justify-center overflow-auto p-2 sm:p-12 print:hidden">
      <div className="w-full max-w-[1000px] h-fit mb-24">
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4 mb-6 no-print sticky top-0 bg-slate-900/90 p-4 rounded backdrop-blur-md z-10 border border-slate-700">
          <button onClick={onClose} className="w-full sm:w-auto bg-slate-800 text-white px-4 py-2 rounded font-semibold uppercase text-xs tracking-wider hover:bg-slate-700 transition-colors border border-slate-600">Voltar</button>
          <button onClick={handlePrint} className="w-full sm:w-auto bg-emerald-600 text-white px-6 py-2 rounded font-semibold text-xs uppercase shadow-sm hover:bg-emerald-700 transition-colors border border-emerald-700">Imprimir PDF Profissional</button>
        </div>

        <div id="printable-proposal" className="bg-white p-6 sm:p-10 shadow-xl rounded border border-slate-200 text-slate-800 font-sans text-left min-h-screen sm:min-h-[297mm] overflow-x-hidden">
          <div className="flex flex-col sm:flex-row justify-between items-start border-b-2 border-slate-800 pb-6 mb-6 gap-6">
            <div className="space-y-2">
              {companyData.logo ? (
                <img src={companyData.logo} alt="Logo" className="max-h-12 w-auto mb-2 object-contain" />
              ) : (
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 uppercase leading-none">{companyData.name}</h1>
              )}
              <div className="text-[10px] space-y-0.5 text-slate-500 uppercase font-medium tracking-wider">
                <p>CNPJ: {companyData.cnpj}</p>
                <p>{companyData.address}</p>
                <p>{companyData.contact}</p>
              </div>
            </div>
            <div className="text-left sm:text-right w-full sm:w-auto">
              <div className="bg-slate-800 text-white px-4 py-2 text-xs font-bold uppercase tracking-widest mb-2 inline-block sm:block rounded-sm">PROPOSTA #{quote.id}</div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider leading-none">EMISSÃO: {new Date(quote.createdAt).toLocaleDateString('pt-BR')}</p>
            </div>
          </div>

          <div className="mb-8 grid grid-cols-1 sm:grid-cols-2 gap-6 border-b border-slate-200 pb-6">
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-400 mb-1 tracking-wider">Destinatário / Obra</p>
              <p className="font-bold text-slate-800 text-base uppercase tracking-tight leading-tight">{client?.name}</p>
              <p className="text-[10px] text-slate-500 font-medium mt-1">DOC: {client?.document} • {client?.phone}</p>
            </div>
            <div className="text-left sm:text-right flex flex-col justify-end">
              <p className="text-[10px] font-semibold uppercase text-slate-400 mb-1 tracking-wider">Consultor</p>
              <p className="font-bold text-slate-800 uppercase text-xs">{seller?.name || 'VENDEDOR AUTORIZADO'}</p>
              <p className="text-[9px] text-slate-400 font-medium uppercase tracking-wider mt-1">Autenticado via Granix Cloud</p>
            </div>
          </div>

          <div className="space-y-6">
            {(quote?.environments || []).map((env) => {
              const itemsByMaterial = (env.items || []).reduce((acc, item) => {
                const key = item.materialId || 'unselected';
                if (!acc[key]) acc[key] = [];
                acc[key].push(item);
                return acc;
              }, {} as Record<string, TechnicalItem[]>);

              // Calculate environment subtotal
              let envSubtotal = 0;
              (env.items || []).forEach(it => {
                const reg = materials.find(m => m.id === it.materialId);
                const cost = reg ? reg.costPerM2 : it.materialCost;
                const itemDirectCost = cost * 1.1;
                const markedUnit = it.suggestedPrice || (itemDirectCost / pricing.markupDivisor);
                const unit = it.finalUnitPrice !== undefined ? it.finalUnitPrice : markedUnit;
                envSubtotal += it.area * unit;
              });
              (env.finishes || []).forEach(f => {
                const reg = registryItems.find(ri => ri.id === f.registryId || ri.name === f.description);
                const cost = reg ? reg.cost : f.costPerMeter;
                const finishDirectCost = cost;
                const markedUnit = f.suggestedPrice || (finishDirectCost / pricing.markupDivisor);
                const unit = f.finalUnitPrice !== undefined ? f.finalUnitPrice : markedUnit;
                envSubtotal += f.linearMeters * unit;
              });
              (env.services || []).forEach(s => {
                const reg = registryItems.find(ri => ri.id === s.registryId || ri.name === s.description);
                const cost = reg ? reg.cost : s.costPerUnit;
                const serviceDirectCost = cost;
                const markedUnit = s.suggestedPrice || (serviceDirectCost / pricing.markupDivisor);
                const unit = s.finalUnitPrice !== undefined ? s.finalUnitPrice : markedUnit;
                envSubtotal += s.quantity * unit;
              });

              return (
                <div key={env.id} className="page-break-avoid env-block">
                  <div className="bg-slate-100/50 px-5 py-4 border-l-8 border-slate-900 mb-4 flex justify-between items-center rounded-r shadow-sm">
                    <h4 className="font-black text-sm sm:text-base uppercase tracking-tight text-slate-900 italic">{env.name}</h4>
                    <div className="text-right">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1.5 italic">Subtotal do Ambiente</p>
                      <p className="font-black text-xl sm:text-2xl text-slate-900 tracking-tighter italic leading-none">{formatCurrency(envSubtotal)}</p>
                    </div>
                  </div>
                  
                  <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                    <table className="w-full min-w-[600px] sm:min-w-0">
                      <thead className="text-[9px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2 text-left pl-4">Item / Descritivo</th>
                          <th className="py-2 text-center w-[60px] sm:w-[80px]">Área (Σ)</th>
                          <th className="py-2 text-center w-[100px] sm:w-[120px]">V. Unitário</th>
                          <th className="py-2 text-right pr-4 w-[100px] sm:w-[120px]">V. Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(Object.entries(itemsByMaterial) as [string, TechnicalItem[]][]).map(([matId, items]) => {
                          const matName = materials.find(m => m.id === matId)?.name || 'Itens sem material definido';
                          return (
                            <React.Fragment key={matId}>
                              <tr className="bg-slate-50/50">
                                <td colSpan={4} className="py-2 px-4">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[7px] font-black bg-slate-900 text-white px-1.5 py-0.5 rounded-sm uppercase tracking-widest italic">Base Material</span>
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">{matName}</span>
                                  </div>
                                </td>
                              </tr>
                              {items.map((item) => {
                                const reg = materials.find(m => m.id === item.materialId);
                                const cost = reg ? reg.costPerM2 : item.materialCost;
                                const itemDirectCost = cost * 1.1;
                                const markedUnit = item.suggestedPrice || (itemDirectCost / pricing.markupDivisor);
                                const unit = item.finalUnitPrice !== undefined ? item.finalUnitPrice : markedUnit;
                                return (
                                  <tr key={item.id} className="text-[10px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50/50 transition-colors">
                                    <td className="py-2 pr-2 pl-4 font-semibold uppercase">
                                      {item.description || 'Item Técnico'}
                                      <div className="text-[8px] text-slate-400 mt-0.5 tracking-wider font-normal">
                                        <span className="print:hidden">
                                          {item.pieces?.map((p, idx) => (
                                            <span key={p.id}>Peça {idx + 1}: {p.length}x{p.width} ({p.area.toFixed(3)}m²){idx < item.pieces.length - 1 ? ' • ' : ''}</span>
                                          ))}
                                        </span>
                                        <span className="hidden print:inline">
                                          Descrição: conforme o projeto
                                        </span>
                                      </div>
                                    </td>
                                    <td className="py-2 text-center font-medium">{item.area.toFixed(3)} m²</td>
                                    <td className="py-2 text-center font-medium">{formatCurrency(unit)}</td>
                                    <td className="py-2 text-right pr-4 font-semibold text-slate-900">{formatCurrency(item.area * unit)}</td>
                                  </tr>
                                );
                              })}
                            </React.Fragment>
                          );
                        })}
                        
                        {(env.finishes || []).length > 0 && (
                          <>
                            <tr className="bg-slate-50/80">
                              <td colSpan={4} className="py-1 px-4 text-[8px] font-semibold text-slate-500 uppercase tracking-wider">Acabamentos</td>
                            </tr>
                            {(env.finishes || []).map((f) => {
                              const reg = registryItems.find(ri => ri.id === f.registryId || ri.name === f.description);
                              const cost = reg ? reg.cost : f.costPerMeter;
                              const finishDirectCost = cost;
                              const markedUnit = f.suggestedPrice || (finishDirectCost / pricing.markupDivisor);
                              const unit = f.finalUnitPrice !== undefined ? f.finalUnitPrice : markedUnit;
                              return (
                                <tr key={f.id} className="text-[9px] sm:text-[10px] font-medium text-slate-600 hover:bg-slate-50/50 transition-colors">
                                  <td className="py-1.5 pl-4 uppercase">{f.description}</td>
                                  <td className="py-1.5 text-center">{f.linearMeters.toFixed(2)} {f.unit || 'ML'}</td>
                                  <td className="py-1.5 text-center">{formatCurrency(unit)}</td>
                                  <td className="py-1.5 text-right pr-4 font-semibold">{formatCurrency(f.linearMeters * unit)}</td>
                                </tr>
                              );
                            })}
                          </>
                        )}

                        {(env.services || []).length > 0 && (
                          <>
                            <tr className="bg-slate-50/80">
                              <td colSpan={4} className="py-1 px-4 text-[8px] font-semibold text-slate-500 uppercase tracking-wider">Mercadorias e Acessórios</td>
                            </tr>
                            {(env.services || []).map((s) => {
                              const reg = registryItems.find(ri => ri.id === s.registryId || ri.name === s.description);
                              const cost = reg ? reg.cost : s.costPerUnit;
                              const serviceDirectCost = cost;
                              const markedUnit = s.suggestedPrice || (serviceDirectCost / pricing.markupDivisor);
                              const unit = s.finalUnitPrice !== undefined ? s.finalUnitPrice : markedUnit;
                              return (
                                <tr key={s.id} className="text-[9px] sm:text-[10px] font-medium text-slate-600 hover:bg-slate-50/50 transition-colors">
                                  <td className="py-1.5 pl-4 uppercase">{s.description}</td>
                                  <td className="py-1.5 text-center">{s.quantity} UND</td>
                                  <td className="py-1.5 text-center">{formatCurrency(unit)}</td>
                                  <td className="py-1.5 text-right pr-4 font-semibold">{formatCurrency(s.quantity * unit)}</td>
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

            {/* SEÇÃO DE OBSERVAÇÕES */}
            {quote.observations && (
              <div className="mt-8 p-6 bg-slate-50 border border-slate-200 rounded page-break-avoid">
                <h5 className="text-xs font-bold uppercase text-slate-800 tracking-wider mb-3 border-b border-slate-300 pb-2">Observações Importantes</h5>
                <p className="text-[11px] text-slate-600 leading-relaxed whitespace-pre-wrap font-medium">
                  {quote.observations}
                </p>
              </div>
            )}
          </div>


          <div className="mt-8 sm:mt-12 border-t-2 border-slate-900 pt-6 sm:pt-8 page-break-avoid">
            <div className="space-y-4 sm:space-y-6">
              {(quote.manualDiscount || 0) > 0 ? (
                <>
                  {/* CONDIÇÃO PARCELADA (SEM DESCONTO) */}
                  <div className="bg-slate-50 p-4 rounded border border-slate-200">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                      <div>
                        <h5 className="text-xs font-semibold uppercase text-slate-600 tracking-wider leading-none mb-1">Opção 01: Pagamento Parcelado</h5>
                        <p className="text-[10px] text-slate-500 font-medium uppercase">Pagamento integral via cartão de crédito conforme negociação</p>
                      </div>
                      <p className="text-lg sm:text-xl font-bold text-slate-500 tracking-tight leading-none">{formatCurrency(totalBeforeDiscount)}</p>
                    </div>
                  </div>

                  {/* CONDIÇÃO À VISTA (COM DESCONTO) */}
                  <div className="bg-emerald-50 p-4 rounded border border-emerald-200">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-4 gap-2">
                      <div className="text-left">
                        <h5 className="text-xs font-semibold uppercase text-emerald-700 tracking-wider leading-none">Opção 02: Pagamento à Vista (Desconto: {formatCurrency(quote.manualDiscount || 0)})</h5>
                        <p className="text-[10px] text-emerald-600 font-medium uppercase mt-1">Valor líquido após aplicação de desconto comercial</p>
                      </div>
                      <p className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-none">{formatCurrency(productsTotal)}</p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 sm:gap-4">
                      <div className="bg-white p-3 sm:p-4 rounded border border-emerald-100 flex-1">
                        <p className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wider mb-1 leading-none">Entrada ({quote.salesParams.entryPercent.toFixed(1)}%)</p>
                        <p className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                          {formatCurrency(productsTotal * (quote.salesParams.entryPercent / 100))}
                        </p>
                      </div>
                      {quote.salesParams.deliveryPercent > 0.01 && (
                        <div className="bg-white p-3 sm:p-4 rounded border border-emerald-100 flex-1">
                          <p className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wider mb-1 leading-none">Saldo na Entrega ({quote.salesParams.deliveryPercent.toFixed(1)}%)</p>
                          <p className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                            {formatCurrency(productsTotal * (quote.salesParams.deliveryPercent / 100))}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                /* CONDIÇÃO ÚNICA (SEM DESCONTO LANÇADO) */
                <div className="bg-slate-50 p-6 rounded border border-slate-200">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6 mb-6">
                    <div>
                      <h5 className="text-sm font-semibold uppercase text-slate-800 tracking-wider leading-none mb-2">Condições Comerciais de Pagamento</h5>
                      <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider">Pagamento parcelado via cartão de crédito ou conforme negociação direta</p>
                    </div>
                    <p className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-none">{formatCurrency(productsTotal)}</p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2 sm:gap-4">
                    <div className="bg-white p-3 sm:p-4 rounded border border-slate-200 flex-1">
                      <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider mb-1 leading-none">Entrada ({quote.salesParams.entryPercent.toFixed(1)}%)</p>
                      <p className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                        {formatCurrency(productsTotal * (quote.salesParams.entryPercent / 100))}
                      </p>
                    </div>
                    {quote.salesParams.deliveryPercent > 0.01 && (
                      <div className="bg-white p-3 sm:p-4 rounded border border-slate-200 flex-1">
                        <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider mb-1 leading-none">Saldo na Entrega ({quote.salesParams.deliveryPercent.toFixed(1)}%)</p>
                        <p className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                          {formatCurrency(productsTotal * (quote.salesParams.deliveryPercent / 100))}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* MONTAGEM SEPARADA */}
              {assemblyPrice > 0 && (
                <div className="space-y-4">
                  <div className="pt-4 border-t border-dashed border-slate-200">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-amber-50 p-4 rounded border border-amber-200 gap-4">
                      <div>
                        <h5 className="text-xs font-semibold uppercase text-amber-700 tracking-wider leading-none">Serviço de Montagem e Instalação (Opcional)</h5>
                        <p className="text-[10px] text-amber-600 font-medium uppercase mt-1">Pagamento realizado separadamente no ato da execução do serviço</p>
                      </div>
                      <p className="text-lg font-bold text-slate-900 tracking-tight leading-none">{formatCurrency(assemblyPrice)}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-16 border-t border-slate-200 pt-12 page-break-avoid">
             <div className="grid grid-cols-1 sm:grid-cols-2 gap-12 sm:gap-20">
                <div className="text-center">
                   <div className="h-px bg-slate-400 w-full mb-3"></div>
                   <p className="text-xs font-semibold uppercase text-slate-800 tracking-wider leading-none">{client?.name || 'Cliente'}</p>
                   <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mt-1">Assinatura de Aceite</p>
                </div>
                <div className="text-center">
                   <div className="h-px bg-slate-400 w-full mb-3"></div>
                   <p className="text-xs font-semibold uppercase text-slate-800 tracking-wider leading-none">{seller?.name || companyData.name}</p>
                   <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mt-1">Representante Autorizado</p>
                </div>
             </div>
          </div>

          <div className="mt-12 pt-8 border-t border-slate-200 page-break-avoid">
            <h5 className="text-xs font-semibold uppercase text-slate-800 mb-6 tracking-wider text-center">Termos e Condições Gerais</h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-4 text-[10px] text-slate-600 leading-relaxed font-medium">
              {companyData.policy ? companyData.policy.split('\n').filter(l => l.trim()).map((clause, i) => (
                <div key={i} className="flex gap-2">
                   <span className="font-semibold text-slate-800 shrink-0">{(i+1).toString().padStart(2, '0')}.</span>
                   <p>{clause.replace(/^\d+\.\s*/, '')}</p>
                </div>
              )) : (
                <p className="col-span-2 text-center text-slate-400">Consulte as políticas comerciais vigentes.</p>
              )}
            </div>
            
            <div className="mt-12 text-center">
               <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">Válido por 07 dias a partir da data de emissão.</p>
               <p className="text-[9px] text-slate-400 font-medium uppercase mt-1 tracking-widest">GRANIX CLOUD • {companyData.name}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfessionalProposal;
