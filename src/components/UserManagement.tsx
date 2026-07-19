
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { MessageCircle } from 'lucide-react';
import { Client, Architect, User } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';

type EntityTab = 'clientes' | 'arquitetos';

interface UserManagementProps {
  user: User;
}

const UserManagement: React.FC<UserManagementProps> = () => {
  const [activeTab, setActiveTab] = useState<EntityTab>('clientes');
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);

  const numberInputRef = useRef<HTMLInputElement>(null);

  const maskPhone = (value: string) => {
    const numbers = value.replace(/\D/g, '');
    if (numbers.length <= 2) return numbers;
    if (numbers.length <= 7) return `(${numbers.slice(0, 2)}) ${numbers.slice(2)}`;
    return `(${numbers.slice(0, 2)}) ${numbers.slice(2, 7)}-${numbers.slice(7, 11)}`;
  };

  const cleanPhone = (phone: string) => phone.replace(/\D/g, '');

  const isValidCPF = (cpf: string) => {
    cpf = cpf.replace(/[^\d]+/g, '');
    if (cpf.length !== 11 || !!cpf.match(/(\d)\1{10}/)) return false;
    let add = 0;
    for (let i = 0; i < 9; i++) add += parseInt(cpf.charAt(i)) * (10 - i);
    let rev = 11 - (add % 11);
    if (rev === 10 || rev === 11) rev = 0;
    if (rev !== parseInt(cpf.charAt(9))) return false;
    add = 0;
    for (let i = 0; i < 10; i++) add += parseInt(cpf.charAt(i)) * (11 - i);
    rev = 11 - (add % 11);
    if (rev === 10 || rev === 11) rev = 0;
    if (rev !== parseInt(cpf.charAt(10))) return false;
    return true;
  };

  const isValidCNPJ = (cnpj: string) => {
    cnpj = cnpj.replace(/[^\d]+/g, '');
    if (cnpj.length !== 14 || !!cnpj.match(/(\d)\1{13}/)) return false;
    let size = cnpj.length - 2;
    let numbers = cnpj.substring(0, size);
    let digits = cnpj.substring(size);
    let sum = 0;
    let pos = size - 7;
    for (let i = size; i >= 1; i--) {
      sum += parseInt(numbers.charAt(size - i)) * pos--;
      if (pos < 2) pos = 9;
    }
    let result = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    if (result !== parseInt(digits.charAt(0))) return false;
    size = size + 1;
    numbers = cnpj.substring(0, size);
    sum = 0;
    pos = size - 7;
    for (let i = size; i >= 1; i--) {
      sum += parseInt(numbers.charAt(size - i)) * pos--;
      if (pos < 2) pos = 9;
    }
    result = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    if (result !== parseInt(digits.charAt(1))) return false;
    return true;
  };

  const isDocumentValid = (doc: string) => {
    if (!doc) return true;
    const clean = doc.replace(/\D/g, '');
    if (clean.length === 11) return isValidCPF(clean);
    if (clean.length === 14) return isValidCNPJ(clean);
    return false;
  };

  const maskDocument = (value: string) => {
    const clean = value.replace(/\D/g, '');
    if (clean.length <= 11) {
      return clean
        .replace(/(\d{3})(\d)/, '$1.$2')
        .replace(/(\d{3})(\d)/, '$1.$2')
        .replace(/(\d{3})(\d{1,2})/, '$1-$2')
        .substring(0, 14);
    } else {
      return clean
        .replace(/(\d{2})(\d)/, '$1.$2')
        .replace(/(\d{3})(\d)/, '$1.$2')
        .replace(/(\d{3})(\d)/, '$1/$2')
        .replace(/(\d{4})(\d{1,2})/, '$1-$2')
        .substring(0, 18);
    }
  };

  const handleCEPChange = async (cep: string) => {
    const cleanCEP = cep.replace(/\D/g, '').substring(0, 8);
    setEditingItem({
      ...editingItem,
      addressDetails: { ...editingItem.addressDetails, cep: cleanCEP }
    });

    if (cleanCEP.length === 8) {
      try {
        const response = await fetch(`https://viacep.com.br/ws/${cleanCEP}/json/`);
        const data = await response.json();
        if (!data.erro) {
          setEditingItem((prev: any) => ({
            ...prev,
            addressDetails: {
              ...prev.addressDetails,
              street: data.logradouro,
              neighborhood: data.bairro,
              city: data.localidade,
              state: data.uf
            }
          }));
          // Focus number field
          setTimeout(() => numberInputRef.current?.focus(), 100);
        }
      } catch (error) {
        console.error("Erro ao buscar CEP:", error);
      }
    }
  };

  const [clients, setClients] = useState<Client[]>([]);
  const [architects, setArchitects] = useState<Architect[]>([]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [c, a] = await Promise.all([
        DataService.getCollection<Client>(STORAGE_KEYS.CLIENTS),
        DataService.getCollection<Architect>(STORAGE_KEYS.ARCHITECTS)
      ]);
      setClients(c || []);
      setArchitects(a || []);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddNew = () => {
    let newItem: any = { id: 'ENT-' + Math.random().toString(36).substr(2, 9).toUpperCase() };
    if (activeTab === 'clientes') {
      newItem = { 
        ...newItem, 
        name: '', 
        document: '', 
        phone: '', 
        email: '', 
        addressDetails: { 
          cep: '', 
          street: '', 
          number: '', 
          neighborhood: '', 
          city: '', 
          state: '' 
        } 
      };
    } else if (activeTab === 'arquitetos') {
      newItem = { 
        ...newItem, 
        name: '', 
        phone: '', 
        email: '', 
        commissionRate: 5,
        addressDetails: { 
          cep: '', 
          street: '', 
          number: '', 
          neighborhood: '', 
          city: '', 
          state: '' 
        } 
      };
    }
    setEditingItem(newItem);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (activeTab === 'clientes' && !isDocumentValid(editingItem.document)) {
      alert("CPF/CNPJ inválido. Corrija o documento antes de salvar (veja o campo destacado em vermelho).");
      return;
    }

    setIsSubmitting(true);
    try {
      if (activeTab === 'clientes') {
        await DataService.syncItem(STORAGE_KEYS.CLIENTS, editingItem);
      } else if (activeTab === 'arquitetos') {
        await DataService.syncItem(STORAGE_KEYS.ARCHITECTS, editingItem);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      alert("Erro ao salvar no Cloud.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredData = useMemo(() => {
    const term = searchTerm.toLowerCase();
    if (activeTab === 'clientes') return clients.filter(c => c.name.toLowerCase().includes(term) || c.document.includes(term));
    if (activeTab === 'arquitetos') return architects.filter(a => a.name.toLowerCase().includes(term));
    return [];
  }, [activeTab, searchTerm, clients, architects]);

  return (
    <div className="space-y-8 min-h-[400px] relative">
      {isLoading && !isModalOpen && (
        <div className="absolute inset-0 z-50 bg-slate-50/60 backdrop-blur-sm flex flex-col items-center justify-center rounded-xl">
           <div className="w-12 h-12 border-4 border-slate-200 border-t-slate-900 rounded-full animate-spin mb-4"></div>
           <p className="text-[10px] font-black text-slate-800 uppercase tracking-widest animate-pulse italic">Acessando Banco de Entidades...</p>
        </div>
      )}

      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-1 border-l-[10px] border-slate-900 pl-4 text-left">
          <h3 className="text-2xl font-black text-slate-800 tracking-tighter uppercase italic">Gestão de Entidades Externas</h3>
          <p className="text-xs text-slate-400 font-bold uppercase tracking-widest italic">Clientes Finais e Profissionais Especificadores</p>
        </div>
        <button onClick={handleAddNew} className="bg-slate-900 text-white px-8 py-4 rounded-2xl font-black text-xs uppercase shadow-xl hover:bg-slate-800 transition-all flex items-center active:scale-95">
          <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" /></svg>
          Novo Registro
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        <div className="bg-slate-50/50 p-4 border-b flex space-x-2">
           {['clientes', 'arquitetos'].map(tab => (
             <button key={tab} onClick={() => { setActiveTab(tab as EntityTab); setSearchTerm(''); }}
               className={`px-6 py-2.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === tab ? 'bg-slate-900 text-white shadow-md' : 'bg-white text-slate-400 border border-slate-200'}`}>
               {tab}
             </button>
           ))}
        </div>

        <div className="p-6 border-b bg-white text-left">
           <input type="text" placeholder={`Pesquisar por nome ou documento em ${activeTab}...`} className="w-full max-w-md bg-slate-50 border border-slate-200 rounded-xl px-5 py-3 font-bold uppercase outline-none focus:border-emerald-600 transition-all text-sm" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
        </div>

        <div className="overflow-x-auto lg:overflow-x-visible">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="bg-slate-50 text-[9px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-200">
              <tr>
                <th className="px-6 py-4">Identificação</th>
                {activeTab === 'clientes' && (
                  <>
                    <th className="px-6 py-4">CPF/CNPJ</th>
                    <th className="px-6 py-4">WhatsApp</th>
                    <th className="px-6 py-4">Localização</th>
                  </>
                )}
                {activeTab === 'arquitetos' && (
                  <>
                    <th className="px-6 py-4">WhatsApp</th>
                    <th className="px-6 py-4 text-center">RT Padrão (%)</th>
                  </>
                )}
                <th className="px-6 py-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-bold text-slate-700">
              {filteredData.map((item: any) => (
                <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-3 font-black text-slate-800 uppercase tracking-tight whitespace-nowrap">{item.name}</td>
                  {activeTab === 'clientes' && (
                    <>
                      <td className="px-6 py-3 text-slate-500 font-bold whitespace-nowrap">{item.document || '---'}</td>
                      <td className="px-6 py-3 text-slate-500 font-bold whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {maskPhone(item.phone) || '---'}
                          {item.phone && (
                            <a 
                              href={`https://wa.me/55${cleanPhone(item.phone)}`} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="text-emerald-500 hover:text-emerald-600 transition-colors"
                              title="Abrir WhatsApp"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3 text-[10px] font-black text-slate-400 uppercase italic whitespace-nowrap">
                        {item.addressDetails?.city || 'S/ Cidade'} / {item.addressDetails?.state || '--'}
                      </td>
                    </>
                  )}
                  {activeTab === 'arquitetos' && (
                    <>
                      <td className="px-6 py-3 text-slate-500 font-bold whitespace-nowrap">{maskPhone(item.phone) || '---'}</td>
                      <td className="px-6 py-3 text-center font-black text-emerald-600 whitespace-nowrap">{item.commissionRate}%</td>
                    </>
                  )}
                  <td className="px-6 py-3 text-right whitespace-nowrap">
                    <button onClick={() => { setEditingItem({...item}); setIsModalOpen(true); }} className="p-2.5 bg-slate-100 rounded-xl text-slate-600 hover:bg-slate-900 hover:text-white transition-all shadow-sm active:scale-95">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && editingItem && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[150] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-4xl rounded-xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 text-left border border-slate-200">
            <div className="px-8 py-6 border-b bg-slate-50/50 flex justify-between items-center shrink-0">
              <div className="border-l-[10px] border-slate-900 pl-4">
                <h4 className="font-black text-slate-800 text-xl uppercase tracking-tighter italic">Ficha Master: {activeTab.toUpperCase()}</h4>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Integração Direta Granix Cloud</p>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="bg-white p-3 rounded-xl text-slate-400 hover:text-red-500 transition-colors border border-slate-200">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <form onSubmit={handleSave} className="p-8 space-y-8 overflow-y-auto max-h-[75vh]">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase ml-2 tracking-widest italic">Nome Completo / Razão Social</label>
                <input required className="w-full bg-slate-50 border border-slate-200 shadow-inner rounded-xl px-5 py-3 font-bold text-slate-800 uppercase outline-none focus:border-emerald-600 transition-all text-sm" 
                  value={editingItem.name} onChange={e => setEditingItem({...editingItem, name: e.target.value})} />
              </div>

              {activeTab === 'clientes' && (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-500 uppercase ml-2 tracking-widest italic">CPF / CNPJ</label>
                      <input className={`w-full bg-slate-50 border ${!isDocumentValid(editingItem.document) && editingItem.document ? 'border-red-500' : 'border-slate-200'} rounded-xl px-5 py-3 font-bold text-sm outline-none focus:border-emerald-600 transition-all`} 
                        placeholder="000.000.000-00"
                        value={editingItem.document} 
                        onChange={e => setEditingItem({...editingItem, document: maskDocument(e.target.value)})} />
                      {!isDocumentValid(editingItem.document) && editingItem.document && (
                        <p className="text-[10px] text-red-500 font-bold ml-2 uppercase italic animate-pulse">Documento Inválido</p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-500 uppercase ml-2 tracking-widest italic">WhatsApp</label>
                      <input className="w-full bg-slate-50 border border-slate-200 rounded-xl px-5 py-3 font-bold text-sm" 
                        placeholder="(00) 00000-0000"
                        value={editingItem.phone} 
                        onChange={e => setEditingItem({...editingItem, phone: maskPhone(e.target.value)})} />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-500 uppercase ml-2 tracking-widest italic">E-mail</label>
                      <input className="w-full bg-slate-50 border border-slate-200 rounded-xl px-5 py-3 font-bold text-sm" value={editingItem.email} onChange={e => setEditingItem({...editingItem, email: e.target.value})} />
                    </div>
                  </div>

                  <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 space-y-6">
                    <h5 className="text-[11px] font-black text-slate-800 uppercase tracking-widest italic border-l-[6px] border-slate-900 pl-4">Logística de Obra / Entrega</h5>
                    
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">CEP</label>
                        <input className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold text-sm" value={editingItem.addressDetails?.cep} onChange={e => handleCEPChange(e.target.value)} />
                      </div>
                      <div className="md:col-span-2 space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Endereço (Rua/Av)</label>
                        <input className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold uppercase text-sm" value={editingItem.addressDetails?.street} onChange={e => setEditingItem({...editingItem, addressDetails: {...editingItem.addressDetails, street: e.target.value}})} />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Número</label>
                        <input ref={numberInputRef} className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold text-sm" value={editingItem.addressDetails?.number} onChange={e => setEditingItem({...editingItem, addressDetails: {...editingItem.addressDetails, number: e.target.value}})} />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Bairro</label>
                        <input className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold uppercase text-sm" value={editingItem.addressDetails?.neighborhood} onChange={e => setEditingItem({...editingItem, addressDetails: {...editingItem.addressDetails, neighborhood: e.target.value}})} />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Cidade</label>
                        <input className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold uppercase text-sm" value={editingItem.addressDetails?.city} onChange={e => setEditingItem({...editingItem, addressDetails: {...editingItem.addressDetails, city: e.target.value}})} />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Estado (UF)</label>
                        <input className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold uppercase text-sm" value={editingItem.addressDetails?.state} onChange={e => setEditingItem({...editingItem, addressDetails: {...editingItem.addressDetails, state: e.target.value}})} />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'arquitetos' && (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-500 uppercase ml-2 tracking-widest italic">WhatsApp</label>
                      <input className="w-full bg-slate-50 border border-slate-200 rounded-xl px-5 py-3 font-bold text-sm" 
                        placeholder="(00) 00000-0000"
                        value={editingItem.phone} 
                        onChange={e => setEditingItem({...editingItem, phone: maskPhone(e.target.value)})} />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-500 uppercase ml-2 tracking-widest italic">E-mail</label>
                      <input className="w-full bg-slate-50 border border-slate-200 rounded-xl px-5 py-3 font-bold text-sm" value={editingItem.email} onChange={e => setEditingItem({...editingItem, email: e.target.value})} />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-500 uppercase ml-2 tracking-widest italic">RT Padrão (%)</label>
                      <input type="number" step="0.5" className="w-full bg-emerald-50 border border-emerald-600 rounded-xl px-5 py-3 font-black text-emerald-700 text-sm" value={editingItem.commissionRate} onChange={e => setEditingItem({...editingItem, commissionRate: parseFloat(e.target.value)})} />
                    </div>
                  </div>

                  <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 space-y-6">
                    <h5 className="text-[11px] font-black text-slate-800 uppercase tracking-widest italic border-l-[6px] border-slate-900 pl-4">Endereço do Profissional</h5>
                    
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">CEP</label>
                        <input className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold text-sm" value={editingItem.addressDetails?.cep} onChange={e => handleCEPChange(e.target.value)} />
                      </div>
                      <div className="md:col-span-2 space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Endereço (Rua/Av)</label>
                        <input className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold uppercase text-sm" value={editingItem.addressDetails?.street} onChange={e => setEditingItem({...editingItem, addressDetails: {...editingItem.addressDetails, street: e.target.value}})} />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Número</label>
                        <input ref={numberInputRef} className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold text-sm" value={editingItem.addressDetails?.number} onChange={e => setEditingItem({...editingItem, addressDetails: {...editingItem.addressDetails, number: e.target.value}})} />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Bairro</label>
                        <input className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold uppercase text-sm" value={editingItem.addressDetails?.neighborhood} onChange={e => setEditingItem({...editingItem, addressDetails: {...editingItem.addressDetails, neighborhood: e.target.value}})} />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Cidade</label>
                        <input className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold uppercase text-sm" value={editingItem.addressDetails?.city} onChange={e => setEditingItem({...editingItem, addressDetails: {...editingItem.addressDetails, city: e.target.value}})} />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Estado (UF)</label>
                        <input className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 font-bold uppercase text-sm" value={editingItem.addressDetails?.state} onChange={e => setEditingItem({...editingItem, addressDetails: {...editingItem.addressDetails, state: e.target.value}})} />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-8 flex flex-col sm:flex-row space-y-4 sm:space-y-0 sm:space-x-4">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 px-6 py-4 rounded-xl font-black text-[10px] uppercase text-slate-400 border border-slate-200 hover:bg-slate-50 transition-all tracking-widest italic">Descartar</button>
                <button type="submit" disabled={isSubmitting} className="flex-[2] bg-slate-900 text-white px-6 py-4 rounded-xl font-black text-[10px] uppercase shadow-lg tracking-widest italic active:scale-95 transition-all">
                  {isSubmitting ? 'Sincronizando Cloud...' : 'SINCRONIZAR E GRAVAR NA NUVEM'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserManagement;
