# ──────────────────────────────────────────────────────────────────────────────
# edgeR RNA-seq Differential Expression Analysis — R Shiny Dashboard
# Converted from Kanishka Differential Expression Analysis.R
# Run in RStudio or terminal with: shiny::runApp("app.R")
# ──────────────────────────────────────────────────────────────────────────────

# 0. Load Necessary Packages (auto-install locally only; shinyapps.io bundles via library())
if (interactive() && Sys.getenv("SHINY_PORT") == "") {
  pkg_cran <- c(
    "shiny", "shinydashboard", "DT",
    "ggplot2", "pheatmap", "reshape2", "readr", "dplyr"
  )
  pkg_bioc <- c("edgeR", "EnhancedVolcano")

  if (!requireNamespace("BiocManager", quietly = TRUE)) {
    install.packages("BiocManager")
  }

  for (p in pkg_bioc) {
    if (!requireNamespace(p, quietly = TRUE)) {
      BiocManager::install(p, ask = FALSE, update = FALSE, quiet = TRUE)
    }
  }

  for (p in pkg_cran) {
    if (!requireNamespace(p, quietly = TRUE)) {
      install.packages(p, quiet = TRUE)
    }
  }
}

suppressPackageStartupMessages({
  library(shiny)
  library(shinydashboard)
  library(DT)
  library(edgeR)
  library(EnhancedVolcano)
  library(ggplot2)
  library(pheatmap)
  library(reshape2)
  library(readr)
  library(dplyr)
  library(grid)
})

# Allow larger count matrix uploads (up to 100 MB)
options(shiny.maxRequestSize = 100 * 1024^2)

# Helper: Generate a small built-in demo count matrix if user hasn't uploaded files yet
generate_demo_counts <- function() {
  set.seed(63085)
  samples <- c(paste0("Primary_", 1:6), paste0("Metastasis_", 1:6))
  n_genes <- 200
  gene_ids <- c(
    "CXCL10", "IFIT1", "IFI44L", "OAS1", "MX1", "STAT1", "ISG15", "IRF7", "RSAD2", "TP53",
    "MYC", "BRCA1", "EGFR", "IL1B", "TNF", "CD274", "FOXP3", "MKI67", "GAPDH", "ACTB",
    paste0("GENE_", seq_len(n_genes - 20))
  )
  mat <- matrix(rpois(n_genes * length(samples), lambda = 180), nrow = n_genes, ncol = length(samples))
  # Inject realistic differential expression in first 35 genes
  mat[1:20, 7:12] <- mat[1:20, 7:12] * 4
  mat[21:35, 1:6] <- mat[21:35, 1:6] * 3
  df <- as.data.frame(mat)
  colnames(df) <- samples
  cbind(GeneID = gene_ids, df)
}

