import React, { useMemo, useState } from 'react';
import type { PCASamplePoint } from '../../types/de';
import { PlotFrame } from './PlotFrame';

interface PCAPlotProps {
  points: PCASamplePoint[];
  varianceExplained: [number, number];
  groupNames: [string, string];
}

export const PCAPlot: React.FC<PCAPlotProps> = ({
  points,
  varianceExplained,
  groupNames,
}) => {
  const [hovered, setHovered] = useState<{
    pt: PCASamplePoint;
    x: number;
    y: number;
  } | null>(null);

  const width = 660;
  const height = 430;
  const pad = { top: 28, right: 28, bottom: 52, left: 64 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { xMin, xMax, yMin, yMax } = useMemo(() => {
    const xs = points.map((p) => p.pc1);
    const ys = points.map((p) => p.pc2);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(2, maxX - minX);
    const spanY = Math.max(2, maxY - minY);
    return {
      xMin: minX - spanX * 0.16,
      xMax: maxX + spanX * 0.16,
      yMin: minY - spanY * 0.16,
      yMax: maxY + spanY * 0.16,
    };
  }, [points]);

  const scaleX = (v: number) => pad.left + ((v - xMin) / (xMax - xMin)) * plotW;
  const scaleY = (v: number) => pad.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  const xTicks = Array.from({ length: 5 }, (_, i) => xMin + ((xMax - xMin) * i) / 4);
  const yTicks = Array.from({ length: 5 }, (_, i) => yMin + ((yMax - yMin) * i) / 4);

  return (
    <PlotFrame
      title="PCA Plot of Samples"
      subtitle="prcomp(t(logCPM), scale. = TRUE)"
      filename="pca_plot.svg"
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
            {/* Gridlines */}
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

            {/* Zero axes if visible */}
            {xMin < 0 && xMax > 0 && (
              <line
                x1={scaleX(0)}
                y1={pad.top}
                x2={scaleX(0)}
                y2={pad.top + plotH}
                stroke="#cbd5e1"
                strokeDasharray="4,4"
              />
            )}
            {yMin < 0 && yMax > 0 && (
              <line
                x1={pad.left}
                y1={scaleY(0)}
                x2={pad.left + plotW}
                y2={scaleY(0)}
                stroke="#cbd5e1"
                strokeDasharray="4,4"
              />
            )}

            <rect
              x={pad.left}
              y={pad.top}
              width={plotW}
              height={plotH}
              fill="none"
              stroke="#cbd5e1"
            />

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
              PC1 ({varianceExplained[0]}% variance)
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
              PC2 ({varianceExplained[1]}% variance)
            </text>

            {points.map((pt) => {
              const cx = scaleX(pt.pc1);
              const cy = scaleY(pt.pc2);
              const color = pt.group === groupNames[0] ? '#0ea5e9' : '#f97316';
              return (
                <g key={pt.sampleId}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={7}
                    fill={color}
                    fillOpacity={0.9}
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    className="cursor-pointer"
                    onMouseEnter={() => setHovered({ pt, x: cx, y: cy })}
                    onMouseLeave={() => setHovered(null)}
                  />
                  <text
                    x={cx}
                    y={cy - 10}
                    textAnchor="middle"
                    fontSize={9.5}
                    fill="#334155"
                    pointerEvents="none"
                  >
                    {pt.sampleId}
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
              <div className="font-semibold">{hovered.pt.sampleId}</div>
              <div>Group: {hovered.pt.group}</div>
              <div>PC1: {hovered.pt.pc1.toFixed(2)}</div>
              <div>PC2: {hovered.pt.pc2.toFixed(2)}</div>
            </div>
          )}
        </div>
      )}
    </PlotFrame>
  );
};
