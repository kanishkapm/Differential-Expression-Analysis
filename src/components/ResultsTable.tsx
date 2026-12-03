import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Search } from 'lucide-react';
import type { DEResultRow } from '../types/de';

interface ResultsTableProps {
  results: DEResultRow[];
  selectedGene: string;
  onSelectGene: (geneId: string) => void;
}

type FilterMode = 'all' | 'significant' | 'up' | 'down';
type SortKey = 'geneId' | 'logFC' | 'logCPM' | 'F' | 'PValue' | 'FDR';

export const ResultsTable: React.FC<ResultsTableProps> = ({
  results,
  selectedGene,
  onSelectGene,
}) => {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortKey, setSortKey] = useState<SortKey>('FDR');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(0);
  const pageSize = 20;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return results
      .filter((r) => {
        if (q && !r.geneId.toLowerCase().includes(q)) return false;
        if (filterMode === 'significant') return r.FDR < 0.05;
        if (filterMode === 'up') return r.FDR < 0.05 && r.logFC > 0;
        if (filterMode === 'down') return r.FDR < 0.05 && r.logFC < 0;
        return true;
      })
      .sort((a, b) => {
        const dir = sortAsc ? 1 : -1;
        if (sortKey === 'geneId') return a.geneId.localeCompare(b.geneId) * dir;
        return (a[sortKey] - b[sortKey]) * dir;
      });
  }, [results, query, filterMode, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key === 'geneId' || key === 'PValue' || key === 'FDR');
    }
    setPage(0);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Differential Expression Results Table
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any row to inspect that gene in the Box &amp; Violin plots ({filtered.length} matching genes)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Search GeneID..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-800 w-44 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>

          <select
            value={filterMode}
            onChange={(e) => {
              setFilterMode(e.target.value as FilterMode);
              setPage(0);
            }}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
            aria-label="Filter differential expression results"
          >
            <option value="all">All Genes</option>
            <option value="significant">Significant (FDR &lt; 0.05)</option>
            <option value="up">Up-regulated (FDR &lt; 0.05)</option>
            <option value="down">Down-regulated (FDR &lt; 0.05)</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              {(
                [
                  ['geneId', 'GeneID'],
                  ['logFC', 'logFC'],
                  ['logCPM', 'logCPM'],
                  ['F', 'F'],
                  ['PValue', 'PValue'],
                  ['FDR', 'FDR'],
                ] as [SortKey, string][]
              ).map(([key, label]) => (
                <th key={key} className="px-4 py-2.5 font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort(key)}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    {label}
                    <ArrowDownUp className="w-3 h-3 text-slate-400" />
                  </button>
                </th>
              ))}
              <th className="px-4 py-2.5 font-semibold">Direction</th>
              <th className="px-4 py-2.5 font-semibold">Significance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pageRows.map((row) => {
              const isSelected = row.geneId === selectedGene;
              return (
                <tr
                  key={row.geneId}
                  onClick={() => onSelectGene(row.geneId)}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? 'bg-sky-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                    {row.geneId}
                  </td>
                  <td
                    className={`px-4 py-2.5 font-mono ${
                      row.logFC > 0 ? 'text-red-600' : 'text-blue-600'
                    }`}
                  >
                    {row.logFC.toFixed(3)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {row.logCPM.toFixed(3)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {row.F.toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {row.PValue.toExponential(2)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {row.FDR.toExponential(2)}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-medium ${
                        row.direction === 'Up'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {row.direction}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-medium ${
                        row.significance === 'Significant'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {row.significance}
                    </span>
                  </td>
                </tr>
              );
            })}
            {pageRows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  No genes match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 bg-slate-50/40">
        <span>
          Page {currentPage + 1} of {totalPages}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentPage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="px-2.5 py-1 border border-slate-200 rounded-md bg-white disabled:opacity-40 cursor-pointer disabled:cursor-default"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={currentPage >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            className="px-2.5 py-1 border border-slate-200 rounded-md bg-white disabled:opacity-40 cursor-pointer disabled:cursor-default"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
};
