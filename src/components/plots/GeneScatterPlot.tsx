import React, { useMemo, useState } from 'react';
import { PlotFrame } from './PlotFrame';

interface GeneScatterPlotProps {
  gene1: string;
  gene2: string;
  onSelectGene1: (gene: string) => void;
  onSelectGene2: (gene: string) => void;
  availableGenes: string[];
  sampleIds: string[];
  sampleGroups: string[];
  groupNames: [string, string];
  logCPM: number[][];
}

export const GeneScatterPlot: React.FC<GeneScatterPlotProps> = ({
  gene1,
  gene2,
  onSelectGene1,
  onSelectGene2,
  availableGenes,
  sampleIds,
  sampleGroups,
  groupNames,
  logCPM,
}) => {
  const [hovered, setHovered] = useState<{
    sampleId: string;
    group: string;
    xVal: number;
    yVal: number;
    x: number;
    y: number;
  } | null>(null);

  const g1Idx = availableGenes.indexOf(gene1);
  const g2Idx = availableGenes.indexOf(gene2);

  const width = 660;
  const height = 430;
  const pad = { top: 28, right: 24, bottom: 52, left: 64 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const scatterData = useMemo(() => {
    if (g1Idx === -1 || g2Idx === -1) return null;
    const xVals = logCPM[g1Idx];
    const yVals = logCPM[g2Idx];

    const pts = sampleIds.map((sampleId, i) => ({
      sampleId,
      group: sampleGroups[i],
      xVal: xVals[i],
      yVal: yVals[i],
    }));

    const minX = Math.min(...xVals);
    const maxX = Math.max(...xVals);
    const minY = Math.min(...yVals);
    const maxY = Math.max(...yVals);
    const spanX = Math.max(0.8, maxX - minX);
    const spanY = Math.max(0.8, maxY - minY);

    // Pearson correlation
    const meanX = xVals.reduce((a, b) => a + b, 0) / xVals.length;
    const meanY = yVals.reduce((a, b) => a + b, 0) / yVals.length;
    let num = 0;
    let denX = 0;
    let denY = 0;
    for (let i = 0; i < xVals.length; i++) {
      const dx = xVals[i] - meanX;
      const dy = yVals[i] - meanY;
      num += dx * dy;
      denX += dx * dx;
      denY += dy * dy;
    }
    const r = denX > 0 && denY > 0 ? num / Math.sqrt(denX * denY) : 0;

    return {
      pts,
      xMin: minX - spanX * 0.15,
      xMax: maxX + spanX * 0.15,
      yMin: minY - spanY * 0.15,
      yMax: maxY + spanY * 0.15,
      r,
    };
  }, [g1Idx, g2Idx, logCPM, sampleIds, sampleGroups]);

  const controls = (
    <div className="flex items-center gap-2 text-xs">
      <label className="text-slate-600">X:</label>
      <select
        value={gene1}
        onChange={(e) => onSelectGene1(e.target.value)}
        className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-800 max-w-[130px]"
        aria-label="Select Gene 1"
      >
        {availableGenes.map((g) => (
          <option key={g} value={g}>
            {g}
          </option>
        ))}
      </select>
      <label className="text-slate-600">Y:</label>
      <select
        value={gene2}
        onChange={(e) => onSelectGene2(e.target.value)}
        className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-800 max-w-[130px]"
        aria-label="Select Gene 2"
      >
        {availableGenes.map((g) => (
          <option key={g} value={g}>
            {g}
          </option>
        ))}
      </select>
    </div>
  );

  if (!scatterData) {
    return (
      <PlotFrame title="Scatter Plot of Two Genes" filename="scatter_genes.svg" controls={controls}>
        {() => <div className="py-16 text-sm text-slate-500">Selected genes not found.</div>}
      </PlotFrame>
    );
  }

  const scaleX = (v: number) =>
    pad.left + ((v - scatterData.xMin) / (scatterData.xMax - scatterData.xMin)) * plotW;
  const scaleY = (v: number) =>
    pad.top + plotH - ((v - scatterData.yMin) / (scatterData.yMax - scatterData.yMin)) * plotH;

  const xTicks = Array.from(
    { length: 5 },
    (_, i) => scatterData.xMin + ((scatterData.xMax - scatterData.xMin) * i) / 4
  );
  const yTicks = Array.from(
    { length: 5 },
    (_, i) => scatterData.yMin + ((scatterData.yMax - scatterData.yMin) * i) / 4
  );

  return (
    <PlotFrame
      title={`Scatter Plot: ${gene1} vs ${gene2}`}
      subtitle={`Pearson r = ${scatterData.r.toFixed(3)}`}
      filename={`scatter_${gene1}_vs_${gene2}.svg`}
      controls={controls}
    >
      {(svgRef) => (
        <div className="w-full relative">
          <div className="flex items-center justify-center gap-5 text-xs text-slate-700 mb-2">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-sky-500" />
              {groupNames[0]}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-orange-500" />
              {groupNames[1]}
            </span>
          </div>

          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto max-h-[430px] select-none bg-white"
          >
            {xTicks.map((t, i) => (
              <line
                key={`gx-${i}`}
                x1={scaleX(t)}
                y1={pad.top}
                x2={scaleX(t)}
                y2={pad.top + plotH}
                stroke="#f1f5f9"
              />
            ))}
            {yTicks.map((t, i) => (
              <line
                key={`gy-${i}`}
                x1={pad.left}
                y1={scaleY(t)}
                x2={pad.left + plotW}
                y2={scaleY(t)}
                stroke="#f1f5f9"
              />
            ))}
            <rect x={pad.left} y={pad.top} width={plotW} height={plotH} fill="none" stroke="#cbd5e1" />

            {xTicks.map((t, i) => (
              <text
                key={`tx-${i}`}
                x={scaleX(t)}
                y={pad.top + plotH + 18}
                textAnchor="middle"
                fontSize={11}
                fill="#475569"
              >
                {t.toFixed(1)}
              </text>
            ))}
            {yTicks.map((t, i) => (
              <text
                key={`ty-${i}`}
                x={pad.left - 10}
                y={scaleY(t) + 4}
                textAnchor="end"
                fontSize={11}
                fill="#475569"
              >
                {t.toFixed(1)}
              </text>
            ))}

            <text
              x={pad.left + plotW / 2}
              y={height - 10}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill="#1e293b"
            >
              {gene1} logCPM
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
              {gene2} logCPM
            </text>

            {scatterData.pts.map((pt) => {
              const cx = scaleX(pt.xVal);
              const cy = scaleY(pt.yVal);
              const color = pt.group === groupNames[0] ? '#0ea5e9' : '#f97316';
              return (
                <circle
                  key={pt.sampleId}
                  cx={cx}
                  cy={cy}
                  r={6}
                  fill={color}
                  fillOpacity={0.8}
                  stroke="#ffffff"
                  strokeWidth={1.2}
                  className="cursor-pointer"
                  onMouseEnter={() =>
                    setHovered({
                      sampleId: pt.sampleId,
                      group: pt.group,
                      xVal: pt.xVal,
                      yVal: pt.yVal,
                      x: cx,
                      y: cy,
                    })
                  }
                  onMouseLeave={() => setHovered(null)}
                />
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
              <div className="font-semibold">{hovered.sampleId}</div>
              <div>Group: {hovered.group}</div>
              <div>
                {gene1}: {hovered.xVal.toFixed(3)}
              </div>
              <div>
                {gene2}: {hovered.yVal.toFixed(3)}
              </div>
            </div>
          )}
        </div>
      )}
    </PlotFrame>
  );
};
