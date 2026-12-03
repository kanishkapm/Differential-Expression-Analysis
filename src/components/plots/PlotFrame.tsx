import React, { useRef } from 'react';
import { Download } from 'lucide-react';

interface PlotFrameProps {
  title: string;
  subtitle?: string;
  caption?: string;
  filename: string;
  controls?: React.ReactNode;
  children: (svgRef: React.RefObject<SVGSVGElement | null>) => React.ReactNode;
}

export const PlotFrame: React.FC<PlotFrameProps> = ({
  title,
  subtitle,
  caption,
  filename,
  controls,
  children,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const handleExportSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svg);
    if (!source.match(/^<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)) {
      source = source.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
      <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {controls}
          <button
            type="button"
            onClick={handleExportSvg}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            title="Export plot as SVG"
          >
            <Download className="w-3.5 h-3.5" />
            Export SVG
          </button>
        </div>
      </div>
      <div className="p-4 flex-1 flex flex-col items-center justify-center relative">
        {children(svgRef)}
        {caption && (
          <p className="text-xs text-slate-500 mt-2 self-end font-mono">{caption}</p>
        )}
      </div>
    </div>
  );
};
