import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Download,
  FileSpreadsheet,
  SlidersHorizontal,
  Table2,
  Upload,
} from 'lucide-react';
import { BUILT_IN_DATASETS } from './data/sampleDataset';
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

type ActiveTab = 'plots' | 'table' | 'samples';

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

      // Keep existing metadata if sample IDs still overlap; otherwise auto-generate (line 57-68)
      const overlap = metadata.filter((m) => parsed.sampleIds.includes(m.SampleID));
      if (overlap.length < 2) {
        try {
          setMetadata(generateDefaultMetadata(parsed.sampleIds));
        } catch (metaErr) {
          // Odd number of samples: default alternating split and let user adjust in Sample Metadata tab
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Differential Expression Analysis
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              RNA-seq TMM normalization, Quasi-Likelihood DE testing, and interactive visualizations
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export DE_results_edgeR.csv
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  serializeMetadataCSV(metadata),
                  'metadata_main.csv',
                  'text/csv;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export metadata_main.csv
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Data Input & Cutoff Controls */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-4 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Sample Dataset (Active: {sourceLabel})
              </label>
              <select
                value={selectedPresetId}
                onChange={(e) => handleLoadPreset(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-800"
              >
                {BUILT_IN_DATASETS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
                {selectedPresetId === 'custom' && (
                  <option value="custom">Custom Uploaded: {sourceLabel}</option>
                )}
              </select>
            </div>

            <div className="lg:col-span-4 flex flex-wrap gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                Upload count_matrix.tsv
                <input
                  type="file"
                  accept=".tsv,.txt,.csv"
                  onChange={handleCountMatrixUpload}
                  className="hidden"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors">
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

            <div className="lg:col-span-4 flex flex-wrap items-center gap-3 lg:justify-end">
              <div className="flex items-center gap-1.5 text-xs">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                <label className="text-slate-600 font-medium">pCutoff:</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.0001"
                  max="0.5"
                  value={pCutoff}
                  onChange={(e) => setPCutoff(Math.max(0.0001, Number(e.target.value) || 0.05))}
                  className="w-20 border border-slate-200 rounded-lg px-2 py-1.5 text-xs bg-white"
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <label className="text-slate-600 font-medium">|Log2FC|:</label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  max="10"
                  value={fcCutoff}
                  onChange={(e) => setFcCutoff(Math.max(0, Number(e.target.value) || 1))}
                  className="w-16 border border-slate-200 rounded-lg px-2 py-1.5 text-xs bg-white"
                />
              </div>
            </div>
          </div>

          {selectedPresetId !== 'custom' && (
            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
              Note: The original R script referenced local Windows files not stored in GitHub. A built-in example RNA-seq count matrix is pre-loaded so all 7 plots run immediately; upload your own <span className="font-mono">count_matrix.tsv</span> and <span className="font-mono">metadata_main.csv</span> above to analyze your dataset.
            </p>
          )}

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
        </section>

        {/* Summary Metrics */}
        {analysis && (
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="text-xs text-slate-500">Input Genes</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {analysis.summary.totalInputGenes}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {analysis.summary.filteredOutGenes} filtered by filterByExpr
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="text-xs text-slate-500">Retained Genes</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {analysis.summary.retainedGenes}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">TMM normalized</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="text-xs text-slate-500">Significant (FDR &lt; 0.05)</div>
              <div className="text-2xl font-bold text-emerald-700 mt-1">
                {analysis.summary.significantFDR05}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                BH-adjusted QL F-test
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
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

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs col-span-2 sm:col-span-1">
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

        {/* Navigation Tabs */}
        {analysis && (
          <>
            <div className="border-b border-slate-200 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('plots')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'plots'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                Plots Panel (7)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('table')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'table'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Table2 className="w-4 h-4" />
                DE Results ({analysis.results.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('samples')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'samples'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" />
                Sample Metadata &amp; Normalization
              </button>
            </div>

            {activeTab === 'plots' && (
              <div className="space-y-6">
                {/* 6a Volcano & 6d MA */}
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                  <VolcanoPlot
                    results={analysis.results}
                    groupNames={analysis.groupNames}
                    pCutoff={pCutoff}
                    fcCutoff={fcCutoff}
                  />
                  <MAPlot results={analysis.results} />
                </div>

                {/* 6b Heatmap of Top 50 */}
                <HeatmapPlot
                  results={analysis.results}
                  filteredGeneIds={analysis.filteredGeneIds}
                  sampleIds={analysis.sampleIds}
                  sampleGroups={analysis.sampleGroups}
                  groupNames={analysis.groupNames}
                  logCPM={analysis.logCPM}
                />

                {/* 6c PCA & 6g Gene Scatter */}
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

                {/* 6e Box Plot & 6f Violin Plot */}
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

            {activeTab === 'table' && (
              <ResultsTable
                results={analysis.results}
                selectedGene={effectiveGene}
                onSelectGene={(gene) => {
                  setSelectedGene(gene);
                  setActiveTab('plots');
                }}
              />
            )}

            {activeTab === 'samples' && (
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
          </>
        )}
      </main>
    </div>
  );
}

export default App;
