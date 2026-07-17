import React, { useState } from 'react';
import { ProductionStatus, ProductionTask } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';

interface TrelloCard {
  id: string;
  name: string;
  desc: string;
  due: string | null;
  closed: boolean;
  idList: string;
  labels: { id: string; name: string; color: string }[];
  dateLastActivity: string;
}

interface TrelloList {
  id: string;
  name: string;
  closed: boolean;
}

interface TrelloBoard {
  name: string;
  lists: TrelloList[];
  cards: TrelloCard[];
}

interface ImportPreviewItem {
  trelloId: string;
  clientName: string;
  sellerName: string;
  status: ProductionStatus;
  deliveryDate: string;
  notes: string;
  originalColumn: string;
  warnings: string[];
  _dateLastActivity?: string;
}

const parseTrelloJSON = (
  jsonContent: string
): { items: ImportPreviewItem[]; errors: string[] } => {
  try {
    const data = JSON.parse(jsonContent) as TrelloBoard;

    if (!data.lists || !data.cards) {
      return { items: [], errors: ['Arquivo JSON inválido. As propriedades "lists" e "cards" são obrigatórias.'] };
    }

    const listMap = new Map<string, string>();
    data.lists.forEach(l => {
      if (!l.closed) {
        listMap.set(l.id, l.name.trim());
      }
    });

    const items: ImportPreviewItem[] = [];
    const ignoredColumns = ['STATUS', 'PROJETOS EM FASE DE ORÇAMENTO', 'FINALIZADO MÊS ANTERIOR'];
    const ignoredCards = [
      'TOTAL DE COMPROMISSOS',
      'NÃO INICIADO',
      'PENDÊNCIA POR IMPEDIMENTO DO CLIENTE',
      'COM PENDÊNCIA DA EMPRESA',
      'ATRASADO'
    ];

    data.cards.forEach(card => {
      if (card.closed) return;

      const listNameOrig = listMap.get(card.idList);
      if (!listNameOrig) return;

      const listNameUpper = listNameOrig.toUpperCase();
      if (ignoredColumns.includes(listNameUpper)) return;

      const cardNameTrim = card.name.trim();
      const cardNameUpper = cardNameTrim.toUpperCase();
      if (ignoredCards.includes(cardNameUpper)) return;

      let status = ProductionStatus.CLOSED_SALE;
      let warnings: string[] = [];

      switch (listNameUpper) {
        case '1-PEDIDO': status = ProductionStatus.CLOSED_SALE; break;
        case '2-CORTE': status = ProductionStatus.CUTTING; break;
        case '3-CONFECÇÃO': status = ProductionStatus.PRODUCTION; break;
        case '4-ENTREGA/INSTALAÇÃO': status = ProductionStatus.FINISHED; break;
        case 'FINALIZADO NO MÊS - MEDIDAS ADMINISTRATIVAS': status = ProductionStatus.DELIVERED; break;
        case 'IMPEDIMENTO DO CLIENTE': status = ProductionStatus.PENDING; break;
        case 'PENDÊNCIAS DE INSTALAÇÃO': status = ProductionStatus.PENDING; break;
        case 'PENDÊNCIAS DE PAGAMENTO': status = ProductionStatus.PENDING; break;
        default:
          status = ProductionStatus.CLOSED_SALE;
          warnings.push(`Coluna não reconhecida: ${listNameOrig}`);
          break;
      }

      let sellerName = 'Tharley';
      let emissaoNf = false;

      if (card.labels) {
        card.labels.forEach(label => {
          const lbl = (label.name || '').trim().toLowerCase();
          if (lbl.includes('tharley')) sellerName = 'Tharley';
          else if (lbl.includes('felipe')) sellerName = 'Felipe';
          else if (lbl === 'emissão de nf' || lbl === 'emissao de nf') emissaoNf = true;
        });
      }

      const observations: any[] = [];
      const addObs = (text: string) => {
        observations.push({
          id: Math.random().toString(36).substring(2),
          text,
          author: 'Importado do Trello',
          createdAt: new Date().toISOString()
        });
      };

      if (card.desc && card.desc.trim()) {
        addObs(card.desc.trim());
      }

      if (listNameUpper === 'IMPEDIMENTO DO CLIENTE') addObs('⚠️ Pendência do cliente');
      if (listNameUpper === 'PENDÊNCIAS DE INSTALAÇÃO') addObs('⚠️ Pendência da empresa — instalação');
      if (listNameUpper === 'PENDÊNCIAS DE PAGAMENTO') addObs('⚠️ Pendência de pagamento');
      if (emissaoNf) addObs('🧾 Emissão de NF pendente');

      if (!card.due) {
        warnings.push('Sem data de entrega');
      }

      items.push({
        trelloId: card.id,
        clientName: cardNameTrim,
        sellerName,
        status,
        deliveryDate: card.due ? card.due.substring(0, 10) : '',
        notes: JSON.stringify(observations),
        originalColumn: listNameOrig,
        warnings,
        _dateLastActivity: card.dateLastActivity
      });
    });

    const nameGroups = new Map<string, ImportPreviewItem[]>();
    items.forEach(item => {
      const key = item.clientName.toLowerCase();
      if (!nameGroups.has(key)) nameGroups.set(key, []);
      nameGroups.get(key)!.push(item);
    });

    nameGroups.forEach(group => {
      if (group.length > 1) {
        group.sort((a, b) => {
          const dateA = a._dateLastActivity ? new Date(a._dateLastActivity).getTime() : 0;
          const dateB = b._dateLastActivity ? new Date(b._dateLastActivity).getTime() : 0;
          return dateA - dateB;
        });
        group.forEach((item, index) => {
          item.clientName = `${item.clientName} (${index + 1})`;
        });
      }
    });

    // Cleanup _dateLastActivity
    items.forEach(item => delete item._dateLastActivity);

    return { items, errors: [] };
  } catch (err: any) {
    return { items: [], errors: ['Arquivo JSON inválido ou mal formatado.'] };
  }
};

