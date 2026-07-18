
import React, { useState } from 'react';
import { Environment, TechnicalItem, Material, RegistryItem, SubPiece, CompositionItem } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { maskCurrency, parseCurrencyInput } from '../utils/currency';

interface EnvironmentManagerProps {
  environments: Environment[];
  onChange: (envs: Environment[]) => void;
  materialsRegistry: Material[];
  servicesRegistry: RegistryItem[];
  merchandiseRegistry: RegistryItem[];
  onRefreshRegistry?: () => void;
}

interface CreationContext {
  type: 'material' | 'service' | 'merchandise';
  envId: string;
  targetId: string; // ID do Item (TechnicalItem), Acabamento ou Serviço
  listType?: 'finishes' | 'services';
  listIdx?: number;
}

const EnvironmentManager: React.FC<EnvironmentManagerProps> = ({ 
  environments, 
  onChange, 
  materialsRegistry, 
  servicesRegistry,
  merchandiseRegistry,
  onRefreshRegistry
}) => {
  const [editingTechItem, setEditingTechItem] = useState<any>(null);
  const [isSavingTech, setIsSavingTech] = useState(false);
  const [creationContext, setCreationContext] = useState<CreationContext | null>(null);
  const [compositionTarget, setCompositionTarget] = useState<{ envId: string, itemId: string, pieceId: string } | null>(null);

  const addEnvironment = () => {
    const newEnv: Environment = {
      id: Date.now().toString(),
      name: `Ambiente ${environments.length + 1}`,
      items: [],
      finishes: [],
      services: []
    };
    onChange([...environments, newEnv]);
  };

  const removeEnvironment = (id: string) => {
    onChange(environments.filter(e => e.id !== id));
  };

  const duplicateEnvironment = (env: Environment) => {
    const newEnv: Environment = {
      ...env,
      id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
      name: `${env.name} (Cópia)`,
      items: (env.items || []).map(item => ({
        ...item,
        id: 'ITM-' + Math.random().toString(36).substr(2, 9),
        pieces: (item.pieces || []).map(p => ({
          ...p,
          id: 'SP-' + Math.random().toString(36).substr(2, 5)
        }))
      })),
      finishes: (env.finishes || []).map(f => ({
        ...f,
        id: 'FIN-' + Math.random().toString(36).substr(2, 5)
      })),
      services: (env.services || []).map(s => ({
        ...s,
        id: 'SRV-' + Math.random().toString(36).substr(2, 5)
      }))
    };
    onChange([...environments, newEnv]);
  };

  const updateEnvironment = (id: string, updates: Partial<Environment>) => {
    onChange(environments.map(e => e.id === id ? { ...e, ...updates } : e));
  };

  const createInitialItem = (materialId: string = '', cost: number = 0, suggestedPrice: number = 0): TechnicalItem => {
    const firstPiece: SubPiece = {
      id: 'SP-' + Math.random().toString(36).substr(2, 5),
      length: 0,
      width: 0,
      area: 0
    };
    return {
      id: 'ITM-' + Math.random().toString(36).substr(2, 9),
      description: '',
      materialId: materialId,
      materialCost: cost,
      suggestedPrice: suggestedPrice,
      area: 0,
      pieces: [firstPiece]
    };
  };

  const addMaterialGroup = (envId: string) => {
    const env = environments.find(e => e.id === envId);
    if (!env) return;
    updateEnvironment(envId, { items: [...env.items, createInitialItem()] });
  };

  const addItemToMaterial = (envId: string, materialId: string) => {
    const env = environments.find(e => e.id === envId);
    if (!env) return;
    const mat = materialsRegistry.find(m => m.id === materialId);
    updateEnvironment(envId, { items: [...env.items, createInitialItem(materialId, mat?.costPerM2 || 0, mat?.suggestedPrice || 0)] });
  };

  const addPieceToItem = (envId: string, itemId: string) => {
    const env = environments.find(e => e.id === envId);
    if (!env) return;
    const newPiece: SubPiece = {
      id: 'SP-' + Math.random().toString(36).substr(2, 5),
      length: 0,
      width: 0,
      area: 0
    };
    const newItems = (env.items || []).map(item => {
      if (item.id === itemId) {
        const updatedPieces = [...(item.pieces || []), newPiece];
        return { ...item, pieces: updatedPieces };
      }
      return item;
    });
    updateEnvironment(envId, { items: newItems });
  };

  const removePieceFromItem = (envId: string, itemId: string, pieceId: string) => {
    const env = environments.find(e => e.id === envId);
    if (!env) return;
    const newItems = (env.items || []).map(item => {
      if (item.id === itemId) {
        const filteredPieces = (item.pieces || []).filter(p => p.id !== pieceId);
        const totalArea = filteredPieces.reduce((acc, p) => acc + p.area, 0);
        return { ...item, pieces: filteredPieces, area: Number(totalArea.toFixed(3)) };
      }
      return item;
    });
    updateEnvironment(envId, { items: newItems });
  };

  const updatePieceDimension = (envId: string, itemId: string, pieceId: string, field: 'length' | 'width', value: number) => {
    const env = environments.find(e => e.id === envId);
    if (!env) return;

    const currentItem = (env.items || []).find(i => i.id === itemId);
    const currentPiece = currentItem?.pieces.find(p => p.id === pieceId);
    if (currentPiece?.compositionItems && currentPiece.compositionItems.length > 0) {
      const confirmed = window.confirm(
        'Esta peça tem uma composição calculada. Editar o comprimento/largura diretamente vai descartar essa composição e recalcular a área como comprimento × largura. Deseja continuar?'
      );
      if (!confirmed) return;
    }

    const newItems = (env.items || []).map(item => {
      if (item.id === itemId) {
        const updatedPieces = (item.pieces || []).map(p => {
          if (p.id === pieceId) {
            const updatedP: typeof p = { ...p, [field]: value, compositionItems: undefined };
            updatedP.area = Number((updatedP.length * updatedP.width).toFixed(3));
            return updatedP;
          }
          return p;
        });
        const totalArea = updatedPieces.reduce((acc, p) => acc + p.area, 0);
        return { ...item, pieces: updatedPieces, area: Number(totalArea.toFixed(3)) };
      }
      return item;
    });
    updateEnvironment(envId, { items: newItems });
  };

  const getEnvSummary = (env: Environment) => {
    const totalM2 = env.items.reduce((acc, i) => acc + (i.area || 0), 0);
    const totalML = env.finishes.filter(f => !f.unit || f.unit === 'ML').reduce((acc, f) => acc + (f.linearMeters || 0), 0);
    const totalUND = env.finishes.filter(f => f.unit === 'UND').reduce((acc, f) => acc + (f.linearMeters || 0), 0);
    const totalUnits = env.services.reduce((acc, s) => acc + (s.quantity || 0), 0);
    return { totalM2, totalML, totalUND, totalUnits };
  };

  const calculateServiceCost = (item: any) => {
    const laborCost = ((item.laborTimeMinutes || 0) / 60) * (item.laborHourlyRate || 0);
    const consumablesCost = (item.consumables || []).reduce((acc: number, c: any) => acc + (c.quantityPerML * c.unitCost), 0);
    return Number((laborCost + consumablesCost).toFixed(2));
  };

  const handleEditTech = (type: CreationContext['type'], id: string) => {
    if (!id) return;
    let itemToEdit = null;
    if (type === 'material') itemToEdit = materialsRegistry.find(m => m.id === id);
    if (type === 'service') itemToEdit = servicesRegistry.find(s => s.id === id || s.name === id);
    if (type === 'merchandise') itemToEdit = merchandiseRegistry.find(m => m.id === id || m.name === id);
    
    if (itemToEdit) {
      setEditingTechItem({ ...itemToEdit, _techType: type, _isNew: false });
      setCreationContext(null);
    }
  };

  const handleCreateTech = (type: CreationContext['type'], context: Omit<CreationContext, 'type'>) => {
    let newItem: any = { id: 'TEC-' + Math.random().toString(36).substr(2, 9).toUpperCase() };
    if (type === 'material') newItem = { ...newItem, name: '', type: 'Granito', costPerM2: 0 };
    if (type === 'service') newItem = { ...newItem, name: '', category: 'Serviço', consumables: [], laborTimeMinutes: 0, laborHourlyRate: 0, unit: 'ML', cost: 0 };
    if (type === 'merchandise') newItem = { ...newItem, name: '', category: 'Mercadoria', cost: 0, unit: 'UND' };
    
    setEditingTechItem({ ...newItem, _techType: type, _isNew: true });
    setCreationContext({ type, ...context });
  };

  const handleSaveTech = async () => {
    if (!editingTechItem.name) return alert("O nome é obrigatório.");
    setIsSavingTech(true);
    try {
      const type = editingTechItem._techType;
      const isNew = editingTechItem._isNew;
      const finalItem = { ...editingTechItem };
      delete finalItem._techType;
      delete finalItem._isNew;

      if (type === 'material') {
        await DataService.syncItem(STORAGE_KEYS.MATERIALS, finalItem);
      } else {
        if (type === 'service') finalItem.cost = calculateServiceCost(finalItem);
        await DataService.syncItem(STORAGE_KEYS.ITEMS, finalItem);
      }
      
      if (onRefreshRegistry) await onRefreshRegistry();

      if (isNew && creationContext) {
        const { envId, listType, listIdx } = creationContext;
        const env = environments.find(e => e.id === envId);
        if (env) {
          if (type === 'material') {
            // Aplica ao mesmo "bloco" (grupo de itens sem material ainda escolhido) que o
            // botão "cadastrar nova chapa" representa na tela — mesma regra de agrupamento
            // usada pelo seletor de material existente (item.materialId || 'unselected'),
            // sem o filtro extra por "description" que fazia parte do bloco ficar de fora.
            const newItems = (env.items || []).map(item => {
              if (!item.materialId) {
                return {
                  ...item,
                  materialId: finalItem.id,
                  materialCost: finalItem.costPerM2 || 0,
                  suggestedPrice: finalItem.suggestedPrice || 0
                };
              }
              return item;
            });
            updateEnvironment(envId, { items: newItems });
          } else if (listType && listIdx !== undefined) {
            const newList = [...(env[listType] as any[])];
            newList[listIdx] = { 
              ...newList[listIdx], 
              description: finalItem.name, 
              costPerMeter: type === 'service' ? finalItem.cost : undefined,
              costPerUnit: type === 'merchandise' ? finalItem.cost : undefined,
              suggestedPrice: finalItem.suggestedPrice || 0
            };
            updateEnvironment(envId, { [listType]: newList });
          }
        }
      }
      
      setEditingTechItem(null);
      setCreationContext(null);
      alert(isNew ? "Novo item cadastrado e selecionado!" : "Custo mestre atualizado no Cloud e aplicado ao orçamento!");
    } finally {
      setIsSavingTech(false);
    }
  };

  const getDynamicPlaceholder = () => {
    if (!editingTechItem) return '';
    switch (editingTechItem._techType) {
      case 'material': return 'Ex: Granito Preto São Gabriel';
      case 'service': return 'Ex: acabamento lustre';
      case 'merchandise': return 'Ex: Cuba trasmontano';
      default: return 'Descreva o item...';
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* CABEÇALHO */}
      <div className="flex items-center justify-between border-b-2 border-slate-100 pb-4">
        <div className="border-l-[8px] border-slate-900 pl-4">
          <h5 className="font-black text-slate-900 uppercase text-base tracking-tighter">Detalhamento do Projeto</h5>
          <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Configuração de Ambientes e Itens</p>
        </div>
        <button onClick={addEnvironment} className="bg-emerald-600 text-white px-6 py-3 rounded-2xl font-black text-[10px] uppercase hover:bg-emerald-500 transition-all shadow-xl active:scale-95">+ Adicionar Ambiente</button>
      </div>

      <div className="space-y-8">
        {environments.map((env) => {
          const itemsByMaterial = (env.items || []).reduce((acc, item) => {
            const key = item.materialId || 'unselected';
            if (!acc[key]) acc[key] = [];
            acc[key].push(item);
            return acc;
          }, {} as Record<string, TechnicalItem[]>);

          return (
            <div key={env.id} className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden group">
              <div className="px-6 py-3 bg-slate-900 flex items-center justify-between">
                <input 
                  className="bg-transparent font-black text-white uppercase tracking-[0.05em] outline-none focus:text-emerald-400 w-full max-w-md text-sm"
                  value={env.name}
                  onChange={(e) => updateEnvironment(env.id, { name: e.target.value })}
                />
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => duplicateEnvironment(env)} 
                    title="Duplicar Ambiente"
                    className="text-emerald-400 hover:text-emerald-300 transition-colors p-2.5 bg-slate-800 rounded-xl flex items-center gap-2 group/dup"
                  >
                    <svg className="w-4 h-4 group-hover/dup:scale-110 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2" />
                    </svg>
                    <span className="text-[9px] font-black uppercase tracking-widest hidden sm:inline">Duplicar</span>
                  </button>
                  <button 
                    onClick={() => removeEnvironment(env.id)} 
                    title="Excluir Ambiente"
                    className="text-slate-500 hover:text-red-400 transition-colors p-2.5 bg-slate-800 rounded-xl"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  </button>
                </div>
              </div>

              <div className="p-6 sm:p-8 space-y-10 text-left">
                {/* 01. MATÉRIAS PRIMAS */}
                <section className="space-y-6">
                  <div className="flex items-center justify-between border-l-[8px] border-slate-900 pl-4">
                    <div>
                      <h6 className="text-xs font-black text-slate-900 uppercase tracking-widest">01. MATÉRIAS-PRIMAS / CHAPAS</h6>
                      <p className="text-[9px] text-slate-400 font-bold uppercase italic">Agrupamento por Material</p>
                    </div>
                    <button onClick={() => addMaterialGroup(env.id)} className="bg-slate-950 text-white px-5 py-2.5 rounded-xl font-black text-[9px] uppercase hover:bg-emerald-600 transition-all shadow-md">+ Adicionar Material</button>
                  </div>
                  
                  <div className="space-y-6">
                    {(Object.entries(itemsByMaterial) as [string, TechnicalItem[]][]).map(([matId, groupItems]) => {
                      const firstItemId = groupItems[0]?.id;
                      return (
                        <div key={matId} className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
                          <div className="flex flex-col md:flex-row gap-4 items-center justify-between border-b border-slate-200 pb-3">
                            <div className="w-full md:w-1/2 flex items-end gap-3">
                              <div className="flex-1 space-y-1.5">
                                <label className="text-[10px] font-black text-slate-500 uppercase block ml-1 tracking-widest italic">Escolher Material do Bloco</label>
                                <select 
                                  className="w-full bg-white border-2 border-slate-300 rounded-xl px-4 py-3 text-xs font-black text-slate-800 uppercase outline-none focus:border-emerald-600 transition-all shadow-sm"
                                  value={matId === 'unselected' ? '' : matId}
                                  onChange={(e) => {
                                    const newMat = materialsRegistry.find(m => m.id === e.target.value);
                                    const newItems = (env.items || []).map(item => {
                                      if (groupItems.some(gi => gi.id === item.id)) {
                                        return { 
                                          ...item, 
                                          materialId: e.target.value, 
                                          materialCost: newMat?.costPerM2 || 0,
                                          suggestedPrice: newMat?.suggestedPrice || 0
                                        };
                                      }
                                      return item;
                                    });
                                    updateEnvironment(env.id, { items: newItems });
                                  }}
                                >
                                  <option value="">Selecione a rocha para este bloco...</option>
                                  {materialsRegistry.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                                </select>
                              </div>
                              {matId !== 'unselected' ? (
                                <button onClick={() => handleEditTech('material', matId)} className="p-3.5 bg-slate-950 text-emerald-400 rounded-xl hover:bg-emerald-600 hover:text-white transition-all shadow-md active:scale-90" title="Editar custos desta chapa">
                                   <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /></svg>
                                </button>
                              ) : (
                                <button onClick={() => handleCreateTech('material', { envId: env.id, targetId: firstItemId })} className="p-3.5 bg-emerald-600 text-white rounded-xl hover:bg-emerald-500 transition-all shadow-md active:scale-90" title="Cadastrar nova chapa">
                                   <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" /></svg>
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-4">
                              <span className="text-[10px] font-black text-slate-400 uppercase italic">Itens no Bloco: {groupItems.length}</span>
                              <button 
                                disabled={matId === 'unselected'}
                                onClick={() => addItemToMaterial(env.id, matId)}
                                className={`px-4 py-2 rounded-xl font-black text-[9px] uppercase transition-all flex items-center gap-2 ${matId === 'unselected' ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-md'}`}
                              >
                                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" /></svg>
                                + Novo Item
                              </button>
                            </div>
                          </div>

                          <div className="space-y-4">
                            {groupItems.map((item) => (
                              <div key={item.id} className="bg-white rounded-md border border-slate-200 shadow-sm overflow-hidden">
                                <div className="p-3 bg-slate-50 flex justify-between items-center border-b border-slate-200">
                                  <div className="flex-1 max-w-xl">
                                    <input 
                                      className="w-full bg-transparent font-semibold text-slate-800 uppercase text-sm outline-none focus:text-emerald-700" 
                                      placeholder="Descrição do Item (Ex: Bancada de Cozinha)"
                                      value={item.description} 
                                      onChange={(e) => {
                                        const newItems = (env.items || []).map(it => it.id === item.id ? { ...it, description: e.target.value } : it);
                                        updateEnvironment(env.id, { items: newItems });
                                      }} 
                                    />
                                  </div>
                                  <div className="flex items-center gap-4">
                                    <div className="bg-white px-3 py-1 rounded border border-slate-200 flex flex-col items-end">
                                      <span className="text-[10px] font-semibold text-slate-500 uppercase">Área Total</span>
                                      <span className="text-sm font-bold text-slate-800">{(item.area || 0).toFixed(3)} m²</span>
                                    </div>
                                    <button onClick={() => updateEnvironment(env.id, { items: env.items.filter(it => it.id !== item.id) })} className="text-slate-400 hover:text-red-500 transition-all p-1">
                                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                    </button>
                                  </div>
                                </div>
                                
                                {/* Grid Header */}
                                <div className="grid grid-cols-[40px_1fr_20px_1fr_140px_40px] gap-3 px-4 py-2 bg-slate-100 border-b border-slate-200 text-[10px] font-semibold text-slate-600 uppercase tracking-wider">
                                  <div className="text-center">#</div>
                                  <div>Comprimento (m)</div>
                                  <div></div>
                                  <div>Largura (m)</div>
                                  <div className="text-right">Área (m²)</div>
                                  <div></div>
                                </div>

                                <div className="p-0">
                                  {(item.pieces || []).map((piece, pIdx) => (
                                    <div key={piece.id} className="grid grid-cols-[40px_1fr_20px_1fr_140px_40px] gap-3 px-4 py-2 items-center border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors">
                                      <div className="text-xs font-medium text-slate-500 text-center">{pIdx+1}</div>
                                      <div>
                                        <input type="number" step="any" className="w-full bg-white border border-slate-300 rounded px-2 py-1.5 text-sm font-medium text-slate-800 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" placeholder="0.00" value={piece.length} 
                                          onChange={(e) => updatePieceDimension(env.id, item.id, piece.id, 'length', parseFloat(e.target.value) || 0)} />
                                      </div>
                                      <div className="text-xs font-medium text-slate-400 text-center">X</div>
                                      <div>
                                        <input type="number" step="any" className="w-full bg-white border border-slate-300 rounded px-2 py-1.5 text-sm font-medium text-slate-800 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" placeholder="0.00" value={piece.width} 
                                          onChange={(e) => updatePieceDimension(env.id, item.id, piece.id, 'width', parseFloat(e.target.value) || 0)} />
                                      </div>
                                      <div className="text-sm font-semibold text-slate-700 text-right flex items-center justify-end gap-2">
                                        <span>{(piece.area || 0).toFixed(3)}</span>
                                        <button 
                                          onClick={() => setCompositionTarget({ envId: env.id, itemId: item.id, pieceId: piece.id })}
                                          className="p-1.5 bg-emerald-50 text-emerald-600 rounded hover:bg-emerald-100 transition-colors border border-emerald-200 flex items-center justify-center"
                                          title="Calculadora de Composição"
                                        >
                                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
                                        </button>
                                      </div>
                                      <div className="text-center">
                                        <button 
                                          disabled={item.pieces.length <= 1}
                                          onClick={() => removePieceFromItem(env.id, item.id, piece.id)} 
                                          className={`p-1.5 rounded transition-all ${item.pieces.length <= 1 ? 'text-slate-300 cursor-not-allowed' : 'text-slate-400 hover:text-red-500 hover:bg-red-50'}`}
                                        >
                                          <svg className="w-4 h-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                  <div className="px-4 py-3 bg-slate-50 border-t border-slate-200">
                                    <button 
                                      onClick={() => addPieceToItem(env.id, item.id)}
                                      className="flex items-center gap-2 text-xs font-semibold text-emerald-600 hover:text-emerald-700 transition-colors"
                                    >
                                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                                      Adicionar Nova Peça
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-10">
                  {/* 02. ACABAMENTOS */}
                  <section className="space-y-4">
                    <div className="flex items-center justify-between border-l-[6px] border-blue-600 pl-3">
                      <div>
                        <h6 className="text-xs font-black text-slate-900 uppercase tracking-widest">02. ACABAMENTOS</h6>
                        <p className="text-[9px] text-slate-400 font-bold uppercase italic">Serviços Lineares</p>
                      </div>
                      <button onClick={() => updateEnvironment(env.id, { finishes: [...env.finishes, { id: Date.now().toString(), description: '', linearMeters: 0, costPerMeter: 0, unit: 'ML' }] })} className="text-[9px] font-black text-blue-600 uppercase underline decoration-2 underline-offset-4">+ Acabamento</button>
                    </div>
                    <div className="space-y-2">
                      {env.finishes?.map((f, fIdx) => (
                        <div key={f.id} className="flex gap-3 items-end bg-blue-50/30 p-3 rounded-xl border border-blue-100">
                          <div className="flex-1 space-y-1">
                            <label className="text-[9px] font-black text-slate-400 uppercase ml-1 italic">Tipo</label>
                            <div className="flex gap-2">
                              <select className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-black text-slate-800 uppercase outline-none focus:border-blue-600" value={f.description} onChange={(e) => {
                                const srv = servicesRegistry.find(s => s.name === e.target.value);
                                const newF = [...env.finishes];
                                newF[fIdx].description = e.target.value;
                                newF[fIdx].registryId = srv?.id;
                                newF[fIdx].costPerMeter = srv?.cost || 0;
                                newF[fIdx].suggestedPrice = srv?.suggestedPrice || 0;
                                if (srv?.unit) newF[fIdx].unit = srv.unit as any;
                                updateEnvironment(env.id, { finishes: newF });
                              }}>
                                <option value="">Selecione...</option>
                                {servicesRegistry.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                              </select>
                              {f.description ? (
                                <button onClick={() => handleEditTech('service', f.description)} className="p-3 bg-slate-900 text-blue-400 rounded-xl hover:bg-blue-600 hover:text-white transition-all shadow-sm active:scale-90">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /></svg>
                                </button>
                              ) : (
                                <button onClick={() => handleCreateTech('service', { envId: env.id, targetId: f.id, listType: 'finishes', listIdx: fIdx })} className="p-3 bg-blue-600 text-white rounded-xl hover:bg-blue-500 transition-all shadow-sm active:scale-90">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" /></svg>
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="w-20 space-y-1.5">
                             <label className="text-[9px] font-black text-slate-400 uppercase block text-center italic">Unidade</label>
                             <select className="w-full bg-white border-2 border-slate-300 rounded-xl px-2 py-3 text-xs font-black text-center text-slate-800 outline-none focus:border-blue-600" value={f.unit || 'ML'} onChange={(e) => {
                               const newF = [...env.finishes];
                               newF[fIdx].unit = e.target.value as any;
                               updateEnvironment(env.id, { finishes: newF });
                             }}>
                               <option value="ML">ML</option>
                               <option value="UND">UND</option>
                             </select>
                          </div>
                          <div className="w-24 space-y-1.5">
                             <label className="text-[9px] font-black text-slate-400 uppercase block text-center italic">{f.unit === 'UND' ? 'Qtd' : 'Metros'}</label>
                             <input type="number" step="any" className="w-full bg-white border-2 border-slate-300 rounded-xl px-3 py-3 text-xs font-black text-center text-slate-800 outline-none focus:border-blue-600" value={f.linearMeters} onChange={(e) => {
                               const newF = [...env.finishes];
                               newF[fIdx].linearMeters = parseFloat(e.target.value) || 0;
                               updateEnvironment(env.id, { finishes: newF });
                             }} />
                          </div>
                          <button onClick={() => updateEnvironment(env.id, { finishes: env.finishes.filter((_, i) => i !== fIdx) })} className="text-slate-300 hover:text-red-500 p-2 mb-1.5">
                             <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* 03. MERCADORIAS */}
                  <section className="space-y-4">
                    <div className="flex items-center justify-between border-l-[6px] border-amber-600 pl-3">
                      <div>
                        <h6 className="text-xs font-black text-slate-900 uppercase tracking-widest">03. MERCADORIAS</h6>
                        <p className="text-[9px] text-slate-400 font-bold uppercase italic">Cubas e Acessórios</p>
                      </div>
                      <button onClick={() => updateEnvironment(env.id, { services: [...env.services, { id: Date.now().toString(), description: '', quantity: 1, costPerUnit: 0 }] })} className="text-[9px] font-black text-amber-600 uppercase underline decoration-2 underline-offset-4">+ Item</button>
                    </div>
                    <div className="space-y-2">
                      {env.services?.map((s, sIdx) => (
                        <div key={s.id} className="flex gap-3 items-end bg-amber-50/30 p-3 rounded-xl border border-amber-100">
                          <div className="flex-1 space-y-1">
                            <label className="text-[9px] font-black text-slate-400 uppercase ml-1 italic">Item</label>
                            <div className="flex gap-2">
                              <select className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-black text-slate-800 uppercase outline-none focus:border-amber-600" value={s.description} onChange={(e) => {
                                const srv = merchandiseRegistry.find(srv => srv.name === e.target.value);
                                const newS = [...env.services];
                                newS[sIdx].description = e.target.value;
                                newS[sIdx].registryId = srv?.id;
                                newS[sIdx].costPerUnit = srv?.cost || 0;
                                newS[sIdx].suggestedPrice = srv?.suggestedPrice || 0;
                                updateEnvironment(env.id, { services: newS });
                              }}>
                                <option value="">Selecione...</option>
                                {merchandiseRegistry.map(srv => <option key={srv.id} value={srv.name}>{srv.name}</option>)}
                              </select>
                              {s.description ? (
                                <button onClick={() => handleEditTech('merchandise', s.description)} className="p-3 bg-slate-900 text-amber-400 rounded-xl hover:bg-amber-600 hover:text-white transition-all shadow-sm active:scale-90">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94-1.543.826-3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /></svg>
                                </button>
                              ) : (
                                <button onClick={() => handleCreateTech('merchandise', { envId: env.id, targetId: s.id, listType: 'services', listIdx: sIdx })} className="p-3 bg-amber-600 text-white rounded-xl hover:bg-amber-500 transition-all shadow-sm active:scale-90">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" /></svg>
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="w-20 space-y-1.5">
                             <label className="text-[9px] font-black text-slate-400 uppercase block text-center italic">Qtd</label>
                             <input type="number" step="any" className="w-full bg-white border-2 border-slate-300 rounded-xl px-3 py-3 text-xs font-black text-center text-slate-800 outline-none focus:border-amber-600" value={s.quantity} onChange={(e) => {
                              const newS = [...env.services];
                              newS[sIdx].quantity = parseFloat(e.target.value) || 0;
                              updateEnvironment(env.id, { services: newS });
                            }} />
                          </div>
                          <button onClick={() => updateEnvironment(env.id, { services: env.services.filter((_, i) => i !== sIdx) })} className="text-slate-300 hover:text-red-500 p-2 mb-1.5">
                             <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>

                {/* SUMÁRIO DO AMBIENTE */}
                <div className="mt-8 pt-6 border-t border-slate-100 flex justify-end">
                  <div className="flex items-center space-x-6 bg-slate-900 text-white px-6 py-3 rounded-2xl">
                    <div className="text-center">
                      <p className="text-[8px] font-black uppercase text-emerald-400 tracking-widest">Material</p>
                      <p className="text-base font-black">{getEnvSummary(env).totalM2.toFixed(3)} m²</p>
                    </div>
                    <div className="w-px h-6 bg-slate-700"></div>
                    <div className="text-center">
                      <p className="text-[8px] font-black uppercase text-blue-400 tracking-widest">Acab.</p>
                      <div className="flex flex-col items-center">
                        {getEnvSummary(env).totalML > 0 && <p className="text-base font-black leading-none">{getEnvSummary(env).totalML.toFixed(2)} ML</p>}
                        {getEnvSummary(env).totalUND > 0 && <p className="text-base font-black leading-none">{getEnvSummary(env).totalUND.toFixed(0)} UND</p>}
                        {getEnvSummary(env).totalML === 0 && getEnvSummary(env).totalUND === 0 && <p className="text-base font-black">0.00 ML</p>}
                      </div>
                    </div>
                    <div className="w-px h-6 bg-slate-700"></div>
                    <div className="text-center">
                      <p className="text-[8px] font-black uppercase text-amber-400 tracking-widest">Itens</p>
                      <p className="text-base font-black">{getEnvSummary(env).totalUnits}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {environments.length === 0 && (
        <div className="py-16 text-center bg-white rounded-xl border-2 border-dashed border-slate-200">
           <svg className="w-12 h-12 mx-auto text-slate-200 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
           <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">Nenhum ambiente configurado.</p>
           <button onClick={addEnvironment} className="mt-4 bg-slate-900 text-white px-6 py-2.5 rounded-lg font-black text-[9px] uppercase tracking-widest">Criar Primeiro Ambiente</button>
        </div>
      )}

      {/* MODAL DE EDIÇÃO/CRIAÇÃO TÉCNICA CONTEXTUAL */}
      {editingTechItem && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[300] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-xl shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95">
            <div className="px-6 py-4 border-b bg-slate-50 flex justify-between items-center">
              <div className="border-l-4 border-slate-900 pl-3">
                <h4 className="font-black text-slate-900 text-sm uppercase italic">
                  {editingTechItem._isNew ? 'Novo Cadastro' : 'Editar Cadastro'}
                </h4>
                <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest italic">
                  {editingTechItem._techType === 'material' ? 'Material / Chapa' : 
                   editingTechItem._techType === 'service' ? 'Serviço / Acabamento' : 'Mercadoria / Acessório'}
                </p>
              </div>
              <button onClick={() => setEditingTechItem(null)} className="text-slate-400 hover:text-red-500 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase italic">Nome do Item</label>
                <input 
                  className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-bold text-slate-800 uppercase outline-none focus:border-slate-900 transition-all"
                  placeholder={getDynamicPlaceholder()}
                  value={editingTechItem.name || ''}
                  onChange={(e) => setEditingTechItem({ ...editingTechItem, name: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase italic">
                    {editingTechItem._techType === 'material' ? 'Custo m² (R$)' : 'Custo Base (R$)'}
                  </label>
                  <input 
                    type="text"
                    className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-bold text-slate-800 outline-none focus:border-slate-900 transition-all"
                    value={maskCurrency(editingTechItem._techType === 'material' ? (editingTechItem.costPerM2 || 0).toString() : (editingTechItem.cost || 0).toString())}
                    onChange={(e) => {
                      const val = parseCurrencyInput(e.target.value);
                      if (editingTechItem._techType === 'material') {
                        setEditingTechItem({ ...editingTechItem, costPerM2: val });
                      } else {
                        setEditingTechItem({ ...editingTechItem, cost: val });
                      }
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase italic">Preço Sugerido (R$)</label>
                  <input 
                    type="text"
                    className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-bold text-slate-800 outline-none focus:border-slate-900 transition-all"
                    value={maskCurrency((editingTechItem.suggestedPrice || 0).toString())}
                    onChange={(e) => setEditingTechItem({ ...editingTechItem, suggestedPrice: parseCurrencyInput(e.target.value) })}
                  />
                </div>
              </div>

              <div className="pt-4">
                <button 
                  onClick={handleSaveTech}
                  disabled={isSavingTech || !editingTechItem.name}
                  className="w-full bg-slate-900 text-white py-4 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all shadow-xl active:scale-95 disabled:opacity-50"
                >
                  {isSavingTech ? 'Sincronizando...' : 'Salvar e Aplicar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE COMPOSIÇÃO DE PEÇA */}
      {compositionTarget && (
        <CompositionModal 
          target={compositionTarget}
          environments={environments}
          onClose={() => setCompositionTarget(null)}
          onSave={(compositionItems, totalArea, maxLength, maxWidth) => {
            const { envId, itemId, pieceId } = compositionTarget;
            const newItems = (environments.find(e => e.id === envId)?.items || []).map(item => {
              if (item.id === itemId) {
                const updatedPieces = (item.pieces || []).map(p => {
                  if (p.id === pieceId) {
                    return { 
                      ...p, 
                      compositionItems, 
                      area: totalArea,
                      length: maxLength,
                      width: maxWidth
                    };
                  }
                  return p;
                });
                const totalItemArea = updatedPieces.reduce((acc, p) => acc + p.area, 0);
                return { ...item, pieces: updatedPieces, area: Number(totalItemArea.toFixed(3)) };
              }
              return item;
            });
            updateEnvironment(envId, { items: newItems });
            setCompositionTarget(null);
          }}
        />
      )}
    </div>
  );
};

interface CompositionModalProps {
  target: { envId: string, itemId: string, pieceId: string };
  environments: Environment[];
  onClose: () => void;
  onSave: (items: CompositionItem[], totalArea: number, maxLength: number, maxWidth: number) => void;
}

const CompositionModal: React.FC<CompositionModalProps> = ({ target, environments, onClose, onSave }) => {
  const env = environments.find(e => e.id === target.envId);
  const item = env?.items.find(i => i.id === target.itemId);
  const piece = item?.pieces.find(p => p.id === target.pieceId);

  const [items, setItems] = useState<CompositionItem[]>(piece?.compositionItems || [
    { id: Date.now().toString(), description: 'Tampo', length: piece?.length || 0, width: piece?.width || 0, quantity: 1, area: (piece?.length || 0) * (piece?.width || 0) }
  ]);

  const addItem = () => {
    setItems([...items, { id: Date.now().toString(), description: '', length: 0, width: 0, quantity: 1, area: 0 }]);
  };

  const removeItem = (id: string) => {
    setItems(items.filter(i => i.id !== id));
  };

  const updateItem = (id: string, field: keyof CompositionItem, value: any) => {
    setItems(items.map(i => {
      if (i.id === id) {
        const updated = { ...i, [field]: value };
        if (field === 'length' || field === 'width' || field === 'quantity') {
          updated.area = Number((updated.length * updated.width * updated.quantity).toFixed(3));
        }
        return updated;
      }
      return i;
    }));
  };

  const totalArea = items.reduce((acc, i) => acc + i.area, 0);
  
  // Encontrar a maior sub-peça para preencher comprimento e largura principais
  const largestSubPiece = [...items].sort((a, b) => (b.length * b.width) - (a.length * a.width))[0];
  const maxLength = largestSubPiece?.length || 0;
  const maxWidth = largestSubPiece?.width || 0;

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[400] flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-4xl rounded-xl shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 flex flex-col max-h-[90vh]">
        <div className="px-8 py-5 border-b bg-slate-50 flex justify-between items-center shrink-0">
          <div className="border-l-[6px] border-emerald-600 pl-3">
            <h4 className="font-black text-slate-950 text-base uppercase italic">Detalhamento de Composição da Peça</h4>
            <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest italic">{item?.description || 'Item Técnico'}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-red-500 transition-colors">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-8 no-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200">
                <th className="pb-3 pl-2">Descrição</th>
                <th className="pb-3 text-center w-32">Comprimento (m)</th>
                <th className="pb-3 text-center w-10"></th>
                <th className="pb-3 text-center w-32">Largura (m)</th>
                <th className="pb-3 text-center w-24">Qtd</th>
                <th className="pb-3 text-right pr-2 w-32">Subtotal (m²)</th>
                <th className="pb-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i) => (
                <tr key={i.id} className="group hover:bg-slate-50 transition-colors">
                  <td className="py-3 pl-2">
                    <input 
                      className="w-full bg-transparent font-bold text-slate-800 uppercase text-xs outline-none focus:text-emerald-600"
                      placeholder="Ex: Tampo, Saia, Rodapia..."
                      value={i.description}
                      onChange={e => updateItem(i.id, 'description', e.target.value)}
                    />
                  </td>
                  <td className="py-3">
                    <input 
                      type="number" step="0.01"
                      className="w-full bg-white border border-slate-200 rounded px-3 py-2 text-xs font-bold text-center outline-none focus:border-emerald-600"
                      value={i.length || ''}
                      onChange={e => updateItem(i.id, 'length', parseFloat(e.target.value) || 0)}
                    />
                  </td>
                  <td className="py-3 text-center text-slate-300 font-bold text-xs">X</td>
                  <td className="py-3">
                    <input 
                      type="number" step="0.01"
                      className="w-full bg-white border border-slate-200 rounded px-3 py-2 text-xs font-bold text-center outline-none focus:border-emerald-600"
                      value={i.width || ''}
                      onChange={e => updateItem(i.id, 'width', parseFloat(e.target.value) || 0)}
                    />
                  </td>
                  <td className="py-3">
                    <input 
                      type="number"
                      className="w-full bg-white border border-slate-200 rounded px-3 py-2 text-xs font-bold text-center outline-none focus:border-emerald-600"
                      value={i.quantity || ''}
                      onChange={e => updateItem(i.id, 'quantity', parseInt(e.target.value) || 0)}
                    />
                  </td>
                  <td className="py-3 text-right pr-2 font-black text-slate-900 text-sm">
                    {i.area.toFixed(3)}
                  </td>
                  <td className="py-3 text-center">
                    <button onClick={() => removeItem(i.id)} className="text-slate-300 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100">
                      <svg className="w-4 h-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <button 
            onClick={addItem}
            className="mt-6 flex items-center gap-2 text-[10px] font-black text-emerald-600 uppercase tracking-widest hover:text-emerald-700 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" /></svg>
            Adicionar Sub-peça / Vão
          </button>
        </div>

        <div className="px-8 py-6 bg-slate-900 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-8">
            <div className="text-left">
              <p className="text-[8px] font-black text-emerald-400 uppercase tracking-widest mb-1 italic">Área Total Composta</p>
              <p className="text-2xl font-black text-white italic">{totalArea.toFixed(3)} m²</p>
            </div>
            <div className="hidden sm:block text-left border-l border-slate-700 pl-8">
              <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1 italic">Referência Principal (Maior Peça)</p>
              <p className="text-sm font-bold text-slate-300">{maxLength.toFixed(2)}m x {maxWidth.toFixed(2)}m</p>
            </div>
          </div>
          <div className="flex gap-4">
            <button onClick={onClose} className="px-6 py-3 rounded-xl font-black text-[10px] uppercase text-slate-400 border border-slate-700 hover:bg-slate-800 tracking-widest italic transition-all">Descartar</button>
            <button 
              onClick={() => onSave(items, totalArea, maxLength, maxWidth)}
              className="bg-emerald-600 text-white px-8 py-3 rounded-xl font-black text-[10px] uppercase shadow-lg tracking-widest italic active:scale-95 transition-all border-b-2 border-emerald-800"
            >
              Injetar Composição
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EnvironmentManager;
