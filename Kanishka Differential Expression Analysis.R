# ──────────────────────────────────────────────────────────────────────────────
# edgeR RNA-seq Differential Expression Analysis & Visualization
# All plots appear interactively in the RStudio Plots pane (no file output)
# ──────────────────────────────────────────────────────────────────────────────

# 0. Install and Load Necessary Packages ---------------------------------
pkg_cran <- c("ggplot2", "pheatmap", "reshape2", "readr", "dplyr")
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

suppressPackageStartupMessages({
  library(edgeR)
  library(EnhancedVolcano)
  library(ggplot2)
  library(pheatmap)
  library(reshape2)
  library(readr)
  library(dplyr)
})

# 1. Define Paths --------------------------------------------------------
base_dir <- "C:/Users/kanis/Downloads/Differential Expression Analysis - EdgeR" # Change as needed

count_matrix_file <- file.path(base_dir, "count_matrix.tsv")
metadata_file     <- file.path(base_dir, "metadata_main.csv")
results_csv       <- file.path(base_dir, "DE_results_edgeR.csv")

# 2. Load Count Matrix ---------------------------------------------------
if (!file.exists(count_matrix_file)) {
  stop(paste("Error: 'count_matrix.tsv' not found at", count_matrix_file))
}
counts.df <- read_tsv(count_matrix_file, show_col_types = FALSE)

# 3. Clean Gene IDs ------------------------------------------------------
counts.df <- counts.df %>%
  filter(!is.na(GeneID) & GeneID != "") %>%
  distinct(GeneID, .keep_all = TRUE)
rownames(counts.df) <- counts.df$GeneID
counts.df$GeneID    <- NULL

# 4. Prepare Metadata ----------------------------------------------------
if (!file.exists(metadata_file)) {
  sample_ids_from_counts <- colnames(counts.df)
  num_samples <- length(sample_ids_from_counts)
  if (num_samples == 0) stop("No samples found in count matrix columns.")
  if (num_samples %% 2 != 0) stop("Odd number of samples detected. Please create 'metadata_main.csv' manually.")
  num_per_group <- num_samples / 2
  metadata <- data.frame(
    SampleID  = sample_ids_from_counts,
    TumorType = rep(c("Primary", "Metastasis"), each = num_per_group),
    stringsAsFactors = FALSE
  )
  write.csv(metadata, metadata_file, row.names = FALSE)
} else {
  metadata <- read.csv(metadata_file, stringsAsFactors = FALSE)
}

# 5. edgeR Differential Expression Analysis ------------------------------
primary_samples <- metadata$SampleID[metadata$TumorType == "Primary"]
metastasis_samples <- metadata$SampleID[metadata$TumorType == "Metastasis"]
primary_samples <- intersect(primary_samples, colnames(counts.df))
metastasis_samples <- intersect(metastasis_samples, colnames(counts.df))

if (length(primary_samples) < 2 || length(metastasis_samples) < 2) {
  warning("Less than 2 replicates in one or both groups. Results may be unreliable.")
}
if (length(primary_samples) == 0 || length(metastasis_samples) == 0) {
  stop("No samples found for one or both groups. Check metadata/sample names.")
}

sample_order <- c(primary_samples, metastasis_samples)
counts_ordered <- counts.df[, sample_order]
group <- factor(metadata$TumorType[match(sample_order, metadata$SampleID)])
dge <- DGEList(counts = counts_ordered, group = group)

keep <- filterByExpr(dge)
dge <- dge[keep, , keep.lib.sizes = FALSE]

dge <- calcNormFactors(dge)
design <- model.matrix(~ group, data = dge$samples)
fit <- glmQLFit(dge, design, robust = TRUE)
qlf <- glmQLFTest(fit, coef = ncol(design))
all_genes_results <- topTags(qlf, n = Inf)$table

write.csv(all_genes_results, results_csv, row.names = TRUE)

# 6. Plots: All plots appear interactively in RStudio/Plots panel --------

# 6a. Volcano Plot
df_for_plot <- all_genes_results %>%
  as.data.frame() %>%
  mutate(
    Direction = ifelse(logFC > 0, "Up", "Down"),
    Significance = ifelse(FDR < 0.05, "Significant", "Not Significant")
  )

EnhancedVolcano(df_for_plot,
                lab = rownames(df_for_plot),
                x = 'logFC',
                y = 'PValue',
                pCutoff = 0.05,
                FCcutoff = 1,
                pointSize = 1.5,
                col = c('grey30', 'forestgreen', 'royalblue', 'red'),
                colAlpha = 0.8,
                title = 'Differential Expression: Primary vs Metastasis',
                subtitle = 'EnhancedVolcano Plot',
                caption = 'FDR < 0.05, |Log2FC| > 1',
                gridlines.major = FALSE,
                gridlines.minor = FALSE,
                drawConnectors = TRUE,
                widthConnectors = 0.5,
                colConnectors = 'black',
                legendLabels = c('Not significant', 'Log2 FC', 'P-value', 'P-value & Log2 FC')
)

