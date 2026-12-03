import type {
  AnalysisResult,
  CountMatrix,
  DendrogramNode,
  DEResultRow,
  PCASamplePoint,
  SampleMetadataRow,
} from '../types/de';

/**
 * Parse a TSV or CSV count matrix with a GeneID column (or first column as gene IDs).
 * Mirrors step 2 & 3 of the edgeR R script: filter empty GeneIDs and deduplicate.
 */
export function parseCountMatrix(text: string): CountMatrix {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0);

  if (lines.length < 2) {
    throw new Error('Count matrix must contain a header row and at least one gene row.');
  }

  const firstLine = lines[0];
  const delimiter = firstLine.includes('\t') ? '\t' : ',';
  const headers = splitDelimitedLine(firstLine, delimiter).map((h) => h.trim());

  if (headers.length < 3) {
    throw new Error('Count matrix must include a GeneID column and at least 2 sample columns.');
  }

  let geneColIndex = headers.findIndex(
    (h) => h.toLowerCase() === 'geneid' || h.toLowerCase() === 'gene_id' || h.toLowerCase() === 'gene'
  );
  if (geneColIndex === -1) {
    geneColIndex = 0;
  }

  const sampleIndices: number[] = [];
  const sampleIds: string[] = [];
  headers.forEach((h, idx) => {
    if (idx !== geneColIndex && h.length > 0) {
      sampleIndices.push(idx);
      sampleIds.push(h);
    }
  });

  if (sampleIds.length === 0) {
    throw new Error('No sample columns found in count matrix.');
  }

  const seenGenes = new Set<string>();
  const geneIds: string[] = [];
  const counts: number[][] = [];
  let removedEmptyCount = 0;
  let removedDuplicateCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitDelimitedLine(lines[i], delimiter);
    const rawGene = (cols[geneColIndex] ?? '').trim();

    if (!rawGene || rawGene.toUpperCase() === 'NA') {
      removedEmptyCount++;
      continue;
    }

    if (seenGenes.has(rawGene)) {
      removedDuplicateCount++;
      continue;
    }

    seenGenes.add(rawGene);
    geneIds.push(rawGene);

    const rowCounts = sampleIndices.map((colIdx) => {
      const val = Number((cols[colIdx] ?? '0').trim());
      return Number.isFinite(val) && val >= 0 ? val : 0;
    });
    counts.push(rowCounts);
  }

  if (geneIds.length === 0) {
    throw new Error('No valid gene rows remained after cleaning GeneIDs.');
  }

  return {
    geneIds,
    sampleIds,
    counts,
    removedEmptyCount,
    removedDuplicateCount,
  };
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

export function parseMetadataCSV(text: string): SampleMetadataRow[] {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0);

  if (lines.length < 2) {
    throw new Error('Metadata file must contain a header row and sample rows.');
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const headers = splitDelimitedLine(lines[0], delimiter).map((h) => h.trim());

  let sampleCol = headers.findIndex(
    (h) => h.toLowerCase() === 'sampleid' || h.toLowerCase() === 'sample_id' || h.toLowerCase() === 'sample'
  );
  let groupCol = headers.findIndex(
    (h) =>
      h.toLowerCase() === 'tumortype' ||
      h.toLowerCase() === 'group' ||
      h.toLowerCase() === 'condition' ||
      h.toLowerCase() === 'status'
  );

  if (sampleCol === -1) sampleCol = 0;
  if (groupCol === -1) groupCol = Math.min(1, headers.length - 1);

  const rows: SampleMetadataRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitDelimitedLine(lines[i], delimiter);
    const SampleID = (cols[sampleCol] ?? '').trim();
    const TumorType = (cols[groupCol] ?? '').trim();
    if (SampleID && TumorType) {
      rows.push({ SampleID, TumorType });
    }
  }

  if (rows.length === 0) {
    throw new Error('No valid SampleID / TumorType rows found in metadata.');
  }

  return rows;
}

