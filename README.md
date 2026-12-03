# Differential Expression Analysis

**Live R Shiny Dashboard:** [https://01a23acc-99ee-b6ce-e206-bab0a88932a4.share.connect.posit.cloud](https://01a23acc-99ee-b6ce-e206-bab0a88932a4.share.connect.posit.cloud)

Interactive RNA-seq differential expression analysis and visualization application (`app.R` R Shiny dashboard + Node/Vite web workbench), ported from the `edgeR` R pipeline (`kanishkapm/Differential-Expression-Analysis`, GSE63085 Acute Lyme Disease PBMC analysis).

## R Shiny Dashboard (`app.R`)
Deployed on Posit Connect Cloud via `manifest.json`:
- **Live App**: [01a23acc-99ee-b6ce-e206-bab0a88932a4.share.connect.posit.cloud](https://01a23acc-99ee-b6ce-e206-bab0a88932a4.share.connect.posit.cloud)
- **Run locally in RStudio**:
  ```r
  shiny::runApp("app.R")
  ```

## Web App (Node.js / Vite)
```bash
npm install
npm run dev
```
