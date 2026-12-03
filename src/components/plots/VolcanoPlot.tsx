import React, { useMemo, useState } from 'react';
import type { DEResultRow } from '../../types/de';
import { PlotFrame } from './PlotFrame';

interface VolcanoPlotProps {
  results: DEResultRow[];
  groupNames: [string, string];
  pCutoff: number;
  fcCutoff: number;
}

type VolcanoCategory = 'ns' | 'fc' | 'pval' | 'both';

const COLORS: Record<VolcanoCategory, string> = {
  ns: '#4d4d4d', // grey30
  fc: '#228b22', // forestgreen
  pval: '#4169e1', // royalblue
  both: '#dc2626', // red
};

export const VolcanoPlot: React.FC<VolcanoPlotProps> = ({
  results,
  groupNames,
  pCutoff,
  fcCutoff,
}) => {
  const [hovered, setHovered] = useState<{
    row: DEResultRow;
    x: number;
    y: number;
  } | null>(null);

  const width = 760;
  const height = 470;
  const pad = { top: 28, right: 24, bottom: 52, left: 64 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { points, xMin, xMax, yMax, labeledPoints } = useMemo(() => {
    const pts = results.map((row) => {
      const negLog10P = -Math.log10(Math.max(row.PValue, 1e-30));
      const passP = row.PValue < pCutoff;
      const passFC = Math.abs(row.logFC) > fcCutoff;
      let cat: VolcanoCategory = 'ns';
      if (passP && passFC) cat = 'both';
      else if (passP) cat = 'pval';
      else if (passFC) cat = 'fc';
      return { row, xVal: row.logFC, yVal: negLog10P, cat };
    });

    const maxAbsX = Math.max(
      fcCutoff + 0.8,
      ...pts.map((p) => Math.abs(p.xVal))
    );
    const xBound = Math.ceil(maxAbsX * 1.08 * 2) / 2;
    const maxY = Math.max(
      -Math.log10(pCutoff) + 1,
      ...pts.map((p) => p.yVal)
    );
    const yBound = Math.ceil(maxY * 1.08);

    // Select top 18 significant genes (both up and down) for non-overlapping connector labels
    const topLabeled = pts
      .filter((p) => p.cat === 'both')
      .sort((a, b) => a.row.PValue - b.row.PValue)
      .slice(0, 16);

    return {
      points: pts,
      xMin: -xBound,
      xMax: xBound,
      yMax: yBound,
      labeledPoints: topLabeled,
    };
  }, [results, pCutoff, fcCutoff]);

  const scaleX = (v: number) => pad.left + ((v - xMin) / (xMax - xMin)) * plotW;
  const scaleY = (v: number) => pad.top + plotH - (v / yMax) * plotH;

  const yCutoffPx = scaleY(-Math.log10(pCutoff));
  const xNegCutoffPx = scaleX(-fcCutoff);
  const xPosCutoffPx = scaleX(fcCutoff);

  const xTicks = useMemo(() => {
    const step = xMax > 5 ? 2 : 1;
    const ticks: number[] = [];
    for (let t = Math.ceil(xMin); t <= Math.floor(xMax); t += step) {
      ticks.push(t);
    }
    return ticks;
  }, [xMin, xMax]);

  const yTicks = useMemo(() => {
    const step = yMax > 12 ? 3 : yMax > 6 ? 2 : 1;
    const ticks: number[] = [];
    for (let t = 0; t <= yMax; t += step) {
      ticks.push(t);
    }
    return ticks;
  }, [yMax]);

  return (
    <PlotFrame
      title={`Differential Expression: ${groupNames[0]} vs ${groupNames[1]}`}
      subtitle="EnhancedVolcano Plot"
      caption={`FDR < 0.05, |Log2FC| > ${fcCutoff} (pCutoff = ${pCutoff})`}
      filename="volcano_plot.svg"
    >
      {(svgRef) => (
        <div className="w-full relative">
          {/* Legend matching EnhancedVolcano */}
          <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-700 mb-2">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS.ns }} />
              Not significant
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS.fc }} />
              Log2 FC
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS.pval }} />
              P-value
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS.both }} />
              P-value &amp; Log2 FC
            </span>
          </div>

          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto max-h-[470px] select-none bg-white"
          >
            {/* Plot border */}
            <rect
              x={pad.left}
              y={pad.top}
              width={plotW}
              height={plotH}
              fill="#ffffff"
              stroke="#cbd5e1"
              strokeWidth={1}
            />

            {/* Cutoff dashed lines */}
            {yCutoffPx >= pad.top && yCutoffPx <= pad.top + plotH && (
              <line
                x1={pad.left}
                y1={yCutoffPx}
                x2={pad.left + plotW}
                y2={yCutoffPx}
                stroke="#64748b"
                strokeDasharray="5,4"
                strokeWidth={1}
              />
            )}
            <line
              x1={xNegCutoffPx}
              y1={pad.top}
              x2={xNegCutoffPx}
              y2={pad.top + plotH}
              stroke="#64748b"
              strokeDasharray="5,4"
              strokeWidth={1}
            />
            <line
              x1={xPosCutoffPx}
              y1={pad.top}
              x2={xPosCutoffPx}
              y2={pad.top + plotH}
              stroke="#64748b"
              strokeDasharray="5,4"
              strokeWidth={1}
            />

            {/* Axes ticks */}
            {xTicks.map((t) => {
              const px = scaleX(t);
              return (
                <g key={`xt-${t}`}>
                  <line
                    x1={px}
                    y1={pad.top + plotH}
                    x2={px}
                    y2={pad.top + plotH + 5}
                    stroke="#64748b"
                  />
                  <text
                    x={px}
                    y={pad.top + plotH + 18}
                    textAnchor="middle"
                    fontSize={11}
                    fill="#475569"
                  >
                    {t}
                  </text>
                </g>
              );
            })}
            {yTicks.map((t) => {
              const py = scaleY(t);
              return (
                <g key={`yt-${t}`}>
                  <line
                    x1={pad.left - 5}
                    y1={py}
                    x2={pad.left}
                    y2={py}
                    stroke="#64748b"
                  />
                  <text
                    x={pad.left - 10}
                    y={py + 4}
                    textAnchor="end"
                    fontSize={11}
                    fill="#475569"
                  >
                    {t}
                  </text>
                </g>
              );
            })}

            {/* Axis labels */}
            <text
              x={pad.left + plotW / 2}
              y={height - 10}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill="#1e293b"
            >
              Log2 fold change
            </text>
            <text
              x={18}
              y={pad.top + plotH / 2}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill="#1e293b"
              transform={`rotate(-90 18 ${pad.top + plotH / 2})`}
            >
              -Log10 P-value
            </text>

            {/* Points */}
            {points.map((pt) => {
              const cx = scaleX(pt.xVal);
              const cy = scaleY(pt.yVal);
              return (
                <circle
                  key={pt.row.geneId}
                  cx={cx}
                  cy={cy}
                  r={3.2}
                  fill={COLORS[pt.cat]}
                  fillOpacity={0.8}
                  className="cursor-pointer"
                  onMouseEnter={() => setHovered({ row: pt.row, x: cx, y: cy })}
                  onMouseLeave={() => setHovered(null)}
                />
              );
            })}

            {/* Connector lines and gene labels (drawConnectors = TRUE) */}
            {labeledPoints.map((pt, idx) => {
              const cx = scaleX(pt.xVal);
              const cy = scaleY(pt.yVal);
              const offsetX = pt.xVal >= 0 ? 18 : -18;
              const offsetY = idx % 2 === 0 ? -12 : 12;
              const lx = Math.min(pad.left + plotW - 36, Math.max(pad.left + 36, cx + offsetX));
              const ly = Math.min(pad.top + plotH - 10, Math.max(pad.top + 14, cy + offsetY));
              return (
                <g key={`lbl-${pt.row.geneId}`} pointerEvents="none">
                  <line
                    x1={cx}
                    y1={cy}
                    x2={lx}
                    y2={ly}
                    stroke="#0f172a"
                    strokeWidth={0.7}
                  />
                  <text
                    x={lx + (pt.xVal >= 0 ? 3 : -3)}
                    y={ly + 3}
                    textAnchor={pt.xVal >= 0 ? 'start' : 'end'}
                    fontSize={9.5}
                    fontWeight={600}
                    fill="#0f172a"
                  >
                    {pt.row.geneId}
                  </text>
                </g>
              );
            })}
          </svg>

          {hovered && (
            <div
              className="pointer-events-none absolute z-10 bg-slate-900 text-white text-xs rounded-lg px-3 py-2 shadow-lg"
              style={{
                left: `${Math.min(72, (hovered.x / width) * 100)}%`,
                top: `${Math.max(8, (hovered.y / height) * 100 - 12)}%`,
              }}
            >
              <div className="font-semibold">{hovered.row.geneId}</div>
              <div>logFC: {hovered.row.logFC.toFixed(3)}</div>
              <div>logCPM: {hovered.row.logCPM.toFixed(3)}</div>
              <div>PValue: {hovered.row.PValue.toExponential(2)}</div>
              <div>FDR: {hovered.row.FDR.toExponential(2)}</div>
            </div>
          )}
        </div>
      )}
    </PlotFrame>
  );
};