/**
 * Mirrors lines 57-68 of the R script: auto-split sample columns into two groups
 * when metadata_main.csv is absent.
 */
export function generateDefaultMetadata(
  sampleIds: string[],
  group1Label = 'Primary',
  group2Label = 'Metastasis'
): SampleMetadataRow[] {
  if (sampleIds.length === 0) {
    throw new Error('No samples found in count matrix columns.');
  }
  if (sampleIds.length % 2 !== 0) {
    throw new Error(
      'Odd number of samples detected. Please upload metadata CSV or assign sample groups manually.'
    );
  }
  const half = sampleIds.length / 2;
  return sampleIds.map((id, idx) => ({
    SampleID: id,
    TumorType: idx < half ? group1Label : group2Label,
  }));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

/**
 * TMM normalization factors (Robinson & Oshlack 2010), matching edgeR::calcNormFactors().
 */
function calcTMMNormFactors(counts: number[][], libSizes: number[]): number[] {
  const numGenes = counts.length;
  const numSamples = libSizes.length;
  if (numSamples === 0 || numGenes === 0) return new Array(numSamples).fill(1);

  // Pick reference column whose 75th percentile (of CPM) is closest to mean 75th percentile
  const q75s = libSizes.map((lib, s) => {
    const vals = counts.map((row) => (lib > 0 ? row[s] / lib : 0));
    return quantile(vals, 0.75);
  });
  const meanQ75 = q75s.reduce((a, b) => a + b, 0) / numSamples;
  let refCol = 0;
  let bestDiff = Infinity;
  q75s.forEach((q, s) => {
    const diff = Math.abs(q - meanQ75);
    if (diff < bestDiff) {
      bestDiff = diff;
      refCol = s;
    }
  });

  const rawFactors = new Array(numSamples).fill(1);
  const nRef = libSizes[refCol];

  for (let s = 0; s < numSamples; s++) {
    if (s === refCol) {
      rawFactors[s] = 1;
      continue;
    }

    const nObs = libSizes[s];
    const items: { m: number; a: number; w: number }[] = [];

    for (let g = 0; g < numGenes; g++) {
      const yObs = counts[g][s];
      const yRef = counts[g][refCol];
      if (yObs > 0 && yRef > 0) {
        const m = Math.log2((yObs / nObs) / (yRef / nRef));
        const a = 0.5 * Math.log2((yObs / nObs) * (yRef / nRef));
        const v = (nObs - yObs) / (nObs * yObs) + (nRef - yRef) / (nRef * yRef);
        const w = v > 0 ? 1 / v : 0;
        if (Number.isFinite(m) && Number.isFinite(a) && w > 0) {
          items.push({ m, a, w });
        }
      }
    }

    if (items.length < 5) {
      rawFactors[s] = 1;
      continue;
    }

    const mSorted = [...items].sort((x, y) => x.m - y.m);
    const aSorted = [...items].sort((x, y) => x.a - y.a);
    const mLow = mSorted[Math.floor(items.length * 0.3)].m;
    const mHigh = mSorted[Math.ceil(items.length * 0.7) - 1].m;
    const aLow = aSorted[Math.floor(items.length * 0.05)].a;
    const aHigh = aSorted[Math.ceil(items.length * 0.95) - 1].a;

    let sumWM = 0;
    let sumW = 0;
    for (const item of items) {
      if (item.m >= mLow && item.m <= mHigh && item.a >= aLow && item.a <= aHigh) {
        sumWM += item.w * item.m;
        sumW += item.w;
      }
    }

    const tmmLog = sumW > 0 ? sumWM / sumW : 0;
    rawFactors[s] = Math.pow(2, tmmLog);
  }

  // Normalize factors so their geometric mean equals 1
  const logSum = rawFactors.reduce((acc, f) => acc + Math.log(Math.max(f, 1e-8)), 0);
  const geoMean = Math.exp(logSum / numSamples);
  return rawFactors.map((f) => f / geoMean);
}

// Lanczos approximation for log-gamma
function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  z -= 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (z + i);
  }
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/**
 * Upper-tail p-value for F(df1, df2) distribution.
 */
