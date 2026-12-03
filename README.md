# Differential Expression Analysis

Interactive RNA-seq differential expression analysis and visualization web application + R Shiny dashboard (`shiny/app.R`), ported from the `edgeR` R pipeline (`kanishkapm/Differential-Expression-Analysis`, GSE63085 Acute Lyme Disease PBMC analysis).

## Web App (Node.js / Vite)
```bash
npm install
npm run dev
```

## R Shiny Dashboard (`shiny/app.R`)
`shiny/renv.lock` is included in `shiny/` with all CRAN and Bioconductor 3.24 dependencies (`R 4.6.0`).

- **Posit Connect Cloud**: Select `shiny/app.R` as the primary file when publishing from GitHub (`shiny/renv.lock` sits in the same folder).
- **Local RStudio**:
  ```r
  shiny::runApp("shiny/app.R")
  ```
