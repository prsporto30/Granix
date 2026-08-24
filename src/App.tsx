
import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import QuoteManager from './components/QuoteManager';
import UserManagement from './components/UserManagement';
import DatabaseSchemaDoc from './components/DatabaseSchemaDoc';
import AdminSettings from './components/AdminSettings';
import LogisticaEntregas from './components/LogisticaEntregas';
import Recuperacao from './components/Recuperacao';
import CentroRelatorios from './components/CentroRelatorios';
import AgendaProducao from './components/AgendaProducao';
import GerenciamentoOperacional from './components/GerenciamentoOperacional';
import FinanceiroManager from './components/FinanceiroManager';
import CentroProducao from './components/CentroProducao';
import DREGerencial from './components/DREGerencial';
import DashboardFinanceiro from './components/DashboardFinanceiro';
import DashboardComercial from './components/DashboardComercial';
import DashboardProducao from './components/DashboardProducao';
import Login from './components/Login';
import { DataService, STORAGE_KEYS, auth } from './services/dataService';
import { User, UserRole, PayableAccount, ReceivableAccount, ChartOfAccount, BankAccount } from './types';

const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'Administrador',
  [UserRole.SELLER]: 'Vendedor',
  [UserRole.FINANCE]: 'Financeiro',
};

// Views sem entrada aqui ficam liberadas para qualquer papel autenticado.
const VIEW_ACCESS: Partial<Record<string, UserRole[]>> = {
  finance: [UserRole.ADMIN, UserRole.FINANCE],
  finance_config: [UserRole.ADMIN, UserRole.FINANCE],
  admin: [UserRole.ADMIN],
  dashboard_comercial: [UserRole.ADMIN],
  dashboard_producao: [UserRole.ADMIN],
  dashboard_financeiro: [UserRole.ADMIN],
  dre: [UserRole.ADMIN],
  reports_center: [UserRole.ADMIN],
};

