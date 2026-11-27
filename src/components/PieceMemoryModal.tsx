import React, { useMemo, useState } from 'react';
import { CompanyData, Material, Quote } from '../types';

interface PieceMemoryModalProps {
  quote: Quote;
  materials: Material[];
  clientName?: string;
  sellerName?: string;
  deliveryDate?: string;
  companyData?: Partial<CompanyData>;
  onClose: () => void;
}

interface CutRow {
  id: string;
  envName: string;
  itemDescription: string;
  materialId: string;
  materialName: string;
  pieceLabel: string;
  componentName: string;
  length: number;
  width: number;
  quantity: number;
  area: number;
  isComposed: boolean;
}

const PieceMemoryModal: React.FC<PieceMemoryModalProps> = ({
  quote,
  materials,
  clientName,
  sellerName,
  deliveryDate,
  companyData,
  onClose,
}) => {
  const [groupBy, setGroupBy] = useState<'environment' | 'material'>('environment');
  const [searchTerm, setSearchTerm] = useState('');

  const getMaterialName = (materialId: string) => {
    return materials.find((m) => m.id === materialId)?.name || 'Material não especificado';
  };

  // Construção normalizada de todos os recortes / composições do orçamento
  const allCuts = useMemo<CutRow[]>(() => {
    const rows: CutRow[] = [];
    (quote.environments || []).forEach((env) => {
      (env.items || []).forEach((item) => {
        const materialName = getMaterialName(item.materialId);
        const pieces = item.pieces || [];

        if (pieces.length === 0) {
          rows.push({
            id: `${item.id}-fallback`,
            envName: env.name || 'Ambiente Geral',
            itemDescription: item.description || 'Item Técnico',
            materialId: item.materialId || 'unselected',
            materialName,
            pieceLabel: 'Área consolidada',
            componentName: 'Medida geral do item',
            length: 0,
            width: 0,
            quantity: 1,
            area: Number(item.area || 0),
            isComposed: false,
          });
          return;
        }

        pieces.forEach((piece, pIdx) => {
          const pieceLabel = pieces.length > 1 ? `Peça ${pIdx + 1}` : 'Peça única';
          const comps = piece.compositionItems || [];

          if (comps.length > 0) {
            comps.forEach((comp, cIdx) => {
              rows.push({
                id: `${piece.id}-${comp.id || cIdx}`,
                envName: env.name || 'Ambiente Geral',
                itemDescription: item.description || 'Item Técnico',
                materialId: item.materialId || 'unselected',
                materialName,
                pieceLabel,
                componentName: comp.description || `Componente ${cIdx + 1}`,
                length: Number(comp.length || 0),
                width: Number(comp.width || 0),
                quantity: Number(comp.quantity || 1),
                area: Number(comp.area || 0),
                isComposed: true,
              });
            });
          } else {
            rows.push({
              id: piece.id || `${item.id}-p-${pIdx}`,
              envName: env.name || 'Ambiente Geral',
              itemDescription: item.description || 'Item Técnico',
              materialId: item.materialId || 'unselected',
              materialName,
              pieceLabel,
              componentName: pieces.length > 1 ? `Peça ${pIdx + 1} (Medida direta)` : 'Peça inteira (Medida direta)',
              length: Number(piece.length || 0),
              width: Number(piece.width || 0),
              quantity: 1,
              area: Number(piece.area || 0),
              isComposed: false,
            });
          }
        });
      });
    });
    return rows;
  }, [quote.environments, materials]);

  // Resumo por material para pedido de chapas (área líquida + 10% de perda técnica)
  const materialSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        materialId: string;
        materialName: string;
        netArea: number;
        areaWithLoss: number;
        cutCount: number;
      }
    >();

    (quote.environments || []).forEach((env) => {
      (env.items || []).forEach((item) => {
        const key = item.materialId || 'unselected';
        const materialName = getMaterialName(item.materialId);
        if (!map.has(key)) {
          map.set(key, {
            materialId: key,
            materialName,
            netArea: 0,
            areaWithLoss: 0,
            cutCount: 0,
          });
        }
        const entry = map.get(key)!;
        const itemArea = Number(item.area || 0);
        entry.netArea += itemArea;
        entry.areaWithLoss = entry.netArea * 1.1;

        const pieces = item.pieces || [];
        if (pieces.length === 0) {
          entry.cutCount += 1;
        } else {
          pieces.forEach((p) => {
            if (p.compositionItems && p.compositionItems.length > 0) {
              entry.cutCount += p.compositionItems.reduce((acc, c) => acc + (Number(c.quantity) || 1), 0);
            } else {
              entry.cutCount += 1;
            }
          });
        }
      });
    });

    return Array.from(map.values()).sort((a, b) => b.netArea - a.netArea);
  }, [quote.environments, materials]);

  const totalNetArea = useMemo(
    () => materialSummary.reduce((acc, m) => acc + m.netArea, 0),
    [materialSummary]
  );
  const totalWithLoss = totalNetArea * 1.1;
  const totalCutUnits = useMemo(
    () => materialSummary.reduce((acc, m) => acc + m.cutCount, 0),
    [materialSummary]
  );

  const normalizedQuery = searchTerm.trim().toLowerCase();

  // Ambientes filtrados para modo "Por Ambiente"
  const filteredEnvironments = useMemo(() => {
    return (quote.environments || [])
      .map((env) => {
        const envMatches = normalizedQuery ? (env.name || '').toLowerCase().includes(normalizedQuery) : true;
        const items = (env.items || []).filter((item) => {
          if (!normalizedQuery || envMatches) return true;
          const matName = getMaterialName(item.materialId).toLowerCase();
          if ((item.description || '').toLowerCase().includes(normalizedQuery)) return true;
          if (matName.includes(normalizedQuery)) return true;
          return (item.pieces || []).some((p) =>
            (p.compositionItems || []).some((c) => (c.description || '').toLowerCase().includes(normalizedQuery))
          );
        });
        const finishes = (env.finishes || []).filter(
          (f) => !normalizedQuery || envMatches || (f.description || '').toLowerCase().includes(normalizedQuery)
        );
        const services = (env.services || []).filter(
          (s) => !normalizedQuery || envMatches || (s.description || '').toLowerCase().includes(normalizedQuery)
        );

        return {
          ...env,
          items,
          finishes,
          services,
        };
      })
      .filter((env) => env.items.length > 0 || env.finishes.length > 0 || env.services.length > 0);
  }, [quote.environments, normalizedQuery, materials]);

  // Grupos filtrados para modo "Por Material"
  const filteredMaterialGroups = useMemo(() => {
    const filtered = allCuts.filter((row) => {
      if (!normalizedQuery) return true;
      return (
        row.materialName.toLowerCase().includes(normalizedQuery) ||
        row.envName.toLowerCase().includes(normalizedQuery) ||
        row.itemDescription.toLowerCase().includes(normalizedQuery) ||
        row.componentName.toLowerCase().includes(normalizedQuery)
      );
    });

    const map = new Map<string, { materialName: string; rows: CutRow[]; netArea: number }>();
    filtered.forEach((row) => {
      if (!map.has(row.materialName)) {
        map.set(row.materialName, { materialName: row.materialName, rows: [], netArea: 0 });
      }
      const group = map.get(row.materialName)!;
      group.rows.push(row);
      group.netArea += row.area;
    });

    return Array.from(map.values()).sort((a, b) => b.netArea - a.netArea);
  }, [allCuts, normalizedQuery]);

  const allFinishes = useMemo(
    () =>
      (quote.environments || []).flatMap((env) =>
        (env.finishes || []).map((f) => ({ ...f, envName: env.name || 'Ambiente Geral' }))
      ),
    [quote.environments]
  );

  const allServices = useMemo(
    () =>
      (quote.environments || []).flatMap((env) =>
        (env.services || []).map((s) => ({ ...s, envName: env.name || 'Ambiente Geral' }))
      ),
    [quote.environments]
  );

  const formatMeasure = (val: number) => (val > 0 ? `${val.toFixed(2)} m` : '—');
  const formatDelivery = (dateStr?: string) => {
    if (!dateStr) return null;
    try {
      const normalized = dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00`;
      const parsed = new Date(normalized);
      if (isNaN(parsed.getTime())) return dateStr;
      return parsed.toLocaleDateString('pt-BR');
    } catch {
      return dateStr;
    }
  };

  const quoteCode = quote.id.toUpperCase().startsWith('ORC-')
    ? quote.id.toUpperCase()
    : `ORC-${quote.id.slice(-6).toUpperCase()}`;

  const deliveryFormatted = formatDelivery(deliveryDate || quote.deliveryDate);

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-[350] overflow-y-auto p-3 sm:p-6">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #piece-memory-print, #piece-memory-print * { visibility: visible; }
          #piece-memory-print {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0 !important;
            padding: 12px !important;
            border: none !important;
            box-shadow: none !important;
            background: #ffffff !important;
          }
          .no-print { display: none !important; }
          .print-break-avoid { break-inside: avoid; page-break-inside: avoid; }
        }
      `}</style>

      <div className="max-w-5xl mx-auto mb-16">
        {/* Barra Superior de Ações (no-print) */}
        <div className="no-print sticky top-2 z-20 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-3 text-white shadow-lg border border-slate-800">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
              Memória de Cálculo e Construção das Peças
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 mt-0.5">
              <span className="font-mono">{quoteCode}</span>
              {clientName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[220px]">{clientName}</span>
                </>
              )}
              {sellerName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{sellerName}</span>
                </>
              )}
              {deliveryFormatted && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Entrega: {deliveryFormatted}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              <span>Imprimir Ficha</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border border-slate-700"
            >
              Fechar
            </button>
          </div>
        </div>

        {/* Documento Principal (Tela + Impressão A4) */}
        <div
          id="piece-memory-print"
          className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-8 space-y-6 text-left text-slate-900"
        >
          {/* Cabeçalho da Ficha Técnica */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500">
                {companyData?.name || 'Granix'} · Ficha Técnica de Construção e Pedido de Material
              </p>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {clientName || 'Cliente do Projeto'}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>Orçamento {quoteCode}</span>
                {sellerName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Vendedor: {sellerName}</span>
                  </>
                )}
                {deliveryFormatted && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Previsão de entrega: {deliveryFormatted}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>Emissão: {new Date().toLocaleDateString('pt-BR')}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 sm:text-right shrink-0 pt-2 sm:pt-0">
              <div>
                <p className="text-[11px] font-medium text-slate-500">Recortes</p>
                <p className="text-lg font-bold text-slate-900 font-mono tabular-nums">{totalCutUnits}</p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500">Área Líquida</p>
                <p className="text-lg font-bold text-slate-900 font-mono tabular-nums">{totalNetArea.toFixed(3)} m²</p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-emerald-700">Com 10% Perda</p>
                <p className="text-lg font-bold text-emerald-700 font-mono tabular-nums">{totalWithLoss.toFixed(3)} m²</p>
              </div>
            </div>
          </div>

          {/* Resumo por Material para Pedido de Chapas */}
          {materialSummary.length > 0 && (
            <section className="space-y-2.5 print-break-avoid">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Resumo por Material para Pedido de Chapa</h3>
                <span className="text-xs text-slate-500">
                  {materialSummary.length} {materialSummary.length === 1 ? 'material' : 'materiais'}
                </span>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-4">Material</th>
                      <th className="py-2.5 px-4 text-right">Recortes</th>
                      <th className="py-2.5 px-4 text-right">Área Líquida</th>
                      <th className="py-2.5 px-4 text-right text-emerald-800">Sugestão Pedido (+10% perda)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {materialSummary.map((mat) => (
                      <tr key={mat.materialId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{mat.materialName}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">{mat.cutCount}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-800">
                          {mat.netArea.toFixed(3)} m²
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                          {mat.areaWithLoss.toFixed(3)} m²
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Controles de Agrupamento e Busca (no-print) */}
          <div className="no-print flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setGroupBy('environment')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  groupBy === 'environment'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Por Ambiente (Conferência)
              </button>
              <button
                type="button"
                onClick={() => setGroupBy('material')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  groupBy === 'material'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Por Material (Plano de Chapa)
              </button>
            </div>

            <div className="relative flex-1 sm:max-w-xs">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar ambiente, material ou peça..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-3 pr-8 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs px-1"
                  title="Limpar busca"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Conteúdo Principal */}
          {(quote.environments || []).length === 0 ? (
            <div className="py-12 px-6 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50 space-y-2">
              <p className="text-sm font-semibold text-slate-700">Nenhuma peça cadastrada neste orçamento</p>
              <p className="text-xs text-slate-500">
                Quando um orçamento possuir ambientes, peças e composições lançadas, toda a construção técnica aparecerá aqui.
              </p>
            </div>
          ) : groupBy === 'environment' ? (
            filteredEnvironments.length === 0 ? (
              <div className="py-10 px-6 text-center border border-slate-200 rounded-xl space-y-3">
                <p className="text-sm font-medium text-slate-600">
                  Nenhum ambiente, material ou peça encontrado para "{searchTerm}".
                </p>
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                >
                  Limpar busca
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {filteredEnvironments.map((env) => {
                  const envArea = (env.items || []).reduce((acc, it) => acc + Number(it.area || 0), 0);
                  return (
                    <section key={env.id} className="space-y-3 pt-2 border-t border-slate-200 first:border-t-0 first:pt-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-base font-bold text-slate-900">{env.name || 'Ambiente Geral'}</h3>
                        <div className="text-xs text-slate-500 flex items-center gap-2 font-mono tabular-nums">
                          <span>{env.items.length} {env.items.length === 1 ? 'item' : 'itens'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-800">Total: {envArea.toFixed(3)} m²</span>
                        </div>
                      </div>

                      <div className="space-y-4">
                        {env.items.map((item) => {
                          const materialName = getMaterialName(item.materialId);
                          const pieces = item.pieces || [];

                          return (
                            <div
                              key={item.id}
                              className="border border-slate-200 rounded-lg overflow-hidden print-break-avoid"
                            >
                              <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <h4 className="text-xs font-bold text-slate-900">
                                    {item.description || 'Item Técnico'}
                                  </h4>
                                  <p className="text-[11px] text-slate-500">Material: {materialName}</p>
                                </div>
                                <div className="text-right font-mono tabular-nums">
                                  <span className="text-[11px] text-slate-500 mr-2">Área Total</span>
                                  <span className="text-xs font-bold text-slate-900">{Number(item.area || 0).toFixed(3)} m²</span>
                                </div>
                              </div>

                              <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 bg-white">
                                      <th className="py-2 px-4">Componente / Peça</th>
                                      <th className="py-2 px-4 text-right w-32">Comprimento</th>
                                      <th className="py-2 px-4 text-right w-28">Largura</th>
                                      <th className="py-2 px-4 text-right w-20">Qtd</th>
                                      <th className="py-2 px-4 text-right w-28">Subtotal</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {pieces.length === 0 ? (
                                      <tr>
                                        <td className="py-2.5 px-4 text-slate-600">Medida consolidada (sem sub-peças)</td>
                                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">—</td>
                                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">—</td>
                                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">1</td>
                                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                                          {Number(item.area || 0).toFixed(3)} m²
                                        </td>
                                      </tr>
                                    ) : (
                                      pieces.map((piece, pIdx) => {
                                        const comps = piece.compositionItems || [];
                                        if (comps.length > 0) {
                                          return (
                                            <React.Fragment key={piece.id || pIdx}>
                                              {pieces.length > 1 && (
                                                <tr className="bg-slate-50/70">
                                                  <td colSpan={5} className="py-1.5 px-4 text-[11px] font-semibold text-slate-600">
                                                    Peça {pIdx + 1} · Subtotal da peça: <span className="font-mono tabular-nums">{Number(piece.area || 0).toFixed(3)} m²</span>
                                                  </td>
                                                </tr>
                                              )}
                                              {comps.map((comp, cIdx) => (
                                                <tr key={comp.id || cIdx} className="hover:bg-slate-50/60">
                                                  <td className="py-2 px-4 font-medium text-slate-800">
                                                    {comp.description || `Componente ${cIdx + 1}`}
                                                  </td>
                                                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                                                    {formatMeasure(Number(comp.length || 0))}
                                                  </td>
                                                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                                                    {formatMeasure(Number(comp.width || 0))}
                                                  </td>
                                                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                                                    {comp.quantity || 1}
                                                  </td>
                                                  <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                                                    {Number(comp.area || 0).toFixed(3)} m²
                                                  </td>
                                                </tr>
                                              ))}
                                            </React.Fragment>
                                          );
                                        }

                                        return (
                                          <tr key={piece.id || pIdx} className="hover:bg-slate-50/60">
                                            <td className="py-2 px-4 font-medium text-slate-800">
                                              {pieces.length > 1 ? `Peça ${pIdx + 1} (Medida direta)` : 'Peça inteira (Medida direta)'}
                                            </td>
                                            <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                                              {formatMeasure(Number(piece.length || 0))}
                                            </td>
                                            <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                                              {formatMeasure(Number(piece.width || 0))}
                                            </td>
                                            <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">1</td>
                                            <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                                              {Number(piece.area || 0).toFixed(3)} m²
                                            </td>
                                          </tr>
                                        );
                                      })
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          );
                        })}

                        {(env.finishes.length > 0 || env.services.length > 0) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 print-break-avoid">
                            {env.finishes.length > 0 && (
                              <div className="border border-slate-200 rounded-lg p-3.5 space-y-2">
                                <p className="text-xs font-semibold text-slate-700">Acabamentos — {env.name}</p>
                                <div className="divide-y divide-slate-100 text-xs">
                                  {env.finishes.map((f) => (
                                    <div key={f.id} className="py-1.5 flex items-center justify-between gap-3">
                                      <span className="text-slate-700">{f.description}</span>
                                      <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                                        {Number(f.linearMeters || 0).toFixed(2)} {f.unit || 'ML'}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {env.services.length > 0 && (
                              <div className="border border-slate-200 rounded-lg p-3.5 space-y-2">
                                <p className="text-xs font-semibold text-slate-700">Mercadorias e Acessórios — {env.name}</p>
                                <div className="divide-y divide-slate-100 text-xs">
                                  {env.services.map((s) => (
                                    <div key={s.id} className="py-1.5 flex items-center justify-between gap-3">
                                      <span className="text-slate-700">{s.description}</span>
                                      <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                                        {s.quantity} UND
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            )
          ) : filteredMaterialGroups.length === 0 ? (
            <div className="py-10 px-6 text-center border border-slate-200 rounded-xl space-y-3">
              <p className="text-sm font-medium text-slate-600">
                Nenhum recorte encontrado para "{searchTerm}".
              </p>
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
              >
                Limpar busca
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {filteredMaterialGroups.map((group) => (
                <section
                  key={group.materialName}
                  className="border border-slate-200 rounded-lg overflow-hidden print-break-avoid"
                >
                  <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{group.materialName}</h3>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                      <span className="text-slate-600">Líquido: <strong className="text-slate-900">{group.netArea.toFixed(3)} m²</strong></span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-emerald-700 font-semibold">c/ 10% Perda: {(group.netArea * 1.1).toFixed(3)} m²</span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 bg-white">
                          <th className="py-2 px-4">Ambiente / Item</th>
                          <th className="py-2 px-4">Componente / Peça</th>
                          <th className="py-2 px-4 text-right w-28">Comp.</th>
                          <th className="py-2 px-4 text-right w-24">Larg.</th>
                          <th className="py-2 px-4 text-right w-16">Qtd</th>
                          <th className="py-2 px-4 text-right w-28">Área</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {group.rows.map((row) => (
                          <tr key={row.id} className="hover:bg-slate-50/60">
                            <td className="py-2 px-4">
                              <span className="text-[11px] text-slate-400 block leading-tight">{row.envName}</span>
                              <span className="font-semibold text-slate-900">{row.itemDescription}</span>
                            </td>
                            <td className="py-2 px-4 text-slate-700 font-medium">{row.componentName}</td>
                            <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                              {formatMeasure(row.length)}
                            </td>
                            <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                              {formatMeasure(row.width)}
                            </td>
                            <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                              {row.quantity}
                            </td>
                            <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {row.area.toFixed(3)} m²
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}

              {(allFinishes.length > 0 || allServices.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 print-break-avoid">
                  {allFinishes.length > 0 && (
                    <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                      <h4 className="text-xs font-bold text-slate-900">Todos os Acabamentos</h4>
                      <div className="divide-y divide-slate-100 text-xs">
                        {allFinishes.map((f, idx) => (
                          <div key={`${f.id}-${idx}`} className="py-1.5 flex items-center justify-between gap-3">
                            <div>
                              <span className="text-[11px] text-slate-400 block leading-tight">{f.envName}</span>
                              <span className="text-slate-700">{f.description}</span>
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                              {Number(f.linearMeters || 0).toFixed(2)} {f.unit || 'ML'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {allServices.length > 0 && (
                    <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                      <h4 className="text-xs font-bold text-slate-900">Mercadorias e Acessórios</h4>
                      <div className="divide-y divide-slate-100 text-xs">
                        {allServices.map((s, idx) => (
                          <div key={`${s.id}-${idx}`} className="py-1.5 flex items-center justify-between gap-3">
                            <div>
                              <span className="text-[11px] text-slate-400 block leading-tight">{s.envName}</span>
                              <span className="text-slate-700">{s.description}</span>
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                              {s.quantity} UND
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Observações do Orçamento */}
          {quote.observations && quote.observations.trim().length > 0 && (
            <section className="pt-4 border-t border-slate-200 space-y-1.5 print-break-avoid">
              <h4 className="text-xs font-bold text-slate-900">Observações do Orçamento</h4>
              <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">{quote.observations}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

export default PieceMemoryModal;
