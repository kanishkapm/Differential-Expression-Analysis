import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Code2,
  Copy,
  Download,
  FileSpreadsheet,
  Flame,
  SlidersHorizontal,
  Table2,
  Upload,
} from 'lucide-react';
import { BUILT_IN_DATASETS } from './data/sampleDataset';
import shinyAppCode from '../shiny/app.R?raw';
import shinyRenvLock from '../shiny/renv.lock?raw';
import type { CountMatrix, SampleMetadataRow } from './types/de';
import {
  generateDefaultMetadata,
  parseCountMatrix,
  parseMetadataCSV,
  runDifferentialExpressionAnalysis,
  serializeMetadataCSV,
  serializeResultsCSV,
} from './utils/differentialExpression';
import { VolcanoPlot } from './components/plots/VolcanoPlot';
import { HeatmapPlot } from './components/plots/HeatmapPlot';
import { PCAPlot } from './components/plots/PCAPlot';
import { MAPlot } from './components/plots/MAPlot';
import { GeneDistributionPlots } from './components/plots/GeneDistributionPlots';
import { GeneScatterPlot } from './components/plots/GeneScatterPlot';
import { ResultsTable } from './components/ResultsTable';

type ActiveTab = 'plots' | 'heatmap' | 'table' | 'samples' | 'shiny';