# 6b. Heatmap of Top 50 Genes
logCPM <- cpm(dge, log = TRUE)
top_50_sig_genes <- all_genes_results %>%
  filter(FDR < 0.05) %>%
  arrange(FDR) %>%
  head(50)
top_50_gene_names <- rownames(top_50_sig_genes)
top_50_gene_names <- intersect(top_50_gene_names, rownames(logCPM))

if (length(top_50_gene_names) > 0) {
  heatmap_matrix <- logCPM[top_50_gene_names, ]
  annotation_col <- data.frame(
    TumorType = dge$samples$group[match(colnames(heatmap_matrix), rownames(dge$samples))]
  )
  rownames(annotation_col) <- colnames(heatmap_matrix)
  pheatmap(heatmap_matrix,
           cluster_rows = TRUE,
           show_rownames = TRUE,
           cluster_cols = TRUE,
           annotation_col = annotation_col,
           fontsize_row = 8,
           fontsize_col = 10,
           main = "Heatmap of Top 50 Differentially Expressed Genes")
} else {
  plot.new(); text(0.5, 0.5, "No significant genes for heatmap.", cex = 1.2)
}

# 6c. PCA Plot
pca <- prcomp(t(logCPM), scale. = TRUE)
pca_df <- data.frame(
  PC1 = pca$x[,1],
  PC2 = pca$x[,2],
  TumorType = dge$samples$group
)
ggplot(pca_df, aes(x=PC1, y=PC2, color=TumorType)) +
  geom_point(size=4) +
  theme_minimal() +
  labs(title="PCA Plot of Samples", x="PC1", y="PC2") +
  theme(text=element_text(size=14))

# 6d. MA Plot (interactive, no decideTestsDGE needed)
ma_df <- as.data.frame(all_genes_results)
ma_df$Signif <- ifelse(ma_df$FDR < 0.05, "Significant", "Not significant")
ggplot(ma_df, aes(x=logCPM, y=logFC, color=Signif)) +
  geom_point(alpha=0.6) +
  scale_color_manual(values=c("grey", "red")) +
  geom_hline(yintercept=0, linetype="dashed") +
  geom_hline(yintercept=c(-1,1), color="blue", linetype="dotted") +
  labs(title="MA Plot", x="Average logCPM", y="logFC") +
  theme_minimal()

# 6e. Box Plot for a Selected Gene
gene_to_plot <- rownames(logCPM)[1] # change to "TP53" or another if you wish
if (gene_to_plot %in% rownames(logCPM)) {
  box_df <- data.frame(
    Expression = logCPM[gene_to_plot, ],
    TumorType = dge$samples$group
  )
  ggplot(box_df, aes(x=TumorType, y=Expression, fill=TumorType)) +
    geom_boxplot() +
    geom_jitter(width=0.2, alpha=0.7) +
    theme_minimal() +
    labs(title=paste("Expression of", gene_to_plot), y="logCPM") +
    theme(text=element_text(size=14))
} else {
  plot.new(); text(0.5, 0.5, "Gene not found for boxplot.", cex = 1.2)
}

# 6f. Violin Plot for a Selected Gene
if (gene_to_plot %in% rownames(logCPM)) {
  ggplot(box_df, aes(x=TumorType, y=Expression, fill=TumorType)) +
    geom_violin(trim=FALSE, alpha=0.7) +
    geom_jitter(width=0.2, size=2, alpha=0.5) +
    theme_minimal() +
    labs(title=paste("Violin Plot of", gene_to_plot), y="logCPM") +
    theme(text=element_text(size=14))
}

# 6g. Scatter Plot of Two Genes
gene1 <- rownames(logCPM)[1]
gene2 <- rownames(logCPM)[2]
if (all(c(gene1, gene2) %in% rownames(logCPM))) {
  scatter_df <- data.frame(
    Gene1 = logCPM[gene1, ],
    Gene2 = logCPM[gene2, ],
    TumorType = dge$samples$group
  )
  ggplot(scatter_df, aes(x=Gene1, y=Gene2, color=TumorType)) +
    geom_point(size=3, alpha=0.7) +
    theme_minimal() +
    labs(title=paste("Scatter Plot:", gene1, "vs", gene2),
         x=paste(gene1, "logCPM"), y=paste(gene2, "logCPM")) +
    theme(text=element_text(size=14))
}

message("\n✅ All analysis and plots complete! View and export plots from your RStudio Plots panel.")
