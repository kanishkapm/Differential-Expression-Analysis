import React, { useMemo, useState } from 'react';
import { PlotFrame } from './PlotFrame';

interface GeneDistributionPlotsProps {
  selectedGene: string;
  onSelectGene: (gene: string) => void;
  availableGenes: string[];
  sampleIds: string[];
  sampleGroups: string[];
  groupNames: [string, string];
  logCPM: number[][];
}

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return sorted[base + 1] !== undefined
    ? sorted[base] + rest * (sorted[base + 1] - sorted[base])
    : sorted[base];
}

function computeBoxStats(vals: number[]) {
  const sorted = [...vals].sort((a, b) => a - b);
  const q1 = quantileSorted(sorted, 0.25);
  const med = quantileSorted(sorted, 0.5);
  const q3 = quantileSorted(sorted, 0.75);
  const iqr = q3 - q1;
  const lowFence = q1 - 1.5 * iqr;
  const highFence = q3 + 1.5 * iqr;
  const nonOutliers = sorted.filter((v) => v >= lowFence && v <= highFence);
  const whiskerLow = nonOutliers.length > 0 ? nonOutliers[0] : sorted[0];
  const whiskerHigh = nonOutliers.length > 0 ? nonOutliers[nonOutliers.length - 1] : sorted[sorted.length - 1];
  return { q1, med, q3, whiskerLow, whiskerHigh };
}

function computeKDE(vals: number[], yMin: number, yMax: number, steps = 40) {
  if (vals.length === 0) return [];
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(
    vals.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, vals.length - 1)
  );
  const bw = Math.max(0.15, 1.06 * (sd || 0.3) * Math.pow(vals.length, -0.2));

  const curve: { y: number; density: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const y = yMin + ((yMax - yMin) * i) / steps;
    let sum = 0;
    for (const v of vals) {
      const z = (y - v) / bw;
      sum += Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    }
    curve.push({ y, density: sum / (vals.length * bw) });
  }
  return curve;
}