const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<'quotes' | 'vendas' | 'producao' | 'gestao_operacional' | 'logistica' | 'agenda' | 'entities' | 'technical' | 'admin' | 'dashboard_comercial' | 'dashboard_producao' | 'dashboard_financeiro' | 'dre' | 'reports_center' | 'finance' | 'finance_config'>('quotes');
  const [quoteToEdit, setQuoteToEdit] = useState<string | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [companyData, setCompanyData] = useState<any>(null);

  const [dreDataLoaded, setDreDataLoaded] = useState(false);
  const [payables, setPayables] = useState<PayableAccount[]>([]);
  const [receivables, setReceivables] = useState<ReceivableAccount[]>([]);
  const [chartOfAccounts, setChartOfAccounts] = useState<ChartOfAccount[]>([]);

  const [dashFinData, setDashFinData] = useState<{
    payables: PayableAccount[];
    receivables: ReceivableAccount[];
    bankAccounts: BankAccount[];
    chartOfAccounts: ChartOfAccount[];
  } | null>(null);
  const [dashFinLoaded, setDashFinLoaded] = useState(false);

  const [authChecked, setAuthChecked] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Autenticação: escuta o estado de login do Firebase
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthChecked(true);
    });
    return unsubscribe;
  }, []);

  // Depois de autenticado no Firebase, busca o perfil correspondente na coleção "users"
  useEffect(() => {
    if (!firebaseUser) {
      setCurrentUser(null);
      return;
    }
    let cancelled = false;
    setProfileError(null);
    const loadProfile = async () => {
      let users = await DataService.getCollection<User>(STORAGE_KEYS.USERS);
      let profile = users.find(u => u.email?.trim().toLowerCase() === firebaseUser.email?.trim().toLowerCase());

      if (!profile && firebaseUser.email) {
        // Se a base de usuários estiver vazia ou o usuário for o proprietário/primeiro usuário, cadastra como ADMIN
        if (users.length === 0 || firebaseUser.email.trim().toLowerCase() === 'prsporto30@gmail.com') {
          const autoAdmin: User = {
            id: firebaseUser.uid || `user_${Date.now()}`,
            name: firebaseUser.displayName || firebaseUser.email.split('@')[0].toUpperCase(),
            email: firebaseUser.email,
            role: UserRole.ADMIN,
            commissionRate: 0,
            status: 'active'
          };
          try {
            await DataService.syncItem(STORAGE_KEYS.USERS, autoAdmin);
            profile = autoAdmin;
          } catch (e) {
            console.error("Erro ao auto-cadastrar usuário administrador:", e);
          }
        }
      }

      if (cancelled) return;
      if (!profile) {
        setProfileError(`Login realizado, mas não há cadastro de usuário para ${firebaseUser.email}. Peça a um administrador para cadastrá-lo em Parâmetros Globais.`);
        setCurrentUser(null);
        return;
      }
      if (profile.status !== 'active') {
        setProfileError(`O usuário ${firebaseUser.email} está inativo. Contate um administrador.`);
        setCurrentUser(null);
        return;
      }
      setCurrentUser(profile);
    };
    loadProfile();
    return () => { cancelled = true; };
  }, [firebaseUser]);

  const handleLogout = async () => {
    await signOut(auth);
  };

  const canAccessView = (viewId: string) => {
    const allowedRoles = VIEW_ACCESS[viewId];
    return !allowedRoles || (!!currentUser && allowedRoles.includes(currentUser.role));
  };

  // Se o papel do usuário não permitir o acesso à view atual, redireciona para a tela inicial
  useEffect(() => {
    if (currentUser && !canAccessView(currentView)) {
      setCurrentView('quotes');
    }
  }, [currentUser, currentView]);

  // Efeito para atualizar o ícone do sistema e dados da empresa dinamicamente.
  // Só busca depois de autenticado (mesmo padrão do efeito de perfil acima) — antes
  // disso firestore.rules bloqueia a leitura (request.auth != null) e a tela de
  // login não usa companyData em nada.
  useEffect(() => {
    if (!firebaseUser) return;
    const initializeApp = async () => {
      try {
        const data = await DataService.getDoc<any>(STORAGE_KEYS.COMPANY, 'default', null);
        if (data) {
          setCompanyData(data);

          if (data.logo) {
            const favIcon = document.getElementById('dynamic-favicon') as HTMLLinkElement;
            const appleIcon = document.getElementById('dynamic-apple-icon') as HTMLLinkElement;

            if (favIcon) favIcon.href = data.logo;
            if (appleIcon) appleIcon.href = data.logo;
          }

          console.log("Dados da empresa Granix atualizados via Cloud.");
        }
      } catch (err) {
        console.error("Erro ao sincronizar dados da empresa:", err);
      }
    };
    initializeApp();
  }, [firebaseUser]);

  useEffect(() => {
    if (currentView === 'dre' && !dreDataLoaded) {
      const loadDreData = async () => {
        try {
          const [p, r, c] = await Promise.all([
            DataService.getCollection<PayableAccount>(STORAGE_KEYS.PAYABLES),
            DataService.getCollection<ReceivableAccount>(STORAGE_KEYS.RECEIVABLES),
            DataService.getCollection<ChartOfAccount>(STORAGE_KEYS.CHART_OF_ACCOUNTS)
          ]);
          setPayables(p);
          setReceivables(r);
          setChartOfAccounts(c);
          setDreDataLoaded(true);
        } catch (error) {
          console.error('Erro ao carregar DRE:', error);
        }
      };
      loadDreData();
    }
  }, [currentView, dreDataLoaded]);

  useEffect(() => {
    if (currentView === 'dashboard_financeiro' && !dashFinLoaded) {
      const load = async () => {
        try {
          const [p, r, b, c] = await Promise.all([
            DataService.getCollection<PayableAccount>(STORAGE_KEYS.PAYABLES),
            DataService.getCollection<ReceivableAccount>(STORAGE_KEYS.RECEIVABLES),
            DataService.getCollection<BankAccount>(STORAGE_KEYS.BANK_ACCOUNTS),
            DataService.getCollection<ChartOfAccount>(STORAGE_KEYS.CHART_OF_ACCOUNTS)
          ]);
          setDashFinData({
            payables: p,
            receivables: r,
            bankAccounts: b,
            chartOfAccounts: c
          });
          setDashFinLoaded(true);
        } catch (err) {
          console.error('Erro ao carregar dashboard:', err);
        }
      };
      load();
    }
  }, [currentView, dashFinLoaded]);

  useEffect(() => {
    const handler = (e: Event) => {
      const view = (e as CustomEvent).detail;
      setCurrentView(view);
    };
    window.addEventListener('navigate', handler);
    return () => window.removeEventListener('navigate', handler);
  }, []);

  const navItems = [
    // COMERCIAL
    { id: 'quotes', label: 'Orçamentos', group: 'COMERCIAL', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
    { id: 'vendas', label: 'Recuperação', group: 'COMERCIAL', icon: 'M16 8v8m-4-5v5m-4-2v2M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z' },

    // OPERACIONAL
    {
      id: 'producao',
      label: 'Centro de Produção',
      group: 'OPERACIONAL',
      icon: 'M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2'
    },
    { id: 'gestao_operacional', label: 'Gestão Operacional', group: 'OPERACIONAL', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
    { id: 'agenda', label: 'Agenda de Produção', group: 'OPERACIONAL', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 00-2 2z' },
    { id: 'logistica', label: 'Romaneios e Entregas', group: 'OPERACIONAL', icon: 'M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0zM13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0' },

    // Módulo Financeiro ocultado conforme solicitado (preservado no código)

    // CADASTROS TÉCNICOS
    { id: 'entities', label: 'Clientes e Vendedores', group: 'CADASTROS TÉCNICOS', icon: 'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z' },
    { id: 'technical', label: 'Materiais e Preços', group: 'CADASTROS TÉCNICOS', icon: 'M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4' },

    // GESTÃO (RESTRITO)
    { id: 'admin', label: 'Parâmetros Globais', group: 'GESTÃO (RESTRITO)', icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' },
    {
      id: 'dashboard_comercial',
      label: 'Dashboard Comercial',
      group: 'GESTÃO (RESTRITO)',
      icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z'
    },
    {
      id: 'dashboard_producao',
      label: 'Dashboard de Produção',
      group: 'GESTÃO (RESTRITO)',
      icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10'
    },
    { id: 'reports_center', label: 'Centro de Relatórios', group: 'GESTÃO (RESTRITO)', icon: 'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' }
  ];

  if (!authChecked) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950">
        <div className="text-slate-500 text-xs font-bold uppercase tracking-widest animate-pulse">Carregando...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Login />;
  }

  if (!currentUser) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 px-4">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-8 text-center space-y-6">
          <h3 className="text-lg font-black text-slate-900 uppercase">Acesso Pendente</h3>
          <p className="text-sm text-slate-500 font-medium">
            {profileError || 'Verificando permissões...'}
          </p>
          <button
            onClick={handleLogout}
            className="w-full bg-slate-900 text-white px-6 py-3.5 rounded-xl font-black text-[11px] uppercase tracking-widest shadow-lg hover:bg-slate-800 transition-all active:scale-95"
          >
            Sair
          </button>
        </div>
      </div>
    );
  }

  const isExpanded = !isSidebarCollapsed || isMobileMenuOpen;

  return (
    <div className="flex h-screen bg-slate-50 font-sans text-slate-900 overflow-hidden">
      {/* HEADER SUPERIOR RESPONSIVO (MOBILE E TABLET) */}
      <header className="lg:hidden fixed top-0 left-0 right-0 z-[70] bg-slate-950 text-white border-b border-slate-800 px-4 py-3 flex items-center justify-between shadow-lg">
        <div className="flex items-center space-x-3">
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="flex items-center space-x-2 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white px-3.5 py-2 rounded-xl font-bold shadow-md transition-all border border-emerald-500/30"
            title="Abrir/Fechar Menu"
          >
            <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d={isMobileMenuOpen ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"} />
            </svg>
            <span className="text-xs uppercase tracking-wider font-extrabold">
              {isMobileMenuOpen ? 'Fechar' : 'Menu'}
            </span>
          </button>

          <div className="flex items-center space-x-2">
            <div className="w-7 h-7 bg-emerald-600 rounded-lg flex items-center justify-center shadow">
              <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" /></svg>
            </div>
            <span className="text-sm font-black tracking-tight uppercase">GRA<span className="text-emerald-500">NIX</span></span>
          </div>
        </div>

        <div className="text-right truncate max-w-[150px] sm:max-w-xs">
          <span className="text-xs font-black text-slate-200 uppercase tracking-tight block truncate">
            {navItems.find(i => i.id === currentView)?.label}
          </span>
        </div>
      </header>

      {/* BOTAO FLUTUANTE RESPONSIVO NO RODAPE (MOBILE/TABLET) */}
      <button
        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        className="lg:hidden fixed bottom-6 right-6 z-[100] bg-emerald-600 hover:bg-emerald-500 text-white p-4 rounded-full shadow-[0_10px_25px_rgba(16,185,129,0.4)] border border-emerald-400/30 active:scale-95 transition-all"
        title="Alternar Menu"
      >
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d={isMobileMenuOpen ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"} />
        </svg>
      </button>

      {/* SIDEBAR */}
      <aside
        onMouseEnter={() => setIsSidebarCollapsed(false)}
        onMouseLeave={() => setIsSidebarCollapsed(true)}
        className={`
        fixed inset-y-0 left-0 z-[90] bg-slate-950 flex flex-col border-r border-slate-800 transition-all duration-300 ease-in-out lg:translate-x-0
        ${isMobileMenuOpen ? 'translate-x-0 w-72 sm:w-80' : '-translate-x-full w-72'}
        ${isSidebarCollapsed ? 'lg:w-20' : 'lg:w-64 lg:shadow-2xl'}
      `}>
        <div className={`transition-all duration-300 ${isExpanded ? 'p-5' : 'p-4'} border-b border-slate-800 flex items-center justify-between`}>
          <div className="flex items-center space-x-3 overflow-hidden">
            <div className="w-8 h-8 bg-emerald-600 rounded-lg flex items-center justify-center shadow-lg shrink-0">
              <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" /></svg>
            </div>
            {isExpanded && (
              <div className="animate-in fade-in duration-300">
                <h1 className="text-white text-lg font-bold tracking-tight uppercase leading-none">
                  GRA<span className="text-emerald-500">NIX</span>
                </h1>
              </div>
            )}
          </div>
          {isMobileMenuOpen && (
            <button
              onClick={() => setIsMobileMenuOpen(false)}
              className="lg:hidden p-1.5 rounded-lg bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800 transition-all border border-slate-800"
              title="Fechar menu"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        <nav className={`flex-1 ${isExpanded ? 'p-3' : 'p-2'} space-y-1 overflow-y-auto no-scrollbar`}>
          {['COMERCIAL', 'OPERACIONAL', 'FINANCEIRO', 'CADASTROS TÉCNICOS', 'GESTÃO (RESTRITO)'].map((groupName) => {
            const itemsInGroup = navItems.filter(item => item.group === groupName && canAccessView(item.id));
            if (itemsInGroup.length === 0) return null;

            return (
              <div key={groupName} className="mb-4 last:mb-0">
                {isExpanded ? (
                  <p className="text-[10px] text-slate-500 font-bold mb-2 mt-4 px-4 uppercase tracking-widest">
                    {groupName}
                  </p>
                ) : (
                  <div className="h-px bg-slate-800 my-4 mx-2 opacity-50" />
                )}
                <div className="space-y-1">
                  {itemsInGroup.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        setCurrentView(item.id as any);
                        setIsMobileMenuOpen(false);
                      }}
                      title={!isExpanded ? item.label : ''}
                      className={`
                        w-full text-left flex items-center group relative transition-all duration-200
                        ${!isExpanded ? 'justify-center py-2.5 rounded-lg' : 'px-3 py-2.5 rounded-lg'}
                        ${currentView === item.id
                          ? 'bg-emerald-600/10 text-emerald-400 border border-emerald-600/20'
                          : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'}
                      `}
                    >
                      <svg className={`w-5 h-5 transition-transform group-hover:scale-105 shrink-0 ${!isExpanded ? '' : 'mr-3'} ${currentView === item.id ? 'text-emerald-500' : 'text-slate-500'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={item.icon} />
                      </svg>
                      {isExpanded && (
                        <span className="font-semibold text-[11px] uppercase tracking-wider">{item.label}</span>
                      )}
                      {currentView === item.id && (
                        <div className={`absolute left-0 bg-emerald-500 rounded-r-full ${!isExpanded ? 'w-1 h-6' : 'w-1 h-5'}`}></div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        <div className={`${isExpanded ? 'p-3' : 'p-2'} border-t border-slate-800 bg-slate-950/40`}>
          <div className={`flex items-center bg-slate-900 rounded-lg border border-slate-800 ${!isExpanded ? 'p-1.5 justify-center' : 'p-2.5 space-x-3'}`}>
            <div className="w-8 h-8 bg-slate-800 rounded flex items-center justify-center font-bold text-xs text-emerald-400 border border-slate-700 shrink-0">
              {currentUser.name.slice(0, 2).toUpperCase()}
            </div>
            {isExpanded && (
              <div className="overflow-hidden animate-in fade-in duration-300 flex-1 min-w-0">
                <p className="text-[11px] font-bold text-white uppercase tracking-tight truncate">{currentUser.name}</p>
                <p className="text-[9px] font-medium text-slate-500 uppercase tracking-wider">
                  {ROLE_LABELS[currentUser.role] || currentUser.role}
                </p>
              </div>
            )}
            <button
              onClick={handleLogout}
              title="Sair"
              className="shrink-0 p-1.5 rounded-md text-slate-500 hover:text-red-400 hover:bg-slate-800 transition-all"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
            </button>
          </div>
        </div>
      </aside>

      {/* OVERLAY FOR MOBILE */}
      {isMobileMenuOpen && (
        <div
          onClick={() => setIsMobileMenuOpen(false)}
          className="lg:hidden fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[80] animate-in fade-in duration-300"
        ></div>
      )}

      {/* MAIN CONTENT */}
      <main className="flex-1 overflow-y-auto bg-slate-50 pt-20 lg:pt-8 p-4 lg:p-8 lg:ml-20">
        <div className="max-w-full mx-auto">
          <div className="mb-8 flex justify-between items-center">
             <div className="hidden lg:block text-left">
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                  {navItems.find(i => i.id === currentView)?.label}
                </h2>
                <p className="text-xs text-slate-500 mt-1 uppercase tracking-widest font-medium">Sistema ERP Profissional</p>
             </div>
             <div className="bg-white px-5 py-2.5 rounded-lg shadow-sm border border-slate-200 flex items-center space-x-3">
                <div className="flex flex-col text-right">
                  <span className="text-[10px] font-bold text-slate-900 uppercase tracking-wider leading-none">Cloud Status</span>
                  <span className="text-[9px] font-semibold text-emerald-600 uppercase tracking-widest mt-1">Conectado</span>
                </div>
                <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full shadow-[0_0_8px_rgba(16,185,129,0.4)]"></div>
             </div>
          </div>

          <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
            {!canAccessView(currentView) ? (
              <div className="p-12 text-center text-slate-400">
                <div className="text-5xl mb-4">🔒</div>
                <h3 className="font-bold text-xl">Acesso Restrito</h3>
                <p className="text-sm mt-2">Seu papel ({ROLE_LABELS[currentUser.role]}) não tem permissão para esta área.</p>
              </div>
            ) : (
              <>
            {currentView === 'quotes' && <QuoteManager user={currentUser} companyData={companyData} initialEditQuoteId={quoteToEdit} onClearEditQuote={() => setQuoteToEdit(null)} />}
            {currentView === 'vendas' && <Recuperacao user={currentUser} onNavigateToQuotes={(quoteId) => { if (quoteId) setQuoteToEdit(quoteId); setCurrentView('quotes'); }} />}
            {currentView === 'producao' && <CentroProducao user={currentUser} companyData={companyData} />}
            {currentView === 'gestao_operacional' && <GerenciamentoOperacional />}
            {currentView === 'agenda' && <AgendaProducao />}
            {currentView === 'logistica' && <LogisticaEntregas />}
            {currentView === 'entities' && <UserManagement user={currentUser} />}
            {currentView === 'technical' && <DatabaseSchemaDoc />}
            {currentView === 'admin' && <AdminSettings user={currentUser} />}
            {currentView === 'dashboard_comercial' && <DashboardComercial />}

            {currentView === 'dashboard_producao' && <DashboardProducao />}

            {currentView === 'dashboard_financeiro' && (
              <div className="p-6">
                {!dashFinLoaded || !dashFinData ? (
                  <div className="flex items-center justify-center py-20">
                    <div className="text-slate-400 text-sm animate-pulse">
                      Carregando dashboard...
                    </div>
                  </div>
                ) : (
                  <DashboardFinanceiro
                    payables={dashFinData.payables}
                    receivables={dashFinData.receivables}
                    bankAccounts={dashFinData.bankAccounts}
                    chartOfAccounts={dashFinData.chartOfAccounts}
                  />
                )}
              </div>
            )}

            {currentView === 'dre' && (
              <div className="p-6">
                {!dreDataLoaded ? (
                  <div className="flex items-center justify-center py-20">
                    <div className="text-slate-400 text-sm animate-pulse">
                      Carregando DRE...
                    </div>
                  </div>
                ) : (
                  <DREGerencial
                    payables={payables}
                    receivables={receivables}
                    chartOfAccounts={chartOfAccounts}
                  />
                )}
              </div>
            )}
            {currentView === 'reports_center' && <CentroRelatorios />}
            {currentView === 'finance' && <FinanceiroManager user={currentUser} initialTab="payable" />}
            {currentView === 'finance_config' && <FinanceiroManager user={currentUser} initialTab="config" />}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;
