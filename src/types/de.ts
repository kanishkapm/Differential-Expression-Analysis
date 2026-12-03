export interface CountMatrix {
  geneIds: string[];
  sampleIds: string[];
  counts: number[][]; // [geneIndex][sampleIndex]
  removedEmptyCount: number;
  removedDuplicateCount: number;
}

export interface SampleMetadataRow {
  SampleID: string;
  TumorType: string;
}

export interface DEResultRow {
  geneId: string;
  logFC: number;
  logCPM: number;
  F: number;
  PValue: number;
  FDR: number;
  direction: 'Up' | 'Down';
  significance: 'Significant' | 'Not Significant';
}

export interface PCASamplePoint {
  sampleId: string;
  group: string;
  pc1: number;
  pc2: number;
}

export interface DendrogramNode {
  left?: DendrogramNode;
  right?: DendrogramNode;
  leafIndex?: number;
  height: number;
  order: number[];
}

export interface AnalysisSummary {
  totalInputGenes: number;
  retainedGenes: number;
  filteredOutGenes: number;
  significantFDR05: number;
  upRegulated: number;
  downRegulated: number;
  group1Name: string;
  group2Name: string;
  group1Count: number;
  group2Count: number;
}

export interface AnalysisResult {
  results: DEResultRow[];
  filteredGeneIds: string[];
  sampleIds: string[];
  sampleGroups: string[];
  groupNames: [string, string];
  logCPM: number[][]; // [filteredGeneIndex][sampleIndex]
  normFactors: number[];
  librarySizes: number[];
  pca: {
    points: PCASamplePoint[];
    varianceExplained: [number, number];
  };
  warnings: string[];
  summary: AnalysisSummary;
}
