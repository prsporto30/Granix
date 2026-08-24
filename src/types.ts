
export enum UserRole {
  ADMIN = 'ADMIN',
  SELLER = 'SELLER',
  FINANCE = 'FINANCE'
}

export enum QuoteStatus {
  DRAFT = 'Rascunho',
  PENDING = 'Em Aprovação',
  APPROVED = 'Aprovado',
  REJECTED = 'Rejeitado',
  CLOSED = 'Fechado',
  ARCHIVED = 'Arquivado'
}

export enum ProductionStatus {
  CLOSED_SALE = 'Venda Fechada',
  CUTTING = 'Em Corte',
  PRODUCTION = 'Em Produção',
  DELIVERY = 'Entrega',
  PENDING = 'Pendente',
  FINISHED = 'Finalizado',
  DELIVERED = 'Entregue',
  ARCHIVED = 'Arquivado'
}

export interface ProductionTask {
  id: string;
  quoteId: string;
  clientId: string;
  clientName: string;
  totalValue: number;
  status: ProductionStatus;
  updatedAt: string;
  sellerName: string;
  notes: string;
  tasks: { id: string; text: string; completed: boolean }[];
  osCorteEmitidaAt?: string | null;
  osAcabamentoEmitidaAt?: string | null;
  romaneioEmitidoAt?: string | null;
  dataFinalizacao?: string | null;
  deliveryDate?: string;
  dataArquivamento?: string | null;
}

export interface BankAccount {
  id: string;
  name: string;
  bankName: string;
  accountNumber: string;
  initialBalance: number;
  initialBalanceDate: string;
  currentBalance: number;
}

export interface ChartOfAccount {
  id: string;
  type: 'Receita' | 'Despesa';
  group: string;
  category: string;
}

export interface PayableAccount {
  id: string;
  description: string;
  provider: string;
  bankAccountId: string;
  chartOfAccountId: string;
  dueDate: string;
  paymentDate?: string;
  amount: number;
  status: 'Pendente' | 'Pago' | 'Atrasado';
  installments?: {
    current: number;
    total: number;
    groupId: string;
  };
  notes?: string;
  createdAt: string;
}

export interface ReceivableAccount {
  id: string;
  description: string;
  client: string;
  bankAccountId: string;
  chartOfAccountId: string;
  dueDate: string;
  receivedDate?: string;
  amount: number;
  status: 'Pendente' | 'Recebido' | 'Atrasado';
  installments?: {
    current: number;
    total: number;
    groupId: string;
  };
  notes?: string;
  createdAt: string;
}

export interface Material {
  id: string;
  name: string;
  type: 'Granito' | 'Mármore' | 'Quartzito' | 'Quartzo' | 'Ultra Compacto';
  costPerM2: number;
  suggestedPrice?: number;
}

export interface Architect {
  id: string;
  name: string;
  phone: string;
  email: string;
  commissionRate: number;
  addressDetails?: {
    cep?: string;
    street?: string;
    number?: string;
    complement?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
  };
}

export interface ServiceConsumable {
  insumoId: string;
  quantityPerML: number;
  unitCost: number;
}

export interface RegistryItem {
  id: string;
  name: string;
  category: string;
  unit: string;
  cost: number;
  yield?: number;
  consumables?: ServiceConsumable[];
  laborTimeMinutes?: number;
  laborHourlyRate?: number;
  suggestedMargin?: number;
  suggestedPrice?: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  status: 'active' | 'inactive';
  commissionRate?: number;
  username?: string;
  color?: string;
}

export interface Client {
  id: string;
  name: string;
  document: string;
  phone: string;
  email: string;
  address?: string;
  addressDetails?: {
    cep?: string;
    street?: string;
    number?: string;
    complement?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
  };
}

export interface SubPiece {
  id: string;
  length: number;
  width: number;
  area: number;
  compositionItems?: CompositionItem[];
}

export interface CompositionItem {
  id: string;
  description: string;
  length: number;
  width: number;
  quantity: number;
  area: number;
}

export interface TechnicalItem {
  id: string;
  description: string;
  materialId: string;
  materialCost: number;
  area: number;   // Somatório das peças
  pieces: SubPiece[];
  suggestedPrice?: number;
  finalPrice?: number;
  finalUnitPrice?: number;
}

export interface TechnicalFinish {
  id: string;
  registryId?: string;
  description: string;
  linearMeters: number;
  costPerMeter: number;
  unit?: 'ML' | 'UND';
  suggestedPrice?: number;
  finalPrice?: number;
  finalUnitPrice?: number;
}

export interface TechnicalService {
  id: string;
  registryId?: string;
  description: string;
  quantity: number;
  costPerUnit: number;
  suggestedPrice?: number;
  finalPrice?: number;
  finalUnitPrice?: number;
}

export interface Environment {
  id: string;
  name: string;
  items: TechnicalItem[];
  finishes: TechnicalFinish[];
  services: TechnicalService[];
}

export interface CompanyData {
  name: string;
  cnpj: string;
  address: string;
  contact: string;
  policy: string;
  logo?: string;
  city?: string;
  pixKey?: string;
  responsibleName?: string; // nome de quem assina os recibos por padrão
}

export interface Quote {
  id: string;
  clientId: string;
  architectId?: string;
  sellerId: string;
  status: QuoteStatus;
  createdAt: string;
  reactivatedAt?: string; // data em que o orçamento foi reaberto na Recuperação de Vendas (reinicia o prazo de 30 dias sem sobrescrever createdAt)
  environments: Environment[];
  totalValue: number;
  assemblyPrice?: number;
  manualDiscount?: number;
  effectiveProfit?: number;
  pricingDetails?: any;
  observations?: string;
  salesParams: {
    includeTax: boolean;
    payArchitect: boolean;
    paySeller: boolean;
    profitMargin: number;
    entryPercent: number;
    deliveryPercent: number;
    entryCardConfig: any;
    deliveryCardConfig: any;
  };
  deliveryDate?: string;
  isCopy?: boolean; // Indica se o orçamento é uma cópia duplicada
  originalQuoteId?: string; // ID do orçamento original que gerou a cópia
}

export const isCopyQuote = (q?: Partial<Quote> | null): boolean => {
  if (!q) return false;
  if (q.isCopy) return true;
  if (q.id && (q.id.includes('-COP') || q.id.includes(' (Cópia)'))) return true;
  return false;
};