function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function App() {
  const initialDataset = BUILT_IN_DATASETS[0];

  const [selectedPresetId, setSelectedPresetId] = useState<string>(initialDataset.id);
  const [sourceLabel, setSourceLabel] = useState<string>(initialDataset.label);
  const [countMatrix, setCountMatrix] = useState<CountMatrix>(() =>
    parseCountMatrix(initialDataset.countMatrixTSV)
  );
  const [metadata, setMetadata] = useState<SampleMetadataRow[]>(() =>
    parseMetadataCSV(initialDataset.metadataCSV)
  );
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [pCutoff, setPCutoff] = useState<number>(0.05);
  const [fcCutoff, setFcCutoff] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<ActiveTab>('plots');
  const [copiedShiny, setCopiedShiny] = useState(false);

  const [selectedGene, setSelectedGene] = useState<string>('');
  const [scatterGene1, setScatterGene1] = useState<string>('');
  const [scatterGene2, setScatterGene2] = useState<string>('');

  const { analysis, analysisError } = useMemo(() => {
    try {
      const res = runDifferentialExpressionAnalysis(countMatrix, metadata);
      return { analysis: res, analysisError: null };
    } catch (err) {
      return {
        analysis: null,
        analysisError: err instanceof Error ? err.message : 'Failed to run analysis.',
      };
    }
  }, [countMatrix, metadata]);

  const effectiveGene = useMemo(() => {
    if (!analysis) return '';
    if (selectedGene && analysis.filteredGeneIds.includes(selectedGene)) return selectedGene;
    return analysis.results[0]?.geneId ?? analysis.filteredGeneIds[0] ?? '';
  }, [analysis, selectedGene]);

  const effectiveGene1 = useMemo(() => {
    if (!analysis) return '';
    if (scatterGene1 && analysis.filteredGeneIds.includes(scatterGene1)) return scatterGene1;
    return analysis.results[0]?.geneId ?? analysis.filteredGeneIds[0] ?? '';
  }, [analysis, scatterGene1]);

  const effectiveGene2 = useMemo(() => {
    if (!analysis) return '';
    if (scatterGene2 && analysis.filteredGeneIds.includes(scatterGene2)) return scatterGene2;
    return (
      analysis.results[1]?.geneId ??
      analysis.filteredGeneIds[1] ??
      analysis.filteredGeneIds[0] ??
      ''
    );
  }, [analysis, scatterGene2]);

  const handleLoadPreset = (presetId: string) => {
    const preset = BUILT_IN_DATASETS.find((d) => d.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setSourceLabel(preset.label);
    setUploadError(null);
    setCountMatrix(parseCountMatrix(preset.countMatrixTSV));
    setMetadata(parseMetadataCSV(preset.metadataCSV));
    setSelectedGene('');
    setScatterGene1('');
    setScatterGene2('');
  };

  const handleCountMatrixUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCountMatrix(text);
      setCountMatrix(parsed);
      setSelectedPresetId('custom');
      setSourceLabel(file.name);
      setUploadError(null);

      const overlap = metadata.filter((m) => parsed.sampleIds.includes(m.SampleID));
      if (overlap.length < 2) {
        try {
          setMetadata(generateDefaultMetadata(parsed.sampleIds));
        } catch (metaErr) {
          const half = Math.floor(parsed.sampleIds.length / 2);
          setMetadata(
            parsed.sampleIds.map((id, idx) => ({
              SampleID: id,
              TumorType: idx < half ? 'Primary' : 'Metastasis',
            }))
          );
          setUploadError(
            metaErr instanceof Error
              ? metaErr.message
              : 'Auto-assigned groups; review Sample Metadata tab.'
          );
        }
      }
      setSelectedGene('');
      setScatterGene1('');
      setScatterGene2('');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to parse count matrix file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleMetadataUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseMetadataCSV(text);
      setMetadata(parsed);
      setUploadError(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to parse metadata CSV.');
    } finally {
      e.target.value = '';
    }
  };

  const handleGroupChange = (sampleId: string, newGroup: string) => {
    setMetadata((prev) => {
      const existing = prev.find((m) => m.SampleID === sampleId);
      if (existing) {
        return prev.map((m) => (m.SampleID === sampleId ? { ...m, TumorType: newGroup } : m));
      }
      return [...prev, { SampleID: sampleId, TumorType: newGroup }];
    });
  };

  const handleCopyShinyCode = async () => {
    try {
      await navigator.clipboard.writeText(shinyAppCode);
      setCopiedShiny(true);
      setTimeout(() => setCopiedShiny(false), 2000);
    } catch {
      // Fallback: download instead if clipboard blocked in iframe
      downloadTextFile(shinyAppCode, 'app.R', 'text/plain;charset=utf-8');
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      {/* Shiny-style Top Header */}
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-20">
        <div className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-sky-500 flex items-center justify-center font-bold text-sm text-white">
              DE
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight">
                edgeR Differential Expression Dashboard
              </h1>
              <p className="text-[11px] text-slate-300">
                Interactive RNA-seq dashboard &amp; exportable R Shiny app (<span className="font-mono">app.R</span>)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadTextFile(shinyAppCode, 'app.R', 'text/plain;charset=utf-8')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download R Shiny app.R
            </button>
            <button
              type="button"
              disabled={!analysis}
              onClick={() => {
                if (!analysis) return;
                downloadTextFile(
                  serializeResultsCSV(analysis.results),
                  'DE_results_edgeR.csv',
                  'text/csv;charset=utf-8'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              DE_results_edgeR.csv
            </button>
          </div>
        </div>
      </header>

      {/* Shiny Dashboard Two-Column Body: Left Sidebar + Main Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Shiny Sidebar Controls */}
        <aside className="w-full lg:w-76 shrink-0 bg-slate-800 text-slate-100 p-4 sm:p-5 space-y-5 border-b lg:border-b-0 lg:border-r border-slate-700">
          {/* Navigation Menu */}
          <nav className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-2 pb-1">
              Dashboard Views
            </div>
            {(
              [
                ['plots', 'Plots Panel (6 Plots)', BarChart3],
                ['heatmap', 'Top 50 Heatmap', Flame],
                ['table', `DE Results (${analysis?.results.length ?? 0})`, Table2],
                ['samples', 'Metadata & Normalization', FileSpreadsheet],
                ['shiny', 'R Shiny Code (app.R)', Code2],
              ] as const
            ).map(([tabId, label, Icon]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setActiveTab(tabId)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === tabId
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-700/70 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <hr className="border-slate-700" />

          {/* Data Inputs */}
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Data Input
            </div>

            <div className="space-y-1">
              <label className="block text-xs text-slate-300">Dataset Cohort</label>
              <select
                value={selectedPresetId}
                onChange={(e) => handleLoadPreset(e.target.value)}
                className="w-full text-xs border border-slate-600 rounded-lg px-2.5 py-2 bg-slate-900 text-slate-100"
              >
                {BUILT_IN_DATASETS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
                {selectedPresetId === 'custom' && (
                  <option value="custom">Uploaded: {sourceLabel}</option>
                )}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-100 bg-slate-700 border border-slate-600 rounded-lg hover:bg-slate-600 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                Upload count_matrix.tsv
                <input
                  type="file"
                  accept=".tsv,.txt,.csv"
                  onChange={handleCountMatrixUpload}
                  className="hidden"
                />
              </label>
              <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-100 bg-slate-700 border border-slate-600 rounded-lg hover:bg-slate-600 cursor-pointer transition-colors">
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Upload metadata_main.csv
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  onChange={handleMetadataUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <hr className="border-slate-700" />

          {/* Shiny Parameters */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Plot Parameters
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">pCutoff</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.0001"
                  max="0.5"
                  value={pCutoff}
                  onChange={(e) => setPCutoff(Math.max(0.0001, Number(e.target.value) || 0.05))}
                  className="w-full border border-slate-600 rounded-lg px-2 py-1.5 text-xs bg-slate-900 text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">|Log2FC|</label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  max="10"
                  value={fcCutoff}
                  onChange={(e) => setFcCutoff(Math.max(0, Number(e.target.value) || 1))}
                  className="w-full border border-slate-600 rounded-lg px-2 py-1.5 text-xs bg-slate-900 text-slate-100"
                />
              </div>
            </div>

            {analysis && (
              <>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Gene (Box &amp; Violin)
                  </label>
                  <select
                    value={effectiveGene}
                    onChange={(e) => setSelectedGene(e.target.value)}
                    className="w-full text-xs border border-slate-600 rounded-lg px-2.5 py-1.5 bg-slate-900 text-slate-100"
                  >
                    {analysis.filteredGeneIds.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">Scatter X</label>
                    <select
                      value={effectiveGene1}
                      onChange={(e) => setScatterGene1(e.target.value)}
                      className="w-full text-xs border border-slate-600 rounded-lg px-2 py-1.5 bg-slate-900 text-slate-100"
                    >
                      {analysis.filteredGeneIds.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">Scatter Y</label>
                    <select
                      value={effectiveGene2}
                      onChange={(e) => setScatterGene2(e.target.value)}
                      className="w-full text-xs border border-slate-600 rounded-lg px-2 py-1.5 bg-slate-900 text-slate-100"
                    >
                      {analysis.filteredGeneIds.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  serializeMetadataCSV(metadata),
                  'metadata_main.csv',
                  'text/csv;charset=utf-8'
                )
              }
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export metadata_main.csv
            </button>
          </div>
        </aside>

        {/* Main Shiny Dashboard Body */}
        <main className="flex-1 p-4 sm:p-6 space-y-5 overflow-x-hidden">
          {uploadError && (
            <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {analysisError && (
            <div className="flex items-center gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{analysisError}</span>
            </div>
          )}

          {analysis && analysis.warnings.length > 0 && (
            <div className="space-y-1">
              {analysis.warnings.map((w, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Shiny Value Boxes */}
          {analysis && activeTab !== 'shiny' && (
            <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
              <div className="bg-white border-t-4 border-sky-500 border-x border-b border-slate-200 rounded-lg p-3.5 shadow-xs">
                <div className="text-xs text-slate-500">Input Genes</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {analysis.summary.totalInputGenes}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {analysis.summary.filteredOutGenes} filtered out
                </div>
              </div>

              <div className="bg-white border-t-4 border-cyan-500 border-x border-b border-slate-200 rounded-lg p-3.5 shadow-xs">
                <div className="text-xs text-slate-500">Retained Genes</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {analysis.summary.retainedGenes}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">TMM normalized</div>
              </div>

              <div className="bg-white border-t-4 border-emerald-500 border-x border-b border-slate-200 rounded-lg p-3.5 shadow-xs">
                <div className="text-xs text-slate-500">Significant (FDR &lt; 0.05)</div>
                <div className="text-2xl font-bold text-emerald-700 mt-1">
                  {analysis.summary.significantFDR05}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">BH-adjusted QL test</div>
              </div>

              <div className="bg-white border-t-4 border-rose-500 border-x border-b border-slate-200 rounded-lg p-3.5 shadow-xs">
                <div className="text-xs text-slate-500">Up / Down Regulated</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  <span className="text-red-600">{analysis.summary.upRegulated}</span>
                  <span className="text-slate-300 mx-1.5">/</span>
                  <span className="text-blue-600">{analysis.summary.downRegulated}</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {analysis.summary.group2Name} vs {analysis.summary.group1Name}
                </div>
              </div>

              <div className="bg-white border-t-4 border-violet-500 border-x border-b border-slate-200 rounded-lg p-3.5 shadow-xs col-span-2 sm:col-span-1">
                <div className="text-xs text-slate-500">Samples</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {analysis.sampleIds.length}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {analysis.summary.group1Name} ({analysis.summary.group1Count}) vs{' '}
                  {analysis.summary.group2Name} ({analysis.summary.group2Count})
                </div>
              </div>
            </section>
          )}

          {/* Tab Panels */}
          {analysis && activeTab === 'plots' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <VolcanoPlot
                  results={analysis.results}
                  groupNames={analysis.groupNames}
                  pCutoff={pCutoff}
                  fcCutoff={fcCutoff}
                />
                <MAPlot results={analysis.results} />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <PCAPlot
                  points={analysis.pca.points}
                  varianceExplained={analysis.pca.varianceExplained}
                  groupNames={analysis.groupNames}
                />
                <GeneScatterPlot
                  gene1={effectiveGene1}
                  gene2={effectiveGene2}
                  onSelectGene1={setScatterGene1}
                  onSelectGene2={setScatterGene2}
                  availableGenes={analysis.filteredGeneIds}
                  sampleIds={analysis.sampleIds}
                  sampleGroups={analysis.sampleGroups}
                  groupNames={analysis.groupNames}
                  logCPM={analysis.logCPM}
                />
              </div>

              <GeneDistributionPlots
                selectedGene={effectiveGene}
                onSelectGene={setSelectedGene}
                availableGenes={analysis.filteredGeneIds}
                sampleIds={analysis.sampleIds}
                sampleGroups={analysis.sampleGroups}
                groupNames={analysis.groupNames}
                logCPM={analysis.logCPM}
              />
            </div>
          )}

          {analysis && activeTab === 'heatmap' && (
            <HeatmapPlot
              results={analysis.results}
              filteredGeneIds={analysis.filteredGeneIds}
              sampleIds={analysis.sampleIds}
              sampleGroups={analysis.sampleGroups}
              groupNames={analysis.groupNames}
              logCPM={analysis.logCPM}
            />
          )}

          {analysis && activeTab === 'table' && (
            <ResultsTable
              results={analysis.results}
              selectedGene={effectiveGene}
              onSelectGene={(gene) => {
                setSelectedGene(gene);
                setActiveTab('plots');
              }}
            />
          )}

          {analysis && activeTab === 'samples' && (
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60">
                <h3 className="text-sm font-semibold text-slate-900">
                  Sample Metadata &amp; TMM Normalization Factors
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Edit sample group assignments directly or upload a custom metadata CSV.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">SampleID</th>
                      <th className="px-4 py-2.5 font-semibold">TumorType / Group</th>
                      <th className="px-4 py-2.5 font-semibold">Retained Library Size</th>
                      <th className="px-4 py-2.5 font-semibold">TMM Norm Factor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analysis.sampleIds.map((sampleId, idx) => (
                      <tr key={sampleId} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                          {sampleId}
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            value={analysis.sampleGroups[idx]}
                            onChange={(e) => handleGroupChange(sampleId, e.target.value)}
                            className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-800"
                            aria-label={`Group for ${sampleId}`}
                          >
                            {Array.from(new Set(metadata.map((m) => m.TumorType))).map((grp) => (
                              <option key={grp} value={grp}>
                                {grp}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-700">
                          {analysis.librarySizes[idx].toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-700">
                          {analysis.normFactors[idx].toFixed(4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'shiny' && (
            <div className="space-y-4">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs text-emerald-950 space-y-1.5">
                <div className="font-semibold">
                  Posit Connect Cloud Ready (<span className="font-mono">shiny/renv.lock</span> included)
                </div>
                <p>
                  <span className="font-mono font-semibold">shiny/renv.lock</span> is generated right alongside <span className="font-mono font-semibold">shiny/app.R</span> with all 84 CRAN &amp; Bioconductor dependencies (R 4.6.0 / Bioconductor 3.24). After exporting to GitHub, select <span className="font-mono font-semibold">shiny/app.R</span> as the primary file when publishing on Posit Connect Cloud.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      R Shiny Dashboard Source (<span className="font-mono">shiny/app.R</span>)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Run locally in RStudio or R with <span className="font-mono bg-slate-200/70 px-1.5 py-0.5 rounded">shiny::runApp("shiny/app.R")</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyShinyCode}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedShiny ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedShiny ? 'Copied' : 'Copy Code'}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTextFile(shinyRenvLock, 'renv.lock', 'application/json;charset=utf-8')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download renv.lock
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTextFile(shinyAppCode, 'app.R', 'text/plain;charset=utf-8')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download app.R
                    </button>
                  </div>
                </div>
                <pre className="p-4 text-xs font-mono bg-slate-950 text-slate-100 overflow-x-auto max-h-[680px] leading-relaxed">
                  <code>{shinyAppCode}</code>
                </pre>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
