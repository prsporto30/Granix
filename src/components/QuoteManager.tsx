
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { User, UserRole, QuoteStatus, Client, Quote, Material, Architect, RegistryItem, ProductionStatus, ProductionTask } from '../types';
import { calculateFinalPrice, PricingResult } from '../utils/finance';
import { formatCurrency } from '../utils/currency';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import EnvironmentManager from './EnvironmentManager';
import ProfessionalProposal from './ProfessionalProposal';
import QuotePreview from './QuotePreview';
import { ReceiptModal } from './ReceiptModal';

interface QuoteManagerProps {
  user: User;
  companyData?: any;
  initialEditQuoteId?: string | null;
  onClearEditQuote?: () => void;
}

const QuoteManager: React.FC<QuoteManagerProps> = ({ user, companyData, initialEditQuoteId, onClearEditQuote }) => {
  const [showModal, setShowModal] = useState(false);
  const [showProposal, setShowProposal] = useState(false);
  const [confirmCloseModal, setConfirmCloseModal] = useState<Quote | null>(null);
  const [receiptQuote, setReceiptQuote] = useState<Quote | null>(null);
  const [deliveryDate, setDeliveryDate] = useState<string>('');
  const [selectedQuoteForProposal, setSelectedQuoteForProposal] = useState<any>(null);
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [canDeleteClosed, setCanDeleteClosed] = useState(false);

  const [clients, setClients] = useState<Client[]>([]);
  const [architects, setArchitects] = useState<Architect[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [registryItems, setRegistryItems] = useState<RegistryItem[]>([]);
  const [financeConfig, setFinanceConfig] = useState({
    fixedMonthlyCost: 10000,
    monthlySalesTarget: 100000,
    targetProfitMargin: 20,
    taxRate: 4.5,
    cardFees: { pix: 0, debito: 1.5, credit1: 3, credit10: 12, credit12: 14 }
  });
  const [sellerRegistry, setSellerRegistry] = useState<User[]>([]);

  const [clientSearch, setClientSearch] = useState('');
  const [showClientDropdown, setShowClientDropdown] = useState(false);

  const [isAddingQuickClient, setIsAddingQuickClient] = useState(false);
  const [isAddingQuickArchitect, setIsAddingQuickArchitect] = useState(false);
  const [quickClient, setQuickClient] = useState<Partial<Client>>({ name: '', document: '', phone: '', addressDetails: { cep: '', street: '', number: '', neighborhood: '', city: '', state: '' } });
  const [quickArchitect, setQuickArchitect] = useState<Partial<Architect>>({ name: '', phone: '', email: '', commissionRate: 5, addressDetails: { cep: '', street: '', number: '', neighborhood: '', city: '', state: '' } });

  const quickClientNumberRef = useRef<HTMLInputElement>(null);
  const quickArchitectNumberRef = useRef<HTMLInputElement>(null);

  const handleQuickClientCEPChange = async (cep: string) => {
    const cleanCEP = cep.replace(/\D/g, '').substring(0, 8);
    setQuickClient({
      ...quickClient,
      addressDetails: { ...quickClient.addressDetails, cep: cleanCEP }
    });

    if (cleanCEP.length === 8) {
      try {
        const response = await fetch(`https://viacep.com.br/ws/${cleanCEP}/json/`);
        const data = await response.json();
        if (!data.erro) {
          setQuickClient(prev => ({
            ...prev,
            addressDetails: {
              ...prev.addressDetails,
              street: data.logradouro,
              neighborhood: data.bairro,
              city: data.localidade,
              state: data.uf
            }
          }));
          setTimeout(() => quickClientNumberRef.current?.focus(), 100);
        }
      } catch (error) {
        console.error("Erro ao buscar CEP:", error);
      }
    }
  };

  const handleQuickArchitectCEPChange = async (cep: string) => {
    const cleanCEP = cep.replace(/\D/g, '').substring(0, 8);
    setQuickArchitect({
      ...quickArchitect,
      addressDetails: { ...quickArchitect.addressDetails, cep: cleanCEP }
    });

    if (cleanCEP.length === 8) {
      try {
        const response = await fetch(`https://viacep.com.br/ws/${cleanCEP}/json/`);
        const data = await response.json();
        if (!data.erro) {
          setQuickArchitect(prev => ({
            ...prev,
            addressDetails: {
              ...prev.addressDetails,
              street: data.logradouro,
              neighborhood: data.bairro,
              city: data.localidade,
              state: data.uf
            }
          }));
          setTimeout(() => quickArchitectNumberRef.current?.focus(), 100);
        }
      } catch (error) {
        console.error("Erro ao buscar CEP:", error);
      }
    }
  };

  // Estados de Filtro
  const [filterSellerId, setFilterSellerId] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterQuoteId, setFilterQuoteId] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(false);

  const maskPhone = (value: string) => {
    const numbers = value.replace(/\D/g, '');
    if (numbers.length <= 2) return numbers;
    if (numbers.length <= 7) return `(${numbers.slice(0, 2)}) ${numbers.slice(2)}`;
    return `(${numbers.slice(0, 2)}) ${numbers.slice(2, 7)}-${numbers.slice(7, 11)}`;
  };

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

  useEffect(() => {
    fetchCloud();
  }, []);

  useEffect(() => {
    if (initialEditQuoteId && quotes.length > 0 && clients.length > 0) {
      const quoteToEdit = quotes.find(q => q.id === initialEditQuoteId);
      if (quoteToEdit) {
        setNewQuote(quoteToEdit);
        const client = clients.find(c => c.id === quoteToEdit.clientId);
        setClientSearch(client?.name || '');
        setStep(1);
        setShowModal(true);
        if (onClearEditQuote) onClearEditQuote();
      }
    }
  }, [initialEditQuoteId, quotes, clients]);

  const fetchCloud = async () => {
    setIsLoading(true);
    try {
      const [c, a, q, m, i, u, f] = await Promise.all([
        DataService.getCollection<Client>(STORAGE_KEYS.CLIENTS),
        DataService.getCollection<Architect>(STORAGE_KEYS.ARCHITECTS),
        DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
        DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS),
        DataService.getCollection<RegistryItem>(STORAGE_KEYS.ITEMS),
        DataService.getCollection<User>(STORAGE_KEYS.USERS),
        DataService.getDoc(STORAGE_KEYS.FINANCE, 'default', financeConfig)
      ]);
      setClients(c);
      setArchitects(a);
      setQuotes((q || []).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
      setMaterials(m);
      setRegistryItems(i);
      setSellerRegistry((u || []).filter(user => user.role === UserRole.SELLER));
      setFinanceConfig(f);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveQuickClient = async () => {
    if (!quickClient.name) return alert("Nome é obrigatório");
    if (quickClient.document && !isDocumentValid(quickClient.document)) {
      return;
    }
    try {
      const id = 'CLI-' + Date.now();
      const newCli = { ...quickClient, id } as Client;
      await DataService.syncItem(STORAGE_KEYS.CLIENTS, newCli);
      await fetchCloud();
      setNewQuote({ ...newQuote, clientId: id });
      setClientSearch(newCli.name);
      setIsAddingQuickClient(false);
      setQuickClient({ name: '', document: '', phone: '', addressDetails: { cep: '', street: '', number: '', neighborhood: '', city: '', state: '' } });
    } catch (e) {
      alert("Erro ao cadastrar cliente");
    } finally {
    }
  };

  const handleSaveQuickArchitect = async () => {
    if (!quickArchitect.name) return alert("Nome é obrigatório");
    try {
      const id = 'ARC-' + Date.now();
      const newArc = { ...quickArchitect, id } as Architect;
      await DataService.syncItem(STORAGE_KEYS.ARCHITECTS, newArc);
      await fetchCloud();
      setNewQuote({ ...newQuote, architectId: id });
      setIsAddingQuickArchitect(false);
      setQuickArchitect({ name: '', phone: '', email: '', commissionRate: 5, addressDetails: { cep: '', street: '', number: '', neighborhood: '', city: '', state: '' } });
    } catch (e) {
      alert("Erro ao cadastrar arquiteto");
    } finally {
    }
  };

  const cardFeesTable = useMemo(() => [
    { id: 'pix', label: 'PIX / Dinheiro', fee: (financeConfig.cardFees as any).pix || 0, installments: 1 },
    { id: 'debito', label: 'Débito', fee: (financeConfig.cardFees as any).debito || 1.5, installments: 1 },
    { id: 'credit1', label: 'Crédito 1x', fee: (financeConfig.cardFees as any).credit1 || 3.0, installments: 1 },
    { id: 'credit2', label: 'Crédito 2x', fee: (financeConfig.cardFees as any).credit2 || 4.5, installments: 2 },
    { id: 'credit3', label: 'Crédito 3x', fee: (financeConfig.cardFees as any).credit3 || 5.5, installments: 3 },
    { id: 'credit4', label: 'Crédito 4x', fee: (financeConfig.cardFees as any).credit4 || 6.5, installments: 4 },
    { id: 'credit5', label: 'Crédito 5x', fee: (financeConfig.cardFees as any).credit5 || 7.5, installments: 5 },
    { id: 'credit6', label: 'Crédito 6x', fee: (financeConfig.cardFees as any).credit6 || 8.5, installments: 6 },
    { id: 'credit7', label: 'Crédito 7x', fee: (financeConfig.cardFees as any).credit7 || 9.5, installments: 7 },
    { id: 'credit8', label: 'Crédito 8x', fee: (financeConfig.cardFees as any).credit8 || 10.5, installments: 8 },
    { id: 'credit9', label: 'Crédito 9x', fee: (financeConfig.cardFees as any).credit9 || 11.5, installments: 9 },
    { id: 'credit10', label: 'Crédito 10x', fee: (financeConfig.cardFees as any).credit10 || 12.0, installments: 10 },
  ], [financeConfig]);

  const initialQuote: Quote = {
    id: 'ORC-' + Math.floor(1000 + Math.random() * 9000),
    clientId: '',
    architectId: '',
    sellerId: user.id,
    status: QuoteStatus.DRAFT,
    createdAt: new Date().toISOString(),
    environments: [],
    totalValue: 0,
    assemblyPrice: 0,
    manualDiscount: 0,
    observations: '',
    salesParams: {
      includeTax: true,
      payArchitect: false,
      paySeller: true,
      profitMargin: 30,
      entryPercent: 50,
      deliveryPercent: 50,
      entryCardConfig: cardFeesTable[0],
      deliveryCardConfig: cardFeesTable[0]
    }
  };

  const [newQuote, setNewQuote] = useState<Quote>(initialQuote);

  const pricing: PricingResult = useMemo(() => {
    let matCost = 0, consCost = 0, labCost = 0;
    newQuote.environments.forEach(env => {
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
    
    const sellerData = sellerRegistry.find(u => u.id === newQuote.sellerId) || { ...user, commissionRate: 3 };
    const architectRate = newQuote.salesParams.payArchitect 
      ? (architects.find(a => a.id === newQuote.architectId)?.commissionRate || 5) / 100 
      : 0;
    const sellerRate = newQuote.salesParams.paySeller ? (sellerData.commissionRate || 3) / 100 : 0;
    
    const pricingResult = calculateFinalPrice({
      materialCost: matCost,
      materialLossRate: 0.10, // 10% de perda
      servicesCost: consCost + labCost,
      profitMargin: financeConfig.targetProfitMargin / 100, // Usa o lucro alvo global
      taxRate: newQuote.salesParams.includeTax ? (financeConfig.taxRate / 100) : 0,
      commissionRate: architectRate + sellerRate,
      entryPercent: newQuote.salesParams.entryPercent,
      deliveryPercent: newQuote.salesParams.deliveryPercent,
      entryFee: newQuote.salesParams.entryCardConfig?.fee || 0,
      deliveryFee: newQuote.salesParams.deliveryCardConfig?.fee || 0,
      fixedCostRatio: financeConfig.fixedMonthlyCost / (financeConfig.monthlySalesTarget || 1)
    });

    return pricingResult;
  }, [newQuote.environments, newQuote.salesParams, newQuote.architectId, newQuote.sellerId, architects, financeConfig, sellerRegistry, user.id]);

  const currentRealTotal = useMemo(() => {
    let baseTotal = 0;
    newQuote.environments.forEach(env => {
      env.items.forEach(it => {
        const reg = materials.find(m => m.id === it.materialId);
        const cost = reg ? reg.costPerM2 : it.materialCost;
        const itemDirectCost = cost * 1.1;
        const markedUnit = it.suggestedPrice || (itemDirectCost / pricing.markupDivisor);
        const unit = it.finalUnitPrice !== undefined ? it.finalUnitPrice : markedUnit;
        baseTotal += unit * (it.area || 1);
      });
      env.finishes.forEach(f => {
        const reg = registryItems.find(ri => ri.id === f.registryId || ri.name === f.description);
        const cost = reg ? reg.cost : f.costPerMeter;
        const finishDirectCost = cost;
        const markedUnit = f.suggestedPrice || (finishDirectCost / pricing.markupDivisor);
        const unit = f.finalUnitPrice !== undefined ? f.finalUnitPrice : markedUnit;
        baseTotal += unit * f.linearMeters;
      });
      env.services.forEach(s => {
        const reg = registryItems.find(ri => ri.id === s.registryId || ri.name === s.description);
        const cost = reg ? reg.cost : s.costPerUnit;
        const serviceDirectCost = cost;
        const markedUnit = s.suggestedPrice || (serviceDirectCost / pricing.markupDivisor);
        const unit = s.finalUnitPrice !== undefined ? s.finalUnitPrice : markedUnit;
        baseTotal += unit * s.quantity;
      });
    });
    return baseTotal - (newQuote.manualDiscount || 0);
  }, [newQuote, pricing.markupDivisor]);

  const handleEditQuote = (q: Quote) => {
    setNewQuote(q);
    const client = clients.find(c => c.id === q.clientId);
    setClientSearch(client?.name || '');
    setStep(1);
    setShowModal(true);
  };

  const handleDuplicateQuote = (q: Quote) => {
    const newId = 'ORC-' + Math.floor(1000 + Math.random() * 9000);
    const duplicatedQuote: Quote = {
      ...q,
      id: newId,
      status: QuoteStatus.DRAFT,
      createdAt: new Date().toISOString()
    };
    
    setNewQuote(duplicatedQuote);
    const client = clients.find(c => c.id === q.clientId);
    setClientSearch(client?.name || '');
    setStep(1);
    setShowModal(true);
  };

  const handleDeleteQuote = async (quote: Quote) => {
    if (!canDeleteClosed) {
      alert("BLOQUEIO DE SEGURANÇA: A exclusão de registros está protegida. Para excluir qualquer orçamento, você deve primeiro desativar a 'Segurança de Vendas' no topo da página (ícone de escudo).");
      return;
    }

    const isClosed = quote.status === QuoteStatus.CLOSED;
    const message = isClosed 
      ? `ADVERTÊNCIA CRÍTICA: Você está excluindo uma VENDA FECHADA #${quote.id}.\n\nIsso irá:\n1. Eliminar o orçamento do histórico.\n2. Remover permanentemente o card do Controle de Produção (Kanban).\n\nTem certeza absoluta que deseja prosseguir?` 
      : `Deseja excluir o orçamento #${quote.id}? Esta ação removerá o registro permanentemente do histórico.`;

    if (window.confirm(message)) {
      setIsLoading(true);
      try {
        // Remove o orçamento
        await DataService.deleteItem(STORAGE_KEYS.QUOTES, quote.id);
        
        // Se for venda fechada, remove obrigatoriamente da produção
        if (isClosed) {
          await DataService.deleteItem(STORAGE_KEYS.PRODUCTION, 'TASK-' + quote.id);
        }
        
        await fetchCloud();
        alert("Registro excluído com sucesso.");
      } catch (err) {
        console.error("Erro ao excluir orçamento:", err);
        alert("Erro técnico ao tentar excluir registro no Cloud. Verifique sua conexão.");
      } finally {
        setIsLoading(false);
      }
    }
  };

  const [isQuoteValid, setIsQuoteValid] = useState(true);

  const handleSaveAndSubmit = async () => {
    if (!isQuoteValid) {
      alert("Não é possível salvar: Existem itens com preço abaixo do sugerido pelo markup.");
      return;
    }
    try {
      // Se o orçamento estava fechado e está sendo editado, ele retorna para PENDING
      // e deve ser removido do controle de produção até ser fechado novamente.
      if (newQuote.status === QuoteStatus.CLOSED) {
        await DataService.deleteItem(STORAGE_KEYS.PRODUCTION, 'TASK-' + newQuote.id);
      }

      // Force re-calculation of total value to ensure it matches current state
      const finalTotalValue = currentRealTotal;
      
      const taxRate = newQuote.salesParams.includeTax ? (financeConfig.taxRate / 100) : 0;
      const architectRate = newQuote.salesParams.payArchitect 
        ? (architects.find(a => a.id === newQuote.architectId)?.commissionRate || 5) / 100 
        : 0;
      const sellerData = sellerRegistry.find(u => u.id === newQuote.sellerId) || { ...user, commissionRate: 3 };
      const sellerRate = newQuote.salesParams.paySeller ? (sellerData.commissionRate || 3) / 100 : 0;
      
      const otherRates = taxRate + architectRate + sellerRate + pricing.weightedCardFee;
      const practicedPrice = finalTotalValue + (newQuote.manualDiscount || 0);
      
      // Correct profit formula: PracticedPrice - Costs - (PracticedPrice * Rates) - Discount
      const initialProfit = practicedPrice - (pricing.directCost + pricing.fixedContribution) - (practicedPrice * otherRates);
      const finalEffectiveProfit = initialProfit - (newQuote.manualDiscount || 0);

      const finalized = { 
        ...newQuote, 
        totalValue: finalTotalValue, 
        status: QuoteStatus.PENDING, 
        pricingDetails: pricing,
        effectiveProfit: finalEffectiveProfit
      };
      await DataService.syncItem(STORAGE_KEYS.QUOTES, finalized);
      await fetchCloud();
      setShowModal(false);
    } catch (error) {
      console.error("Erro ao salvar orçamento:", error);
      alert("Erro ao salvar orçamento no Cloud.");
    }
  };

  const handleUpdateStatus = async (quote: Quote, newStatus: QuoteStatus, forcedOldStatus?: QuoteStatus, deliveryDateInput?: string) => {
    setIsLoading(true);
    const currentStatus = forcedOldStatus || quote.status;
    try {
      // 1. Se estava fechado e mudou para outro status, remove do Kanban
      if (currentStatus === QuoteStatus.CLOSED && newStatus !== QuoteStatus.CLOSED) {
        try {
          await DataService.deleteItem(STORAGE_KEYS.PRODUCTION, 'TASK-' + quote.id);
        } catch (e) {
          console.warn("Erro ao remover do Kanban:", e);
        }
      }

      // 2. Atualiza o status do orçamento no Cloud
      const updatedQuote = { 
        ...quote, 
        status: newStatus,
        deliveryDate: deliveryDateInput || quote.deliveryDate
      };
      await DataService.syncItem(STORAGE_KEYS.QUOTES, updatedQuote);
      
      // 3. Se o novo status for FECHADO, gerencia o card de produção
      if (newStatus === QuoteStatus.CLOSED) {
        const client = clients.find(c => c.id === quote.clientId);
        const seller = sellerRegistry.find(s => s.id === quote.sellerId);
        
        // Busca task existente para não perder notas/checklist
        let existingTask: ProductionTask | null = null;
        try {
          existingTask = await DataService.getDoc<ProductionTask | null>(STORAGE_KEYS.PRODUCTION, 'TASK-' + quote.id, null);
        } catch (e) {
          console.warn("Erro ao buscar task existente:", e);
        }

        const task: ProductionTask = {
          id: 'TASK-' + quote.id,
          quoteId: quote.id,
          clientId: quote.clientId,
          clientName: client?.name || 'Cliente Avulso',
          totalValue: updatedQuote.totalValue, // Usa o valor atualizado
          status: existingTask?.status || ProductionStatus.CLOSED_SALE,
          updatedAt: new Date().toISOString(),
          deliveryDate: deliveryDateInput || existingTask?.deliveryDate || '',
          sellerName: seller?.name || user.name || 'Sistema',
          notes: existingTask?.notes || '',
          tasks: existingTask?.tasks || [
            { id: '1', text: 'Conferência de Medidas In Loco', completed: false },
            { id: '2', text: 'Assinatura do Projeto Executivo', completed: false },
            { id: '3', text: 'Separação das Chapas no Pátio', completed: false }
          ]
        };
        
        await DataService.syncItem(STORAGE_KEYS.PRODUCTION, task);
        alert("Venda fechada com sucesso! O card foi enviado para o Controle de Produção.");
        if (window.confirm("Deseja emitir o Recibo de Pagamento para este cliente agora mesmo?")) {
          setReceiptQuote(updatedQuote);
        }
      } else if (newStatus === QuoteStatus.REJECTED) {
        alert("Orçamento rejeitado com sucesso.");
      }
      
      await fetchCloud();
    } catch (err) {
      console.error("Erro crítico ao atualizar status:", err);
      alert("Erro ao atualizar status no Cloud. Verifique sua conexão.");
    } finally {
      setIsLoading(false);
    }
  };

  const filteredClients = useMemo(() => {
    return clients.filter(c => c.name.toLowerCase().includes(clientSearch.toLowerCase()));
  }, [clients, clientSearch]);

  const filteredQuotes = useMemo(() => {
    return quotes.filter(q => {
      // Hide CLOSED, ARCHIVED, and REJECTED from the list view
      if (q.status === QuoteStatus.CLOSED || q.status === QuoteStatus.ARCHIVED || q.status === QuoteStatus.REJECTED) return false;
      
      // Hide quotes older than 30 days (usa a data de reativação, se houver, para não
      // esconder de novo um orçamento reaberto na Recuperação de Vendas)
      const quoteDate = new Date(q.createdAt);
      const now = new Date();
      const ageReferenceDate = new Date(q.reactivatedAt || q.createdAt);
      const diffDays = Math.floor(Math.abs(now.getTime() - ageReferenceDate.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays >= 30) return false;
      
      // Filtro por Nr Código (ID)
      if (filterQuoteId && !q.id.toLowerCase().includes(filterQuoteId.toLowerCase())) return false;
      
      // Filtro por Vendedor
      if (filterSellerId && q.sellerId !== filterSellerId) return false;
      
      // Filtro por Status (Fase)
      if (filterStatus !== 'ALL' && q.status !== filterStatus) return false;
      
      // Filtro por Período
      // quoteDate is already defined above
      
      // Filtro por Mês
      if (filterMonth) {
        const [year, month] = filterMonth.split('-');
        if (quoteDate.getFullYear() !== parseInt(year) || (quoteDate.getMonth() + 1) !== parseInt(month)) return false;
      }
      
      // Filtro por Data Início/Fim
      if (filterStartDate) {
        const start = new Date(filterStartDate);
        start.setHours(0, 0, 0, 0);
        if (quoteDate < start) return false;
      }
      if (filterEndDate) {
        const end = new Date(filterEndDate);
        end.setHours(23, 59, 59, 999);
        if (quoteDate > end) return false;
      }
      
      return true;
    });
  }, [quotes, filterQuoteId, filterSellerId, filterStatus, filterMonth, filterStartDate, filterEndDate]);

  return (
    <div className="relative space-y-10 min-h-[400px] text-left">
      {isLoading && (
        <div className="absolute inset-0 z-[100] bg-slate-50/70 backdrop-blur-md flex flex-col items-center justify-center rounded-xl">
           <div className="w-12 h-12 border-4 border-slate-200 border-t-emerald-600 rounded-full animate-spin mb-4"></div>
           <p className="text-[11px] font-black text-slate-950 uppercase tracking-[0.2em] italic">Sincronizando Banco Granix...</p>
        </div>
      )}

      {showProposal && selectedQuoteForProposal && (
        <ProfessionalProposal 
          quote={selectedQuoteForProposal}
          client={clients.find(c => c.id === selectedQuoteForProposal.clientId)}
          seller={sellerRegistry.find(s => s.id === selectedQuoteForProposal.sellerId)}
          pricing={selectedQuoteForProposal.pricingDetails}
          onClose={() => setShowProposal(false)}
        />
      )}

      {/* LIST VIEW */}
      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div className="flex items-center gap-4">
              {companyData?.logo && (
                <div className="w-14 h-14 rounded-lg overflow-hidden shadow-sm border border-slate-200 shrink-0 bg-white p-1.5">
                  <img src={companyData.logo} alt="Logo" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                </div>
              )}
              <div className="border-l-4 border-slate-900 pl-4">
                <h3 className="text-xl font-bold text-slate-900 uppercase tracking-tight leading-none text-left">
                  {companyData?.name || 'Gestão de Orçamentos'}
                </h3>
                <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mt-2 italic text-left">
                  {companyData?.name ? 'Engenharia Comercial Cloud' : 'Propostas e Histórico de Orçamentos'}
                </p>
              </div>
            </div>
            
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button 
                onClick={() => { setNewQuote(initialQuote); setClientSearch(''); setShowModal(true); setStep(1); }}
                className="bg-slate-800 text-white px-4 py-2 rounded text-xs font-semibold uppercase tracking-wider shadow-sm hover:bg-emerald-600 transition-colors"
              >
                + Novo Orçamento
              </button>
              <label className={`flex items-center gap-2 px-3 py-2 rounded border shadow-sm cursor-pointer transition-colors ${canDeleteClosed ? 'bg-red-50 border-red-200' : 'bg-white border-slate-200 hover:bg-slate-50'}`}>
                <div className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={canDeleteClosed} onChange={e => setCanDeleteClosed(e.target.checked)} />
                  <div className="w-7 h-4 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-red-600"></div>
                </div>
                <span className={`text-[10px] font-semibold uppercase tracking-wider ${canDeleteClosed ? 'text-red-600' : 'text-slate-500'}`}>
                  {canDeleteClosed ? 'Segurança Off' : 'Segurança On'}
                </span>
              </label>
            </div>
          </div>

          {/* BARRA DE FILTROS */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <button 
              onClick={() => setIsFiltersExpanded(!isFiltersExpanded)}
              className="w-full flex items-center justify-between p-4 hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2">
                <svg className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-300 ${isFiltersExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" /></svg>
                <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Filtros Avançados</h4>
              </div>
              {!isFiltersExpanded && (
                <div className="flex gap-2">
                  {filterQuoteId && <span className="bg-slate-100 px-2 py-0.5 rounded text-[10px] font-semibold text-slate-500 uppercase border border-slate-200">ID: {filterQuoteId}</span>}
                  {filterStatus !== 'ALL' && <span className="bg-slate-100 px-2 py-0.5 rounded text-[10px] font-semibold text-slate-500 uppercase border border-slate-200">{filterStatus}</span>}
                  {filterMonth && <span className="bg-slate-100 px-2 py-0.5 rounded text-[10px] font-semibold text-slate-500 uppercase border border-slate-200">{filterMonth}</span>}
                </div>
              )}
            </button>
            
            {isFiltersExpanded && (
              <div className="px-6 pb-6 space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                  {/* Filtro por Código */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Nr Código</label>
                    <input 
                      type="text" 
                      placeholder="Ex: ORC-1234"
                      className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                      value={filterQuoteId}
                      onChange={e => setFilterQuoteId(e.target.value)}
                    />
                  </div>

                  {/* Filtro por Vendedor */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Vendedor</label>
                    <select 
                      className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all appearance-none cursor-pointer"
                      value={filterSellerId}
                      onChange={e => setFilterSellerId(e.target.value)}
                    >
                      <option value="">Todos os Vendedores</option>
                      {sellerRegistry.map(s => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Filtro por Fase */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Fase / Status</label>
                    <select 
                      className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all appearance-none cursor-pointer"
                      value={filterStatus}
                      onChange={e => setFilterStatus(e.target.value)}
                    >
                      <option value="ALL">Todas as Fases</option>
                      {Object.values(QuoteStatus)
                        .filter(status => status !== QuoteStatus.CLOSED && status !== QuoteStatus.ARCHIVED)
                        .map(status => (
                        <option key={status} value={status}>{status}</option>
                      ))}
                    </select>
                  </div>

                  {/* Filtro por Mês */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Filtrar por Mês</label>
                    <input 
                      type="month" 
                      className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                      value={filterMonth}
                      onChange={e => {
                        setFilterMonth(e.target.value);
                        if (e.target.value) {
                          setFilterStartDate('');
                          setFilterEndDate('');
                        }
                      }}
                    />
                  </div>

                  {/* Botão Limpar */}
                  <div className="flex items-end">
                    <button 
                      onClick={() => {
                        setFilterSellerId('');
                        setFilterStatus('ALL');
                        setFilterQuoteId('');
                        setFilterStartDate('');
                        setFilterEndDate('');
                        setFilterMonth('');
                      }}
                      className="w-full bg-slate-100 text-slate-600 py-2 rounded text-[10px] font-semibold uppercase tracking-wider hover:bg-slate-200 transition-all border border-slate-200"
                    >
                      Limpar Filtros
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Período Customizado (Início)</label>
                    <input 
                      type="date" 
                      className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                      value={filterStartDate}
                      onChange={e => {
                        setFilterStartDate(e.target.value);
                        if (e.target.value) setFilterMonth('');
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Período Customizado (Término)</label>
                    <input 
                      type="date" 
                      className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                      value={filterEndDate}
                      onChange={e => {
                        setFilterEndDate(e.target.value);
                        if (e.target.value) setFilterMonth('');
                      }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[1000px]">
                <thead className="bg-slate-50 text-[9px] font-bold uppercase tracking-wider text-slate-500 border-b">
                  <tr>
                    <th className="px-5 py-3">ID / Data</th>
                    <th className="px-5 py-3">Cliente Final</th>
                    <th className="px-5 py-3">Valor Total</th>
                    <th className="px-5 py-3 text-center">Métricas</th>
                    <th className="px-5 py-3 text-center">Fase Comercial</th>
                    <th className="px-5 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredQuotes.map(q => {
                    const now = new Date();
                    const ageReferenceDate = new Date(q.reactivatedAt || q.createdAt);
                    const diffDays = Math.floor(Math.abs(now.getTime() - ageReferenceDate.getTime()) / (1000 * 60 * 60 * 24));
                    const isExpiring = diffDays >= 25 && diffDays <= 30;

                    return (
                    <tr key={q.id} className={`hover:bg-slate-50/80 transition-colors group ${isExpiring ? 'border-l-[4px] border-l-amber-500 bg-amber-50/30' : ''}`}>
                      <td className="px-5 py-3 text-slate-900 font-bold whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          <span>{q.id}</span>
                          <span className="text-[8px] text-slate-400 uppercase font-bold">{new Date(q.createdAt).toLocaleDateString()}</span>
                          {isExpiring && (
                            <span className="px-1.5 py-0.5 bg-amber-100 text-amber-700 text-[8px] font-black uppercase tracking-widest rounded shadow-sm w-fit border border-amber-200">
                              Vencendo em {30 - diffDays} dias
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3 uppercase text-slate-600 truncate max-w-[150px] lg:max-w-none">
                        {clients.find(c => c.id === q.clientId)?.name || 'Cliente Avulso'}
                      </td>
                      <td className="px-5 py-3 font-bold text-slate-900 text-sm tracking-tight whitespace-nowrap">
                        {formatCurrency(q.totalValue)}
                      </td>
                      <td className="px-5 py-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          {(() => {
                            const preDiscount = q.totalValue + (q.manualDiscount || 0);
                            const discPerc = preDiscount > 0 ? ((q.manualDiscount || 0) / preDiscount) * 100 : 0;
                            const profitVal = q.effectiveProfit !== undefined ? q.effectiveProfit : ((q.pricingDetails?.breakdown?.profitValue || 0) - (q.manualDiscount || 0));
                            const profitPerc = q.totalValue > 0 ? (profitVal / q.totalValue) * 100 : 0;
                            
                            return (
                              <>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[7px] font-bold text-slate-400 uppercase">Desc:</span>
                                  <span className="text-[9px] font-bold text-slate-500">
                                    {discPerc.toFixed(1)}%
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[7px] font-bold text-slate-400 uppercase">Lucro:</span>
                                  <span className={`text-[9px] font-bold ${profitPerc > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                    {profitPerc.toFixed(1)}%
                                  </span>
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-center">
                        <div className="flex flex-col lg:flex-row items-center justify-center gap-2">
                          <span className={`px-3 py-1 rounded-md text-[8px] font-bold uppercase tracking-wider transition-all shadow-sm whitespace-nowrap
                            ${q.status === QuoteStatus.PENDING ? 'bg-amber-100 text-amber-700' : 
                              q.status === QuoteStatus.CLOSED ? 'bg-emerald-600 text-white' : 
                              q.status === QuoteStatus.REJECTED ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`}>
                            {q.status}
                          </span>
                          {(q.status === QuoteStatus.PENDING || q.status === QuoteStatus.DRAFT) && (
                            <div className="flex gap-1 transition-all">
                              <button onClick={() => setConfirmCloseModal(q)} className="px-2 py-1 bg-emerald-600 text-white rounded text-[7px] font-bold uppercase shadow-sm hover:bg-emerald-700 transition-all active:scale-95 whitespace-nowrap">Fechar</button>
                              <button onClick={() => handleUpdateStatus(q, QuoteStatus.REJECTED)} className="px-2 py-1 bg-red-600 text-white rounded text-[7px] font-bold uppercase shadow-sm hover:bg-red-700 transition-all active:scale-95 whitespace-nowrap">Rejeitar</button>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button onClick={(e) => { e.stopPropagation(); handleDuplicateQuote(q); }} className="p-1.5 bg-white border border-slate-200 text-slate-500 rounded hover:bg-slate-50 hover:text-emerald-600 transition-colors shadow-sm inline-flex items-center justify-center" title="Duplicar Orçamento">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2" /></svg>
                        </button>
                        <button onClick={(e) => { e.stopPropagation(); handleEditQuote(q); }} className="p-1.5 bg-white border border-slate-200 text-slate-500 rounded hover:bg-slate-50 hover:text-slate-800 transition-colors shadow-sm inline-flex items-center justify-center">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); setReceiptQuote(q); }} 
                          className="p-1.5 bg-sky-55 text-sky-700 rounded border border-sky-200 hover:bg-sky-100 transition-colors shadow-sm inline-flex items-center justify-center font-bold text-xs"
                          title="Emitir Recibo de Pagamento"
                        >
                          📄
                        </button>
                        <button onClick={(e) => { e.stopPropagation(); setSelectedQuoteForProposal(q); setShowProposal(true); }} className="p-1.5 bg-slate-800 text-white rounded hover:bg-slate-700 transition-colors shadow-sm inline-flex items-center justify-center">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 00-2 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); handleDeleteQuote(q); }} 
                          className={`p-1.5 border rounded transition-colors shadow-sm inline-flex items-center justify-center ${!canDeleteClosed ? 'bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed' : 'bg-white border-red-100 text-red-500 hover:bg-red-50 hover:text-red-600'}`}
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

      {confirmCloseModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[300] flex items-center justify-center p-4">
          <div className="bg-white rounded shadow-xl max-w-md w-full p-6 animate-in zoom-in-95 duration-200 border border-slate-200">
            <div className="flex items-center gap-3 mb-4 text-emerald-600">
              <div className="p-2 bg-emerald-50 rounded border border-emerald-100">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              </div>
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-800">Confirmar Fechamento</h3>
                <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">Ação Irreversível</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 mb-4 font-medium">
              Confirmar o fechamento desta venda? O pedido será enviado para a produção e sairá desta lista.
            </p>

            <div className="mb-6 space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Data de Entrega Acordada</label>
              <input 
                type="date" 
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded p-2.5 text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 transition-all"
                required
              />
            </div>

            <div className="flex justify-end gap-2">
              <button 
                onClick={() => {
                  setConfirmCloseModal(null);
                  setDeliveryDate('');
                }}
                className="px-4 py-2 rounded text-xs font-semibold text-slate-600 border border-slate-300 hover:bg-slate-50 uppercase tracking-wider transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={() => {
                  if (!deliveryDate) {
                    alert("Por favor, informe a data de entrega.");
                    return;
                  }
                  handleUpdateStatus(confirmCloseModal, QuoteStatus.CLOSED, undefined, deliveryDate);
                  setConfirmCloseModal(null);
                  setDeliveryDate('');
                }}
                className="px-4 py-2 rounded text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 uppercase tracking-wider transition-colors shadow-sm disabled:opacity-50"
                disabled={!deliveryDate}
              >
                Confirmar Venda
              </button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-6xl h-[90vh] rounded shadow-xl flex flex-col overflow-hidden animate-in zoom-in-95 border border-slate-200">
            <div className="px-6 py-4 border-b flex items-center justify-between bg-slate-50 shrink-0">
              <div className="flex items-center gap-3 text-left">
                <div className="w-1.5 h-6 bg-emerald-600 rounded-sm"></div>
                <div>
                  <h4 className="font-semibold text-slate-800 text-sm uppercase tracking-wider">Engenharia Comercial Cloud</h4>
                  <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mt-0.5 text-left">Etapa {step} de 2</p>
                </div>
              </div>
              <button onClick={() => setShowModal(false)} className="p-2 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 no-scrollbar text-left bg-slate-50/50">
              {step === 1 && (
                <div className="space-y-6 animate-in slide-in-from-right-4 duration-500">
                  {/* Seleção do Cliente no Topo */}
                  <div className="max-w-4xl mx-auto space-y-2 relative bg-white p-4 rounded border border-slate-200 shadow-sm">
                    <div className="flex justify-between items-end mb-1">
                      <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Cliente Final</label>
                      <button type="button" onClick={() => setIsAddingQuickClient(true)} className="text-[10px] font-semibold text-emerald-600 uppercase tracking-wider hover:underline">+ Novo Cliente</button>
                    </div>
                    <input 
                      type="text"
                      placeholder="Pesquise por nome na base..."
                      className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all text-sm shadow-sm"
                      value={clientSearch}
                      onFocus={() => setShowClientDropdown(true)}
                      onChange={(e) => {
                        setClientSearch(e.target.value);
                        setShowClientDropdown(true);
                      }}
                    />
                    {showClientDropdown && filteredClients.length > 0 && (
                      <div className="absolute top-full left-0 right-0 z-[210] mt-1 bg-white border border-slate-200 rounded shadow-lg max-h-48 overflow-y-auto no-scrollbar">
                        {filteredClients.map(c => (
                          <button key={c.id} onClick={() => { setNewQuote({...newQuote, clientId: c.id}); setClientSearch(c.name); setShowClientDropdown(false); }} className="w-full text-left px-4 py-2 hover:bg-slate-50 text-xs font-medium text-slate-700 transition-all flex justify-between items-center border-b border-slate-100 last:border-0">{c.name}<span className="text-[10px] text-slate-400">{c.document}</span></button>
                        ))}
                      </div>
                    )}
                  </div>

                  <EnvironmentManager 
                    environments={newQuote.environments}
                    onChange={envs => setNewQuote({...newQuote, environments: envs})}
                    materialsRegistry={materials}
                    servicesRegistry={registryItems.filter(i => i.category === 'Serviço')}
                    merchandiseRegistry={registryItems.filter(i => i.category === 'Mercadoria')}
                    onRefreshRegistry={fetchCloud}
                  />

                  {/* Campo de Observações */}
                  <div className="max-w-4xl mx-auto mt-8 bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-3">
                    <div className="flex items-center gap-2 border-l-4 border-slate-800 pl-3">
                      <h5 className="text-xs font-black text-slate-900 uppercase tracking-widest">Observações do Orçamento</h5>
                    </div>
                    <textarea 
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-4 text-sm font-medium text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all min-h-[120px] resize-none"
                      placeholder="Digite aqui observações importantes que devem aparecer no PDF (ex: prazos especiais, detalhes de acabamento, condições de entrega...)"
                      value={newQuote.observations || ''}
                      onChange={(e) => setNewQuote({...newQuote, observations: e.target.value})}
                    />
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest italic">Este texto será exibido na seção "Observações Importantes" do PDF profissional.</p>
                  </div>
                </div>
              )}
              {step === 2 && (
                <QuotePreview 
                  quote={newQuote} 
                  onUpdateQuote={setNewQuote}
                  onValidationChange={setIsQuoteValid}
                  onAddQuickArchitect={() => setIsAddingQuickArchitect(true)}
                />
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t flex justify-end items-center shrink-0">
              <div className="flex space-x-2">
                {step > 1 && <button onClick={() => setStep(step - 1)} className="px-4 py-2 rounded font-semibold text-xs uppercase text-slate-600 border border-slate-300 hover:bg-slate-100 transition-all">Voltar</button>}
                {step === 2 && (
                  <button 
                    disabled={!isQuoteValid}
                    onClick={async () => {
                      const oldStatus = newQuote.status;
                      
                      // Force re-calculation of total value to ensure it matches current state
                      const finalTotalValue = currentRealTotal;
                      
                      const taxRate = newQuote.salesParams.includeTax ? (financeConfig.taxRate / 100) : 0;
                      const architectRate = newQuote.salesParams.payArchitect 
                        ? (architects.find(a => a.id === newQuote.architectId)?.commissionRate || 5) / 100 
                        : 0;
                      const sellerData = sellerRegistry.find(u => u.id === newQuote.sellerId) || { ...user, commissionRate: 3 };
                      const sellerRate = newQuote.salesParams.paySeller ? (sellerData.commissionRate || 3) / 100 : 0;
                      
                      const otherRates = taxRate + architectRate + sellerRate + pricing.weightedCardFee;
                      const practicedPrice = finalTotalValue + (newQuote.manualDiscount || 0);
                      
                      // Correct profit formula: PracticedPrice - Costs - (PracticedPrice * Rates) - Discount
                      const initialProfit = practicedPrice - (pricing.directCost + pricing.fixedContribution) - (practicedPrice * otherRates);
                      const finalEffectiveProfit = initialProfit - (newQuote.manualDiscount || 0);

                      const finalized = { 
                        ...newQuote, 
                        totalValue: finalTotalValue, 
                        status: QuoteStatus.PENDING, 
                        pricingDetails: pricing,
                        effectiveProfit: finalEffectiveProfit
                      };
                      await handleUpdateStatus(finalized, QuoteStatus.PENDING, oldStatus);
                      setShowModal(false);
                    }}
                    className={`px-4 py-2 rounded font-semibold text-xs uppercase transition-all shadow-sm ${!isQuoteValid ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed' : 'bg-emerald-600 text-white hover:bg-emerald-700 border border-emerald-700'}`}
                  >
                    Salvar para Aprovação
                  </button>
                )}
                <button 
                  disabled={step === 1 && !newQuote.clientId}
                  onClick={() => step < 2 ? setStep(step + 1) : handleSaveAndSubmit()} 
                  className={`px-4 py-2 rounded font-semibold text-xs uppercase transition-all shadow-sm
                    ${step === 1 && !newQuote.clientId ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed' : 
                      step === 2 ? 'hidden' : 'bg-slate-800 text-white hover:bg-slate-900 border border-slate-900'}`}
                >
                  {step === 1 ? 'Prosseguir' : 'Avançar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isAddingQuickClient && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[300] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded shadow-xl flex flex-col overflow-hidden animate-in zoom-in-95 border border-slate-200 text-left">
            <div className="px-6 py-4 border-b bg-slate-50 flex justify-between items-center">
              <h4 className="font-semibold text-slate-800 text-sm uppercase tracking-wider">Novo Cliente Rápido</h4>
              <button onClick={() => setIsAddingQuickClient(false)} className="text-slate-400 hover:text-red-500 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Nome Completo</label>
                <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" 
                  value={quickClient.name} onChange={e => setQuickClient({...quickClient, name: e.target.value})} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Documento (CPF/CNPJ)</label>
                  <input className={`w-full bg-white border ${!isDocumentValid(quickClient.document || '') && quickClient.document ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : 'border-slate-300 focus:border-emerald-500 focus:ring-emerald-500'} rounded px-3 py-2 font-medium text-sm outline-none focus:ring-1 transition-all`} 
                    placeholder="000.000.000-00"
                    value={quickClient.document} onChange={e => setQuickClient({...quickClient, document: maskDocument(e.target.value)})} />
                  {!isDocumentValid(quickClient.document || '') && quickClient.document && (
                    <p className="text-[10px] text-red-500 font-medium mt-1">Documento Inválido</p>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">WhatsApp</label>
                  <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" 
                    placeholder="(00) 00000-0000"
                    value={quickClient.phone} onChange={e => setQuickClient({...quickClient, phone: maskPhone(e.target.value)})} />
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded border border-slate-200 space-y-4">
                <h5 className="text-xs font-semibold text-slate-700 uppercase tracking-wider border-l-2 border-slate-400 pl-2 text-left">Endereço de Entrega</h5>
                
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">CEP</label>
                    <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickClient.addressDetails?.cep} onChange={e => handleQuickClientCEPChange(e.target.value)} />
                  </div>
                  <div className="md:col-span-2 space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Endereço (Rua/Av)</label>
                    <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickClient.addressDetails?.street} onChange={e => setQuickClient({...quickClient, addressDetails: {...quickClient.addressDetails, street: e.target.value}})} />
                  </div>
                  <div className="space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Número</label>
                    <input ref={quickClientNumberRef} className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickClient.addressDetails?.number} onChange={e => setQuickClient({...quickClient, addressDetails: {...quickClient.addressDetails, number: e.target.value}})} />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Bairro</label>
                    <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickClient.addressDetails?.neighborhood} onChange={e => setQuickClient({...quickClient, addressDetails: {...quickClient.addressDetails, neighborhood: e.target.value}})} />
                  </div>
                  <div className="space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Cidade</label>
                    <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickClient.addressDetails?.city} onChange={e => setQuickClient({...quickClient, addressDetails: {...quickClient.addressDetails, city: e.target.value}})} />
                  </div>
                  <div className="space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Estado (UF)</label>
                    <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickClient.addressDetails?.state} onChange={e => setQuickClient({...quickClient, addressDetails: {...quickClient.addressDetails, state: e.target.value}})} />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button onClick={handleSaveQuickClient} className="bg-slate-800 text-white px-6 py-2 rounded font-semibold text-xs uppercase shadow-sm hover:bg-slate-900 transition-all">Salvar e Selecionar</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isAddingQuickArchitect && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[300] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded shadow-xl flex flex-col overflow-hidden animate-in zoom-in-95 border border-slate-200 text-left">
            <div className="px-6 py-4 border-b bg-slate-50 flex justify-between items-center">
              <h4 className="font-semibold text-slate-800 text-sm uppercase tracking-wider">Novo Arquiteto Rápido</h4>
              <button onClick={() => setIsAddingQuickArchitect(false)} className="text-slate-400 hover:text-red-500 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Nome do Profissional</label>
                <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" 
                  value={quickArchitect.name} onChange={e => setQuickArchitect({...quickArchitect, name: e.target.value})} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">WhatsApp</label>
                  <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" 
                    placeholder="(00) 00000-0000"
                    value={quickArchitect.phone} onChange={e => setQuickArchitect({...quickArchitect, phone: maskPhone(e.target.value)})} />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">RT Padrão (%)</label>
                  <input type="number" className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" 
                    value={quickArchitect.commissionRate} onChange={e => setQuickArchitect({...quickArchitect, commissionRate: parseFloat(e.target.value)})} />
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded border border-slate-200 space-y-4">
                <h5 className="text-xs font-semibold text-slate-700 uppercase tracking-wider border-l-2 border-slate-400 pl-2 text-left">Endereço do Profissional</h5>
                
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">CEP</label>
                    <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickArchitect.addressDetails?.cep} onChange={e => handleQuickArchitectCEPChange(e.target.value)} />
                  </div>
                  <div className="md:col-span-2 space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Endereço (Rua/Av)</label>
                    <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickArchitect.addressDetails?.street} onChange={e => setQuickArchitect({...quickArchitect, addressDetails: {...quickArchitect.addressDetails, street: e.target.value}})} />
                  </div>
                  <div className="space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Número</label>
                    <input ref={quickArchitectNumberRef} className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickArchitect.addressDetails?.number} onChange={e => setQuickArchitect({...quickArchitect, addressDetails: {...quickArchitect.addressDetails, number: e.target.value}})} />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Bairro</label>
                    <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickArchitect.addressDetails?.neighborhood} onChange={e => setQuickArchitect({...quickArchitect, addressDetails: {...quickArchitect.addressDetails, neighborhood: e.target.value}})} />
                  </div>
                  <div className="space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Cidade</label>
                    <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickArchitect.addressDetails?.city} onChange={e => setQuickArchitect({...quickArchitect, addressDetails: {...quickArchitect.addressDetails, city: e.target.value}})} />
                  </div>
                  <div className="space-y-1 text-left">
                    <label className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Estado (UF)</label>
                    <input className="w-full bg-white border border-slate-300 rounded px-3 py-2 font-medium text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all" value={quickArchitect.addressDetails?.state} onChange={e => setQuickArchitect({...quickArchitect, addressDetails: {...quickArchitect.addressDetails, state: e.target.value}})} />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button onClick={handleSaveQuickArchitect} className="bg-slate-800 text-white px-6 py-2 rounded font-semibold text-xs uppercase shadow-sm hover:bg-slate-900 transition-all">Salvar e Selecionar</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE EMISSÃO DE RECIBOS */}
      <ReceiptModal 
        isOpen={receiptQuote !== null}
        onClose={() => setReceiptQuote(null)}
        initialQuote={receiptQuote}
        companyData={companyData}
        clients={clients}
        quotes={quotes}
        onUpdateQuote={(updated) => {
          setQuotes(prev => prev.map(q => q.id === updated.id ? updated : q));
          if (receiptQuote && receiptQuote.id === updated.id) {
            setReceiptQuote(updated);
          }
        }}
      />
    </div>
  );
};

export default QuoteManager;
