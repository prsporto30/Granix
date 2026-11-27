import React, { useState, useEffect, useMemo } from 'react';
import { Quote, Client, CompanyData, User, Material, RegistryItem, Architect } from '../types';
import { PricingResult, getItemPricing, getFinishPricing, getServicePricing } from '../utils/finance';
import { formatCurrency } from '../utils/currency';
import { toTitleCase } from '../utils/stringUtils';
import { DataService, STORAGE_KEYS } from '../services/dataService';

interface ProfessionalProposalProps {
  quote: Quote;
  client?: Client;
  seller?: User;
  architect?: Architect;
  pricing: PricingResult;
  onClose: () => void;
}

type ActiveDocument = 'commercial' | 'architect';

const LINK_GALERIA_FOTOS = 'https://drive.google.com/drive/folders/1HLmBsFa_O4RugTChDlSsNLJnSagRPFiF';

const ProfessionalProposal: React.FC<ProfessionalProposalProps> = ({
  quote,
  client,
  seller,
  architect: propArchitect,
  pricing,
  onClose
}) => {
  const [activeDoc, setActiveDoc] = useState<ActiveDocument>('commercial');
  const [companyData, setCompanyData] = useState<CompanyData>({
    name: "MARMORIZE - Soluções em Rochas",
    cnpj: "12.345.678/0001-90",
    address: "Av. Das Indústrias, 1000 - Distrito Industrial",
    contact: "(82) 99994-7714 • contato@marmorize.com",
    policy: "01. Medição técnica efetuada após confirmação de gabaritos e cubas na obra.\n02. Tolerância dimensional de espessura de rochas naturais conforme normas ABNT NBR.\n03. Validade deste orçamento: 07 dias corridos.\n04. Garantia de 12 meses para serviços de instalação e acabamentos de borda."
  });
  const [materials, setMaterials] = useState<Material[]>([]);
  const [registryItems, setRegistryItems] = useState<RegistryItem[]>([]);
  const [architects, setArchitects] = useState<Architect[]>([]);
  const [copiedWhatsapp, setCopiedWhatsapp] = useState<boolean>(false);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [cData, mData, rData, aData] = await Promise.all([
          DataService.getDoc(STORAGE_KEYS.COMPANY, 'default', companyData),
          DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS),
          DataService.getCollection<RegistryItem>(STORAGE_KEYS.ITEMS),
          DataService.getCollection<Architect>(STORAGE_KEYS.ARCHITECTS)
        ]);
        if (cData) {
          setCompanyData({
            ...cData,
            name: cData.name && cData.name.length > 0 ? cData.name : "MARMORIZE - Soluções em Rochas"
          });
        }
        setMaterials(mData || []);
        setRegistryItems(rData || []);
        setArchitects(aData || []);
      } catch (err) {
        console.error("Erro ao carregar dados da proposta:", err);
      }
    };
    loadData();
  }, []);

  // Resolvendo arquiteto
  const activeArchitect = useMemo(() => {
    if (propArchitect) return propArchitect;
    if (quote.architectId) {
      return architects.find(a => a.id === quote.architectId);
    }
    return undefined;
  }, [propArchitect, quote.architectId, architects]);

  // Lógica de Comissão do Arquiteto
  const hasCommission = Boolean(
    quote.salesParams?.payArchitect &&
    (activeArchitect || (quote.architectId && quote.architectId.trim() !== ''))
  );
  const commissionRate = activeArchitect?.commissionRate || 5;

  const assemblyPrice = quote.assemblyPrice || 0;
  const productsTotal = quote.totalValue;
  const manualDiscount = quote.manualDiscount || 0;
  const totalBeforeDiscount = productsTotal + manualDiscount;
  const hasDiscount = manualDiscount > 0.01 && totalBeforeDiscount > productsTotal;
  const discountPercent = totalBeforeDiscount > 0 ? (manualDiscount / totalBeforeDiscount) * 100 : 0;

  const rawEntryPercent = Number(quote.salesParams?.entryPercent ?? 50);

  // Normalização e sanitização contra resíduos de ponto flutuante (ex: 99.99999999999999% ou 1.4210854715202004e-14%)
  let entryPercent = Math.round(rawEntryPercent * 10) / 10;
  if (rawEntryPercent >= 99.9 || Math.abs(rawEntryPercent - 100) < 0.1) {
    entryPercent = 100;
  } else if (rawEntryPercent <= 0.1) {
    entryPercent = 0;
  }

  let deliveryPercent = entryPercent === 100 ? 0 : (entryPercent === 0 ? 100 : Math.round((100 - entryPercent) * 10) / 10);

  const entryAmount = productsTotal * (entryPercent / 100);
  const deliveryAmount = productsTotal * (deliveryPercent / 100);

  // Pagamento dividido: apenas se for entrada parcial com saldo restante a pagar
  const isSplitPayment = entryPercent > 0 && entryPercent < 100 && deliveryPercent > 0;
  const isDeliveryOnly = entryPercent === 0 && deliveryPercent === 100;

  const entryCard = quote.salesParams?.entryCardConfig;
  const deliveryCard = quote.salesParams?.deliveryCardConfig;
  const singlePaymentCard = isDeliveryOnly ? deliveryCard : entryCard;

  const getSingleMethodLabel = (card?: { id: string; label: string; installments?: number }) => {
    if (!card || card.id === 'pix') return 'À Vista / PIX';
    if (card.id === 'debito') return 'Cartão de Débito';
    if (card.installments && card.installments > 1) return `Cartão de Crédito (${card.installments}x)`;
    if (card.id === 'credit1' || card.id.startsWith('credit')) return 'Cartão de Crédito (1x)';
    return card.label || 'À Vista / PIX';
  };

  const formatPartMethod = (card: { id: string; label: string; installments?: number } | undefined, amount: number) => {
    if (!card || card.id === 'pix') return 'PIX / Dinheiro';
    if (card.id === 'debito') return 'Cartão de Débito';
    if (card.installments && card.installments > 1) {
      return `${card.installments}x de ${formatCurrency(amount / card.installments)} no Cartão`;
    }
    if (card.id === 'credit1' || card.id.startsWith('credit')) return 'Cartão de Crédito 1x';
    return card.label || 'PIX / Dinheiro';
  };

  const singleInstallments = singlePaymentCard?.installments && singlePaymentCard.installments > 1
    ? singlePaymentCard.installments
    : 1;
  const singleMethodTitle = isSplitPayment
    ? (hasDiscount ? 'Condição de Pagamento (Com Desconto Especial)' : 'Condição de Pagamento')
    : `Condição de Pagamento: ${isDeliveryOnly ? 'Na Entrega — ' : ''}${getSingleMethodLabel(singlePaymentCard)}${hasDiscount ? ' (Com Desconto Especial)' : ''}`;

  const formatPercent = (val: number) => {
    return Number.isInteger(val) ? val.toString() : val.toFixed(1);
  };

  const rawQuoteCode = (quote.id || '').trim();
  const quoteCode = rawQuoteCode.toUpperCase().startsWith('ORC-')
    ? rawQuoteCode.toUpperCase()
    : (rawQuoteCode ? `ORC-${rawQuoteCode.toUpperCase()}` : 'ORC-0000');

  const envNames = (quote.environments || []).map(e => e.name).join(', ') || 'Ambiente Geral';

  // Extrair número comercial padrão da empresa
  const getCommercialPhone = () => {
    const raw = companyData.contact || companyData.address || seller?.phone || '';
    // Procurar padrão de telefone
    const phoneMatch = raw.match(/(?:\(?\d{2}\)?\s*)?(?:9\s*)?\d{4}[-\s]?\d{4}/);
    if (phoneMatch) {
      return phoneMatch[0].replace(/\D/g, '');
    }
    const clean = raw.replace(/\D/g, '');
    if (clean.length >= 10) return clean.slice(0, 11);
    return '82999947714';
  };

  const getWhatsappUrl = (msg: string) => {
    const commercialNumber = getCommercialPhone();
    const formattedPhone = commercialNumber.startsWith('55') ? commercialNumber : `55${commercialNumber}`;
    return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(msg)}`;
  };

  // Link do WhatsApp
  const whatsappMessageDoc1 = `Olá! Aceito a proposta ${quoteCode}, referente ao projeto ${envNames}.`;
  const whatsappMessageDoc2 = `Olá! Gostaria de alinhar a parceria técnica referente ao projeto ${toTitleCase(client?.name) || 'Cliente'} (${quoteCode}).`;

  // Função para imprimir/exportar o PDF do documento ativo
  const handlePrint = (docType: ActiveDocument = activeDoc) => {
    const targetId = docType === 'commercial' ? 'printable-commercial-doc' : 'printable-architect-doc';
    const printContent = document.getElementById(targetId);
    if (!printContent) return;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      const docTitle = docType === 'commercial' 
        ? `Proposta Comercial Marmorize - ${quoteCode}`
        : `Anexo de Parceria Técnica - Arquiteto - ${quoteCode}`;

      printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="pt-BR">
          <head>
            <meta charset="UTF-8">
            <title>${docTitle}</title>
            <script src="https://cdn.tailwindcss.com"></script>
            <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400;1,700&display=swap" rel="stylesheet">
            <style>
              body { 
                font-family: 'Plus Jakarta Sans', sans-serif; 
                background-color: white !important;
                margin: 0;
                padding: 0;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              @page { 
                size: A4 portrait; 
                margin: 8mm 10mm; 
              }
              @media print {
                html, body {
                  width: 100%;
                  margin: 0 !important;
                  padding: 0 !important;
                  background: #ffffff !important;
                }
                .no-print { display: none !important; }
                #print-root { width: 100%; margin: 0 auto; }
                
                /* DOC 1: PÁGINA 1 FIXA / ESTÁTICA */
                .page-static-p1 { 
                  page-break-before: auto !important;
                  page-break-after: always !important; 
                  break-after: page !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }
                
                /* DOC 1: DETALHAMENTO TÉCNICO DINÂMICO */
                .page-dynamic-tech {
                  page-break-before: auto !important;
                  page-break-after: always !important;
                  break-after: page !important;
                }

                /* DOC 1: PÁGINA FINAL (GARANTIA, DEPOIMENTOS, CTA, POLÍTICA COMPLETA) */
                .page-static-final { 
                  page-break-before: auto !important;
                  page-break-after: auto !important;
                  break-after: auto !important;
                  overflow: visible !important;
                }

                /* DOC 2: ANEXO DO ARQUITETO */
                .page-static-architect {
                  page-break-before: auto !important;
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .break-inside-avoid { 
                  page-break-inside: avoid !important; 
                  break-inside: avoid !important; 
                }

                .gallery-card {
                  display: flex !important;
                  flex-direction: row !important;
                  align-items: center !important;
                  justify-content: space-between !important;
                }
              }
              * { color-adjust: exact !important; -webkit-print-color-adjust: exact !important; }
              table { width: 100%; border-collapse: collapse; }
            </style>
          </head>
          <body class="p-2">
            <div id="print-root">
              ${printContent.innerHTML}
            </div>
            <script>
              window.onload = () => {
                setTimeout(() => {
                  window.focus();
                  window.print();
                }, 800);
              };
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    }
  };

  // Gerar resumo formatado para WhatsApp
  const handleCopyWhatsapp = () => {
    const clientName = toTitleCase(client?.name) || 'Cliente';
    let text = '';

    if (activeDoc === 'commercial') {
      const paymentLines = isSplitPayment
        ? `   • Entrada (${formatPercent(entryPercent)}%): ${formatCurrency(entryAmount)} (${formatPartMethod(entryCard, entryAmount)})\n` +
          `   • Saldo na Entrega (${formatPercent(deliveryPercent)}%): ${formatCurrency(deliveryAmount)} (${formatPartMethod(deliveryCard, deliveryAmount)})\n\n`
        : (singleInstallments > 1
          ? `   • Parcelamento: ${singleInstallments}x de ${formatCurrency(productsTotal / singleInstallments)} no cartão de crédito\n\n`
          : '\n');

      text = `🏛️ *MARMORIZE - Proposta Comercial ${quoteCode}*\n\n` +
        `Olá, *${clientName}*! Apresentamos nossa proposta para o seu projeto (${envNames}).\n\n` +
        (hasDiscount
          ? `📋 *Valor dos Itens:* ${formatCurrency(totalBeforeDiscount)}\n` +
            `🏷️ *Desconto Concedido:* -${formatCurrency(manualDiscount)} (${discountPercent.toFixed(1)}%)\n`
          : '') +
        `💰 *${singleMethodTitle}:* ${formatCurrency(productsTotal)}\n` +
        paymentLines +
        `📷 *Galeria de Obras Entregues:* ${LINK_GALERIA_FOTOS}\n\n` +
        `Para aprovar sua proposta diretamente pelo WhatsApp, clique no link abaixo:\n` +
        `${getWhatsappUrl(whatsappMessageDoc1)}`;
    } else {
      const archName = activeArchitect?.name || 'Arquiteto(a)';
      text = `📐 *MARMORIZE - Anexo de Parceria Técnica*\n\n` +
        `Olá, *${archName}*! Seguem os detalhes da parceria para o projeto *${clientName}* (${quoteCode}).\n\n` +
        (hasCommission 
          ? `💼 *Comissão de Indicação:* ${commissionRate}% sobre o valor do projeto (${formatCurrency(productsTotal * (commissionRate / 100))})\n\n`
          : `🤝 *Parceria Profissional:* Agenda prioritária, suporte técnico em especificação e amostras físicas.\n\n`) +
        `📷 *Galeria de Projetos em Parceria:* ${LINK_GALERIA_FOTOS}\n\n` +
        `Atendimento Exclusivo para Arquitetos: (82) 99994-7714 • contato@marmorize.com`;
    }

    navigator.clipboard.writeText(text);
    setCopiedWhatsapp(true);
    setTimeout(() => setCopiedWhatsapp(false), 3000);
  };

  return (
    <div id="proposal-container" className="fixed inset-0 bg-slate-950/95 backdrop-blur-xl z-[250] flex flex-col items-center justify-start overflow-y-auto p-2 sm:p-6 print:p-0">
      <div className="w-full max-w-[1020px] mb-20">
        
        {/* BARRA SUPERIOR DE CONTROLE E SELETOR DE DOCUMENTOS */}
        <div className="no-print sticky top-2 z-[60] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-3 sm:p-4 mb-6">
          <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 sm:gap-4">
            
            {/* LINHA 1 EM MOBILE: VOLTAR & BADGE */}
            <div className="flex items-center justify-between xl:justify-start gap-2.5">
              <button
                onClick={onClose}
                className="shrink-0 bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl font-extrabold uppercase text-[11px] sm:text-xs tracking-wider border border-slate-700 transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                <span>Voltar</span>
              </button>

              <div className="flex items-center space-x-2 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800 shrink-0">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-emerald-400 whitespace-nowrap">Documentos</span>
              </div>
            </div>

            {/* SELETOR DOCUMENTO 1 VS DOCUMENTO 2 */}
            <div className="bg-slate-950 p-1 sm:p-1.5 rounded-xl border border-slate-800 flex items-center justify-center gap-1 w-full xl:w-auto">
              <button
                onClick={() => setActiveDoc('commercial')}
                className={`flex-1 xl:flex-initial px-2.5 sm:px-4 py-2 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  activeDoc === 'commercial'
                    ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950 scale-[1.01]'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <span>📄 Doc 1: Commercial</span>
                <span className="hidden md:inline-block text-[9px] px-1.5 py-0.5 rounded bg-emerald-700 text-emerald-100 font-bold">Cliente</span>
              </button>

              <button
                onClick={() => setActiveDoc('architect')}
                className={`flex-1 xl:flex-initial px-2.5 sm:px-4 py-2 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  activeDoc === 'architect'
                    ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950 scale-[1.01]'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <span>📐 Doc 2: Parceria</span>
                <span className="hidden md:inline-block text-[9px] px-1.5 py-0.5 rounded bg-emerald-700 text-emerald-100 font-bold">Arquiteto</span>
              </button>
            </div>

            {/* AÇÕES DE EXPORTAÇÃO E ENVIOS */}
            <div className="flex items-center gap-2 justify-end w-full xl:w-auto">
              <button
                onClick={handleCopyWhatsapp}
                className="flex-1 xl:flex-none shrink-0 bg-emerald-800/80 hover:bg-emerald-700 text-emerald-100 px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all border border-emerald-600/50 flex items-center justify-center gap-1.5 active:scale-95 whitespace-nowrap"
                title="Copiar resumo para WhatsApp"
              >
                {copiedWhatsapp ? '✓ Copiado!' : '💬 WhatsApp'}
              </button>

              <button
                onClick={() => handlePrint(activeDoc)}
                className="flex-1 xl:flex-none shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-950 transition-all border border-emerald-400/30 flex items-center justify-center gap-1.5 active:scale-95 whitespace-nowrap"
              >
                <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                </svg>
                <span>Imprimir Documento</span>
              </button>
            </div>
          </div>

          {/* EXPLICATIVO DO DOCUMENTO EXIBIDO */}
          <div className="mt-3 pt-2.5 border-t border-slate-800 flex items-center justify-between text-[10px] sm:text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5 leading-snug">
              <span className="font-extrabold text-slate-300 whitespace-nowrap">Documento Ativo:</span>
              {activeDoc === 'commercial' ? (
                <span><strong>Proposta Comercial (Cliente Final)</strong> — 3 partes estruturadas (Argumento, Detalhamento Técnico & Garantia / Fechamento).</span>
              ) : (
                <span><strong>Anexo de Parceria (Arquiteto)</strong> — 1 página técnica. {hasCommission ? `Comissão cadastrada de ${commissionRate}%.` : 'Sem comissão cadastrada.'}</span>
              )}
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* DOCUMENTO 1 — PROPOSTA COMERCIAL (CLIENTE FINAL) */}
        {/* ========================================================================= */}
        {activeDoc === 'commercial' && (
          <div id="printable-commercial-doc" className="bg-white shadow-2xl rounded-2xl border border-slate-200 text-slate-800 font-sans p-4 sm:p-6 space-y-6">
            
            {/* --------------------------------------------------------------------- */}
            {/* PÁGINA 1 — ARGUMENTO + INVESTIMENTO RESUMIDO (ESTÁTICA: EXATAMENTE 1 PÁGINA) */}
            {/* --------------------------------------------------------------------- */}
            <div className="page-static-p1 space-y-3.5 pb-4">
              
              {/* 1. CAPA / HEADER CLEAN & MODERNO */}
              <div className="relative overflow-hidden bg-gradient-to-r from-slate-50 via-white to-emerald-50/40 text-slate-800 rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-2xs">
                <div className="relative z-10 space-y-3.5">
                  {/* Marca & Tag */}
                  <div className="flex flex-wrap justify-between items-center gap-3">
                    <div className="flex items-center space-x-3">
                      {companyData.logo ? (
                        <div className="h-11 max-w-[170px] bg-white rounded-xl p-1 shadow-2xs flex items-center justify-center border border-slate-200">
                          <img
                            src={companyData.logo}
                            alt={companyData.name || "Marmorize"}
                            className="max-h-full max-w-full object-contain"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      ) : (
                        <div className="w-9 h-9 bg-emerald-600 rounded-xl flex items-center justify-center font-bold text-white text-base shadow-2xs">
                          M
                        </div>
                      )}
                      <div>
                        <h1 className="text-base sm:text-lg font-bold tracking-wider uppercase text-slate-900">
                          MARMO<span className="text-emerald-600">RIZE</span>
                        </h1>
                        <p className="text-[9px] text-slate-500 font-semibold tracking-wider uppercase">Soluções em Rochas & Mármores</p>
                      </div>
                    </div>

                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
                      Proposta Comercial
                    </div>
                  </div>

                  {/* Nome do Projeto Suavizado */}
                  <div className="pt-2.5 border-t border-slate-200">
                    <p className="text-emerald-700 text-[10px] font-bold uppercase tracking-wider mb-0.5">Projeto Personalizado</p>
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-normal">
                      Projeto <span className="text-emerald-700 font-semibold">{toTitleCase(client?.name) || 'Exclusivo'}</span>
                    </h2>
                  </div>

                  {/* Grid de Metadados da Capa */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 text-xs border-t border-slate-200">
                    <div>
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Proposta Nº</span>
                      <strong className="text-slate-900 font-bold text-xs sm:text-sm">{quoteCode}</strong>
                    </div>
                    <div>
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Data de Emissão</span>
                      <strong className="text-slate-800 font-medium">{new Date(quote.createdAt).toLocaleDateString('pt-BR')}</strong>
                    </div>
                    <div>
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Consultor</span>
                      <strong className="text-emerald-700 font-medium">{seller?.name || 'Marmorize Consultoria'}</strong>
                    </div>
                    <div>
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Garantia</span>
                      <strong className="text-slate-800 font-medium">12 Meses Integrais</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. ABERTURA / DIAGNÓSTICO */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-1.5">
                <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-md inline-block">
                  Diagnóstico Executivo
                </span>
                <p className="text-xs font-normal text-slate-700 leading-relaxed pt-0.5">
                  Contratar rochas ornamentais para sua obra exige muito mais do que escolher uma pedra bonita: é o receio de atrasos no cronograma, peças com acabamento imperfeito ou transtornos na instalação. Na Marmorize, eliminamos esses riscos combinando medição digital a laser e execução computadorizada para que seu projeto seja entregue com perfeição no prazo acordado.
                </p>
              </div>

              {/* 3. POR QUE A MARMORIZE (4 PILARES DE VALOR) */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider text-center sm:text-left">
                  Por Que Escolher a Marmorize? (Os 4 Pilares de Precisão)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1 shadow-2xs">
                    <div className="w-7 h-7 bg-emerald-100 text-emerald-800 rounded-lg flex items-center justify-center text-xs font-bold">
                      📐
                    </div>
                    <h4 className="font-bold text-slate-900 text-xs uppercase">Medição Digital Laser</h4>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      Escaneamento de precisão para ajustar desvios e garantir encaixe milimétrico.
                    </p>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1 shadow-2xs">
                    <div className="w-7 h-7 bg-blue-100 text-blue-800 rounded-lg flex items-center justify-center text-xs font-bold">
                      ⚙️
                    </div>
                    <h4 className="font-bold text-slate-900 text-xs uppercase">Corte CNC & 45º</h4>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      Maquinário para junções imperceptíveis e acabamento de meia esquadria refinado.
                    </p>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1 shadow-2xs">
                    <div className="w-7 h-7 bg-amber-100 text-amber-800 rounded-lg flex items-center justify-center text-xs font-bold">
                      🛡️
                    </div>
                    <h4 className="font-bold text-slate-900 text-xs uppercase">Por Que o Barato Sai Caro</h4>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      Pedras sem selamento trincam. A Marmorize aplica impermeabilização profunda.
                    </p>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1 shadow-2xs">
                    <div className="w-7 h-7 bg-indigo-100 text-indigo-800 rounded-lg flex items-center justify-center text-xs font-bold">
                      ⏱️
                    </div>
                    <h4 className="font-bold text-slate-900 text-xs uppercase">Compromisso com Prazo</h4>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      Cronograma cumprido rigorosamente com equipe própria e transporte protegido.
                    </p>
                  </div>
                </div>
              </div>

              {/* 3.1. INVESTIMENTO RESUMIDO NA PÁGINA 1 (CLEAN & MODERNO) */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3 shadow-2xs">
                <div className="flex justify-between items-center border-b border-slate-200 pb-1.5">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-800">
                    Resumo do Investimento
                  </span>
                  <span className="text-[9.5px] text-slate-500 font-medium uppercase">Projeto: {envNames}</span>
                </div>

                {/* CONDIÇÃO REAL DE PAGAMENTO CONFIGURADA NO ORÇAMENTO */}
                <div className="bg-emerald-50/80 border border-emerald-200 p-3.5 rounded-xl text-center space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-emerald-800 block tracking-wider">
                    {singleMethodTitle}
                  </span>

                  {hasDiscount && (
                    <div className="flex items-center justify-center flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-600 font-medium">
                      <span>Valor dos Itens: <span className="line-through text-slate-400">{formatCurrency(totalBeforeDiscount)}</span></span>
                      <span className="text-emerald-700 font-bold">
                        Desconto Concedido: -{formatCurrency(manualDiscount)} ({discountPercent.toFixed(1)}%)
                      </span>
                    </div>
                  )}

                  <div className="text-2xl font-bold text-emerald-950">{formatCurrency(productsTotal)}</div>

                  {isSplitPayment ? (
                    <p className="text-[11px] text-emerald-900 font-medium max-w-lg mx-auto leading-snug">
                      Entrada ({formatPercent(entryPercent)}%): <strong>{formatCurrency(entryAmount)}</strong> ({formatPartMethod(entryCard, entryAmount)}) + Saldo na Entrega ({formatPercent(deliveryPercent)}%): <strong>{formatCurrency(deliveryAmount)}</strong> ({formatPartMethod(deliveryCard, deliveryAmount)})
                    </p>
                  ) : singleInstallments > 1 ? (
                    <p className="text-[11px] text-emerald-900 font-medium max-w-md mx-auto">
                      {singleInstallments}x de <strong>{formatCurrency(productsTotal / singleInstallments)}</strong> no cartão de crédito
                    </p>
                  ) : null}
                </div>

                {assemblyPrice > 0 && (
                  <div className="p-2.5 bg-amber-50/80 border border-amber-200 rounded-lg flex justify-between items-center text-xs text-amber-900">
                    <div>
                      <strong className="block font-bold text-[11px]">Serviço de Montagem & Instalação</strong>
                      <span className="text-[10px] text-amber-700">Equipe técnica especializada própria com frete e fixação.</span>
                    </div>
                    <span className="text-sm font-bold text-amber-950">{formatCurrency(assemblyPrice)}</span>
                  </div>
                )}

                {/* 3.2 MINI-CTA (PARA QUEM DECIDE RÁPIDO) */}
                <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between flex-wrap gap-2">
                  <span className="text-[10px] text-slate-600 font-medium">Pronto para agendar sua medição técnica?</span>
                  <a
                    href={getWhatsappUrl(whatsappMessageDoc1)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold uppercase tracking-wider px-3.5 py-1.5 rounded-lg transition-all shadow-xs active:scale-95"
                  >
                    <span>💬 Aceitar via WhatsApp</span>
                  </a>
                </div>
              </div>

            </div>

            {/* --------------------------------------------------------------------- */}
            {/* PÁGINA 2+ — DETALHAMENTO TÉCNICO & ESPECIFICAÇÃO (DINÂMICO: A PARTIR DA PÁG 2) */}
            {/* --------------------------------------------------------------------- */}
            <div className="page-dynamic-tech space-y-5 py-4 border-t border-b border-slate-200">
              
              {/* 4. GALERIA DE FOTOS (LAYOUT CLEAN) */}
              <div className="gallery-card bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-2xs break-inside-avoid">
                <div className="space-y-1 text-center sm:text-left">
                  <span className="inline-block bg-emerald-100 text-emerald-800 font-bold text-[9px] uppercase tracking-wider px-2 py-0.5 rounded">
                    Prova de Qualidade Executada
                  </span>
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-normal block pt-0.5">
                    Galeria Real de Obras e Acabamentos Entregues
                  </h4>
                  <p className="text-[10px] text-slate-600">
                    Confira fotografias reais de bancadas, ilhas e lavabos finalizados pela equipe Marmorize.
                  </p>
                </div>

                <a
                  href={LINK_GALERIA_FOTOS}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider px-4 py-2 rounded-xl transition-all shadow-xs active:scale-95 whitespace-nowrap"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <span>Ver Galeria de Fotos</span>
                </a>
              </div>

              {/* 5. ESPECIFICAÇÃO TÉCNICA DO PROJETO (TABELA DE ITENS E AMBIENTES) */}
              <div className="space-y-4">
                <div className="border-b border-slate-200 pb-2 flex justify-between items-end">
                  <div>
                    <span className="text-emerald-700 font-bold text-[10px] uppercase tracking-wider block">Detalhamento Físico</span>
                    <h3 className="text-base font-bold text-slate-900 uppercase tracking-tight">
                      Especificação Técnica do Projeto
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500 font-semibold">{(quote.environments || []).length} Ambiente(s)</span>
                </div>

                <div className="space-y-4">
                  {(quote?.environments || []).map((env) => {
                    let envSubtotal = 0;
                    (env.items || []).forEach(it => {
                      envSubtotal += it.area * getItemPricing(it, pricing.markupDivisor, materials).practicedUnitPrice;
                    });
                    (env.finishes || []).forEach(f => {
                      envSubtotal += f.linearMeters * getFinishPricing(f, pricing.markupDivisor, registryItems).practicedUnitPrice;
                    });
                    (env.services || []).forEach(s => {
                      envSubtotal += s.quantity * getServicePricing(s, pricing.markupDivisor, registryItems).practicedUnitPrice;
                    });

                    return (
                      <div key={env.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs break-inside-avoid">
                        <div className="bg-slate-100/90 border-b border-slate-200 p-3 px-4 flex justify-between items-center">
                          <h4 className="font-bold text-xs uppercase tracking-wider text-slate-900">{env.name}</h4>
                          <span className="font-bold text-xs text-emerald-800">Subtotal: {formatCurrency(envSubtotal)}</span>
                        </div>

                        <div className="p-3 overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="text-[9px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-2">
                              <tr>
                                <th className="pb-2">Peça / Especificação</th>
                                <th className="pb-2 text-center">Metragem / Quant.</th>
                                <th className="pb-2 text-right">Valor Unit.</th>
                                <th className="pb-2 text-right">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {(env.items || []).map((item) => {
                                const unit = getItemPricing(item, pricing.markupDivisor, materials).practicedUnitPrice;
                                const mat = materials.find(m => m.id === item.materialId);
                                return (
                                  <tr key={item.id} className="hover:bg-slate-50">
                                    <td className="py-2 font-bold text-slate-900 uppercase">
                                      {item.description || 'Bancada / Peça Técnica'}
                                      {mat && (
                                        <span className="block text-[10px] text-emerald-700 font-semibold tracking-wider">
                                          Material: {mat.name}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2 text-center font-bold text-slate-700">{item.area.toFixed(3)} m²</td>
                                    <td className="py-2 text-right font-medium text-slate-600">{formatCurrency(unit)}</td>
                                    <td className="py-2 text-right font-bold text-slate-900">{formatCurrency(item.area * unit)}</td>
                                  </tr>
                                );
                              })}

                              {(env.finishes || []).length > 0 && (
                                <>
                                  <tr className="bg-slate-50 text-[9px] font-bold uppercase text-slate-400">
                                    <td colSpan={4} className="py-1 px-2">Acabamentos Especiais e Bordas</td>
                                  </tr>
                                  {(env.finishes || []).map((f) => {
                                    const unit = getFinishPricing(f, pricing.markupDivisor, registryItems).practicedUnitPrice;
                                    return (
                                      <tr key={f.id} className="text-slate-600 text-[11px]">
                                        <td className="py-1.5 px-2 uppercase">{f.description}</td>
                                        <td className="py-1.5 text-center">{f.linearMeters.toFixed(2)} ML</td>
                                        <td className="py-1.5 text-right">{formatCurrency(unit)}</td>
                                        <td className="py-1.5 text-right font-bold text-slate-800">{formatCurrency(f.linearMeters * unit)}</td>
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
                </div>
              </div>

              {/* 5.1 OBSERVAÇÕES IMPORTANTES DO ORÇAMENTO */}
              {quote.observations && quote.observations.trim().length > 0 && (
                <div className="bg-amber-50/70 rounded-xl p-4 border border-amber-200 space-y-1.5 shadow-2xs break-inside-avoid">
                  <div className="border-b border-amber-200/80 pb-1.5">
                    <span className="text-amber-800 font-bold text-[9.5px] uppercase tracking-wider block">Notas Específicas do Projeto</span>
                    <h3 className="text-xs font-bold text-slate-900 uppercase tracking-tight">Observações Importantes</h3>
                  </div>
                  <div className="text-[11px] text-slate-700 leading-relaxed whitespace-pre-wrap font-medium pt-0.5">
                    {quote.observations}
                  </div>
                </div>
              )}

              {/* 6. INVESTIMENTO DETALHADO (CLEAN & MODERNO) */}
              <div className="bg-slate-50 rounded-xl p-4 space-y-3 border border-slate-200 shadow-2xs break-inside-avoid">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-slate-200 pb-2.5">
                  <div>
                    <span className="text-emerald-800 font-bold text-[9.5px] uppercase tracking-wider block">Condições Comerciais</span>
                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-tight">Investimento Detalhado do Projeto</h3>
                  </div>
                  <div className="text-right">
                    <span className="text-[9px] text-slate-500 uppercase font-medium block">Valor do Investimento</span>
                    <span className="text-xl font-bold text-emerald-800">{formatCurrency(productsTotal)}</span>
                  </div>
                </div>

                {hasDiscount && (
                  <div className="bg-white rounded-lg p-3 border border-slate-200 space-y-1 text-xs">
                    <div className="flex justify-between items-center text-slate-600">
                      <span>Subtotal dos Itens</span>
                      <span className="font-semibold">{formatCurrency(totalBeforeDiscount)}</span>
                    </div>
                    <div className="flex justify-between items-center text-emerald-700 font-semibold">
                      <span>Desconto Concedido ({discountPercent.toFixed(1)}%)</span>
                      <span>- {formatCurrency(manualDiscount)}</span>
                    </div>
                    <div className="flex justify-between items-center text-slate-900 font-bold pt-1 border-t border-slate-100">
                      <span>Valor Final do Investimento</span>
                      <span>{formatCurrency(productsTotal)}</span>
                    </div>
                  </div>
                )}

                {/* CONDIÇÃO REAL DE PAGAMENTO */}
                <div className="bg-emerald-50/80 border border-emerald-200 p-3.5 rounded-xl text-center space-y-1">
                  <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                    {singleMethodTitle}
                  </span>
                  <div className="text-2xl font-bold text-emerald-950">{formatCurrency(productsTotal)}</div>
                  {isSplitPayment ? (
                    <p className="text-[11px] text-emerald-900 leading-snug max-w-lg mx-auto font-medium">
                      Entrada de <strong>{formatCurrency(entryAmount)}</strong> ({formatPercent(entryPercent)}% — {formatPartMethod(entryCard, entryAmount)}) na confirmação + Saldo de <strong>{formatCurrency(deliveryAmount)}</strong> ({formatPercent(deliveryPercent)}% — {formatPartMethod(deliveryCard, deliveryAmount)}) no ato da entrega e montagem.
                    </p>
                  ) : singleInstallments > 1 ? (
                    <p className="text-[11px] text-emerald-900 leading-snug max-w-md mx-auto font-medium">
                      {singleInstallments}x de <strong>{formatCurrency(productsTotal / singleInstallments)}</strong> no cartão de crédito.
                    </p>
                  ) : null}
                </div>

                {assemblyPrice > 0 && (
                  <div className="p-2.5 bg-amber-50/80 border border-amber-200 rounded-lg flex justify-between items-center text-xs text-amber-900">
                    <div>
                      <strong className="block font-bold text-[11px]">Serviço de Montagem & Instalação Inclusos</strong>
                      <span className="text-[10px] text-amber-700">Equipe técnica própria com frete e fixação inclusos.</span>
                    </div>
                    <span className="text-sm font-bold text-amber-950">{formatCurrency(assemblyPrice)}</span>
                  </div>
                )}
              </div>

            </div>

            {/* --------------------------------------------------------------------- */}
            {/* PÁGINA FINAL — SEGURANÇA + FECHAMENTO + POLÍTICAS COMPLETAS */}
            {/* --------------------------------------------------------------------- */}
            <div className="page-static-final space-y-3.5 pt-2">
              
              {/* 7. GARANTIA + PROCESSO */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
                <div className="border-b border-slate-200 pb-1.5">
                  <span className="text-emerald-700 font-bold text-[9px] uppercase tracking-wider block">Fluxo de Excelência</span>
                  <h3 className="text-sm font-bold text-slate-900 uppercase tracking-tight">Garantia & Processo de Trabalho</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {/* O QUE FAREMOS */}
                  <div className="space-y-1.5 bg-white p-3 rounded-lg border border-slate-200">
                    <h4 className="font-bold text-emerald-800 uppercase tracking-wider text-[11px] flex items-center gap-1">
                      <span>🤝 O que a Marmorize fará por você</span>
                    </h4>
                    <ul className="space-y-1 text-slate-700 font-medium text-[10px]">
                      <li className="flex items-start gap-1">
                        <span className="text-emerald-600 font-bold">1.</span>
                        <span>Agendamento imediato da medição técnica a laser no imóvel.</span>
                      </li>
                      <li className="flex items-start gap-1">
                        <span className="text-emerald-600 font-bold">2.</span>
                        <span>Seleção minuciosa e conferência das chapas no pátio.</span>
                      </li>
                      <li className="flex items-start gap-1">
                        <span className="text-emerald-600 font-bold">3.</span>
                        <span>Corte CNC, bisotado de bordas e impermeabilização.</span>
                      </li>
                      <li className="flex items-start gap-1">
                        <span className="text-emerald-600 font-bold">4.</span>
                        <span>Transporte protegido e montagem limpa e especializada.</span>
                      </li>
                    </ul>
                  </div>

                  {/* O QUE PRECISAMOS PARA INICIAR */}
                  <div className="space-y-1.5 bg-white p-3 rounded-lg border border-slate-200">
                    <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] flex items-center gap-1">
                      <span>📋 O que precisamos para iniciar</span>
                    </h4>
                    <ul className="space-y-1 text-slate-700 font-medium text-[10px]">
                      <li className="flex items-start gap-1">
                        <span className="text-slate-900 font-bold">1.</span>
                        <span>Confirmação e aceite formal desta proposta comercial.</span>
                      </li>
                      <li className="flex items-start gap-1">
                        <span className="text-slate-900 font-bold">2.</span>
                        <span>Confirmação do pagamento da entrada comercial.</span>
                      </li>
                      <li className="flex items-start gap-1">
                        <span className="text-slate-900 font-bold">3.</span>
                        <span>Disponibilização dos gabaritos de cubas e cooktop na medição.</span>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>

              {/* 7.1 DEPOIMENTOS (3 CARDS REAIS GOOGLE) */}
              <div className="space-y-2">
                <div className="flex justify-between items-end border-b border-slate-200 pb-1.5">
                  <div>
                    <span className="text-emerald-700 font-bold text-[9px] uppercase tracking-wider block">Prova Social Real</span>
                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-tight">Avaliações de Clientes Marmorize</h3>
                  </div>
                  <div className="flex items-center gap-1 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                    <span className="text-amber-500 font-bold text-xs">★ 4,8</span>
                    <span className="text-[9px] text-amber-800 font-semibold">(19 avaliações no Google)</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {/* CARD 1 */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5 shadow-2xs flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-1.5">
                          <div className="w-6 h-6 rounded-full bg-emerald-800 text-white font-bold text-[10px] flex items-center justify-center">
                            M
                          </div>
                          <span className="font-bold text-[11px] text-slate-900">Marta Rosa</span>
                        </div>
                        <span className="text-amber-400 text-[10px]">★★★★★</span>
                      </div>
                      <p className="text-[10px] text-slate-600 italic leading-tight">
                        "Felipe foi muito atencioso e prestativo, trabalho excelente. Foram feitos 6 cozinha, 7 banheiros e tudo ficou lindo!!"
                      </p>
                    </div>
                    <span className="text-[8px] text-slate-400 font-medium block pt-0.5 border-t border-slate-100">Avaliação via Google Reviews</span>
                  </div>

                  {/* CARD 2 */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5 shadow-2xs flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-1.5">
                          <div className="w-6 h-6 rounded-full bg-blue-800 text-white font-bold text-[10px] flex items-center justify-center">
                            A
                          </div>
                          <span className="font-bold text-[11px] text-slate-900">Ana Raquel</span>
                        </div>
                        <span className="text-amber-400 text-[10px]">★★★★★</span>
                      </div>
                      <p className="text-[10px] text-slate-600 italic leading-tight">
                        "Profissionalismo e qualidade! Atendimento e pós venda excelentes. Super recomendo."
                      </p>
                    </div>
                    <span className="text-[8px] text-slate-400 font-medium block pt-0.5 border-t border-slate-100">Avaliação via Google Reviews</span>
                  </div>

                  {/* CARD 3 */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5 shadow-2xs flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-1.5">
                          <div className="w-6 h-6 rounded-full bg-indigo-800 text-white font-bold text-[10px] flex items-center justify-center">
                            L
                          </div>
                          <span className="font-bold text-[11px] text-slate-900 truncate max-w-[100px]">Luana Carla</span>
                        </div>
                        <span className="text-amber-400 text-[10px]">★★★★★</span>
                      </div>
                      <p className="text-[10px] text-slate-600 italic leading-tight">
                        "Vendedores atentos, atenciosos e rápidos em enviar orçamento, acessíveis para dúvidas. Empresa de confiança."
                      </p>
                    </div>
                    <span className="text-[8px] text-slate-400 font-medium block pt-0.5 border-t border-slate-100">Avaliação via Google Reviews</span>
                  </div>
                </div>
              </div>

              {/* 8. CTA PRINCIPAL (CLEAN & MODERNO) */}
              <div className="bg-gradient-to-b from-emerald-50/70 to-slate-50 rounded-xl p-4 sm:p-5 border border-emerald-200 text-center space-y-2.5 break-inside-avoid shadow-2xs">
                <div className="space-y-0.5">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-800">
                    Fechamento do Projeto
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 uppercase tracking-tight">
                    Pronto para Transformar Seu Ambiente?
                  </h3>
                  <p className="text-[11px] text-slate-600 max-w-md mx-auto">
                    Clique no botão abaixo para confirmar a aprovação do seu orçamento {quoteCode} diretamente com o seu consultor técnico.
                  </p>
                </div>

                <a
                  href={getWhatsappUrl(whatsappMessageDoc1)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider px-6 py-2.5 rounded-xl transition-all shadow-xs active:scale-95"
                >
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
                  </svg>
                  <span>Aceitar esta proposta pelo WhatsApp</span>
                </a>

                {/* 9. VALIDADE */}
                <div className="pt-1 flex justify-center">
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider">
                    <span>⚡ Validade da proposta: 07 dias corridos</span>
                  </span>
                </div>
              </div>

              {/* 10. NORMAS E POLÍTICAS COMPLETAS (SEM CORTES) */}
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-[9.5px] text-slate-700 space-y-1.5 leading-relaxed break-inside-avoid">
                <h5 className="font-bold text-slate-900 uppercase text-[10px]">Normas Técnicas, Garantias Legais e Condições Executivas</h5>
                <div className="whitespace-pre-wrap font-normal text-slate-600">{companyData.policy}</div>
              </div>

              {/* 11. CAMPO DE ASSINATURAS (CLIENTE E VENDEDOR) */}
              <div className="pt-6 pb-2 break-inside-avoid space-y-5">
                <div className="border-t border-slate-200 pt-3 text-center">
                  <p className="text-[10px] text-slate-500 font-medium">
                    Declaro estar de acordo com as especificações, valores e condições estabelecidas nesta proposta comercial.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-8 pt-4">
                  {/* Assinatura do Cliente */}
                  <div className="text-center space-y-1.5">
                    <div className="border-b border-slate-900 w-full h-10 max-w-[260px] mx-auto"></div>
                    <p className="font-bold text-xs uppercase text-slate-900 tracking-tight">
                      {client?.name ? toTitleCase(client.name) : 'Assinatura do Cliente'}
                    </p>
                    <p className="text-[9px] font-semibold text-slate-500 uppercase tracking-wider">
                      Assinatura do Cliente {client?.document ? `• ${client.document}` : ''}
                    </p>
                  </div>

                  {/* Assinatura do Vendedor */}
                  <div className="text-center space-y-1.5">
                    <div className="border-b border-slate-900 w-full h-10 max-w-[260px] mx-auto"></div>
                    <p className="font-bold text-xs uppercase text-slate-900 tracking-tight">
                      {seller?.name || 'Consultor Comercial'}
                    </p>
                    <p className="text-[9px] font-semibold text-slate-500 uppercase tracking-wider">
                      Assinatura do Vendedor • {companyData?.name || 'Marmorize'}
                    </p>
                  </div>
                </div>

                <div className="flex justify-between items-center text-[9px] text-slate-400 font-medium px-4 pt-1">
                  <span>Local: {client?.addressDetails?.city ? `${client.addressDetails.city}${client.addressDetails.state ? ` - ${client.addressDetails.state}` : ''}` : '__________________________________'}</span>
                  <span>Data: _____ / _____ / _________</span>
                </div>
              </div>

              {/* RODAPÉ DO DOCUMENTO */}
              <div className="text-center text-[8px] text-slate-400 font-semibold uppercase tracking-widest pt-1">
                MARMORIZE SOLUÇÕES EM ROCHAS • Autenticado via ERP Granix Cloud
              </div>

            </div>

          </div>
        )}

        {/* ========================================================================= */}
        {/* DOCUMENTO 2 — ANEXO DE PARCERIA (ARQUITETO) — SEMPRE EXATAMENTE 1 PÁGINA */}
        {/* ========================================================================= */}
        {activeDoc === 'architect' && (
          <div id="printable-architect-doc" className="bg-white shadow-2xl rounded-2xl border border-slate-200 text-slate-800 font-sans p-5 sm:p-7">
            
            <div className="page-static-architect space-y-3.5">
              
              {/* 1. ABERTURA CLEAN */}
              <div className="bg-gradient-to-r from-slate-50 via-white to-emerald-50/40 rounded-2xl p-5 border border-slate-200 space-y-3 shadow-2xs">
                <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                  <div className="flex items-center space-x-2.5">
                    {companyData.logo ? (
                      <div className="h-9 max-w-[140px] bg-white rounded-lg p-1 shadow-2xs flex items-center justify-center border border-slate-200">
                        <img
                          src={companyData.logo}
                          alt={companyData.name || "Marmorize"}
                          className="max-h-full max-w-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                    ) : (
                      <div className="w-7 h-7 bg-emerald-600 rounded-lg flex items-center justify-center font-bold text-white text-sm">
                        M
                      </div>
                    )}
                    <span className="font-bold text-xs uppercase tracking-wider text-slate-900">MARMORIZE PARCERIAS</span>
                  </div>
                  <span className="bg-emerald-50 text-emerald-800 font-bold text-[9px] uppercase tracking-wider px-2.5 py-0.5 rounded-full border border-emerald-200">
                    Exclusivo para Arquiteto / Especificador
                  </span>
                </div>

                <div className="space-y-0.5">
                  <span className="text-[9px] text-emerald-800 font-bold uppercase tracking-widest block">
                    Termo de Relacionamento Técnico
                  </span>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 uppercase tracking-tight">
                    Anexo de Parceria — {activeArchitect?.name || 'Especificador Técnico'}
                  </h2>
                  <p className="text-xs text-slate-600 pt-0.5">
                    Documento de alinhamento técnico e condições de parceria referente ao projeto do cliente <strong className="text-slate-900">{toTitleCase(client?.name) || 'Cliente'}</strong> (Orçamento {quoteCode}).
                  </p>
                </div>
              </div>

              {/* 2. BENEFÍCIOS DA PARCERIA */}
              <div className="space-y-2">
                <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                  Benefícios Exclusivos da Parceria Marmorize
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-0.5">
                    <span className="text-sm">⏱️</span>
                    <h4 className="font-bold text-slate-900 text-[11px] uppercase">Agenda Prioritária de Obra</h4>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      Prioridade no agendamento de medições a laser e montagem final na sua obra.
                    </p>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-0.5">
                    <span className="text-sm">🔬</span>
                    <h4 className="font-bold text-slate-900 text-[11px] uppercase">Suporte em Especificação & Amostras</h4>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      Acesso imediato a caixa de amostras físicas de mármores e lâminas para reuniões.
                    </p>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-0.5">
                    <span className="text-sm">📚</span>
                    <h4 className="font-bold text-slate-900 text-[11px] uppercase">Viabilidade Técnica</h4>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      Avaliação técnica detalhada de detalhes construtivos e apoios de bancadas.
                    </p>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-0.5">
                    <span className="text-sm">📸</span>
                    <h4 className="font-bold text-slate-900 text-[11px] uppercase">Co-Marketing & Portfólio</h4>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      Divulgação do projeto finalizado com créditos e marcações do seu escritório.
                    </p>
                  </div>
                </div>
              </div>

              {/* 3. BLOCO CONDICIONAL DE COMISSÃO (CLEAN) */}
              {hasCommission ? (
                <div className="bg-emerald-50/90 text-emerald-950 p-4 rounded-xl border border-emerald-300 space-y-1.5 shadow-2xs">
                  <div className="flex justify-between items-center">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-emerald-800 block">
                      Retribuição por Indicação (RT)
                    </span>
                    <span className="bg-emerald-600 text-white font-bold text-[8px] px-2 py-0.5 rounded-full uppercase">
                      Ativa
                    </span>
                  </div>
                  <div className="text-lg font-bold text-emerald-950">
                    Comissão de {commissionRate}% sobre o valor fechado do projeto.
                  </div>
                  <p className="text-xs text-emerald-800">
                    Referente à especificação e indicação técnica do projeto <strong>{toTitleCase(client?.name) || 'Cliente'}</strong>.
                  </p>
                  <div className="pt-1.5 border-t border-emerald-200 flex justify-between items-center text-xs text-emerald-800">
                    <span>Valor estimado da comissão sobre este orçamento:</span>
                    <strong className="text-sm font-bold text-emerald-900">
                      {formatCurrency(productsTotal * (commissionRate / 100))}
                    </strong>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-slate-600 text-xs text-center italic">
                  🤝 Parceria Institucional Ativa — Apoio técnico direto e atendimento prioritário para especificação do projeto.
                </div>
              )}

              {/* 4. GALERIA DE PROJETOS COM ARQUITETOS PARCEIROS (CLEAN) */}
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3 shadow-2xs">
                <div className="space-y-0.5">
                  <h4 className="font-bold text-xs uppercase text-slate-900">Portfólio de Projetos em Parceria</h4>
                  <p className="text-[10px] text-slate-600">Veja imagens de cases desenvolvidos em conjunto com escritórios parceiros.</p>
                </div>
                
                <a
                  href={LINK_GALERIA_FOTOS}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] uppercase tracking-wider px-3.5 py-2 rounded-xl transition-all shadow-xs active:scale-95"
                >
                  <span>📷 Ver Galeria</span>
                </a>
              </div>

              {/* 5. CANAL DE CONTATO PRIORITÁRIO */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2.5">
                <div className="border-b border-slate-200 pb-1">
                  <span className="text-[9px] font-black uppercase tracking-widest text-emerald-700 block">Atendimento Dedicado</span>
                  <h4 className="text-xs font-black text-slate-900 uppercase">Canal Direto de Parcerias Técnicas</h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-[8px] text-slate-400 uppercase font-bold block">Consultor Responsável por Parcerias</span>
                    <strong className="text-slate-900 font-bold">{seller?.name || 'Tharley — Marmorize'}</strong>
                  </div>

                  <div>
                    <span className="text-[8px] text-slate-400 uppercase font-bold block">Contato Exclusivo</span>
                    <strong className="text-emerald-700 font-extrabold">(82) 99994-7714 • contato@marmorize.com</strong>
                  </div>
                </div>

                <div className="pt-1 flex justify-center">
                  <a
                    href={getWhatsappUrl(whatsappMessageDoc2)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold uppercase tracking-wider px-4 py-2 rounded-xl transition-all shadow-xs active:scale-95"
                  >
                    <span>💬 Falar com Equipe de Parcerias</span>
                  </a>
                </div>
              </div>

              {/* RODAPÉ DO ANEXO */}
              <div className="text-center text-[8px] text-slate-400 font-semibold uppercase tracking-widest pt-2 border-t border-slate-200">
                MARMORIZE • Anexo de Parceria Técnica • Documento Estritamente Confidencial
              </div>

            </div>

          </div>
        )}

      </div>
    </div>
  );
};

export default ProfessionalProposal;
