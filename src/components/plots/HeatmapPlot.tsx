import React, { useMemo, useState } from 'react';
import type { DendrogramNode, DEResultRow } from '../../types/de';
import { clusterCols, clusterRows } from '../../utils/differentialExpression';
import { PlotFrame } from './PlotFrame';

interface HeatmapPlotProps {
  results: DEResultRow[];
  filteredGeneIds: string[];
  sampleIds: string[];
  sampleGroups: string[];
  groupNames: [string, string];
  logCPM: number[][];
}

function interpolateRdBu(t: number): string {
  // t in [0, 1]: 0 = blue (#2563eb), 0.5 = light cream (#f8fafc), 1 = red (#dc2626)
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped < 0.5) {
    const k = clamped * 2;
    const r = Math.round(37 + k * (248 - 37));
    const g = Math.round(99 + k * (250 - 99));
    const b = Math.round(235 + k * (252 - 235));
    return `rgb(${r},${g},${b})`;
  }
  const k = (clamped - 0.5) * 2;
  const r = Math.round(248 + k * (220 - 248));
  const g = Math.round(250 + k * (38 - 250));
  const b = Math.round(252 + k * (38 - 252));
  return `rgb(${r},${g},${b})`;
}

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function collectRowDendrogram(
  node: DendrogramNode | null,
  leafPosMap: Map<number, number>,
  maxH: number,
  xRight: number,
  dendroWidth: number
): Segment[] {
  if (!node) return [];
  const segments: Segment[] = [];
  const scaleH = (h: number) => xRight - (maxH > 0 ? (h / maxH) * dendroWidth : 0);

  function walk(n: DendrogramNode): { pos: number; x: number } {
    if (n.leafIndex !== undefined) {
      return { pos: leafPosMap.get(n.leafIndex) ?? 0, x: xRight };
    }
    const left = walk(n.left!);
    const right = walk(n.right!);
    const xCurr = scaleH(n.height);
    segments.push({ x1: left.x, y1: left.pos, x2: xCurr, y2: left.pos });
    segments.push({ x1: right.x, y1: right.pos, x2: xCurr, y2: right.pos });
    segments.push({ x1: xCurr, y1: left.pos, x2: xCurr, y2: right.pos });
    return { pos: (left.pos + right.pos) / 2, x: xCurr };
  }

  walk(node);
  return segments;
}

function collectColDendrogram(
  node: DendrogramNode | null,
  leafPosMap: Map<number, number>,
  maxH: number,
  yBottom: number,
  dendroHeight: number
): Segment[] {
  if (!node) return [];
  const segments: Segment[] = [];
  const scaleH = (h: number) => yBottom - (maxH > 0 ? (h / maxH) * dendroHeight : 0);

  function walk(n: DendrogramNode): { pos: number; y: number } {
    if (n.leafIndex !== undefined) {
      return { pos: leafPosMap.get(n.leafIndex) ?? 0, y: yBottom };
    }
    const left = walk(n.left!);
    const right = walk(n.right!);
    const yCurr = scaleH(n.height);
    segments.push({ x1: left.pos, y1: left.y, x2: left.pos, y2: yCurr });
    segments.push({ x1: right.pos, y1: right.y, x2: right.pos, y2: yCurr });
    segments.push({ x1: left.pos, y1: yCurr, x2: right.pos, y2: yCurr });
    return { pos: (left.pos + right.pos) / 2, y: yCurr };
  }

  walk(node);
  return segments;
}