function fTestPValue(fStat: number, df1: number, df2: number): number {
  if (!Number.isFinite(fStat) || fStat <= 0) return 1;
  const x = df2 / (df2 + df1 * fStat);
  const p = regularizedIncompleteBeta(df2 / 2, df1 / 2, x);
  return Math.max(1e-300, Math.min(1, p));
}

/**
 * Benjamini-Hochberg FDR adjustment (matches p.adjust(method = "BH")).
 */
function adjustFDR(pValues: number[]): number[] {
  const n = pValues.length;
  if (n === 0) return [];
  const indexed = pValues.map((p, idx) => ({ p, idx })).sort((a, b) => a.p - b.p);
  const fdr = new Array<number>(n);
  let runningMin = 1;
  for (let i = n - 1; i >= 0; i--) {
    const rank = i + 1;
    const val = Math.min(runningMin, (indexed[i].p * n) / rank);
    runningMin = Math.min(1, val);
    fdr[indexed[i].idx] = runningMin;
  }
  return fdr;
}

/**
 * Jacobi eigendecomposition for symmetric N x N matrix.
 */
function jacobiEigen(matrix: number[][]): { eigenvalues: number[]; eigenvectors: number[][] } {
  const n = matrix.length;
  const A = matrix.map((row) => [...row]);
  const V: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (__, j) => (i === j ? 1 : 0))
  );

  for (let iter = 0; iter < 100 * n * n; iter++) {
    let maxVal = 0;
    let p = 0;
    let q = 1;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (Math.abs(A[i][j]) > maxVal) {
          maxVal = Math.abs(A[i][j]);
          p = i;
          q = j;
        }
      }
    }
    if (maxVal < 1e-12) break;

    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];
    const phi = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(phi);
    const s = Math.sin(phi);

    for (let i = 0; i < n; i++) {
      if (i !== p && i !== q) {
        const aip = A[i][p];
        const aiq = A[i][q];
        A[i][p] = c * aip - s * aiq;
        A[p][i] = A[i][p];
        A[i][q] = s * aip + c * aiq;
        A[q][i] = A[i][q];
      }
    }

    A[p][p] = c * c * app - 2 * c * s * apq + s * s * aqq;
    A[q][q] = s * s * app + 2 * c * s * apq + c * c * aqq;
    A[p][q] = 0;
    A[q][p] = 0;

    for (let i = 0; i < n; i++) {
      const vip = V[i][p];
      const viq = V[i][q];
      V[i][p] = c * vip - s * viq;
      V[i][q] = s * vip + c * viq;
    }
  }

  const eigenvalues = Array.from({ length: n }, (_, i) => Math.max(0, A[i][i]));
  return { eigenvalues, eigenvectors: V };
}

/**
 * Computes PCA on t(logCPM) with scale. = TRUE (matching prcomp(t(logCPM), scale. = TRUE)).
 */