const getStatusBadgeColors = (status: ProductionStatus) => {
  switch (status) {
    case ProductionStatus.CLOSED_SALE: return 'bg-slate-100 text-slate-700 border-slate-200';
    case ProductionStatus.CUTTING: return 'bg-blue-100 text-blue-700 border-blue-200';
    case ProductionStatus.PRODUCTION: return 'bg-amber-100 text-amber-700 border-amber-200';
    case ProductionStatus.FINISHED: return 'bg-emerald-100 text-emerald-700 border-emerald-200';
    case ProductionStatus.DELIVERED: return 'bg-green-100 text-green-700 border-green-200';
    case ProductionStatus.PENDING: return 'bg-red-100 text-red-700 border-red-200';
    default: return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

interface ImportadorTrelloProps {
  onComplete: () => void;
}

const ImportadorTrello: React.FC<ImportadorTrelloProps> = ({ onComplete }) => {
  const [previewItems, setPreviewItems] = useState<ImportPreviewItem[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<'upload' | 'preview' | 'done'>('upload');

  const [importStats, setImportStats] = useState({ imported: 0, skipped: 0 });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const { items, errors } = parseTrelloJSON(content);
      
      setPreviewItems(items);
      setParseErrors(errors);
      
      if (errors.length === 0 || items.length > 0) {
        setStep('preview');
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = async () => {
    setIsLoading(true);
    try {
      const existingTasks = await DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION);
      const existingQuoteIds = new Set(existingTasks.map(t => t.quoteId));

      let importedCount = 0;
      let skippedCount = 0;

      for (const item of previewItems) {
        const importQuoteId = 'import-' + item.trelloId;
        
        if (existingQuoteIds.has(importQuoteId)) {
          skippedCount++;
          continue;
        }

        const newTask: ProductionTask = {
          id: Math.random().toString(36).substring(2, 11),
          quoteId: importQuoteId,
          clientId: importQuoteId,
          clientName: item.clientName,
          totalValue: 0,
          status: item.status,
          updatedAt: new Date().toISOString(),
          sellerName: item.sellerName,
          notes: item.notes,
          tasks: [],
          deliveryDate: item.deliveryDate || undefined,
        };
        await DataService.syncItem(STORAGE_KEYS.PRODUCTION, newTask);
        importedCount++;
      }
      
      setImportStats({ imported: importedCount, skipped: skippedCount });
      setStep('done');
    } catch (error) {
      console.error('Erro na importação:', error);
      alert('Houve um erro ao salvar as tarefas importadas.');
    } finally {
      setIsLoading(false);
    }
  };

  const getStatusSummary = () => {
    const counts = previewItems.reduce((acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return Object.entries(counts)
      .map(([status, count]) => `${count} ${status}`)
      .join(' | ');
  };

  return (
    <div className="max-w-4xl mx-auto py-8">
      {step === 'upload' && (
        <div className="bg-white p-10 rounded-3xl shadow-sm border border-slate-200">
          <div className="text-center mb-8">
            <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tighter mb-2">
              📥 Importar Cards do Trello
            </h2>
            <p className="text-sm font-medium text-slate-500 max-w-lg mx-auto leading-relaxed">
              Esta operação importa os cards ativos do seu board Trello como jobs de produção no Granix. Execute apenas uma vez.
            </p>
          </div>

          <div className="mt-8 border-2 border-dashed border-slate-300 rounded-2xl p-12 text-center hover:bg-slate-50 transition-all group relative">
            <input 
              type="file" 
              accept=".json,.txt"
              onChange={handleFileUpload}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mx-auto mb-4 group-hover:scale-110 transition-transform">
              <svg className="w-8 h-8 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
            </div>
            <p className="text-slate-700 font-bold mb-1">Selecione o arquivo JSON exportado do Trello</p>
            <p className="text-slate-400 text-xs font-medium">Você pode arrastar e soltar o arquivo aqui</p>
          </div>
          
          {parseErrors.length > 0 && (
            <div className="mt-6 bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl text-sm font-bold">
              <ul className="list-disc pl-5">
                {parseErrors.map((err, i) => <li key={i}>{err}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      {step === 'preview' && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50 relative">
            <div>
              <h2 className="text-xl font-black text-slate-900 uppercase tracking-tighter">
                Prévia da Importação — {previewItems.length} cards encontrados
              </h2>
              <div className="mt-2 text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                {getStatusSummary()}
              </div>
            </div>
            <div className="flex gap-2">
              <button 
                onClick={() => {
                  setStep('upload');
                  setPreviewItems([]);
                  setParseErrors([]);
                }}
                className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold uppercase tracking-widest text-[10px] hover:bg-slate-100 transition-all active:scale-95"
              >
                ← Voltar
              </button>
              <button 
                onClick={handleConfirmImport}
                disabled={isLoading || previewItems.length === 0}
                className="px-4 py-2 bg-emerald-600 text-white rounded-xl font-black uppercase tracking-widest text-[10px] shadow-md hover:bg-emerald-500 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? 'Importando...' : '✅ Confirmar Importação'}
              </button>
            </div>
          </div>

          {parseErrors.length > 0 && (
            <div className="p-4 bg-amber-50 border-b border-amber-100 text-amber-700 text-xs font-bold shrink-0">
              <ul className="list-disc pl-5">
                {parseErrors.map((err, i) => <li key={i}>{err}</li>)}
              </ul>
            </div>
          )}

          <div className="overflow-y-auto flex-1 custom-scrollbar p-6">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b-2 border-slate-100">
                  <th className="pb-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Cliente / Card</th>
                  <th className="pb-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Coluna Original (Trello)</th>
                  <th className="pb-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Vendedor</th>
                  <th className="pb-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Entrega</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewItems.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 transition-colors">
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm">{item.clientName}</span>
                        {item.warnings.length > 0 && (
                          <div className="relative group cursor-help">
                            <span className="text-amber-500">⚠️</span>
                            <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 w-48 p-2 bg-slate-900 text-amber-400 text-[10px] font-bold rounded-lg shadow-xl opacity-0 invisible group-hover:visible group-hover:opacity-100 transition-all z-10 pointer-events-none">
                              {item.warnings.join(' | ')}
                            </div>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-4">
                      <div className="flex flex-col items-start gap-1">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest border ${getStatusBadgeColors(item.status)}`}>
                          {item.originalColumn}
                        </span>
                        <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">
                          ► {item.status}
                        </span>
                      </div>
                    </td>
                    <td className="py-4">
                      <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded">
                        {item.sellerName}
                      </span>
                    </td>
                    <td className="py-4">
                      {item.deliveryDate ? (
                        <span className="text-xs font-bold text-slate-700">
                          {new Date(item.deliveryDate).toLocaleDateString('pt-BR')}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-slate-400 uppercase italic">
                          Sem data
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="bg-white p-12 rounded-3xl shadow-sm border border-slate-200 text-center animate-in zoom-in-95 duration-300">
          <div className="w-24 h-24 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-12 h-12 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-3xl font-black text-slate-900 uppercase tracking-tighter mb-2">Importação Concluída!</h2>
          <p className="text-lg font-medium text-slate-500 mb-2">
            ✅ <strong className="text-emerald-600 font-black">{importStats.imported}</strong> cards importados com sucesso.
          </p>
          {importStats.skipped > 0 && (
            <p className="text-amber-600 font-bold text-sm mb-8">
              ⚠️ {importStats.skipped} cards ignorados por já existirem no sistema.
            </p>
          )}
          <button 
            onClick={onComplete}
            className={`px-8 py-4 bg-slate-900 text-white rounded-2xl font-black uppercase tracking-widest text-sm shadow-xl active:scale-95 transition-all hover:bg-slate-800 ${importStats.skipped === 0 ? 'mt-6' : ''}`}
          >
            Ir para Centro de Produção
          </button>
        </div>
      )}
    </div>
  );
};

export default ImportadorTrello;
