
import React, { useState, useEffect, useMemo } from 'react';
import { Material, RegistryItem } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { formatCurrency, maskCurrency, parseCurrencyInput } from '../utils/currency';

type TechnicalTab = 'materia-prima' | 'servicos' | 'mercadorias' | 'insumos';

const DatabaseSchemaDoc: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TechnicalTab>('materia-prima');
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [lossPercentError, setLossPercentError] = useState(false);

  const [materials, setMaterials] = useState<Material[]>([]);
  const [registryItems, setRegistryItems] = useState<RegistryItem[]>([]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [m, i] = await Promise.all([
        DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS),
        DataService.getCollection<RegistryItem>(STORAGE_KEYS.ITEMS)
      ]);
      setMaterials(m || []);
      setRegistryItems(i || []);
    } finally {
      setIsLoading(false);
    }
  };

  const insumosDisponiveis = useMemo(() => 
    registryItems.filter(i => i.category === 'Insumo'), 
  [registryItems]);

  const calculateServiceCost = (item: any) => {
    // MOD Linear: (Minutos / 60) * Valor Hora
    const laborCost = ((item.laborTimeMinutes || 0) / 60) * (item.laborHourlyRate || 0);
    // Insumos Vinculados
    const consumablesCost = (item.consumables || []).reduce((acc: number, c: any) => acc + (c.quantityPerML * c.unitCost), 0);
    return Number((laborCost + consumablesCost).toFixed(2));
  };

  const getEffectiveCost = (cost: number, yieldPercent: number = 100) => {
    const factor = (yieldPercent || 100) / 100;
    return Number((cost / (factor || 0.01)).toFixed(2));
  };

  const handleAddNew = () => {
    let newItem: any = { id: 'TEC-' + Math.random().toString(36).substr(2, 9).toUpperCase() };
    if (activeTab === 'materia-prima') {
      newItem = { ...newItem, name: '', type: 'Granito', costPerM2: 0, suggestedPrice: 0 };
    } else if (activeTab === 'servicos') {
      newItem = { ...newItem, name: '', category: 'Serviço', consumables: [], laborTimeMinutes: 0, laborHourlyRate: 0, unit: 'ML', cost: 0, suggestedPrice: 0 };
    } else if (activeTab === 'mercadorias') {
      newItem = { ...newItem, name: '', category: 'Mercadoria', cost: 0, unit: 'UND', suggestedPrice: 0 };
    } else if (activeTab === 'insumos') {
      newItem = { ...newItem, name: '', category: 'Insumo', cost: 0, yield: 100, unit: 'UND' };
    }
    setEditingItem(newItem);
    setLossPercentError(false);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    
    let finalItem = { ...editingItem };
    if (activeTab === 'servicos') {
      finalItem.cost = calculateServiceCost(finalItem);
    }

    try {
      if (activeTab === 'materia-prima') {
        await DataService.syncItem(STORAGE_KEYS.MATERIALS, finalItem);
      } else {
        await DataService.syncItem(STORAGE_KEYS.ITEMS, finalItem);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      alert("Erro ao sincronizar com Cloud.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const addConsumable = () => {
    const newConsumables = [...(editingItem.consumables || []), { insumoId: '', quantityPerML: 0, unitCost: 0 }];
    setEditingItem({ ...editingItem, consumables: newConsumables });
  };

  const removeConsumable = (idx: number) => {
    const newConsumables = editingItem.consumables.filter((_: any, i: number) => i !== idx);
    setEditingItem({ ...editingItem, consumables: newConsumables });
  };

  const filteredData = useMemo(() => {
    const term = searchTerm.toLowerCase();
    if (activeTab === 'materia-prima') return materials.filter(m => m.name.toLowerCase().includes(term));
    return registryItems.filter(i => i.name.toLowerCase().includes(term) && i.category.toLowerCase().includes(activeTab.replace('servicos', 'serviço').replace('mercadorias', 'mercadoria').replace('insumos', 'insumo')));
  }, [activeTab, searchTerm, materials, registryItems]);

  return (
    <div className="space-y-6 min-h-[400px] relative text-left">
      {isLoading && !isModalOpen && (
        <div className="absolute inset-0 z-50 bg-slate-50/60 backdrop-blur-sm flex flex-col items-center justify-center rounded-xl">
           <div className="w-10 h-10 border-4 border-slate-200 border-t-emerald-600 rounded-full animate-spin mb-4"></div>
           <p className="text-[10px] font-bold text-slate-800 uppercase tracking-widest animate-pulse italic">Engenharia Cloud Ativa...</p>
        </div>
      )}

      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1 border-l-4 border-slate-900 pl-4">
          <h3 className="text-xl font-bold text-slate-900 tracking-tight uppercase">Engenharia de Custos</h3>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest italic">Materiais, Serviços e Mercadorias Master</p>
        </div>
        <button onClick={handleAddNew} className="bg-slate-900 text-white px-6 py-3 rounded-lg font-bold text-[10px] uppercase shadow-md hover:bg-emerald-600 transition-all flex items-center active:scale-95">
          <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" /></svg>
          Novo Registro Técnico
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        <div className="bg-slate-50/50 p-2 border-b flex space-x-1 overflow-x-auto no-scrollbar">
           {['materia-prima', 'servicos', 'mercadorias', 'insumos'].map(tab => (
             <button key={tab} onClick={() => { setActiveTab(tab as TechnicalTab); setSearchTerm(''); }}
               className={`px-6 py-2.5 rounded-md text-[9px] font-bold uppercase tracking-wider transition-all whitespace-nowrap ${activeTab === tab ? 'bg-slate-900 text-white shadow-md' : 'bg-white text-slate-400 border border-slate-200 hover:text-slate-600'}`}>
               {tab === 'materia-prima' ? 'Matéria-Prima' : tab}
             </button>
           ))}
        </div>

        <div className="p-4 border-b bg-white">
           <input type="text" placeholder={`Filtrar em ${activeTab}...`} className="w-full max-w-md bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 font-bold uppercase outline-none focus:border-emerald-500 transition-all text-xs" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
        </div>

        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-[9px] font-bold uppercase tracking-wider text-slate-500 border-b">
              <tr>
                <th className="px-6 py-3">Identificação</th>
                {activeTab === 'materia-prima' && <th className="px-6 py-3 text-center">Família</th>}
                <th className="px-6 py-3">Custo Efetivo</th>
                <th className="px-6 py-3">Preço Sugerido</th>
                <th className="px-6 py-3 text-right">Controle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {filteredData.map((item: any) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-6 py-3 font-bold text-slate-900 uppercase tracking-tight">{item.name}</td>
                  {activeTab === 'materia-prima' && (
                    <td className="px-6 py-3 text-center text-[9px] font-bold uppercase text-slate-400">{item.type}</td>
                  )}
                  <td className="px-6 py-3 font-bold text-slate-900">
                    {formatCurrency(activeTab === 'insumos' ? getEffectiveCost(item.cost, item.yield) : item.cost || item.costPerM2 || 0)}
                  </td>
                  <td className="px-6 py-3 font-bold text-emerald-600">
                    {formatCurrency(item.suggestedPrice || 0)}
                  </td>
                  <td className="px-6 py-3 text-right">
                    <button onClick={() => { setEditingItem({...item}); setLossPercentError(false); setIsModalOpen(true); }} className="p-2 bg-white border border-slate-200 rounded-lg text-slate-400 hover:bg-slate-900 hover:text-white transition-all shadow-sm active:scale-95">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && editingItem && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[150] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-4xl rounded-xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 border border-slate-200 text-left">
            <div className="px-8 py-6 border-b bg-slate-50/50 flex justify-between items-center shrink-0">
              <div className="border-l-4 border-slate-900 pl-4">
                <h4 className="font-bold text-slate-900 text-xl uppercase tracking-tight">Engenharia: {activeTab.toUpperCase()}</h4>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest italic">Memória de Cálculo e Composição</p>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="bg-white p-2 rounded-lg text-slate-400 hover:text-red-500 transition-colors border border-slate-200 shadow-sm">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <form onSubmit={handleSave} className="p-8 space-y-8 overflow-y-auto max-h-[75vh]">
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-500 uppercase ml-1 tracking-widest italic">Identificação Master (Descrição)</label>
                <input required className="w-full bg-slate-50 border border-slate-300 rounded-lg px-6 py-3.5 font-bold text-slate-900 uppercase outline-none focus:border-emerald-600 transition-all" 
                  value={editingItem.name} onChange={e => setEditingItem({...editingItem, name: e.target.value})} />
              </div>

              {activeTab === 'servicos' && (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50 p-6 rounded-xl border border-slate-200">
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest italic">Minutos Homem-Hora (MOD)</label>
                      <input type="number" className="w-full bg-white border border-slate-300 rounded-lg px-4 py-3 font-bold text-lg" value={editingItem.laborTimeMinutes} onChange={e => setEditingItem({...editingItem, laborTimeMinutes: parseFloat(e.target.value)})} />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest italic">Valor Hora Linear (R$)</label>
                      <input className="w-full bg-white border border-slate-300 rounded-lg px-4 py-3 font-bold text-lg" value={maskCurrency(editingItem.laborHourlyRate || 0)} onChange={e => setEditingItem({...editingItem, laborHourlyRate: parseCurrencyInput(e.target.value)})} />
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="flex justify-between items-center border-l-4 border-slate-900 pl-4">
                      <h5 className="text-[10px] font-bold text-slate-900 uppercase italic tracking-widest">Insumos Diretos de Consumo</h5>
                      <button type="button" onClick={addConsumable} className="text-[9px] font-bold bg-slate-900 text-white px-4 py-2 rounded-lg uppercase hover:bg-emerald-600 transition-all shadow-sm">+ Adicionar Insumo</button>
                    </div>
                    
                    <div className="space-y-3">
                      {(editingItem.consumables || []).map((cons: any, idx: number) => (
                        <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end bg-slate-50 p-4 rounded-xl border border-slate-200">
                          <div className="md:col-span-6 space-y-1">
                            <label className="text-[9px] font-bold text-slate-400 uppercase italic">Insumo da Base</label>
                            <select className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-[11px] font-bold uppercase" value={cons.insumoId} onChange={e => {
                                const ins = insumosDisponiveis.find(i => i.id === e.target.value);
                                const newCons = [...editingItem.consumables];
                                newCons[idx].insumoId = e.target.value;
                                newCons[idx].unitCost = ins ? getEffectiveCost(ins.cost, ins.yield) : 0;
                                setEditingItem({ ...editingItem, consumables: newCons });
                            }}>
                              <option value="">Buscar insumo...</option>
                              {insumosDisponiveis.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
                            </select>
                          </div>
                          <div className="md:col-span-4 space-y-1">
                            <label className="text-[9px] font-bold text-slate-400 uppercase italic">Quantidade por ML</label>
                            <input type="number" step="any" className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-[11px] font-bold" value={cons.quantityPerML} onChange={e => {
                                const newCons = [...editingItem.consumables];
                                newCons[idx].quantityPerML = parseFloat(e.target.value) || 0;
                                setEditingItem({ ...editingItem, consumables: newCons });
                            }} />
                          </div>
                          <button type="button" onClick={() => removeConsumable(idx)} className="md:col-span-2 bg-red-50 text-red-500 py-2 rounded-lg hover:bg-red-500 hover:text-white transition-all shadow-sm flex items-center justify-center">
                             <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-slate-900 p-8 rounded-xl text-center shadow-lg border-t-4 border-emerald-500">
                    <p className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest mb-2 italic">Custo Efetivo Industrial Calculado</p>
                    <p className="text-4xl font-bold text-white italic tracking-tight">{formatCurrency(calculateServiceCost(editingItem))}</p>
                    <p className="text-[9px] text-slate-500 font-bold uppercase mt-3 tracking-widest italic">Base Homem-Hora Linear + Σ Insumos</p>
                  </div>

                  <div className="bg-emerald-50 p-6 rounded-xl border border-emerald-200">
                    <label className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest italic ml-2">Preço de Venda Inicial (Sugerido)</label>
                    <input className="w-full bg-white border border-emerald-400 rounded-lg px-6 py-4 font-bold text-xl text-emerald-900 outline-none focus:border-emerald-600" 
                      value={maskCurrency(editingItem.suggestedPrice || 0)} onChange={e => setEditingItem({...editingItem, suggestedPrice: parseCurrencyInput(e.target.value)})} />
                  </div>
                </div>
              )}

              {activeTab === 'mercadorias' && (
                <div className="space-y-6">
                  <div className="bg-slate-50 p-10 rounded-xl border border-slate-200 flex flex-col items-center">
                    <div className="w-full max-w-sm space-y-3 text-center">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest italic">Custo de Aquisição Master (CMV)</label>
                      <input className="w-full bg-white border border-slate-900 rounded-xl px-6 py-4 font-bold text-2xl text-center outline-none shadow-md" 
                        value={maskCurrency(editingItem.cost || 0)} onChange={e => setEditingItem({...editingItem, cost: parseCurrencyInput(e.target.value)})} />
                      <p className="text-[9px] text-slate-400 font-bold uppercase italic tracking-widest">Valor bruto para cálculo de Mark-up comercial.</p>
                    </div>
                  </div>

                  <div className="bg-emerald-50 p-6 rounded-xl border border-emerald-200">
                    <label className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest italic ml-2">Preço de Venda Inicial (Sugerido)</label>
                    <input className="w-full bg-white border border-emerald-400 rounded-lg px-6 py-4 font-bold text-xl text-emerald-900 outline-none focus:border-emerald-600" 
                      value={maskCurrency(editingItem.suggestedPrice || 0)} onChange={e => setEditingItem({...editingItem, suggestedPrice: parseCurrencyInput(e.target.value)})} />
                  </div>
                </div>
              )}

              {activeTab === 'insumos' && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 bg-slate-50 p-6 rounded-xl border border-slate-200 items-end">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest italic ml-1">Unidade de Medida</label>
                    <select className="w-full bg-white border border-slate-300 rounded-lg px-4 py-3 font-bold uppercase outline-none focus:border-emerald-600" 
                      value={editingItem.unit} onChange={e => setEditingItem({...editingItem, unit: e.target.value})}>
                      {['UND', 'KG', 'GRAMA', 'LITROS', 'ML', 'M2', 'PCT'].map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest italic ml-1">Custo de Aquisição (R$)</label>
                    <input className="w-full bg-white border border-slate-300 rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600" 
                      value={maskCurrency(editingItem.cost || 0)} onChange={e => setEditingItem({...editingItem, cost: parseCurrencyInput(e.target.value)})} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest italic ml-1">% de Perda / Desperdício</label>
                    <input type="number" className={`w-full bg-white border ${lossPercentError ? 'border-red-500' : 'border-slate-300'} rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600`}
                      value={100 - (editingItem.yield || 100)}
                      onChange={e => {
                        const raw = e.target.value;
                        const parsed = parseFloat(raw);
                        if (raw.trim() === '' || isNaN(parsed) || parsed < 0 || parsed > 100) {
                          setLossPercentError(true);
                          return;
                        }
                        setLossPercentError(false);
                        setEditingItem({...editingItem, yield: 100 - parsed});
                      }} />
                    {lossPercentError && (
                      <p className="text-[10px] text-red-500 font-bold ml-1 uppercase italic">Informe um número entre 0 e 100.</p>
                    )}
                  </div>
                  <div className="space-y-2 bg-emerald-50 p-4 rounded-lg border border-emerald-200">
                    <label className="text-[9px] font-bold text-emerald-600 uppercase tracking-widest italic">Custo Efetivo Cloud</label>
                    <p className="text-lg font-bold text-emerald-700 italic">{formatCurrency(getEffectiveCost(editingItem.cost || 0, editingItem.yield || 100))}</p>
                  </div>
                  <div className="md:col-span-4 bg-emerald-50 p-6 rounded-xl border border-emerald-200">
                    <label className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest italic ml-2">Preço de Venda Inicial (Sugerido)</label>
                    <input className="w-full bg-white border border-emerald-400 rounded-lg px-6 py-4 font-bold text-xl text-emerald-900 outline-none focus:border-emerald-600" 
                      value={maskCurrency(editingItem.suggestedPrice || 0)} onChange={e => setEditingItem({...editingItem, suggestedPrice: parseCurrencyInput(e.target.value)})} />
                  </div>
                </div>
              )}

              {activeTab === 'materia-prima' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50 p-6 rounded-xl border border-slate-200">
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest italic">Família de Rocha</label>
                      <select className="w-full bg-white border border-slate-300 rounded-lg px-4 py-3 font-bold uppercase outline-none focus:border-emerald-600" value={editingItem.type} onChange={e => setEditingItem({...editingItem, type: e.target.value})}>
                        {['Granito', 'Mármore', 'Quartzo', 'Quartzito', 'Ultra Compacto'].map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest italic">Custo de Aquisição por M²</label>
                      <input className="w-full bg-white border border-slate-300 rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600" value={maskCurrency(editingItem.costPerM2 || 0)} onChange={e => setEditingItem({...editingItem, costPerM2: parseCurrencyInput(e.target.value)})} />
                    </div>
                  </div>

                  <div className="bg-emerald-50 p-6 rounded-xl border border-emerald-200">
                    <label className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest italic ml-2">Preço de Venda Inicial (Sugerido)</label>
                    <input className="w-full bg-white border border-emerald-400 rounded-lg px-6 py-4 font-bold text-xl text-emerald-900 outline-none focus:border-emerald-600" 
                      value={maskCurrency(editingItem.suggestedPrice || 0)} onChange={e => setEditingItem({...editingItem, suggestedPrice: parseCurrencyInput(e.target.value)})} />
                  </div>
                </div>
              )}

              <div className="pt-8 flex flex-col sm:flex-row space-y-3 sm:space-y-0 sm:space-x-3">
                <button type="button" disabled={isSubmitting} onClick={() => setIsModalOpen(false)} className="flex-1 px-6 py-4 rounded-lg font-bold text-[10px] uppercase text-slate-400 border border-slate-200 hover:bg-slate-50 transition-all tracking-widest italic">Descartar Alterações</button>
                <button type="submit" disabled={isSubmitting} className="flex-[2] bg-slate-900 text-white px-6 py-4 rounded-lg font-bold text-[10px] uppercase shadow-lg tracking-widest italic active:scale-95 transition-all">
                  {isSubmitting ? 'Sincronizando Firebase...' : 'SINCRONIZAR E GRAVAR NA NUVEM'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DatabaseSchemaDoc;