function computePCA(
  logCPM: number[][],
  sampleIds: string[],
  sampleGroups: string[]
): { points: PCASamplePoint[]; varianceExplained: [number, number] } {
  const nSamples = sampleIds.length;
  const nGenes = logCPM.length;
  if (nSamples < 2 || nGenes < 2) {
    return {
      points: sampleIds.map((sampleId, i) => ({
        sampleId,
        group: sampleGroups[i],
        pc1: 0,
        pc2: 0,
      })),
      varianceExplained: [0, 0],
    };
  }

  // Standardize each gene across samples
  const scaledCols: number[][] = [];
  for (let g = 0; g < nGenes; g++) {
    const row = logCPM[g];
    const mean = row.reduce((a, b) => a + b, 0) / nSamples;
    const variance = row.reduce((a, b) => a + (b - mean) ** 2, 0) / (nSamples - 1);
    const sd = Math.sqrt(variance);
    if (sd > 1e-8) {
      scaledCols.push(row.map((v) => (v - mean) / sd));
    }
  }

  const p = scaledCols.length;
  if (p === 0) {
    return {
      points: sampleIds.map((sampleId, i) => ({
        sampleId,
        group: sampleGroups[i],
        pc1: 0,
        pc2: 0,
      })),
      varianceExplained: [0, 0],
    };
  }

  // Sample-by-sample Gram matrix G = (X * X^T) / (nSamples - 1)
  const G = Array.from({ length: nSamples }, () => new Array<number>(nSamples).fill(0));
  for (let g = 0; g < p; g++) {
    const col = scaledCols[g];
    for (let i = 0; i < nSamples; i++) {
      for (let j = i; j < nSamples; j++) {
        G[i][j] += col[i] * col[j];
      }
    }
  }
  for (let i = 0; i < nSamples; i++) {
    for (let j = i; j < nSamples; j++) {
      G[i][j] /= nSamples - 1;
      G[j][i] = G[i][j];
    }
  }

  const { eigenvalues, eigenvectors } = jacobiEigen(G);
  const order = eigenvalues
    .map((val, idx) => ({ val, idx }))
    .sort((a, b) => b.val - a.val);

  const totalVar = order.reduce((acc, o) => acc + o.val, 0) || 1;
  const idx1 = order[0].idx;
  const idx2 = order[1]?.idx ?? order[0].idx;
  const lambda1 = order[0].val;
  const lambda2 = order[1]?.val ?? 0;

  // Score = U * sqrt(lambda * (nSamples - 1))
  const scale1 = Math.sqrt(lambda1 * (nSamples - 1));
  const scale2 = Math.sqrt(lambda2 * (nSamples - 1));

  const points: PCASamplePoint[] = sampleIds.map((sampleId, s) => ({
    sampleId,
    group: sampleGroups[s],
    pc1: eigenvectors[s][idx1] * scale1,
    pc2: order[1] ? eigenvectors[s][idx2] * scale2 : 0,
  }));

  return {
    points,
    varianceExplained: [
      Math.round((lambda1 / totalVar) * 1000) / 10,
      Math.round((lambda2 / totalVar) * 1000) / 10,
    ],
  };
}

/**
 * Run the edgeR-equivalent differential expression pipeline:
 * 1. Match samples between count matrix and metadata
 * 2. filterByExpr
 * 3. calcNormFactors (TMM)
 * 4. Quasi-likelihood NB model fit + QL F-test + BH FDR
 * 5. logCPM & PCA
 */
