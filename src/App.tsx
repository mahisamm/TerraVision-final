import { useCallback, useMemo, useRef, useState } from 'react';
import { Download, Settings2, UploadCloud } from 'lucide-react';
import { Pie, PieChart, ResponsiveContainer, Cell, Tooltip as RechartsTooltip } from 'recharts';
import {
  LAND_TYPES,
  LandType,
  segmentImage,
  SegmentationResult,
  applyBrightnessContrast,
} from './utils/segmentation';
import { downloadFile, toCsv } from './utils/download';

type Step = {
  id: string;
  label: string;
  description: string;
};

const STEPS: Step[] = [
  { id: 'acquire', label: 'Image Acquisition', description: 'Upload or drag & drop a satellite image.' },
  { id: 'preprocess', label: 'Preprocessing', description: 'Normalize colors for consistent analysis.' },
  { id: 'colorspace', label: 'Color Conversion', description: 'Analyze the image in RGB space.' },
  { id: 'segment', label: 'Segmentation', description: 'Group pixels into land type clusters.' },
  { id: 'features', label: 'Feature Extraction', description: 'Extract per-region color and size metrics.' },
  { id: 'classify', label: 'Classification', description: 'Assign land type labels with confidence scores.' },
];

type SelectedInfo = {
  x: number;
  y: number;
  landType: LandType;
  rgb: [number, number, number];
  areaPercent: number;
  confidence: number;
};

function buildCsv(result: SegmentationResult) {
  const rows = [
    ['Land Type', 'Pixel Count', 'Area %', 'Mean RGB', 'Confidence'],
    ...LAND_TYPES.map((entry) => {
      const stats = result.stats[entry.type];
      return [
        entry.display,
        stats.count.toString(),
        result.classPercent[entry.type].toFixed(2),
        stats.meanRgb.join(','),
        stats.confidence.toFixed(3),
      ];
    }),
  ];
  return toCsv(rows);
}

function getPixelIndex(x: number, y: number, width: number) {
  return y * width + x;
}