// Deterministic jitter offset in [-1, 1]
function deterministicJitter(index: number): number {
  const x = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export const GeneDistributionPlots: React.FC<GeneDistributionPlotsProps> = ({
  selectedGene,
  onSelectGene,
  availableGenes,
  sampleIds,
  sampleGroups,
  groupNames,
  logCPM,
}) => {
  const [hoveredPoint, setHoveredPoint] = useState<{
    sampleId: string;
    group: string;
    val: number;
  } | null>(null);

  const geneIdx = availableGenes.indexOf(selectedGene);

  const plotData = useMemo(() => {
    if (geneIdx === -1) return null;
    const vals = logCPM[geneIdx];
    const g1Points: { sampleId: string; val: number; jitter: number }[] = [];
    const g2Points: { sampleId: string; val: number; jitter: number }[] = [];

    vals.forEach((v, idx) => {
      const pt = { sampleId: sampleIds[idx], val: v, jitter: deterministicJitter(idx) };
      if (sampleGroups[idx] === groupNames[0]) g1Points.push(pt);
      else g2Points.push(pt);
    });

    const allVals = vals;
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const span = Math.max(1, maxV - minV);
    const yMin = minV - span * 0.25;
    const yMax = maxV + span * 0.25;

    const g1Vals = g1Points.map((p) => p.val);
    const g2Vals = g2Points.map((p) => p.val);

    const box1 = computeBoxStats(g1Vals);
    const box2 = computeBoxStats(g2Vals);
    const kde1 = computeKDE(g1Vals, yMin, yMax);
    const kde2 = computeKDE(g2Vals, yMin, yMax);
    const maxDensity = Math.max(
      1e-6,
      ...kde1.map((k) => k.density),
      ...kde2.map((k) => k.density)
    );

    return { g1Points, g2Points, box1, box2, kde1, kde2, maxDensity, yMin, yMax };
  }, [geneIdx, logCPM, sampleIds, sampleGroups, groupNames]);

  const geneSelector = (
    <select
      value={selectedGene}
      onChange={(e) => onSelectGene(e.target.value)}
      className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 max-w-[160px]"
      aria-label="Select gene for Box and Violin plots"
    >
      {availableGenes.map((g) => (
        <option key={g} value={g}>
          {g}
        </option>
      ))}
    </select>
  );

  if (!plotData) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <PlotFrame
          title="Expression Box Plot"
          filename="boxplot_gene.svg"
          controls={geneSelector}
        >
          {() => <div className="py-16 text-sm text-slate-500">Gene not found for boxplot.</div>}
        </PlotFrame>
        <PlotFrame
          title="Expression Violin Plot"
          filename="violin_gene.svg"
          controls={geneSelector}
        >
          {() => <div className="py-16 text-sm text-slate-500">Gene not found for violin plot.</div>}
        </PlotFrame>
      </div>
    );
  }

  const width = 520;
  const height = 380;
  const pad = { top: 26, right: 24, bottom: 48, left: 60 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const scaleY = (v: number) =>
    pad.top + plotH - ((v - plotData.yMin) / (plotData.yMax - plotData.yMin)) * plotH;
  const yTicks = Array.from(
    { length: 5 },
    (_, i) => plotData.yMin + ((plotData.yMax - plotData.yMin) * i) / 4
  );

  const cx1 = pad.left + plotW * 0.3;
  const cx2 = pad.left + plotW * 0.7;

  const buildViolinPath = (kde: { y: number; density: number }[], cx: number, halfWidth: number) => {
    const rightSide = kde.map(
      (k) => `${cx + (k.density / plotData.maxDensity) * halfWidth},${scaleY(k.y)}`
    );
    const leftSide = [...kde]
      .reverse()
      .map((k) => `${cx - (k.density / plotData.maxDensity) * halfWidth},${scaleY(k.y)}`);
    return `M ${rightSide.join(' L ')} L ${leftSide.join(' L ')} Z`;
  };

  return (
    <div className="space-y-2">
      {hoveredPoint && (
        <div className="text-xs text-slate-600 bg-slate-100 border border-slate-200 rounded-lg px-3 py-1.5 inline-block">
          Selected point: <span className="font-semibold">{hoveredPoint.sampleId}</span> ({hoveredPoint.group}) · logCPM ={' '}
          <span className="font-mono">{hoveredPoint.val.toFixed(3)}</span>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 6e. Box Plot */}
        <PlotFrame
          title={`Expression of ${selectedGene}`}
          subtitle="Box Plot (logCPM by TumorType)"
          filename={`boxplot_${selectedGene}.svg`}
          controls={geneSelector}
        >
          {(svgRef) => (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto max-h-[380px] select-none bg-white"
            >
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

              <text x={cx1} y={pad.top + plotH + 22} textAnchor="middle" fontSize={12} fontWeight={600} fill="#1e293b">
                {groupNames[0]}
              </text>
              <text x={cx2} y={pad.top + plotH + 22} textAnchor="middle" fontSize={12} fontWeight={600} fill="#1e293b">
                {groupNames[1]}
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
                logCPM
              </text>

              {[
                { cx: cx1, box: plotData.box1, pts: plotData.g1Points, fill: '#38bdf8', stroke: '#0284c7', grp: groupNames[0] },
                { cx: cx2, box: plotData.box2, pts: plotData.g2Points, fill: '#fb923c', stroke: '#ea580c', grp: groupNames[1] },
              ].map((g) => (
                <g key={g.grp}>
                  {/* Whiskers */}
                  <line x1={g.cx} y1={scaleY(g.box.whiskerHigh)} x2={g.cx} y2={scaleY(g.box.q3)} stroke="#334155" strokeWidth={1.5} />
                  <line x1={g.cx} y1={scaleY(g.box.q1)} x2={g.cx} y2={scaleY(g.box.whiskerLow)} stroke="#334155" strokeWidth={1.5} />
                  <line x1={g.cx - 16} y1={scaleY(g.box.whiskerHigh)} x2={g.cx + 16} y2={scaleY(g.box.whiskerHigh)} stroke="#334155" strokeWidth={1.5} />
                  <line x1={g.cx - 16} y1={scaleY(g.box.whiskerLow)} x2={g.cx + 16} y2={scaleY(g.box.whiskerLow)} stroke="#334155" strokeWidth={1.5} />
                  {/* IQR Box */}
                  <rect
                    x={g.cx - 34}
                    y={scaleY(g.box.q3)}
                    width={68}
                    height={Math.max(2, scaleY(g.box.q1) - scaleY(g.box.q3))}
                    fill={g.fill}
                    fillOpacity={0.45}
                    stroke={g.stroke}
                    strokeWidth={1.8}
                  />
                  {/* Median line */}
                  <line
                    x1={g.cx - 34}
                    y1={scaleY(g.box.med)}
                    x2={g.cx + 34}
                    y2={scaleY(g.box.med)}
                    stroke="#0f172a"
                    strokeWidth={2.2}
                  />
                  {/* Jitter points */}
                  {g.pts.map((p) => (
                    <circle
                      key={p.sampleId}
                      cx={g.cx + p.jitter * 18}
                      cy={scaleY(p.val)}
                      r={4}
                      fill="#0f172a"
                      fillOpacity={0.7}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredPoint({ sampleId: p.sampleId, group: g.grp, val: p.val })}
                      onMouseLeave={() => setHoveredPoint(null)}
                    />
                  ))}
                </g>
              ))}
            </svg>
          )}
        </PlotFrame>

        {/* 6f. Violin Plot */}
        <PlotFrame
          title={`Violin Plot of ${selectedGene}`}
          subtitle="Kernel Density + Jitter (trim = FALSE)"
          filename={`violin_${selectedGene}.svg`}
          controls={geneSelector}
        >
          {(svgRef) => (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto max-h-[380px] select-none bg-white"
            >
              {yTicks.map((t, i) => (
                <line
                  key={`vgy-${i}`}
                  x1={pad.left}
                  y1={scaleY(t)}
                  x2={pad.left + plotW}
                  y2={scaleY(t)}
                  stroke="#f1f5f9"
                />
              ))}
              <rect x={pad.left} y={pad.top} width={plotW} height={plotH} fill="none" stroke="#cbd5e1" />

              {yTicks.map((t, i) => (
                <text
                  key={`vty-${i}`}
                  x={pad.left - 10}
                  y={scaleY(t) + 4}
                  textAnchor="end"
                  fontSize={11}
                  fill="#475569"
                >
                  {t.toFixed(1)}
                </text>
              ))}

              <text x={cx1} y={pad.top + plotH + 22} textAnchor="middle" fontSize={12} fontWeight={600} fill="#1e293b">
                {groupNames[0]}
              </text>
              <text x={cx2} y={pad.top + plotH + 22} textAnchor="middle" fontSize={12} fontWeight={600} fill="#1e293b">
                {groupNames[1]}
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
                logCPM
              </text>

              {[
                { cx: cx1, kde: plotData.kde1, pts: plotData.g1Points, fill: '#38bdf8', stroke: '#0284c7', grp: groupNames[0] },
                { cx: cx2, kde: plotData.kde2, pts: plotData.g2Points, fill: '#fb923c', stroke: '#ea580c', grp: groupNames[1] },
              ].map((g) => (
                <g key={g.grp}>
                  <path
                    d={buildViolinPath(g.kde, g.cx, 54)}
                    fill={g.fill}
                    fillOpacity={0.6}
                    stroke={g.stroke}
                    strokeWidth={1.5}
                  />
                  {g.pts.map((p) => (
                    <circle
                      key={p.sampleId}
                      cx={g.cx + p.jitter * 16}
                      cy={scaleY(p.val)}
                      r={4}
                      fill="#0f172a"
                      fillOpacity={0.55}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredPoint({ sampleId: p.sampleId, group: g.grp, val: p.val })}
                      onMouseLeave={() => setHoveredPoint(null)}
                    />
                  ))}
                </g>
              ))}
            </svg>
          )}
        </PlotFrame>
      </div>
    </div>
  );
};