export function runDifferentialExpressionAnalysis(
  matrix: CountMatrix,
  metadata: SampleMetadataRow[]
): AnalysisResult {
  const warnings: string[] = [];

  if (matrix.removedEmptyCount > 0 || matrix.removedDuplicateCount > 0) {
    warnings.push(
      `Cleaned GeneIDs: removed ${matrix.removedEmptyCount} empty and ${matrix.removedDuplicateCount} duplicate gene IDs.`
    );
  }

  // Identify unique groups in metadata (ordered by first appearance, prioritizing Primary/Metastasis if present)
  const metaMap = new Map<string, string>();
  const uniqueGroups: string[] = [];
  for (const row of metadata) {
    if (matrix.sampleIds.includes(row.SampleID) && !metaMap.has(row.SampleID)) {
      metaMap.set(row.SampleID, row.TumorType);
      if (!uniqueGroups.includes(row.TumorType)) {
        uniqueGroups.push(row.TumorType);
      }
    }
  }

  if (uniqueGroups.length < 2) {
    throw new Error('Metadata must define at least 2 distinct sample groups matching the count matrix.');
  }

  // Preserve Primary first if Primary & Metastasis exist
  let group1Name = uniqueGroups[0];
  let group2Name = uniqueGroups[1];
  if (uniqueGroups.includes('Primary') && uniqueGroups.includes('Metastasis')) {
    group1Name = 'Primary';
    group2Name = 'Metastasis';
  } else if (uniqueGroups.includes('Healthy') && uniqueGroups.includes('Infected')) {
    group1Name = 'Healthy';
    group2Name = 'Infected';
  }

  const sampleIndexMap = new Map(matrix.sampleIds.map((id, i) => [id, i]));
  const group1Samples = matrix.sampleIds.filter((id) => metaMap.get(id) === group1Name);
  const group2Samples = matrix.sampleIds.filter((id) => metaMap.get(id) === group2Name);

  if (group1Samples.length === 0 || group2Samples.length === 0) {
    throw new Error('No samples found for one or both groups. Check metadata/sample names.');
  }

  if (group1Samples.length < 2 || group2Samples.length < 2) {
    warnings.push('Less than 2 replicates in one or both groups. Results may be unreliable.');
  }

  // Order samples: group1 then group2 (mirrors sample_order <- c(primary_samples, metastasis_samples))
  const orderedSamples = [...group1Samples, ...group2Samples];
  const sampleGroups = orderedSamples.map((id) => metaMap.get(id)!);
  const orderedColIndices = orderedSamples.map((id) => sampleIndexMap.get(id)!);

  const orderedCounts = matrix.counts.map((row) => orderedColIndices.map((idx) => row[idx]));
  const rawLibSizes = orderedSamples.map((_, s) =>
    orderedCounts.reduce((acc, row) => acc + row[s], 0)
  );

  // filterByExpr equivalent
  const minGroupSize = Math.min(group1Samples.length, group2Samples.length);
  const medianLib = median(rawLibSizes);
  const cpmThreshold = medianLib > 0 ? (10 / medianLib) * 1e6 : 1;

  const retainedIndices: number[] = [];
  for (let g = 0; g < matrix.geneIds.length; g++) {
    const row = orderedCounts[g];
    let totalCount = 0;
    let passingSamples = 0;
    for (let s = 0; s < orderedSamples.length; s++) {
      totalCount += row[s];
      const cpm = rawLibSizes[s] > 0 ? (row[s] / rawLibSizes[s]) * 1e6 : 0;
      if (cpm >= cpmThreshold) passingSamples++;
    }
    if (passingSamples >= minGroupSize && totalCount >= 15) {
      retainedIndices.push(g);
    }
  }

  if (retainedIndices.length === 0) {
    throw new Error('No genes passed filterByExpr expression thresholds.');
  }

  const filteredGeneIds = retainedIndices.map((i) => matrix.geneIds[i]);
  const filteredCounts = retainedIndices.map((i) => orderedCounts[i]);
  const filteredLibSizes = orderedSamples.map((_, s) =>
    filteredCounts.reduce((acc, row) => acc + row[s], 0)
  );

  // TMM normalization factors
  const normFactors = calcTMMNormFactors(filteredCounts, filteredLibSizes);
  const effectiveLibSizes = filteredLibSizes.map((lib, s) => Math.max(1, lib * normFactors[s]));
  const meanEffLib = effectiveLibSizes.reduce((a, b) => a + b, 0) / effectiveLibSizes.length;

  // logCPM (edgeR cpm(dge, log=TRUE, prior.count=2))
  const priorCount = 2;
  const logCPM: number[][] = filteredCounts.map((row) =>
    row.map((count, s) => {
      const scaledPrior = priorCount * (effectiveLibSizes[s] / meanEffLib);
      const val = ((count + scaledPrior) / (effectiveLibSizes[s] + 2 * scaledPrior)) * 1e6;
      return Math.log2(val);
    })
  );

  // Differential expression via Negative Binomial Quasi-Likelihood F-test
  const n1 = group1Samples.length;
  const n2 = group2Samples.length;
  const nTotal = orderedSamples.length;
  const residDf = Math.max(1, nTotal - 2);

  // Estimate gene-wise means & dispersions
  const geneStats = filteredCounts.map((row, gIdx) => {
    const normRates = row.map((c, s) => c / effectiveLibSizes[s]);
    const mu1 = normRates.slice(0, n1).reduce((a, b) => a + b, 0) / n1;
    const mu2 = normRates.slice(n1).reduce((a, b) => a + b, 0) / n2;
    const muAll = normRates.reduce((a, b) => a + b, 0) / nTotal;

    // Normalized pseudo-counts scaled to meanEffLib
    const pseudo1 = normRates.slice(0, n1).map((r) => r * meanEffLib);
    const pseudo2 = normRates.slice(n1).map((r) => r * meanEffLib);
    const m1 = pseudo1.reduce((a, b) => a + b, 0) / n1;
    const m2 = pseudo2.reduce((a, b) => a + b, 0) / n2;

    let ss = 0;
    if (n1 > 1) ss += pseudo1.reduce((acc, v) => acc + (v - m1) ** 2, 0);
    if (n2 > 1) ss += pseudo2.reduce((acc, v) => acc + (v - m2) ** 2, 0);

    const meanVar = ss / residDf;
    const meanCount = muAll * meanEffLib;
    const bcv2 =
      meanCount > 0 ? Math.max(0.005, (meanVar - meanCount) / (meanCount * meanCount)) : 0.05;

    // Pearson QL residual dispersion around NB variance (mu + phi * mu^2)
    const avgLogCPM = logCPM[gIdx].reduce((a, b) => a + b, 0) / nTotal;
    const priorRate = 0.5 / meanEffLib;
    const logFC = Math.log2((mu2 + priorRate) / (mu1 + priorRate));

    return {
      geneId: filteredGeneIds[gIdx],
      pseudo1,
      pseudo2,
      m1,
      m2,
      meanVar,
      meanCount,
      bcv2,
      avgLogCPM,
      logFC,
    };
  });

  // Common/trended dispersion and empirical Bayes squeezing (robust = TRUE style)
  const commonDisp = Math.max(0.01, Math.min(1.5, median(geneStats.map((g) => g.bcv2))));
  const priorDf = 4; // empirical Bayes shrinkage degrees of freedom

  const qlDisp = geneStats.map((g) => {
    const nbVar = g.meanCount + commonDisp * g.meanCount * g.meanCount;
    return nbVar > 0 ? g.meanVar / nbVar : 1;
  });
  const medianQLDisp = Math.max(0.2, median(qlDisp));

  const pValues: number[] = [];
  const fStats: number[] = [];

  for (let i = 0; i < geneStats.length; i++) {
    const g = geneStats[i];
    // Robustly cap extreme high QL dispersion outliers before squeezing
    const cappedGeneDisp = Math.min(qlDisp[i], medianQLDisp * 4);
    const squeezedQLDisp = (residDf * cappedGeneDisp + priorDf * medianQLDisp) / (residDf + priorDf);

    // NB variance under common dispersion for each group mean
    const var1 = g.m1 + commonDisp * g.m1 * g.m1;
    const var2 = g.m2 + commonDisp * g.m2 * g.m2;
    const se2 = Math.max(1e-6, squeezedQLDisp * (var1 / n1 + var2 / n2));
    const diff = g.m2 - g.m1;
    const fStat = (diff * diff) / se2;

    const pVal = fTestPValue(fStat, 1, residDf + priorDf);
    fStats.push(fStat);
    pValues.push(pVal);
  }

  const fdrs = adjustFDR(pValues);

  const results: DEResultRow[] = geneStats
    .map((g, i) => ({
      geneId: g.geneId,
      logFC: g.logFC,
      logCPM: g.avgLogCPM,
      F: fStats[i],
      PValue: pValues[i],
      FDR: fdrs[i],
      direction: (g.logFC > 0 ? 'Up' : 'Down') as 'Up' | 'Down',
      significance: (fdrs[i] < 0.05 ? 'Significant' : 'Not Significant') as
        | 'Significant'
        | 'Not Significant',
    }))
    .sort((a, b) => a.PValue - b.PValue || a.FDR - b.FDR);

  const pca = computePCA(logCPM, orderedSamples, sampleGroups);

  const significantRows = results.filter((r) => r.FDR < 0.05);
  const upRegulated = significantRows.filter((r) => r.logFC > 0).length;
  const downRegulated = significantRows.filter((r) => r.logFC < 0).length;

  return {
    results,
    filteredGeneIds,
    sampleIds: orderedSamples,
    sampleGroups,
    groupNames: [group1Name, group2Name],
    logCPM,
    normFactors,
    librarySizes: filteredLibSizes,
    pca,
    warnings,
    summary: {
      totalInputGenes: matrix.geneIds.length,
      retainedGenes: filteredGeneIds.length,
      filteredOutGenes: matrix.geneIds.length - filteredGeneIds.length,
      significantFDR05: significantRows.length,
      upRegulated,
      downRegulated,
      group1Name,
      group2Name,
      group1Count: n1,
      group2Count: n2,
    },
  };
}