export const HeatmapPlot: React.FC<HeatmapPlotProps> = ({
  results,
  filteredGeneIds,
  sampleIds,
  sampleGroups,
  groupNames,
  logCPM,
}) => {
  const [scaleRows, setScaleRows] = useState(true);
  const [hovered, setHovered] = useState<{
    gene: string;
    sample: string;
    group: string;
    rawVal: number;
    displayVal: number;
    x: number;
    y: number;
  } | null>(null);

  const heatmapData = useMemo(() => {
    const geneIndexMap = new Map(filteredGeneIds.map((g, i) => [g, i]));
    const top50 = results
      .filter((r) => r.FDR < 0.05 && geneIndexMap.has(r.geneId))
      .sort((a, b) => a.FDR - b.FDR)
      .slice(0, 50);

    if (top50.length === 0) return null;

    const rawMatrix = top50.map((r) => [...logCPM[geneIndexMap.get(r.geneId)!]]);
    const genes = top50.map((r) => r.geneId);

    const displayMatrix = scaleRows
      ? rawMatrix.map((row) => {
          const mean = row.reduce((a, b) => a + b, 0) / row.length;
          const sd = Math.sqrt(
            row.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, row.length - 1)
          );
          return row.map((v) => (sd > 1e-6 ? (v - mean) / sd : 0));
        })
      : rawMatrix;

    const rowCluster = clusterRows(displayMatrix);
    const colCluster = clusterCols(displayMatrix);

    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const row of displayMatrix) {
      for (const v of row) {
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    if (scaleRows) {
      const bound = Math.max(1.5, Math.min(3, Math.max(Math.abs(minVal), Math.abs(maxVal))));
      minVal = -bound;
      maxVal = bound;
    }

    return {
      genes,
      rawMatrix,
      displayMatrix,
      rowOrder: rowCluster.order,
      colOrder: colCluster.order,
      rowTree: rowCluster.tree,
      colTree: colCluster.tree,
      minVal,
      maxVal,
    };
  }, [results, filteredGeneIds, logCPM, scaleRows]);

  if (!heatmapData) {
    return (
      <PlotFrame
        title="Heatmap of Top 50 Differentially Expressed Genes"
        subtitle="pheatmap (FDR < 0.05)"
        filename="heatmap_top50.svg"
      >
        {() => (
          <div className="py-20 text-center text-sm text-slate-500">
            No significant genes for heatmap.
          </div>
        )}
      </PlotFrame>
    );
  }

  const nRows = heatmapData.rowOrder.length;
  const nCols = heatmapData.colOrder.length;

  const dendroLeftW = 54;
  const dendroTopH = 42;
  const annotH = 14;
  const cellH = Math.max(12, Math.min(18, 520 / nRows));
  const gridH = nRows * cellH;
  const gridW = Math.max(360, Math.min(540, nCols * 44));
  const cellW = gridW / nCols;

  const padLeft = 18 + dendroLeftW;
  const padTop = 18 + dendroTopH + annotH + 6;
  const width = padLeft + gridW + 170;
  const height = padTop + gridH + 96;

  const rowLeafPosMap = new Map<number, number>();
  heatmapData.rowOrder.forEach((origIdx, dispIdx) => {
    rowLeafPosMap.set(origIdx, padTop + dispIdx * cellH + cellH / 2);
  });

  const colLeafPosMap = new Map<number, number>();
  heatmapData.colOrder.forEach((origIdx, dispIdx) => {
    colLeafPosMap.set(origIdx, padLeft + dispIdx * cellW + cellW / 2);
  });

  const rowSegs = collectRowDendrogram(
    heatmapData.rowTree,
    rowLeafPosMap,
    heatmapData.rowTree?.height ?? 1,
    padLeft - 4,
    dendroLeftW - 8
  );
  const colSegs = collectColDendrogram(
    heatmapData.colTree,
    colLeafPosMap,
    heatmapData.colTree?.height ?? 1,
    18 + dendroTopH - 2,
    dendroTopH - 6
  );

  const range = heatmapData.maxVal - heatmapData.minVal || 1;

  return (
    <PlotFrame
      title={`Heatmap of Top ${nRows} Differentially Expressed Genes`}
      subtitle="Hierarchical clustering (Euclidean, complete linkage) of logCPM"
      filename="heatmap_top50.svg"
      controls={
        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={scaleRows}
            onChange={(e) => setScaleRows(e.target.checked)}
            className="accent-slate-900"
          />
          Row Z-score
        </label>
      }
    >
      {(svgRef) => (
        <div className="w-full relative overflow-x-auto">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto max-h-[680px] select-none bg-white"
          >
            {/* Row dendrogram */}
            {rowSegs.map((s, idx) => (
              <line
                key={`rd-${idx}`}
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke="#475569"
                strokeWidth={0.9}
              />
            ))}

            {/* Col dendrogram */}
            {colSegs.map((s, idx) => (
              <line
                key={`cd-${idx}`}
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke="#475569"
                strokeWidth={0.9}
              />
            ))}

            {/* Column annotation bar (TumorType) */}
            {heatmapData.colOrder.map((origColIdx, dispColIdx) => {
              const grp = sampleGroups[origColIdx];
              const color = grp === groupNames[0] ? '#0ea5e9' : '#f97316';
              return (
                <rect
                  key={`ann-${origColIdx}`}
                  x={padLeft + dispColIdx * cellW}
                  y={18 + dendroTopH + 2}
                  width={Math.max(1, cellW - 0.5)}
                  height={annotH}
                  fill={color}
                />
              );
            })}

            {/* Heatmap cells */}
            {heatmapData.rowOrder.map((origRowIdx, dispRowIdx) => (
              <g key={`row-${origRowIdx}`}>
                {heatmapData.colOrder.map((origColIdx, dispColIdx) => {
                  const val = heatmapData.displayMatrix[origRowIdx][origColIdx];
                  const rawVal = heatmapData.rawMatrix[origRowIdx][origColIdx];
                  const norm = (val - heatmapData.minVal) / range;
                  const cx = padLeft + dispColIdx * cellW;
                  const cy = padTop + dispRowIdx * cellH;
                  return (
                    <rect
                      key={`cell-${origRowIdx}-${origColIdx}`}
                      x={cx}
                      y={cy}
                      width={cellW}
                      height={cellH}
                      fill={interpolateRdBu(norm)}
                      stroke="#ffffff"
                      strokeWidth={0.35}
                      onMouseEnter={() =>
                        setHovered({
                          gene: heatmapData.genes[origRowIdx],
                          sample: sampleIds[origColIdx],
                          group: sampleGroups[origColIdx],
                          rawVal,
                          displayVal: val,
                          x: cx + cellW / 2,
                          y: cy,
                        })
                      }
                      onMouseLeave={() => setHovered(null)}
                    />
                  );
                })}
                {/* Row gene labels */}
                <text
                  x={padLeft + gridW + 6}
                  y={padTop + dispRowIdx * cellH + cellH * 0.72}
                  fontSize={8.5}
                  fill="#1e293b"
                >
                  {heatmapData.genes[origRowIdx]}
                </text>
              </g>
            ))}

            {/* Column sample labels */}
            {heatmapData.colOrder.map((origColIdx, dispColIdx) => {
              const x = padLeft + dispColIdx * cellW + cellW / 2;
              const y = padTop + gridH + 8;
              return (
                <text
                  key={`col-lbl-${origColIdx}`}
                  x={x}
                  y={y}
                  fontSize={9.5}
                  fill="#1e293b"
                  textAnchor="end"
                  transform={`rotate(-45 ${x} ${y})`}
                >
                  {sampleIds[origColIdx]}
                </text>
              );
            })}

            {/* TumorType legend & color scale bar on right */}
            <g transform={`translate(${padLeft + gridW + 78}, ${padTop})`}>
              <text x={0} y={0} fontSize={9.5} fontWeight={700} fill="#0f172a">
                TumorType
              </text>
              <rect x={0} y={8} width={10} height={10} fill="#0ea5e9" />
              <text x={15} y={16.5} fontSize={9} fill="#334155">
                {groupNames[0]}
              </text>
              <rect x={0} y={23} width={10} height={10} fill="#f97316" />
              <text x={15} y={31.5} fontSize={9} fill="#334155">
                {groupNames[1]}
              </text>

              <text x={0} y={56} fontSize={9.5} fontWeight={700} fill="#0f172a">
                {scaleRows ? 'Z-score' : 'logCPM'}
              </text>
              <defs>
                <linearGradient id="hmScaleGrad" x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor={interpolateRdBu(0)} />
                  <stop offset="50%" stopColor={interpolateRdBu(0.5)} />
                  <stop offset="100%" stopColor={interpolateRdBu(1)} />
                </linearGradient>
              </defs>
              <rect x={0} y={64} width={12} height={90} fill="url(#hmScaleGrad)" stroke="#cbd5e1" strokeWidth={0.5} />
              <text x={17} y={71} fontSize={8.5} fill="#475569">
                {heatmapData.maxVal.toFixed(1)}
              </text>
              <text x={17} y={112} fontSize={8.5} fill="#475569">
                {((heatmapData.maxVal + heatmapData.minVal) / 2).toFixed(1)}
              </text>
              <text x={17} y={154} fontSize={8.5} fill="#475569">
                {heatmapData.minVal.toFixed(1)}
              </text>
            </g>
          </svg>

          {hovered && (
            <div
              className="pointer-events-none absolute z-10 bg-slate-900 text-white text-xs rounded-lg px-3 py-2 shadow-lg"
              style={{
                left: `${Math.min(72, (hovered.x / width) * 100)}%`,
                top: `${Math.max(4, (hovered.y / height) * 100 - 8)}%`,
              }}
            >
              <div className="font-semibold">
                {hovered.gene} · {hovered.sample}
              </div>
              <div>Group: {hovered.group}</div>
              <div>logCPM: {hovered.rawVal.toFixed(3)}</div>
              {scaleRows && <div>Row Z-score: {hovered.displayVal.toFixed(3)}</div>}
            </div>
          )}
        </div>
      )}
    </PlotFrame>
  );
};