# 1. Shiny UI ------------------------------------------------------------------
ui <- dashboardPage(
  skin = "blue",
  dashboardHeader(title = "edgeR DE Dashboard"),
  dashboardSidebar(
    width = 280,
    sidebarMenu(
      menuItem("Plots Panel", tabName = "plots", icon = icon("chart-area")),
      menuItem("Heatmap (Top 50)", tabName = "heatmap", icon = icon("th")),
      menuItem("Gene Explorer", tabName = "gene_explorer", icon = icon("dna")),
      menuItem("DE Results Table", tabName = "table", icon = icon("table"))
    ),
    hr(),
    div(
      style = "padding: 0 15px;",
      fileInput("counts_file", "Count Matrix (count_matrix.tsv)", accept = c(".tsv", ".txt", ".csv")),
      fileInput("meta_file", "Metadata CSV (metadata_main.csv)", accept = c(".csv", ".tsv")),
      checkboxInput("use_demo", "Use built-in demo dataset if no file", value = TRUE),
      numericInput("p_cutoff", "Volcano P-value Cutoff", value = 0.05, min = 0.0001, max = 0.5, step = 0.01),
      numericInput("fc_cutoff", "Volcano |Log2FC| Cutoff", value = 1, min = 0, max = 10, step = 0.25),
      selectInput("selected_gene", "Gene (Box & Violin Plots)", choices = NULL),
      selectInput("scatter_gene1", "Scatter Gene X", choices = NULL),
      selectInput("scatter_gene2", "Scatter Gene Y", choices = NULL),
      br(),
      actionButton("run_btn", "Run DE Analysis", icon = icon("play"), width = "100%", class = "btn-primary"),
      br(), br(),
      downloadButton("download_results", "DE_results_edgeR.csv", style = "width: 100%; color: #1e293b;"),
      br(), br(),
      downloadButton("download_metadata", "metadata_main.csv", style = "width: 100%; color: #1e293b;")
    )
  ),
  dashboardBody(
    fluidRow(
      valueBoxOutput("box_total_genes", width = 3),
      valueBoxOutput("box_retained_genes", width = 3),
      valueBoxOutput("box_sig_genes", width = 3),
      valueBoxOutput("box_samples", width = 3)
    ),
    tabItems(
      tabItem(
        tabName = "plots",
        fluidRow(
          box(
            title = "Volcano Plot (EnhancedVolcano)", status = "primary", solidHeader = TRUE, width = 6,
            plotOutput("volcano_plot", height = "460px")
          ),
          box(
            title = "MA Plot", status = "primary", solidHeader = TRUE, width = 6,
            plotOutput("ma_plot", height = "460px")
          )
        ),
        fluidRow(
          box(
            title = "PCA Plot of Samples", status = "info", solidHeader = TRUE, width = 6,
            plotOutput("pca_plot", height = "420px")
          ),
          box(
            title = "Scatter Plot of Two Genes", status = "info", solidHeader = TRUE, width = 6,
            plotOutput("scatter_plot", height = "420px")
          )
        )
      ),
      tabItem(
        tabName = "heatmap",
        fluidRow(
          box(
            title = "Heatmap of Top 50 Differentially Expressed Genes", status = "primary", solidHeader = TRUE, width = 12,
            plotOutput("heatmap_plot", height = "680px")
          )
        )
      ),
      tabItem(
        tabName = "gene_explorer",
        fluidRow(
          box(
            title = "Box Plot for Selected Gene", status = "primary", solidHeader = TRUE, width = 6,
            plotOutput("box_plot", height = "440px")
          ),
          box(
            title = "Violin Plot for Selected Gene", status = "primary", solidHeader = TRUE, width = 6,
            plotOutput("violin_plot", height = "440px")
          )
        )
      ),
      tabItem(
        tabName = "table",
        fluidRow(
          box(
            title = "edgeR Differential Expression Results", status = "primary", solidHeader = TRUE, width = 12,
            DT::dataTableOutput("de_table")
          )
        )
      )
    )
  )
)