export default function App() {
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null);
  const [pipelineStep, setPipelineStep] = useState<number>(0);
  const [result, setResult] = useState<SegmentationResult | null>(null);
  const [selectedInfo, setSelectedInfo] = useState<SelectedInfo | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const segmentedRef = useRef<HTMLCanvasElement | null>(null);

  const runPipeline = useCallback(
    async (image: HTMLImageElement) => {
      setPipelineStep(0);
      setResult(null);
      setSelectedInfo(null);

      const stepsDelay = 300;
      const runStep = (index: number) => {
        setPipelineStep(index);
      };

      for (let i = 0; i < STEPS.length; i += 1) {
        runStep(i);
        // Simulate work
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, stepsDelay));
      }

      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) return;
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      context.drawImage(image, 0, 0);

      const originalImageData = context.getImageData(0, 0, canvas.width, canvas.height);
      const processed = applyBrightnessContrast(originalImageData, 0, 0);
      context.putImageData(processed, 0, 0);

      const segmentation = segmentImage(processed, 0, 0);
      setResult(segmentation);
      setImageDimensions({ width: canvas.width, height: canvas.height });

      // Render on visible canvases when ready
      if (canvasRef.current) {
        canvasRef.current.width = canvas.width;
        canvasRef.current.height = canvas.height;
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) ctx.putImageData(processed, 0, 0);
      }

      if (segmentedRef.current) {
        segmentedRef.current.width = canvas.width;
        segmentedRef.current.height = canvas.height;
        const sgCtx = segmentedRef.current.getContext('2d');
        if (sgCtx) {
          const imgData = sgCtx.createImageData(canvas.width, canvas.height);
          for (let y = 0; y < canvas.height; y += 1) {
            for (let x = 0; x < canvas.width; x += 1) {
              const idx = getPixelIndex(x, y, canvas.width);
              const classIndex = segmentation.classMap[idx];
              const color = LAND_TYPES[classIndex].color;
              const [r, g, b] = [
                parseInt(color.slice(1, 3), 16),
                parseInt(color.slice(3, 5), 16),
                parseInt(color.slice(5, 7), 16),
              ];
              const pixelIndex = idx * 4;
              imgData.data[pixelIndex] = r;
              imgData.data[pixelIndex + 1] = g;
              imgData.data[pixelIndex + 2] = b;
              imgData.data[pixelIndex + 3] = 255;
            }
          }
          sgCtx.putImageData(imgData, 0, 0);
        }
      }
    },
    []
  );

  const handleFile = useCallback(
    (file: File) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        setImageDimensions({ width: image.naturalWidth, height: image.naturalHeight });
        runPipeline(image);
      };
      image.src = url;
    },
    [runPipeline]
  );

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const file = event.dataTransfer.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) return;
      handleFile(file);
    },
    [handleFile]
  );

  const handleFileSelect = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) return;
      handleFile(file);
      event.target.value = '';
    },
    [handleFile]
  );

  const pieData = useMemo(() => {
    if (!result) return [];
    return LAND_TYPES.map((entry) => ({
      name: entry.display,
      value: result.classPercent[entry.type],
      color: entry.color,
    }));
  }, [result]);

  const handleSegmentClick = useCallback(
    (event: React.MouseEvent<HTMLCanvasElement, MouseEvent>) => {
      if (!result || !imageDimensions) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const x = Math.floor(((event.clientX - rect.left) / rect.width) * imageDimensions.width);
      const y = Math.floor(((event.clientY - rect.top) / rect.height) * imageDimensions.height);
      if (x < 0 || y < 0 || x >= imageDimensions.width || y >= imageDimensions.height) return;

      const idx = getPixelIndex(x, y, imageDimensions.width);
      const classIndex = result.classMap[idx];
      const landType = LAND_TYPES[classIndex].type;
      const stats = result.stats[landType];
      const areaPercent = result.classPercent[landType];

      setSelectedInfo({
        x,
        y,
        landType,
        rgb: stats.meanRgb,
        areaPercent,
        confidence: stats.confidence,
      });
    },
    [result, imageDimensions]
  );


  const progressPercent = useMemo(() => {
    return (pipelineStep / (STEPS.length - 1)) * 100;
  }, [pipelineStep]);

  const downloadCsv = () => {
    if (!result) return;
    const csv = buildCsv(result);
    downloadFile('terravision_features.csv', csv, 'text/csv');
  };


  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">TerraVision</h1>
          <p className="mt-1 text-sm text-slate-300">
            AI Satellite Land Analyzer — upload an image and view a simulated segmentation pipeline.
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16">
        <section className="grid gap-6 lg:grid-cols-[1.3fr,0.7fr]">
          <div className="rounded-2xl border border-slate-800 bg-slate-950/40 p-6 shadow-lg">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">Upload & Process</h2>
                <p className="mt-1 text-sm text-slate-300">
                  Drop a satellite/aerial image (JPG/PNG) and the pipeline will analyze it step-by-step.
                </p>
              </div>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-slate-900/60 px-4 py-2 text-xs font-medium text-slate-100 transition hover:bg-slate-800"
                onClick={() => setPipelineStep(0)}
              >
                <Settings2 className="h-4 w-4" />
                Reset
              </button>
            </div>

            <div
              className="mt-6 flex flex-col gap-4 rounded-2xl border border-dashed border-slate-700/70 bg-slate-900/30 p-6 text-center"
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
            >
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl bg-slate-800/40">
                <UploadCloud className="h-10 w-10 text-slate-200" />
              </div>
              <div>
                <p className="text-sm font-medium text-slate-100">Drag & drop an image here</p>
                <p className="mt-1 text-xs text-slate-400">or select a file from your computer</p>
              </div>
              <label className="mx-auto mt-2 flex cursor-pointer items-center justify-center rounded-full bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400">
                Select Image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileSelect}
                />
              </label>
            </div>

            <div className="mt-6 grid gap-4 rounded-2xl border border-slate-800 bg-slate-950/30 p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Processing Pipeline
                  </p>
                  <p className="mt-1 text-sm text-slate-300">
                    Step {pipelineStep + 1} of {STEPS.length}: {STEPS[pipelineStep]?.label}
                  </p>
                </div>
                <div className="text-xs text-slate-400">Tip: click the segmented map to inspect land type details.</div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {STEPS.map((step, idx) => (
                  <div
                    key={step.id}
                    className={`rounded-xl border px-4 py-3 text-xs transition ${
                      idx <= pipelineStep
                        ? 'border-emerald-500/60 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-900/40'
                    }`}
                  >
                    <p className="font-semibold text-slate-100">{step.label}</p>
                    <p className="mt-1 text-slate-400">{step.description}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-6">
                <div className="rounded-2xl border border-slate-800 bg-slate-950/40 p-4">
                  <p className="text-sm font-semibold text-slate-200">Preview (processed)</p>
                  <div className="mt-3 overflow-hidden rounded-xl border border-slate-800 h-[520px]">
                    <canvas ref={canvasRef} className="w-full h-full" />
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-950/40 p-4">
                  <p className="text-sm font-semibold text-slate-200">Segmented Map</p>
                  <div className="mt-3 overflow-hidden rounded-xl border border-slate-800 h-[620px]">
                    <canvas
                      ref={segmentedRef}
                      className="w-full h-full cursor-crosshair"
                      onClick={handleSegmentClick}
                      title="Click to inspect a region"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-950/40 p-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-950/40 p-4">
                <p className="text-sm font-semibold text-slate-200">Interaction</p>
                <p className="mt-2 text-xs text-slate-400">
                  Click on the segmented map to show the predicted class and statistics for that pixel.
                </p>
                {selectedInfo ? (
                  <div className="mt-4 rounded-xl bg-slate-900/50 p-4">
                    <p className="text-xs font-semibold text-slate-300">Clicked Position</p>
                    <p className="mt-1 text-sm text-slate-100">
                      {selectedInfo.x}, {selectedInfo.y}
                    </p>
                    <div className="mt-3 grid gap-2">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Land type</span>
                        <span className="font-semibold text-slate-100">{selectedInfo.landType}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Mean RGB</span>
                        <span className="font-semibold text-slate-100">{selectedInfo.rgb.join(', ')}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Area %</span>
                        <span className="font-semibold text-slate-100">
                          {selectedInfo.areaPercent.toFixed(2)}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Confidence</span>
                        <span className="font-semibold text-slate-100">
                          {selectedInfo.confidence.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-slate-400">Click on the segmented map to see information about that region.</p>
                )}
              </div>
            </div>
          </div>

          <aside className="space-y-6">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/40 p-6">
              <h2 className="text-lg font-semibold text-slate-100">Analytics</h2>
              <p className="mt-1 text-sm text-slate-300">
                Distribution of land types detected from the segmentation.
              </p>
              <div className="mt-6 h-72">
                {result ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={40} outerRadius={80}>
                        {pieData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        formatter={(value: any) =>
                          typeof value === 'number' ? `${value.toFixed(1)}%` : value
                        }
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-slate-400">
                    Upload an image to view analytics.
                  </div>
                )}
              </div>
              <div className="mt-4 grid gap-2">
                {LAND_TYPES.map((entry) => (
                  <div key={entry.type} className="flex items-center justify-between text-xs text-slate-300">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: entry.color }}
                      />
                      <span>{entry.display}</span>
                    </div>
                    <span className="font-mono text-slate-200">
                      {result ? `${result.classPercent[entry.type].toFixed(2)}%` : '--'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/40 p-6">
              <h2 className="text-lg font-semibold text-slate-100">Quick Actions</h2>
              <p className="mt-1 text-sm text-slate-300">Download the extracted feature dataset for further analysis.</p>
              <div className="mt-4 flex flex-col gap-3">
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                  onClick={downloadCsv}
                  disabled={!result}
                >
                  <Download className="h-4 w-4" />
                  Download CSV
                </button>

              </div>
            </div>
          </aside>
        </section>

        <section className="mt-10 rounded-2xl border border-slate-800 bg-slate-950/40 p-6">
          <h2 className="text-lg font-semibold text-slate-100">Technical Stats</h2>
          <p className="mt-1 text-sm text-slate-300">
            This dashboard simulates a WEKA-style classifier and shows a confusion matrix with confidence scores.
          </p>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/50 p-4">
              <h3 className="text-sm font-semibold text-slate-100">Per-class summary</h3>
              <div className="mt-4 grid gap-3">
                {LAND_TYPES.map((entry) => {
                  const stats = result?.stats[entry.type];
                  return (
                    <div
                      key={entry.type}
                      className="grid grid-cols-[1fr,auto] gap-2 rounded-xl bg-slate-900/40 p-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: entry.color }}
                          />
                          <span className="text-sm font-semibold text-slate-100">{entry.display}</span>
                        </div>
                        <div className="mt-1 text-xs text-slate-400">
                          Mean RGB: {stats ? stats.meanRgb.join(', ') : '--'}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-slate-400">Confidence</div>
                        <div className="text-sm font-semibold text-slate-100">
                          {stats ? `${(stats.confidence * 100).toFixed(1)}%` : '--'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/50 p-4">
              <h3 className="text-sm font-semibold text-slate-100">Confusion Matrix (simulated)</h3>
              <div className="mt-4 overflow-auto rounded-xl bg-slate-900/50">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="border-b border-slate-800/70 px-3 py-2 text-left text-slate-400">Actual \ Predicted</th>
                      {LAND_TYPES.map((entry) => (
                        <th
                          key={entry.type}
                          className="border-b border-slate-800/70 px-3 py-2 text-left text-slate-400"
                        >
                          {entry.display}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {LAND_TYPES.map((actual, rowIndex) => (
                      <tr key={actual.type} className="odd:bg-slate-950/40">
                        <td className="border-t border-slate-800/70 px-3 py-2 text-slate-300">
                          {actual.display}
                        </td>
                        {result?.confusionMatrix[rowIndex].map((value, colIndex) => (
                          <td
                            key={`${rowIndex}-${colIndex}`}
                            className="border-t border-slate-800/70 px-3 py-2 text-right"
                          >
                            <span className="font-mono text-slate-100">
                              {Number(value * 100).toFixed(1)}%
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-10 rounded-2xl border border-slate-800 bg-slate-950/40 p-6">
          <h2 className="text-lg font-semibold text-slate-100">Export</h2>
          <p className="mt-1 text-sm text-slate-300">
            Download the extracted feature dataset for your own analysis.
          </p>
          <div className="mt-6 flex flex-col gap-4 sm:flex-row">
            <button
              type="button"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              onClick={downloadCsv}
              disabled={!result}
            >
              <Download className="h-4 w-4" />
              Download CSV
            </button>
          </div>
        </section>

        <footer className="mt-12 border-t border-slate-800/60 pt-8 text-center text-xs text-slate-500">
          <p>TerraVision is a demo visualization and segmentation tool. It simulates a WEKA-style workflow using HTML5 Canvas.</p>
        </footer>
      </main>
    </div>
  );
}
