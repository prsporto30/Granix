
import React, { useState, useEffect, useRef } from 'react';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { UserRole, User, Quote, ProductionTask } from '../types';
import { DataService, STORAGE_KEYS, firebaseConfig } from '../services/dataService';
import { maskCurrency, parseCurrencyInput } from '../utils/currency';

// Cria a conta no Firebase Authentication usando um app secundário e temporário,
// para não substituir a sessão do administrador logado no app principal.
const createAuthAccount = async (email: string, password: string): Promise<string> => {
  const secondaryApp = initializeApp(firebaseConfig, `Secondary-${Date.now()}`);
  try {
    const secondaryAuth = getAuth(secondaryApp);
    const credential = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    await signOut(secondaryAuth);
    return credential.user.uid;
  } finally {
    await deleteApp(secondaryApp);
  }
};

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  'auth/email-already-in-use': 'Já existe uma conta com este e-mail.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/weak-password': 'Senha muito fraca. Use pelo menos 6 caracteres.',
};

interface AdminSettingsProps {
  user: User;
}

const AdminSettings: React.FC<AdminSettingsProps> = () => {
  const [activeTab, setActiveTab] = useState<'equipe' | 'config'>('equipe');
  const [sellers, setSellers] = useState<User[]>([]);
  const [financeUsers, setFinanceUsers] = useState<User[]>([]);
  const [admins, setAdmins] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [showNewSellerModal, setShowNewSellerModal] = useState(false);
  const [editingSeller, setEditingSeller] = useState<User | null>(null);
  const [newSeller, setNewSeller] = useState<Partial<User>>({
    name: '',
    email: '',
    commissionRate: 0,
    status: 'active',
    role: UserRole.SELLER
  });
  const [newUserPassword, setNewUserPassword] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  
  const [financeConfig, setFinanceConfig] = useState({
    taxRate: 4.5,
    fixedMonthlyCost: 15000,
    monthlySalesTarget: 80000,
    cardFees: {
      pix: 0, 
      debito: 1.5, 
      credit1: 3.0, credit2: 4.0, credit3: 5.0, credit4: 6.0, 
      credit5: 7.0, credit6: 8.0, credit7: 9.0, credit8: 10.0, 
      credit9: 11.0, credit10: 12.0, credit11: 13.0, credit12: 14.0
    }
  });

  const [companyData, setCompanyData] = useState({
    name: 'GRANIX E EMBOÇO',
    cnpj: '',
    address: '',
    contact: '',
    logo: null as string | null,
    policy: '',
    city: '',
    pixKey: '',
    responsibleName: ''
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);
  const [restoreData, setRestoreData] = useState<any>(null);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);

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

  const maskCNPJ = (value: string) => {
    const clean = value.replace(/\D/g, '');
    return clean
      .replace(/(\d{2})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1/$2')
      .replace(/(\d{4})(\d{1,2})/, '$1-$2')
      .substring(0, 18);
  };

  useEffect(() => {
    fetchData();
  }, [activeTab]);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [allUsers, fConfig, cData] = await Promise.all([
        DataService.getCollection<User>(STORAGE_KEYS.USERS),
        DataService.getDoc(STORAGE_KEYS.FINANCE, 'default', financeConfig),
        DataService.getDoc(STORAGE_KEYS.COMPANY, 'default', companyData)
      ]);
      setSellers(allUsers.filter(u => u.role === UserRole.SELLER || !u.role));
      setFinanceUsers(allUsers.filter(u => u.role === UserRole.FINANCE));
      setAdmins(allUsers.filter(u => u.role === UserRole.ADMIN));
      
      // Merge defaults with cloud config to ensure all 12 credit fields exist
      if (fConfig) {
        setFinanceConfig({
          ...financeConfig,
          ...fConfig,
          cardFees: { ...financeConfig.cardFees, ...(fConfig.cardFees || {}) }
        });
      }
      setCompanyData(cData || companyData);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setCompanyData({ ...companyData, logo: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveGlobalConfigs = async () => {
    setIsLoading(true);
    try {
      await Promise.all([
        DataService.saveConfig(STORAGE_KEYS.FINANCE, 'default', financeConfig),
        DataService.saveConfig(STORAGE_KEYS.COMPANY, 'default', companyData)
      ]);
      alert("Parâmetros globais sincronizados com a nuvem Granix!");
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportBackup = async () => {
    setIsLoading(true);
    try {
      const [quotesData, tasksData, clientsData, architectsData, materialsData, itemsData, usersData] = await Promise.all([
        DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
        DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION),
        DataService.getCollection<any>(STORAGE_KEYS.CLIENTS),
        DataService.getCollection<any>(STORAGE_KEYS.ARCHITECTS),
        DataService.getCollection<any>(STORAGE_KEYS.MATERIALS),
        DataService.getCollection<any>(STORAGE_KEYS.ITEMS),
        DataService.getCollection<any>(STORAGE_KEYS.USERS)
      ]);

      const backupData = {
        timestamp: new Date().toISOString(),
        version: "1.1",
        database: "marmorize-161e7",
        collections: {
          quotes: quotesData,
          productionTasks: tasksData,
          clients: clientsData,
          architects: architectsData,
          materials: materialsData,
          items: itemsData,
          users: usersData
        }
      };

      const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateStr = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
      link.href = url;
      link.download = `backup_granix_REAIS_COMPLETO_${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      // Download iniciado com sucesso
    } catch (error) {
      console.error("Erro ao exportar backup:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const parsed = JSON.parse(content);
        
        if (parsed.collections && (parsed.collections.quotes || parsed.collections.productionTasks)) {
          setRestoreData(parsed);
          setShowRestoreConfirm(true);
        } else {
          alert("Arquivo inválido. O backup deve conter as coleções 'quotes' ou 'productionTasks'.");
        }
      } catch (error) {
        console.error("Erro ao ler arquivo:", error);
        alert("Erro ao ler o arquivo de backup. Verifique se é um JSON válido.");
      }
    };
    reader.readAsText(file);
    
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreData) return;
    
    setIsLoading(true);
    setShowRestoreConfirm(false);
    
    try {
      const collectionsToRestore = [
        { key: STORAGE_KEYS.QUOTES, data: restoreData.collections.quotes || [] },
        { key: STORAGE_KEYS.PRODUCTION, data: restoreData.collections.productionTasks || [] },
        { key: STORAGE_KEYS.CLIENTS, data: restoreData.collections.clients || [] },
        { key: STORAGE_KEYS.ARCHITECTS, data: restoreData.collections.architects || [] },
        { key: STORAGE_KEYS.MATERIALS, data: restoreData.collections.materials || [] },
        { key: STORAGE_KEYS.ITEMS, data: restoreData.collections.items || [] },
        { key: STORAGE_KEYS.USERS, data: restoreData.collections.users || [] }
      ];
      
      for (const collection of collectionsToRestore) {
        for (const item of collection.data) {
          await DataService.syncItem(collection.key, item);
        }
      }
      
      setRestoreMessage("Restauração concluída com sucesso! Recarregue a página.");
    } catch (error) {
      console.error("Erro ao restaurar backup:", error);
      alert("Erro ao restaurar os dados. Verifique o console para mais detalhes.");
    } finally {
      setIsLoading(false);
      setRestoreData(null);
    }
  };

  const handleSaveNewSeller = async () => {
    setSaveError(null);

    if (!newSeller.name || !newSeller.email) {
      alert("Preencha nome e e-mail do usuário.");
      return;
    }
    if (!editingSeller && newUserPassword.length < 6) {
      setSaveError("Defina uma senha inicial com pelo menos 6 caracteres.");
      return;
    }

    setIsLoading(true);
    try {
      if (!editingSeller) {
        await createAuthAccount(newSeller.email, newUserPassword);
      }

      const userToSave: User = {
        id: editingSeller ? editingSeller.id : Date.now().toString(),
        name: newSeller.name || '',
        email: newSeller.email || '',
        role: newSeller.role as UserRole || UserRole.SELLER,
        status: newSeller.status as 'active' | 'inactive' || 'active',
        commissionRate: newSeller.commissionRate || 0,
      };

      await DataService.syncItem(STORAGE_KEYS.USERS, userToSave);
      await fetchData();

      setShowNewSellerModal(false);
      setEditingSeller(null);
      setNewUserPassword('');
      setNewSeller({
        name: '',
        email: '',
        commissionRate: 0,
        status: 'active',
        role: UserRole.SELLER
      });
    } catch (error: any) {
      console.error("Erro ao salvar usuário:", error);
      setSaveError(AUTH_ERROR_MESSAGES[error?.code] || "Erro ao salvar usuário.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-12 text-left pb-20">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2 border-l-[12px] border-slate-900 pl-5 text-left">
          <h3 className="text-3xl font-black text-slate-950 tracking-tighter uppercase italic leading-none">Administrativo</h3>
          <p className="text-xs text-slate-400 font-bold uppercase tracking-[0.2em] italic">Configurações Master do Sistema</p>
        </div>
        <div className="flex bg-white p-1 rounded-xl border border-slate-200 shadow-sm overflow-x-auto no-scrollbar">
          <button onClick={() => setActiveTab('equipe')} className={`px-6 py-2.5 rounded-lg text-[10px] font-black uppercase transition-all whitespace-nowrap ${activeTab === 'equipe' ? 'bg-slate-950 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}>Equipe</button>
          <button onClick={() => setActiveTab('config')} className={`px-6 py-2.5 rounded-lg text-[10px] font-black uppercase transition-all whitespace-nowrap ${activeTab === 'config' ? 'bg-slate-950 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}>Parâmetros Globais</button>
        </div>
      </div>

      {activeTab === 'equipe' && (
        <div className="space-y-10 animate-in slide-in-from-right-4 duration-500">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-100 p-6 rounded-2xl border border-slate-200">
            <div>
              <h4 className="text-base font-black text-slate-900 uppercase tracking-tight italic">
                Gestão da Equipe & Permissões
              </h4>
              <p className="text-xs text-slate-500 font-medium">
                Cadastre e gerencie vendedores, administradores e equipe financeira com seus respectivos papéis.
              </p>
            </div>
            <button 
              onClick={() => { setSaveError(null); setNewUserPassword(''); setShowNewSellerModal(true); }}
              className="bg-emerald-600 text-white px-6 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest shadow-md hover:bg-emerald-500 transition-all border-b-2 border-emerald-800 active:scale-95 whitespace-nowrap"
            >
              + Novo Usuário
            </button>
          </div>

          {/* SEÇÃO 1: CONSULTORES COMERCIAIS / VENDEDORES */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm space-y-0">
            <div className="bg-slate-900 px-6 py-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-xl">💼</span>
                <div>
                  <h4 className="text-xs font-black uppercase text-white tracking-wider">
                    Consultores Comerciais (Vendedores)
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    Aparecem no Dashboard Comercial e nas propostas comerciais ({sellers.length} cadastrado(s))
                  </p>
                </div>
              </div>
              <span className="bg-emerald-500/20 text-emerald-300 text-[10px] font-black uppercase px-2.5 py-1 rounded-full border border-emerald-500/30">
                Comercial
              </span>
            </div>

            <table className="w-full text-left">
              <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3">Nome / Usuário</th>
                  <th className="px-6 py-3">E-mail</th>
                  <th className="px-6 py-3">Comissão (%)</th>
                  <th className="px-6 py-3 text-center">Status</th>
                  <th className="px-6 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-bold text-slate-700">
                {sellers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-slate-400 font-medium text-xs">
                      Nenhum consultor comercial cadastrado. Clique em "+ Novo Usuário" para adicionar.
                    </td>
                  </tr>
                ) : (
                  sellers.map(sel => (
                    <tr key={sel.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-3.5 italic uppercase text-slate-950 font-black">
                        <div className="flex items-center gap-2">
                          {sel.name}
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[8px] font-black uppercase">
                            Vendedor
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-600 font-medium">{sel.email || '-'}</td>
                      <td className="px-6 py-3.5 text-emerald-600 font-black">{sel.commissionRate || 0}%</td>
                      <td className="px-6 py-3.5 text-center">
                        <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase ${
                          sel.status === 'inactive' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {sel.status === 'inactive' ? 'Inativo' : 'Ativo'}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button 
                          onClick={() => {
                            setEditingSeller(sel);
                            setSaveError(null);
                            setNewSeller({
                              name: sel.name,
                              email: sel.email,
                              commissionRate: sel.commissionRate,
                              status: sel.status,
                              role: UserRole.SELLER
                            });
                            setShowNewSellerModal(true);
                          }}
                          className="p-2 bg-slate-100 rounded-lg text-slate-600 hover:bg-slate-900 hover:text-white transition-all shadow-sm active:scale-95"
                          title="Editar Usuário"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* SEÇÃO 2: ADMINISTRADORES */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm space-y-0">
            <div className="bg-slate-900 px-6 py-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-xl">👑</span>
                <div>
                  <h4 className="text-xs font-black uppercase text-white tracking-wider">
                    Administradores (Gestão Master)
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    Acesso total aos parâmetros, relatórios e configurações do sistema ({admins.length} cadastrado(s))
                  </p>
                </div>
              </div>
              <span className="bg-amber-500/20 text-amber-300 text-[10px] font-black uppercase px-2.5 py-1 rounded-full border border-amber-500/30">
                Admin
              </span>
            </div>

            <table className="w-full text-left">
              <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3">Nome / Administrador</th>
                  <th className="px-6 py-3">E-mail</th>
                  <th className="px-6 py-3">Permissão</th>
                  <th className="px-6 py-3 text-center">Status</th>
                  <th className="px-6 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-bold text-slate-700">
                {admins.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-slate-400 font-medium text-xs">
                      Nenhum administrador cadastrado.
                    </td>
                  </tr>
                ) : (
                  admins.map(sel => (
                    <tr key={sel.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-3.5 italic uppercase text-slate-950 font-black">
                        <div className="flex items-center gap-2">
                          {sel.name}
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[8px] font-black uppercase">
                            Admin Master
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-600 font-medium">{sel.email || '-'}</td>
                      <td className="px-6 py-3.5 text-slate-500 text-xs font-semibold">Acesso Geral</td>
                      <td className="px-6 py-3.5 text-center">
                        <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase ${
                          sel.status === 'inactive' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {sel.status === 'inactive' ? 'Inativo' : 'Ativo'}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button
                          onClick={() => {
                            setEditingSeller(sel);
                            setSaveError(null);
                            setNewSeller({
                              name: sel.name,
                              email: sel.email,
                              commissionRate: sel.commissionRate,
                              status: sel.status,
                              role: UserRole.ADMIN
                            });
                            setShowNewSellerModal(true);
                          }}
                          className="p-2 bg-slate-100 rounded-lg text-slate-600 hover:bg-slate-900 hover:text-white transition-all shadow-sm active:scale-95"
                          title="Editar Usuário"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* SEÇÃO 3: FINANCEIRO */}
          {financeUsers.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm space-y-0">
              <div className="bg-slate-900 px-6 py-4 flex items-center justify-between border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="text-xl">📊</span>
                  <div>
                    <h4 className="text-xs font-black uppercase text-white tracking-wider">
                      Equipe Financeira
                    </h4>
                    <p className="text-[10px] text-slate-400">
                      Acesso ao módulo financeiro e fluxo de caixa ({financeUsers.length} cadastrado(s))
                    </p>
                  </div>
                </div>
                <span className="bg-purple-500/20 text-purple-300 text-[10px] font-black uppercase px-2.5 py-1 rounded-full border border-purple-500/30">
                  Financeiro
                </span>
              </div>

              <table className="w-full text-left">
                <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3">Nome</th>
                    <th className="px-6 py-3">E-mail</th>
                    <th className="px-6 py-3">Permissão</th>
                    <th className="px-6 py-3 text-center">Status</th>
                    <th className="px-6 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-bold text-slate-700">
                  {financeUsers.map(sel => (
                    <tr key={sel.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-3.5 italic uppercase text-slate-950 font-black">
                        <div className="flex items-center gap-2">
                          {sel.name}
                          <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[8px] font-black uppercase">
                            Financeiro
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-600 font-medium">{sel.email || '-'}</td>
                      <td className="px-6 py-3.5 text-slate-500 text-xs font-semibold">Módulo Financeiro</td>
                      <td className="px-6 py-3.5 text-center">
                        <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase ${
                          sel.status === 'inactive' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {sel.status === 'inactive' ? 'Inativo' : 'Ativo'}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button 
                          onClick={() => {
                            setEditingSeller(sel);
                            setNewSeller({
                              name: sel.name,
                              email: sel.email,
                              commissionRate: sel.commissionRate,
                              status: sel.status,
                              role: UserRole.FINANCE
                            });
                            setShowNewSellerModal(true);
                          }}
                          className="p-2 bg-slate-100 rounded-lg text-slate-600 hover:bg-slate-900 hover:text-white transition-all shadow-sm active:scale-95"
                          title="Editar Usuário"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'config' && (
        <div className="space-y-8 animate-in slide-in-from-bottom-4 duration-500">
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-slate-950 px-8 py-4 border-b-2 border-emerald-600">
               <h4 className="text-[11px] font-black uppercase text-white tracking-[0.3em] italic">01. Parametrização Industrial</h4>
            </div>
            <div className="p-8 grid grid-cols-1 md:grid-cols-3 gap-6">
               <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Alíquota Imposto (%)</label>
                  <input type="number" step="0.1" className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-black text-slate-950 outline-none focus:border-emerald-600 transition-all" 
                    value={financeConfig.taxRate} onChange={e => setFinanceConfig({...financeConfig, taxRate: parseFloat(e.target.value)})} />
               </div>
               <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Custo Fixo Mensal (R$)</label>
                  <input className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-black text-slate-950 outline-none focus:border-emerald-600 transition-all" 
                    value={maskCurrency(financeConfig.fixedMonthlyCost)} onChange={e => setFinanceConfig({...financeConfig, fixedMonthlyCost: parseCurrencyInput(e.target.value)})} />
               </div>
               <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Meta de Vendas (R$)</label>
                  <input className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-black text-slate-950 outline-none focus:border-emerald-600 transition-all" 
                    value={maskCurrency(financeConfig.monthlySalesTarget)} onChange={e => setFinanceConfig({...financeConfig, monthlySalesTarget: parseCurrencyInput(e.target.value)})} />
               </div>
            </div>
          </section>

          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-slate-950 px-8 py-4 border-b-2 border-blue-600">
               <h4 className="text-[11px] font-black uppercase text-white tracking-[0.3em] italic">02. Taxas de Maquininha (%)</h4>
            </div>
            <div className="p-8 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
               <div className="space-y-1.5">
                  <label className="text-[9px] font-black text-slate-400 uppercase italic block text-center">PIX / DINHEIRO</label>
                  <input type="number" step="0.1" className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-black text-center text-xs outline-none focus:border-blue-600 transition-all" 
                    value={financeConfig.cardFees.pix} onChange={e => setFinanceConfig({...financeConfig, cardFees: {...financeConfig.cardFees, pix: parseFloat(e.target.value)}})} />
               </div>
               <div className="space-y-1.5">
                  <label className="text-[9px] font-black text-slate-400 uppercase italic block text-center">DÉBITO</label>
                  <input type="number" step="0.1" className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-black text-center text-xs outline-none focus:border-blue-600 transition-all" 
                    value={financeConfig.cardFees.debito} onChange={e => setFinanceConfig({...financeConfig, cardFees: {...financeConfig.cardFees, debito: parseFloat(e.target.value)}})} />
               </div>
               {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => (
                 <div key={n} className="space-y-1.5">
                    <label className="text-[9px] font-black text-slate-400 uppercase italic block text-center">CRÉDITO {n}x</label>
                    <input type="number" step="0.1" className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-black text-center text-xs outline-none focus:border-blue-600 transition-all" 
                      value={(financeConfig.cardFees as any)[`credit${n}`] || 0} onChange={e => setFinanceConfig({...financeConfig, cardFees: {...financeConfig.cardFees, [`credit${n}`]: parseFloat(e.target.value)}})} />
                 </div>
               ))}
            </div>
          </section>

          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-slate-950 px-8 py-4 border-b-2 border-amber-500">
               <h4 className="text-[11px] font-black uppercase text-white tracking-[0.3em] italic">03. Identidade & Rodapé PDF</h4>
            </div>
            <div className="p-8 space-y-8">
               <div className="flex flex-col lg:flex-row gap-8">
                  <div className="w-full lg:w-1/4 space-y-3">
                     <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Logotipo</label>
                     <div className="aspect-video bg-slate-50 border-2 border-dashed border-slate-200 rounded-xl flex items-center justify-center overflow-hidden relative group cursor-pointer hover:border-emerald-500 transition-all">
                        {companyData.logo ? <img src={companyData.logo} className="w-full h-full object-contain p-4" referrerPolicy="no-referrer" /> : <span className="text-[10px] font-black text-slate-300 uppercase">Upload</span>}
                        <input type="file" accept="image/*" className="absolute inset-0 opacity-0 cursor-pointer" onChange={handleLogoUpload} />
                     </div>
                  </div>
                  <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-6">
                     <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Razão Social</label>
                        <input className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-bold uppercase outline-none focus:border-emerald-600 transition-all" value={companyData.name} onChange={e => setCompanyData({...companyData, name: e.target.value})} />
                     </div>
                     <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">CNPJ</label>
                        <input className={`w-full bg-slate-50 border ${!isValidCNPJ(companyData.cnpj) && companyData.cnpj ? 'border-red-500' : 'border-slate-200'} rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600 transition-all`} 
                          placeholder="00.000.000/0000-00"
                          value={companyData.cnpj} 
                          onChange={e => setCompanyData({...companyData, cnpj: maskCNPJ(e.target.value)})} />
                        {!isValidCNPJ(companyData.cnpj) && companyData.cnpj && (
                          <p className="text-[10px] text-red-500 font-bold ml-1 uppercase italic animate-pulse">CNPJ Inválido</p>
                        )}
                     </div>
                  </div>
               </div>
               <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="space-y-2">
                     <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Cidade (Recibos)</label>
                     <input className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-bold uppercase outline-none focus:border-emerald-600 transition-all" value={companyData.city} onChange={e => setCompanyData({...companyData, city: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                     <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Chave PIX Padrão (Recibos)</label>
                     <input className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600 transition-all" placeholder="Ex: chave Pix: 00000000000, Banco" value={companyData.pixKey} onChange={e => setCompanyData({...companyData, pixKey: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                     <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Assinante Padrão (Recibos)</label>
                     <input className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-bold uppercase outline-none focus:border-emerald-600 transition-all" value={companyData.responsibleName} onChange={e => setCompanyData({...companyData, responsibleName: e.target.value})} />
                  </div>
               </div>
               <div className="space-y-2 text-left">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Política de Entregas (PDF Footer)</label>
                  <textarea rows={4} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-6 py-4 font-medium text-xs text-slate-600 leading-relaxed outline-none focus:border-emerald-600 transition-all" value={companyData.policy} onChange={e => setCompanyData({...companyData, policy: e.target.value})} />
               </div>
            </div>
          </section>

          <div className="flex flex-col items-center gap-6 pt-4">
             <button onClick={handleSaveGlobalConfigs} className="bg-emerald-600 text-white px-12 py-4 rounded-xl font-black text-[12px] uppercase tracking-[0.3em] shadow-lg hover:bg-emerald-500 border-b-4 border-emerald-800 active:scale-95 transition-all w-full md:w-auto">SALVAR ALTERAÇÕES CLOUD</button>
             
             <div className="flex flex-col md:flex-row gap-4 w-full justify-center">
               <button 
                 onClick={handleExportBackup} 
                 className="bg-slate-950 text-emerald-400 px-8 py-4 rounded-xl font-black text-[11px] uppercase tracking-[0.2em] shadow-xl hover:bg-slate-900 border border-emerald-500/30 active:scale-95 transition-all flex items-center justify-center gap-3 w-full md:w-auto"
               >
                 <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                   <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                 </svg>
                 📥 EXPORTAR BACKUP
               </button>

               <input 
                 type="file" 
                 accept=".json" 
                 ref={fileInputRef} 
                 style={{ display: 'none' }} 
                 onChange={handleFileChange} 
               />
               
               <button 
                 onClick={() => fileInputRef.current?.click()} 
                 className="bg-red-950 text-red-400 px-8 py-4 rounded-xl font-black text-[11px] uppercase tracking-[0.2em] shadow-xl hover:bg-red-900 border border-red-500/30 active:scale-95 transition-all flex items-center justify-center gap-3 w-full md:w-auto"
               >
                 <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                   <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                 </svg>
                 📤 RESTAURAR BACKUP
               </button>
             </div>
             
             <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest italic text-center max-w-md">
               Atenção: O backup contém dados sensíveis de clientes e valores. Mantenha o arquivo em local seguro e restrito.
             </p>
          </div>
        </div>
      )}

      {/* Modal Confirmação de Restauração */}
      {showRestoreConfirm && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 border-2 border-red-100">
            <div className="p-8 text-center space-y-6">
              <div className="w-20 h-20 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto">
                <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="text-xl font-black text-slate-900 uppercase italic mb-2">Atenção Crítica</h3>
                <p className="text-sm text-slate-600 font-medium">Isso substituirá os dados atuais pelos dados do backup. Deseja continuar?</p>
              </div>
              <div className="flex gap-3 pt-4">
                <button 
                  onClick={() => { setShowRestoreConfirm(false); setRestoreData(null); }}
                  className="flex-1 bg-slate-100 text-slate-600 px-6 py-3 rounded-xl font-black text-[11px] uppercase tracking-widest hover:bg-slate-200 transition-all"
                >
                  Cancelar
                </button>
                <button 
                  onClick={handleConfirmRestore}
                  className="flex-1 bg-red-600 text-white px-6 py-3 rounded-xl font-black text-[11px] uppercase tracking-widest hover:bg-red-500 shadow-lg shadow-red-600/30 transition-all"
                >
                  Sim, Restaurar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Sucesso Restauração */}
      {restoreMessage && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 border-2 border-emerald-100">
            <div className="p-8 text-center space-y-6">
              <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div>
                <h3 className="text-xl font-black text-slate-900 uppercase italic mb-2">Sucesso</h3>
                <p className="text-sm text-slate-600 font-medium">{restoreMessage}</p>
              </div>
              <div className="pt-4">
                <button 
                  onClick={() => window.location.reload()}
                  className="w-full bg-emerald-600 text-white px-6 py-4 rounded-xl font-black text-[11px] uppercase tracking-widest hover:bg-emerald-500 shadow-lg shadow-emerald-600/30 transition-all"
                >
                  Recarregar Página
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Novo Usuário */}
      {showNewSellerModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="bg-slate-950 px-6 py-4 flex justify-between items-center">
              <h3 className="text-white font-black uppercase tracking-widest text-[10px] italic">{editingSeller ? 'Editar Usuário' : 'Novo Usuário'}</h3>
              <button onClick={() => { setShowNewSellerModal(false); setEditingSeller(null); setNewUserPassword(''); setSaveError(null); }} className="text-slate-400 hover:text-white transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Nome</label>
                <input 
                  type="text" 
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600 transition-all"
                  value={newSeller.name}
                  onChange={e => setNewSeller({...newSeller, name: e.target.value})}
                  placeholder="Nome do vendedor"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">E-mail</label>
                <input 
                  type="email" 
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600 transition-all"
                  value={newSeller.email}
                  onChange={e => setNewSeller({...newSeller, email: e.target.value})}
                  placeholder="email@exemplo.com"
                  disabled={!!editingSeller}
                />
              </div>
              {!editingSeller && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Senha Inicial</label>
                  <input
                    type="password"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600 transition-all"
                    value={newUserPassword}
                    onChange={e => setNewUserPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Cargo / Função</label>
                <select
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600 appearance-none transition-all"
                  value={newSeller.role}
                  onChange={e => setNewSeller({...newSeller, role: e.target.value as UserRole})}
                >
                  <option value={UserRole.SELLER}>Vendedor (Comercial)</option>
                  <option value={UserRole.FINANCE}>Financeiro (Gestão)</option>
                  <option value={UserRole.ADMIN}>Administrador</option>
                </select>
              </div>
              {newSeller.role === UserRole.SELLER && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Comissão (%)</label>
                  <input 
                    type="number" 
                    step="0.1"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600 transition-all"
                    value={newSeller.commissionRate}
                    onChange={e => setNewSeller({...newSeller, commissionRate: parseFloat(e.target.value)})}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Status</label>
                <select 
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 font-bold outline-none focus:border-emerald-600 appearance-none transition-all"
                  value={newSeller.status}
                  onChange={e => setNewSeller({...newSeller, status: e.target.value as 'active' | 'inactive'})}
                >
                  <option value="active">Ativo</option>
                  <option value="inactive">Inativo</option>
                </select>
              </div>
              {saveError && (
                <p className="text-[11px] text-red-600 font-bold text-center">{saveError}</p>
              )}
              <div className="pt-2">
                <button
                  onClick={handleSaveNewSeller}
                  disabled={isLoading}
                  className="w-full bg-emerald-600 text-white px-6 py-3.5 rounded-lg font-black text-[11px] uppercase tracking-widest shadow-md hover:bg-emerald-500 transition-all border-b-2 border-emerald-800 active:scale-95 disabled:opacity-50"
                >
                  {isLoading ? 'Salvando...' : (editingSeller ? 'Salvar Alterações' : 'Salvar Usuário')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminSettings;
