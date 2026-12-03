/**
 * Built-in sample RNA-seq datasets for immediate exploration.
 * Because the original repository's local count_matrix.tsv was not included on GitHub,
 * these deterministic datasets exercise the exact filterByExpr -> TMM -> edgeR QL -> 7-plot pipeline.
 */

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function normalApprox(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

const UP_GENES_LYME = [
  'CXCL10', 'IFIT1', 'IFI44L', 'OAS1', 'MX1', 'STAT1', 'ISG15', 'IRF7', 'RSAD2', 'IFI6',
  'HERC5', 'IFI27', 'OAS2', 'OAS3', 'OASL', 'IFIT2', 'IFIT3', 'GBP1', 'GBP2', 'GBP5',
  'CCL2', 'CCL8', 'CXCL9', 'CXCL11', 'IL1B', 'IL6', 'TNF', 'SOCS1', 'SOCS3', 'TLR2',
  'TLR4', 'CD274', 'FCGR1A', 'PARP9', 'DDX58', 'IFIH1', 'TRIM22', 'BST2', 'SAMD9L', 'XAF1',
  'EPSTI1', 'CMPK2', 'USP18', 'SIGLEC1', 'TYMP', 'LAP3', 'WARS1', 'IDO1', 'SLAMF7', 'AIM2',
];

const DOWN_GENES_LYME = [
  'TCF7', 'LEF1', 'CCR7', 'SELL', 'IL7R', 'CD3D', 'CD3E', 'CD8A', 'FOXP3', 'MAL',
  'NELL2', 'LTB', 'BACH2', 'SATB1', 'BCL2', 'RPS6', 'RPL11', 'EIF4B', 'MYC', 'GZMK',
  'KLRB1', 'ITGA6', 'TXK', 'ZAP70', 'LAT', 'LCK', 'CD28', 'CD27', 'NR4A1', 'EGR1',
];

const HOUSEKEEPING_GENES = [
  'GAPDH', 'ACTB', 'B2M', 'TBP', 'HPRT1', 'PPIA', 'RPLP0', 'YWHAZ', 'SDHA', 'HMBS',
  'PGK1', 'UBC', 'GUSB', 'POLR2A', 'EEF1A1', 'HSP90AB1', 'NONO', 'OAZ1', 'PSMB4', 'SNRPD3',
  'VCP', 'RAB7A', 'C1orf43', 'CHMP2A', 'EMC7', 'GPI', 'PSMB2', 'REEP5', 'ALDOA', 'LDHA',
  'ENO1', 'PKM', 'PFKP', 'TPI1', 'HK1', 'CS', 'MDH2', 'ATP5F1A', 'COX4I1', 'NDUFA1',
  'TP53', 'BRCA1', 'EGFR', 'KRAS', 'PIK3CA', 'PTEN', 'AKT1', 'MAPK1', 'RB1', 'CDK2',
  'CDK4', 'CCND1', 'VEGFA', 'HIF1A', 'NFKB1', 'RELA', 'JUN', 'FOS', 'SP1', 'CREB1',
  'CTNNB1', 'SMAD2', 'SMAD3', 'SMAD4', 'TGFB1', 'IL10', 'IFNG', 'IL2', 'IL4', 'IL17A',
  'CXCR4', 'CCR5', 'ITGB1', 'ITGA4', 'ICAM1', 'VCAM1', 'CD4', 'CD14', 'CD19', 'MS4A1',
  'NCAM1', 'FCGR3A', 'ITGAM', 'HLA-A', 'HLA-B', 'HLA-DRA', 'CD86', 'CD80', 'CD40', 'PTPRC',
];

export interface BuiltInDataset {
  id: string;
  label: string;
  description: string;
  countMatrixTSV: string;
  metadataCSV: string;
}

function buildDataset(
  id: string,
  label: string,
  description: string,
  group1: string,
  group2: string,
  samplePrefix1: string,
  samplePrefix2: string,
  samplesPerGroup: number,
  seed: number
): BuiltInDataset {
  const rng = createRng(seed);
  const sampleIds: string[] = [];
  const metaRows: string[] = ['SampleID,TumorType'];

  for (let i = 1; i <= samplesPerGroup; i++) {
    const sId = `${samplePrefix1}_${String(i).padStart(2, '0')}`;
    sampleIds.push(sId);
    metaRows.push(`${sId},${group1}`);
  }
  for (let i = 1; i <= samplesPerGroup; i++) {
    const sId = `${samplePrefix2}_${String(i).padStart(2, '0')}`;
    sampleIds.push(sId);
    metaRows.push(`${sId},${group2}`);
  }

  const lines: string[] = [`GeneID\t${sampleIds.join('\t')}`];
  const libMultipliers = sampleIds.map(() => 0.75 + rng() * 0.55);

  const emitGene = (geneId: string, baseMean: number, log2fc: number, dispersion: number) => {
    const counts = sampleIds.map((_, sIdx) => {
      const isGroup2 = sIdx >= samplesPerGroup;
      const fcMult = isGroup2 ? Math.pow(2, log2fc) : 1;
      const mu = baseMean * fcMult * libMultipliers[sIdx];
      const sd = Math.sqrt(mu + dispersion * mu * mu);
      const val = Math.max(0, Math.round(mu + normalApprox(rng) * sd));
      return val;
    });
    lines.push(`${geneId}\t${counts.join('\t')}`);
  };

  UP_GENES_LYME.forEach((gene, idx) => {
    const fc = 1.2 + (idx % 5) * 0.45 + rng() * 0.5;
    const base = 120 + (idx % 7) * 85;
    emitGene(gene, base, fc, 0.04 + rng() * 0.04);
  });

  DOWN_GENES_LYME.forEach((gene, idx) => {
    const fc = -(1.15 + (idx % 4) * 0.4 + rng() * 0.45);
    const base = 260 + (idx % 6) * 95;
    emitGene(gene, base, fc, 0.04 + rng() * 0.04);
  });

  // Mildly significant PValue-only or FC-only genes to populate all 4 EnhancedVolcano colors
  for (let i = 1; i <= 25; i++) {
    emitGene(`MOD_FC_${i}`, 25 + (i % 5) * 8, i % 2 === 0 ? 1.35 : -1.35, 0.35);
  }
  for (let i = 1; i <= 25; i++) {
    emitGene(`MOD_P_${i}`, 600 + i * 25, i % 2 === 0 ? 0.55 : -0.55, 0.015);
  }

  HOUSEKEEPING_GENES.forEach((gene, idx) => {
    const base = 220 + (idx % 12) * 110;
    const tinyNoiseFC = (rng() - 0.5) * 0.28;
    emitGene(gene, base, tinyNoiseFC, 0.05 + rng() * 0.04);
  });

  // Low-count genes to exercise filterByExpr removal
  for (let i = 1; i <= 20; i++) {
    emitGene(`LOW_EXPR_${i}`, 0.4, 0, 0.2);
  }

  return {
    id,
    label,
    description,
    countMatrixTSV: lines.join('\n'),
    metadataCSV: metaRows.join('\n'),
  };
}

export const BUILT_IN_DATASETS: BuiltInDataset[] = [
  buildDataset(
    'gse63085_lyme',
    'GSE63085 Sample (Healthy vs Infected PBMC)',
    'Example PBMC RNA-seq count matrix modeled after GSE63085 Acute Lyme Disease (12 samples, 240 genes) with interferon-stimulated DEGs.',
    'Healthy',
    'Infected',
    'Healthy_PBMC',
    'Lyme_Acute',
    6,
    63085
  ),
  buildDataset(
    'primary_metastasis',
    'Primary vs Metastasis Sample Cohort',
    'Example tumor cohort matching the R script default TumorType labels (Primary vs Metastasis, 12 samples, 240 genes).',
    'Primary',
    'Metastasis',
    'Primary',
    'Metastasis',
    6,
    42019
  ),
];