/**
 * Complete-linkage hierarchical clustering on Euclidean distance (mirrors pheatmap).
 */
export function clusterRows(matrix: number[][]): { order: number[]; tree: DendrogramNode | null } {
  const n = matrix.length;
  if (n === 0) return { order: [], tree: null };
  if (n === 1) return { order: [0], tree: { leafIndex: 0, height: 0, order: [0] } };

  const dist: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let sum = 0;
      for (let k = 0; k < matrix[i].length; k++) {
        const d = matrix[i][k] - matrix[j][k];
        sum += d * d;
      }
      const dVal = Math.sqrt(sum);
      dist[i][j] = dVal;
      dist[j][i] = dVal;
    }
  }

  interface Cluster {
    node: DendrogramNode;
    members: number[];
  }

  let clusters: Cluster[] = Array.from({ length: n }, (_, i) => ({
    node: { leafIndex: i, height: 0, order: [i] },
    members: [i],
  }));

  while (clusters.length > 1) {
    let bestI = 0;
    let bestJ = 1;
    let bestDist = Infinity;

    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        // Complete linkage
        let maxD = 0;
        for (const a of clusters[i].members) {
          for (const b of clusters[j].members) {
            if (dist[a][b] > maxD) maxD = dist[a][b];
          }
        }
        if (maxD < bestDist) {
          bestDist = maxD;
          bestI = i;
          bestJ = j;
        }
      }
    }

    const c1 = clusters[bestI];
    const c2 = clusters[bestJ];
    const mergedOrder = [...c1.node.order, ...c2.node.order];
    const merged: Cluster = {
      node: {
        left: c1.node,
        right: c2.node,
        height: bestDist,
        order: mergedOrder,
      },
      members: [...c1.members, ...c2.members],
    };

    clusters = clusters.filter((_, idx) => idx !== bestI && idx !== bestJ);
    clusters.push(merged);
  }

  return {
    order: clusters[0].node.order,
    tree: clusters[0].node,
  };
}

export function clusterCols(matrix: number[][]): { order: number[]; tree: DendrogramNode | null } {
  if (matrix.length === 0 || matrix[0].length === 0) return { order: [], tree: null };
  const nCols = matrix[0].length;
  const transposed = Array.from({ length: nCols }, (_, c) => matrix.map((row) => row[c]));
  return clusterRows(transposed);
}

export function serializeResultsCSV(results: DEResultRow[]): string {
  const header = '"","logFC","logCPM","F","PValue","FDR"';
  const rows = results.map(
    (r) =>
      `"${r.geneId.replace(/"/g, '""')}",${r.logFC.toFixed(6)},${r.logCPM.toFixed(6)},${r.F.toFixed(6)},${r.PValue.toExponential(6)},${r.FDR.toExponential(6)}`
  );
  return [header, ...rows].join('\n');
}

export function serializeMetadataCSV(metadata: SampleMetadataRow[]): string {
  const header = '"SampleID","TumorType"';
  const rows = metadata.map(
    (m) => `"${m.SampleID.replace(/"/g, '""')}","${m.TumorType.replace(/"/g, '""')}"`
  );
  return [header, ...rows].join('\n');
}
