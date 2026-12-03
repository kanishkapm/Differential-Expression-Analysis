# Differential Expression Analysis

Interactive RNA-seq differential expression analysis and visualization web application ported from the `edgeR` R pipeline (`kanishkapm/Differential-Expression-Analysis`, GSE63085 Acute Lyme Disease PBMC analysis).

## Features
- Upload `count_matrix.tsv` and optional `metadata_main.csv` (or explore with built-in sample cohorts).
- Gene ID cleaning, `filterByExpr` low-count filtering, TMM normalization, Negative Binomial Quasi-Likelihood differential expression testing, and Benjamini-Hochberg FDR adjustment.
- All 7 interactive plots with SVG export: EnhancedVolcano plot, clustered Top-50 DEG Heatmap, PCA plot, MA plot, Gene Expression Box plot, Violin plot, and Two-Gene Scatter plot.
- Searchable/sortable results table and CSV export (`DE_results_edgeR.csv` and `metadata_main.csv`).

## Development
```bash
npm install
npm run dev
```
