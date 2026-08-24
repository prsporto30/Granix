import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Quote, Client, ProductionTask } from '../types';
import { numberToWords } from '../utils/numberToWords';
import { toTitleCase } from '../utils/stringUtils';
import { DataService, STORAGE_KEYS } from '../services/dataService';

interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuote?: Quote | null;
  initialTask?: ProductionTask | null;
  companyData?: any;
  clients?: Client[];
  quotes?: Quote[];
  tasks?: ProductionTask[];
  onUpdateQuote?: (updatedQuote: Quote) => void;
  onUpdateTask?: (updatedTask: ProductionTask) => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  isOpen,
  onClose,
  initialQuote,
  initialTask,
  companyData,
  clients = [],
  quotes = [],
  onUpdateQuote,
  onUpdateTask
}) => {
  // Campos editáveis adicionais
  const [clientName, setClientName] = useState('');
  const [clientDocument, setClientDocument] = useState('');
  const [amount, setAmount] = useState(0);
  const [serviceDescription, setServiceDescription] = useState('Contratação de prestação de serviço de marmoraria, incluindo fornecimento de bancadas em granitos/mármores e instalação');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [signeeName, setSigneeName] = useState(() => companyData?.responsibleName || '');
  const [city, setCity] = useState(() => companyData?.city || '');
  const [receiptDate, setReceiptDate] = useState(() => {
    return new Date().toISOString().split('T')[0];
  });
  const [signatureType, setSignatureType] = useState<'gov' | 'manual'>('gov');
  const [fullSettlement, setFullSettlement] = useState(true);
  const [showLogo, setShowLogo] = useState(true);

  // Auto-completar dados a partir do Quote/Task selecionado
  const loadFromQuote = (q: Quote) => {
    setAmount(q.totalValue);
    
    // Buscar Cliente
    const client = clients.find(c => c.id === q.clientId);
    if (client) {
      setClientName(toTitleCase(client.name));
      setClientDocument(client.document || '');
    } else {
      setClientName('Cliente Não Informado');
      setClientDocument('');
    }

    // Criar descrição do serviço baseada nos ambientes
    if (q.environments && q.environments.length > 0) {
      const envNames = q.environments.map(e => e.name.toLowerCase()).join(', ');
      setServiceDescription(`Contratação de prestação de serviços de marmoraria, confecção, acabamento e instalação de peças planejadas para ${envNames}, conforme Orçamento nº #${q.id.slice(-6)}`);
    } else {
      setServiceDescription(`Contratação de prestação de serviços de marmoraria e instalação de peças planejadas conforme Orçamento nº #${q.id.slice(-6)}`);
    }

    // Método de pagamento padrão
    setPaymentMethod(companyData?.pixKey || '');
  };

  const loadFromTask = (t: ProductionTask) => {
    setAmount(t.totalValue);
    setClientName(t.clientName);
    
    // Procura o Quote para carregar detalhes mais finos
    const correspondingQuote = quotes.find(q => q.id === t.quoteId);
    
    // Procura Cliente
    const client = clients.find(c => c.id === t.clientId);
    if (client) {
      setClientDocument(client.document || '');
    } else {
      setClientDocument('');
    }

    if (correspondingQuote) {
      loadFromQuote(correspondingQuote);
    } else {
      setServiceDescription(`Contratação do fornecimento de bancadas em rocha natural e instalação das mesmas no endereço indicado, referente ao pedido ID #${t.id.slice(-6)}`);
      setPaymentMethod(companyData?.pixKey || '');
    }
  };

  // Se receber Quote ou Task inicial, preenche
  useEffect(() => {
    if (isOpen) {
      if (initialQuote) {
        loadFromQuote(initialQuote);
      } else if (initialTask) {
        loadFromTask(initialTask);
      } else {
        // Valores nulos, tenta achar um default ou deixa limpo
        setAmount(0);
        setClientName('');
        setClientDocument('');
        setServiceDescription('Contratação de prestação de serviço de marmoraria, confecção de bancadas em rocha natural e instalação');
        setPaymentMethod(companyData?.pixKey || '');
      }
    }
  }, [isOpen, initialQuote, initialTask]);

  if (!isOpen) return null;

  // Lógica de manipulação de data
  const formatDateInWords = (dateStr: string) => {
    if (!dateStr) return '';
    const dateParts = dateStr.split('-');
    if (dateParts.length !== 3) return dateStr;
    
    const year = dateParts[0];
    const monthIndex = parseInt(dateParts[1], 10) - 1;
    const day = parseInt(dateParts[2], 10);
    
    const months = [
      'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
      'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
    ];
    
    return `${day} de ${months[monthIndex]} de ${year}`;
  };

  // Formatar Moeda
  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
  };

  // Formatar CPF/CNPJ para quitação se digitados limpos
  const formatDocument = (doc: string) => {
    const cleaned = doc.replace(/\D/g, '');
    if (cleaned.length === 11) {
      return cleaned.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    } else if (cleaned.length === 14) {
      return cleaned.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    }
    return doc;
  };

  // Imprimir e registrar observação automaticamente no orçamento/tarefa correspondente
  const handlePrint = async () => {
    try {
      if (initialQuote) {
        const existingObs = initialQuote.observations || '';
        const matches = existingObs.match(/Recibo \d+/gi);
        const nextNum = matches ? matches.length + 1 : 1;
        const saleId = initialQuote.id.slice(-6).toUpperCase();
        
        const logLine = `[Recibo ${nextNum} da venda #${saleId}] Valor: ${formatCurrency(amount)} em ${new Date(receiptDate + 'T12:00:00').toLocaleDateString('pt-BR')} do pagador ${clientName || 'Cliente'}. Detalhes: ${paymentMethod || 'Não especulado'}. Assinatura: ${signatureType === 'gov' ? 'GOV.BR' : 'Manual (' + signeeName + ')'}.`;
        
        const updatedQuote = {
          ...initialQuote,
          observations: existingObs ? `${existingObs}\n${logLine}` : logLine
        };
        
        await DataService.syncItem(STORAGE_KEYS.QUOTES, updatedQuote);
        
        if (onUpdateQuote) {
          onUpdateQuote(updatedQuote);
        }
      } else if (initialTask) {
        const existingNotes = initialTask.notes || '';
        const matches = existingNotes.match(/Recibo \d+/gi);
        const nextNum = matches ? matches.length + 1 : 1;
        const saleId = initialTask.quoteId.slice(-6).toUpperCase();
        
        const logLine = `[Recibo ${nextNum} da venda #${saleId}] Valor: ${formatCurrency(amount)} em ${new Date(receiptDate + 'T12:00:00').toLocaleDateString('pt-BR')} do pagador ${clientName || 'Cliente'}. Detalhes: ${paymentMethod || 'Não especulado'}. Assinatura: ${signatureType === 'gov' ? 'GOV.BR' : 'Manual (' + signeeName + ')'}.`;
        
        const updatedTask = {
          ...initialTask,
          notes: existingNotes ? `${existingNotes}\n${logLine}` : logLine
        };
        
        await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
        
        if (onUpdateTask) {
          onUpdateTask(updatedTask);
        }
      }
    } catch (err) {
      console.error("Erro ao registrar emissão de recibo nas observações:", err);
    }

    // Acionar a impressão nativa
    window.print();
  };

  const amountInWordsText = numberToWords(amount);

  // Não renderiza se o portal não tiver documento ativo (segurança)
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[999] flex flex-col md:flex-row items-stretch justify-center p-0 md:p-6 overflow-hidden">
      
      {/* Estilo e lógica de Impressão local */}
      <style>{`
        @media print {
          /* Configuração da folha para A4 retrato sem cabeçalhos e rodapés */
          @page {
            size: A4 portrait;
            margin: 1.2cm !important;
          }

          /* Oculta completamente a div principal de renderização do app para não vazar espaço físico */
          #root {
            display: none !important;
            height: 0 !important;
            overflow: hidden !important;
            visibility: hidden !important;
          }
          
          /* Garantir que apenas o container do recibo seja exibido */
          body {
            background-color: white !important;
            color: black !important;
            margin: 0 !important;
            padding: 0 !important;
          }

          /* Esconder controles do painel de edição */
          .no-print {
            display: none !important;
            visibility: hidden !important;
            height: 0 !important;
            width: 0 !important;
            overflow: hidden !important;
            padding: 0 !important;
            margin: 0 !important;
          }

          /* Trata o overlay fixo do portal para que se comporte como elemento inline contido no fluxo útil */
          .fixed.inset-0 {
            position: absolute !important;
            display: block !important;
            background: transparent !important;
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
            height: auto !important;
            width: 100% !important;
            box-shadow: none !important;
          }

          /* Estilização perfeita do card do recibo A4 */
          #print-receipt-target {
            position: relative !important;
            margin: 0 auto !important;
            top: 0 !important;
            left: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            box-shadow: none !important;
            border: 1.5px solid #0f172a !important;
            border-radius: 12px !important;
            padding: 1.8rem !important; /* Ligeiramente mais compacto para evitar quebra de folha */
            background-color: white !important;
            color: black !important;
            box-sizing: border-box !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }

          /* Garantir que todas as cores de fundo sejam impressas */
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          /* Ajustar tamanhos de fonte de forma ideal para preencher exatamente 1 única folha A4 */
          #print-receipt-target h2 {
            font-size: 19pt !important;
            line-height: 1.15 !important;
            margin-top: 0 !important;
          }
          #print-receipt-target p {
            font-size: 10pt !important;
            line-height: 1.45 !important;
            margin-bottom: 0.75rem !important;
          }
          #print-receipt-target hr {
            margin-top: 1rem !important;
            margin-bottom: 1rem !important;
            border-color: #cbd5e1 !important;
          }
          #print-receipt-target h4 {
            font-size: 9.5pt !important;
            margin-bottom: 0.15rem !important;
          }
          #print-receipt-target .grid {
            margin-top: 1.2rem !important;
            row-gap: 0.6rem !important;
          }
        }
      `}</style>

      {/* Painel de Edição (Esquerda) */}
      <div className="w-full md:w-[450px] bg-slate-900 text-white shrink-0 flex flex-col h-full overflow-y-auto border-r border-slate-800 p-6 shadow-2xl no-print">
        <div className="flex items-center justify-between mb-6 shrink-0 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">📄</span>
            <div>
              <h3 className="text-sm font-black uppercase tracking-widest text-[#22c55e]">Gerador de Recibo</h3>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Ajuste os dados de pagamento</p>
            </div>
          </div>
          <button 
            type="button" 
            onClick={onClose}
            className="p-1 px-3 bg-slate-800/80 hover:bg-slate-750 text-slate-400 hover:text-white rounded-xl text-xs font-black uppercase transition-all"
          >
            Fechar ×
          </button>
        </div>

        <div className="space-y-5 flex-1 pr-1 pb-12">
          {/* Valor */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Valor do Recebimento (R$)</label>
            <input 
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
              className="w-full bg-slate-850 border border-slate-750 rounded-xl px-4 py-3 text-sm font-black text-white focus:border-[#22c55e] outline-none transition-all"
            />
          </div>

          {/* Nome do Cliente */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Nome do Cliente / Pagador</label>
            <input 
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Digite o nome completo"
              className="w-full bg-slate-850 border border-slate-750 rounded-xl px-4 py-3 text-xs font-bold text-white focus:border-[#22c55e] outline-none transition-all"
            />
          </div>

          {/* Documento (CPF/CNPJ) */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">CPF ou CNPJ do Cliente</label>
            <input 
              type="text"
              value={clientDocument}
              onChange={(e) => setClientDocument(e.target.value)}
              placeholder="Ex: 057.361.004-52"
              className="w-full bg-slate-850 border border-slate-750 rounded-xl px-4 py-3 text-xs font-bold text-white focus:border-[#22c55e] outline-none transition-all"
            />
          </div>

          {/* Referente a */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Referente à (Descrição do Serviço)</label>
            <textarea 
              rows={3}
              value={serviceDescription}
              onChange={(e) => setServiceDescription(e.target.value)}
              className="w-full bg-slate-850 border border-slate-750 rounded-xl p-3 text-[11px] font-semibold text-slate-200 focus:border-[#22c55e] outline-none transition-all leading-normal"
            />
          </div>

          {/* Informações do Pagamento */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Detalhes do Recebimento (Meio, Banco, Canal)</label>
            <input 
              type="text"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              placeholder="Ex: chave Pix: 492299610000161, NUBANK"
              className="w-full bg-slate-850 border border-slate-750 rounded-xl px-4 py-3 text-xs font-bold text-white focus:border-[#22c55e] outline-none transition-all"
            />
          </div>

          {/* Quitação Plena ou Parcial */}
          <div className="bg-slate-850 p-4 rounded-2xl border border-slate-750 space-y-2">
            <div className="flex items-center gap-3">
              <input 
                id="check-settlement"
                type="checkbox"
                checked={fullSettlement}
                onChange={(e) => setFullSettlement(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-500 bg-slate-800 border-slate-700 focus:ring-emerald-400"
              />
              <label htmlFor="check-settlement" className="text-xs font-black text-slate-200 uppercase tracking-wider cursor-pointer">
                Quitação Plena e Geral
              </label>
            </div>
            <p className="text-[10px] text-slate-400 font-medium leading-relaxed">
              Diz se o valor recebido quita inteiramente o job de forma irrevogável ou se é apenas uma parcela/sinal.
            </p>
          </div>

          {/* Tipo de Assinatura Selector */}
          <div className="bg-slate-850 p-4 rounded-2xl border border-slate-750 space-y-3">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic leading-none">Tipo de Assinatura no Recibo</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSignatureType('gov')}
                className={`py-2.5 px-3 rounded-xl text-xs font-black uppercase transition-all tracking-wider ${signatureType === 'gov' ? 'bg-[#22c55e] text-slate-950 font-black' : 'bg-slate-800 text-slate-400 hover:text-white'}`}
              >
                GOV.BR Digital
              </button>
              <button
                type="button"
                onClick={() => setSignatureType('manual')}
                className={`py-2.5 px-3 rounded-xl text-xs font-black uppercase transition-all tracking-wider ${signatureType === 'manual' ? 'bg-[#22c55e] text-slate-950 font-black' : 'bg-slate-800 text-slate-400 hover:text-white'}`}
              >
                Manual (Caneta)
              </button>
            </div>
            
            <p className="text-[10px] text-slate-400 font-medium leading-relaxed">
              {signatureType === 'gov' 
                ? 'Insere uma área em branco tracejada reservada para ser carregada e assinada digitalmente pelo Portal de Assinatura Eletrônica Gov.br pelo responsável.' 
                : 'Insere uma linha de assinatura para o vendedor assinar fisicamente com caneta após a impressão.'}
            </p>

            {signatureType === 'manual' && (
              <div className="space-y-1.5 pt-2 border-t border-slate-750">
                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Nome do Vendedor / Responsável</label>
                <input 
                  type="text" 
                  value={signeeName}
                  onChange={(e) => setSigneeName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2 text-xs font-bold text-white focus:border-[#22c55e] outline-none transition-all"
                  placeholder="Nome do assinante"
                />
              </div>
            )}
          </div>

          {/* Outras Configurações */}
          <div className="flex items-center gap-6 px-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input 
                type="checkbox"
                checked={showLogo}
                onChange={(e) => setShowLogo(e.target.checked)}
                className="w-4 h-4 text-emerald-500 bg-slate-800 border-slate-700 rounded focus:ring-emerald-400"
              />
              <span className="text-[11px] font-black uppercase text-slate-300">Mostrar Logo</span>
            </label>
          </div>

          {/* Data e Localidade */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Cidade</label>
              <input 
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full bg-slate-850 border border-slate-750 rounded-xl px-4 py-2.5 text-xs font-bold text-white focus:border-[#22c55e] outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Data do Recibo</label>
              <input 
                type="date"
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className="w-full bg-slate-850 border border-slate-750 rounded-xl px-4 py-2.5 text-xs font-black text-white focus:border-[#22c55e] outline-none"
              />
            </div>
          </div>
        </div>

        {/* Botões do painel */}
        <div className="pt-4 border-t border-slate-800 flex flex-col gap-2 shrink-0 bg-slate-900 pb-4">
          <button
            onClick={handlePrint}
            className="w-full py-3 bg-[#22c55e] hover:bg-[#16a34a] text-slate-950 font-black text-xs uppercase tracking-widest rounded-xl transition-all shadow-lg shadow-emerald-500/10 active:scale-[0.98] flex items-center justify-center gap-2"
          >
            🖨️ Imprimir / Salvar PDF
          </button>
          <p className="text-[10px] text-slate-400 text-center font-bold uppercase tracking-widest italic leading-tight">
            Use "Salvar como PDF" no prompt do navegador
          </p>
        </div>
      </div>

      {/* Painel de Visualização Real-Time do Recibo (Direita) */}
      <div className="flex-1 bg-slate-100 flex items-center justify-center p-4 md:p-8 overflow-y-auto">
        
        {/* Recibo Card Estilizado */}
        <div 
          id="print-receipt-target"
          className="w-full max-w-[800px] bg-white text-slate-800 border-2 border-slate-800 rounded-3xl p-8 sm:p-12 shadow-xl relative animate-in fade-in zoom-in-95 duration-300"
        >
          {/* Cabeçalho do Recibo com alinhamento de Logo opcional, Título e Valor */}
          <div className="flex flex-col sm:flex-row items-center sm:justify-between gap-6 pb-6 border-b-2 border-slate-200 mb-8 mt-4 md:mt-0">
            <div className="flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left">
              {showLogo && companyData?.logo && (
                <div className="shrink-0">
                  <img 
                    src={companyData.logo} 
                    alt="Logo Empresa" 
                    className="max-h-16 w-auto object-contain mx-auto sm:mx-0" 
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}
              <div className="flex flex-col justify-center">
                <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight leading-none font-sans">
                  Recibo de Pagamento
                </h2>
              </div>
            </div>
            
            {/* Valor Box */}
            <div className="px-6 py-3 border-2 border-slate-900 rounded-2xl bg-white shadow-sm flex items-center justify-center shrink-0">
              <span className="text-xl sm:text-2xl font-black text-slate-950 tracking-tighter">
                {formatCurrency(amount)}
              </span>
            </div>
          </div>

          {/* Corpo do Recibo */}
          <div className="text-slate-800 leading-relaxed text-sm sm:text-base space-y-6 pt-2 font-medium">
            <p className="tracking-tight text-justify">
              Recebemos de <strong className="font-extrabold text-slate-900">{clientName || '__________________________________'}</strong>
              {clientDocument ? (
                <> — CPF/CNPJ <strong className="font-extrabold text-slate-900">{formatDocument(clientDocument)}</strong></>
              ) : ''}, a importância de <strong className="font-extrabold text-slate-900 italic text-sm">{amountInWordsText}</strong>, referente à <strong className="font-extrabold text-slate-900">{serviceDescription || 'Contratação de produtos/serviços de marmoraria'}</strong>.
            </p>

            <p className="tracking-tight text-justify">
              Para maior clareza, firmamos o presente recibo, que comprova o recebimento {fullSettlement ? 'integral' : 'parcial'} do valor mencionado, concedendo {fullSettlement ? <strong className="font-extrabold text-slate-900">quitação plena, geral e irrevogável</strong> : 'quitação sob conta'} pela quantia recebida.
            </p>

            {paymentMethod && (
              <p className="text-xs sm:text-sm text-slate-700 tracking-tight">
                Pagamento recebido por <strong className="font-bold text-slate-900">{companyData?.name || 'MARMORIZE'}</strong> através de <strong className="font-bold text-slate-900">{paymentMethod}</strong>.
              </p>
            )}
          </div>

          {/* Assinatura Secção */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 items-end pt-12">
            {/* Esquerda: Assinatura Digital ou Linha Física */}
            <div>
              {signatureType === 'gov' ? (
                <div className="w-[280px] h-[90px] border-2 border-dashed border-slate-300 rounded-xl bg-white flex flex-col items-center justify-center p-3 text-center print:border-slate-350">
                  <span className="text-[9px] font-black tracking-widest uppercase text-slate-400">Assinatura Digital GOV.BR</span>
                  <span className="text-[7px] font-bold uppercase text-slate-300 mt-1">(Área em branco reservada para assinatura)</span>
                </div>
              ) : (
                <div className="pt-8 border-t border-slate-300 w-full max-w-[240px] text-center">
                  <p className="font-black text-xs text-slate-950 uppercase tracking-widest leading-tight">{signeeName || 'Vendedor'}</p>
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-1">Assinatura do Vendedor</p>
                </div>
              )}
            </div>

            {/* Direita: Localidade e Data */}
            <div className="text-right text-xs sm:text-sm font-semibold text-slate-700 italic">
              {city}, {formatDateInWords(receiptDate)}
            </div>
          </div>

          {/* Divisor Inferior */}
          <hr className="border-t border-slate-300 w-full my-8" />

          {/* Rodapé da Empresa */}
          <div className="text-center space-y-1">
            <h4 className="text-sm font-black text-slate-900 tracking-wider uppercase">
              {companyData?.name || 'MARMORIZE MÁRMORES E GRANITOS'}
            </h4>
            <p className="text-[10px] font-bold text-slate-500 tracking-widest uppercase">
              CNPJ: {companyData?.cnpj || '49.229.961/0001-61'}
            </p>
            <p className="text-[10px] font-medium text-slate-400 tracking-wider">
              {companyData?.address || 'Maceió - AL'} — {companyData?.contact || '(82) 98202-3381'}
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