# 2. Shiny Server --------------------------------------------------------------
server <- function(input, output, session) {

  raw_counts <- reactive({
    if (!is.null(input$counts_file)) {
      ext <- tools::file_ext(input$counts_file$name)
      if (tolower(ext) == "csv") {
        readr::read_csv(input$counts_file$datapath, show_col_types = FALSE)
      } else {
        readr::read_tsv(input$counts_file$datapath, show_col_types = FALSE)
      }
    } else if (isTRUE(input$use_demo)) {
      generate_demo_counts()
    } else {
      NULL
    }
  })

  analysis_res <- eventReactive(
    list(input$run_btn, raw_counts(), input$meta_file),
    {
      counts.df <- raw_counts()
      validate(need(!is.null(counts.df), "Upload a count_matrix.tsv file or enable the built-in demo dataset."))
      validate(need("GeneID" %in% colnames(counts.df), "Count matrix must contain a 'GeneID' column."))

      # Clean Gene IDs
      counts.df <- counts.df %>%
        filter(!is.na(GeneID) & GeneID != "") %>%
        distinct(GeneID, .keep_all = TRUE)
      counts_mat <- as.data.frame(counts.df)
      rownames(counts_mat) <- counts_mat$GeneID
      counts_mat$GeneID <- NULL
      total_input_genes <- nrow(counts_mat)

      # Prepare Metadata
      if (is.null(input$meta_file)) {
        sample_ids_from_counts <- colnames(counts_mat)
        num_samples <- length(sample_ids_from_counts)
        validate(need(num_samples > 0, "No samples found in count matrix columns."))
        validate(need(num_samples %% 2 == 0, "Odd number of samples detected. Please upload metadata_main.csv."))
        num_per_group <- num_samples / 2
        metadata <- data.frame(
          SampleID  = sample_ids_from_counts,
          TumorType = rep(c("Primary", "Metastasis"), each = num_per_group),
          stringsAsFactors = FALSE
        )
      } else {
        metadata <- read.csv(input$meta_file$datapath, stringsAsFactors = FALSE)
      }

      # edgeR Differential Expression Analysis
      groups_present <- unique(metadata$TumorType)
      validate(need(length(groups_present) >= 2, "Metadata must define at least 2 groups."))
      g1_name <- if ("Primary" %in% groups_present) "Primary" else groups_present[1]
      g2_name <- if ("Metastasis" %in% groups_present) "Metastasis" else groups_present[groups_present != g1_name][1]

      primary_samples <- intersect(metadata$SampleID[metadata$TumorType == g1_name], colnames(counts_mat))
      metastasis_samples <- intersect(metadata$SampleID[metadata$TumorType == g2_name], colnames(counts_mat))

      validate(need(length(primary_samples) > 0 && length(metastasis_samples) > 0,
                    "No samples found for one or both groups. Check metadata/sample names."))

      if (length(primary_samples) < 2 || length(metastasis_samples) < 2) {
        showNotification("Less than 2 replicates in one or both groups. Results may be unreliable.", type = "warning")
      }

      sample_order <- c(primary_samples, metastasis_samples)
      counts_ordered <- counts_mat[, sample_order, drop = FALSE]
      group <- factor(metadata$TumorType[match(sample_order, metadata$SampleID)], levels = c(g1_name, g2_name))

      dge <- DGEList(counts = counts_ordered, group = group)
      keep <- filterByExpr(dge)
      dge <- dge[keep, , keep.lib.sizes = FALSE]
      dge <- calcNormFactors(dge)

      design <- model.matrix(~ group, data = dge$samples)
      fit <- glmQLFit(dge, design, robust = TRUE)
      qlf <- glmQLFTest(fit, coef = ncol(design))
      all_genes_results <- topTags(qlf, n = Inf)$table
      logCPM <- cpm(dge, log = TRUE)

      list(
        total_input_genes = total_input_genes,
        dge = dge,
        all_genes_results = all_genes_results,
        logCPM = logCPM,
        metadata = metadata,
        g1_name = g1_name,
        g2_name = g2_name
      )
    },
    ignoreNULL = FALSE
  )

  # Populate gene dropdown selectors dynamically
  observeEvent(analysis_res(), {
    res <- analysis_res()
    genes <- rownames(res$logCPM)
    if (length(genes) > 0) {
      top_gene <- rownames(res$all_genes_results)[1]
      second_gene <- if (length(genes) >= 2) rownames(res$all_genes_results)[2] else top_gene
      updateSelectInput(session, "selected_gene", choices = genes, selected = top_gene)
      updateSelectInput(session, "scatter_gene1", choices = genes, selected = top_gene)
      updateSelectInput(session, "scatter_gene2", choices = genes, selected = second_gene)
    }
  })

  # Value Boxes
  output$box_total_genes <- renderValueBox({
    res <- analysis_res()
    valueBox(res$total_input_genes, "Input Genes", icon = icon("dna"), color = "light-blue")
  })
  output$box_retained_genes <- renderValueBox({
    res <- analysis_res()
    valueBox(nrow(res$logCPM), "Retained (filterByExpr)", icon = icon("filter"), color = "aqua")
  })
  output$box_sig_genes <- renderValueBox({
    res <- analysis_res()
    n_sig <- sum(res$all_genes_results$FDR < 0.05, na.rm = TRUE)
    valueBox(n_sig, "Significant (FDR < 0.05)", icon = icon("star"), color = "green")
  })
  output$box_samples <- renderValueBox({
    res <- analysis_res()
    valueBox(ncol(res$logCPM), paste(res$g1_name, "vs", res$g2_name), icon = icon("vials"), color = "purple")
  })

  # 6a. Volcano Plot
  output$volcano_plot <- renderPlot({
    res <- analysis_res()
    df_for_plot <- res$all_genes_results %>%
      as.data.frame() %>%
      mutate(
        Direction = ifelse(logFC > 0, "Up", "Down"),
        Significance = ifelse(FDR < 0.05, "Significant", "Not Significant")
      )

    EnhancedVolcano(
      df_for_plot,
      lab = rownames(df_for_plot),
      x = "logFC",
      y = "PValue",
      pCutoff = input$p_cutoff,
      FCcutoff = input$fc_cutoff,
      pointSize = 1.8,
      col = c("grey30", "forestgreen", "royalblue", "red"),
      colAlpha = 0.8,
      title = paste("Differential Expression:", res$g1_name, "vs", res$g2_name),
      subtitle = "EnhancedVolcano Plot",
      caption = paste0("FDR < 0.05, |Log2FC| > ", input$fc_cutoff),
      gridlines.major = FALSE,
      gridlines.minor = FALSE,
      drawConnectors = TRUE,
      widthConnectors = 0.5,
      colConnectors = "black",
      legendLabels = c("Not significant", "Log2 FC", "P-value", "P-value & Log2 FC")
    )
  })

  # 6b. Heatmap of Top 50 Genes
  output$heatmap_plot <- renderPlot({
    res <- analysis_res()
    logCPM <- res$logCPM
    top_50_sig_genes <- res$all_genes_results %>%
      filter(FDR < 0.05) %>%
      arrange(FDR) %>%
      head(50)
    top_50_gene_names <- intersect(rownames(top_50_sig_genes), rownames(logCPM))

    if (length(top_50_gene_names) > 1) {
      heatmap_matrix <- logCPM[top_50_gene_names, , drop = FALSE]
      annotation_col <- data.frame(
        TumorType = res$dge$samples$group[match(colnames(heatmap_matrix), rownames(res$dge$samples))]
      )
      rownames(annotation_col) <- colnames(heatmap_matrix)
      ph <- pheatmap(
        heatmap_matrix,
        cluster_rows = TRUE,
        show_rownames = TRUE,
        cluster_cols = TRUE,
        annotation_col = annotation_col,
        fontsize_row = 8,
        fontsize_col = 10,
        main = "Heatmap of Top 50 Differentially Expressed Genes",
        silent = TRUE
      )
      grid::grid.newpage()
      grid::grid.draw(ph$gtable)
    } else {
      plot.new()
      text(0.5, 0.5, "No significant genes for heatmap.", cex = 1.2)
    }
  })

  # 6c. PCA Plot
  output$pca_plot <- renderPlot({
    res <- analysis_res()
    logCPM <- res$logCPM
    pca <- prcomp(t(logCPM), scale. = TRUE)
    pca_df <- data.frame(
      PC1 = pca$x[, 1],
      PC2 = pca$x[, 2],
      TumorType = res$dge$samples$group,
      SampleID = colnames(logCPM)
    )
    ggplot(pca_df, aes(x = PC1, y = PC2, color = TumorType, label = SampleID)) +
      geom_point(size = 4) +
      geom_text(vjust = -0.8, size = 3.2, show.legend = FALSE) +
      theme_minimal() +
      labs(title = "PCA Plot of Samples", x = "PC1", y = "PC2") +
      theme(text = element_text(size = 14))
  })

  # 6d. MA Plot
  output$ma_plot <- renderPlot({
    res <- analysis_res()
    ma_df <- as.data.frame(res$all_genes_results)
    ma_df$Signif <- ifelse(ma_df$FDR < 0.05, "Significant", "Not significant")
    ggplot(ma_df, aes(x = logCPM, y = logFC, color = Signif)) +
      geom_point(alpha = 0.6) +
      scale_color_manual(values = c("Not significant" = "grey", "Significant" = "red")) +
      geom_hline(yintercept = 0, linetype = "dashed") +
      geom_hline(yintercept = c(-1, 1), color = "blue", linetype = "dotted") +
      labs(title = "MA Plot", x = "Average logCPM", y = "logFC") +
      theme_minimal() +
      theme(text = element_text(size = 13))
  })

  # 6e. Box Plot for Selected Gene
  output$box_plot <- renderPlot({
    res <- analysis_res()
    logCPM <- res$logCPM
    gene_to_plot <- input$selected_gene
    if (!is.null(gene_to_plot) && gene_to_plot %in% rownames(logCPM)) {
      box_df <- data.frame(
        Expression = logCPM[gene_to_plot, ],
        TumorType = res$dge$samples$group
      )
      ggplot(box_df, aes(x = TumorType, y = Expression, fill = TumorType)) +
        geom_boxplot(alpha = 0.7) +
        geom_jitter(width = 0.2, alpha = 0.7) +
        theme_minimal() +
        labs(title = paste("Expression of", gene_to_plot), y = "logCPM") +
        theme(text = element_text(size = 14))
    } else {
      plot.new()
      text(0.5, 0.5, "Gene not found for boxplot.", cex = 1.2)
    }
  })

  # 6f. Violin Plot for Selected Gene
  output$violin_plot <- renderPlot({
    res <- analysis_res()
    logCPM <- res$logCPM
    gene_to_plot <- input$selected_gene
    if (!is.null(gene_to_plot) && gene_to_plot %in% rownames(logCPM)) {
      box_df <- data.frame(
        Expression = logCPM[gene_to_plot, ],
        TumorType = res$dge$samples$group
      )
      ggplot(box_df, aes(x = TumorType, y = Expression, fill = TumorType)) +
        geom_violin(trim = FALSE, alpha = 0.7) +
        geom_jitter(width = 0.2, size = 2, alpha = 0.5) +
        theme_minimal() +
        labs(title = paste("Violin Plot of", gene_to_plot), y = "logCPM") +
        theme(text = element_text(size = 14))
    } else {
      plot.new()
      text(0.5, 0.5, "Gene not found for violin plot.", cex = 1.2)
    }
  })

  # 6g. Scatter Plot of Two Genes
  output$scatter_plot <- renderPlot({
    res <- analysis_res()
    logCPM <- res$logCPM
    gene1 <- input$scatter_gene1
    gene2 <- input$scatter_gene2
    if (!is.null(gene1) && !is.null(gene2) && all(c(gene1, gene2) %in% rownames(logCPM))) {
      scatter_df <- data.frame(
        Gene1 = logCPM[gene1, ],
        Gene2 = logCPM[gene2, ],
        TumorType = res$dge$samples$group
      )
      ggplot(scatter_df, aes(x = Gene1, y = Gene2, color = TumorType)) +
        geom_point(size = 3, alpha = 0.7) +
        theme_minimal() +
        labs(
          title = paste("Scatter Plot:", gene1, "vs", gene2),
          x = paste(gene1, "logCPM"),
          y = paste(gene2, "logCPM")
        ) +
        theme(text = element_text(size = 14))
    }
  })

  # DE Results Table
  output$de_table <- DT::renderDataTable({
    res <- analysis_res()
    df <- cbind(
      GeneID = rownames(res$all_genes_results),
      as.data.frame(res$all_genes_results)
    ) %>%
      mutate(
        logFC = round(logFC, 4),
        logCPM = round(logCPM, 4),
        F = round(F, 3),
        PValue = signif(PValue, 4),
        FDR = signif(FDR, 4)
      )
    DT::datatable(df, options = list(pageLength = 20, scrollX = TRUE), rownames = FALSE)
  })

  # Downloads
  output$download_results <- downloadHandler(
    filename = function() "DE_results_edgeR.csv",
    content = function(file) {
      write.csv(analysis_res()$all_genes_results, file, row.names = TRUE)
    }
  )

  output$download_metadata <- downloadHandler(
    filename = function() "metadata_main.csv",
    content = function(file) {
      write.csv(analysis_res()$metadata, file, row.names = FALSE)
    }
  )
}

shinyApp(ui = ui, server = server)
