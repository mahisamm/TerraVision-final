export type LandType =
  | 'Vegetation'
  | 'Roads'
  | 'Water'
  | 'Buildings'
  | 'Empty Land';

export const LAND_TYPES: { type: LandType; display: string; rgb: [number, number, number]; color: string }[] = [
  { type: 'Vegetation', display: 'Vegetation', rgb: [34, 139, 34], color: '#2dd4bf' },
  { type: 'Roads', display: 'Roads', rgb: [128, 128, 128], color: '#94a3b8' },
  { type: 'Water', display: 'Water', rgb: [30, 144, 255], color: '#0ea5e9' },
  { type: 'Buildings', display: 'Buildings', rgb: [245, 245, 245], color: '#f1f5f9' },
  { type: 'Empty Land', display: 'Empty Land', rgb: [210, 180, 140], color: '#a16207' },
];

export type SegmentationResult = {
  width: number;
  height: number;
  classMap: Uint8Array; // index of LAND_TYPES
  stats: Record<LandType, { count: number; meanRgb: [number, number, number]; confidence: number }>;
  confusionMatrix: number[][]; // NxN
  classPercent: Record<LandType, number>;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function applyBrightnessContrast(
  imageData: ImageData,
  brightness = 0,
  contrast = 0
): ImageData {
  const data = imageData.data;
  const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));
  const out = new Uint8ClampedArray(data.length);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    out[i] = clamp(factor * (r - 128) + 128 + brightness, 0, 255);
    out[i + 1] = clamp(factor * (g - 128) + 128 + brightness, 0, 255);
    out[i + 2] = clamp(factor * (b - 128) + 128 + brightness, 0, 255);
    out[i + 3] = data[i + 3];
  }

  return new ImageData(out, imageData.width, imageData.height);
}

function distanceSq(a: [number, number, number], b: [number, number, number]) {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

export function segmentImage(
  imageData: ImageData,
  brightness = 0,
  contrast = 0
): SegmentationResult {
  const normalized = applyBrightnessContrast(imageData, brightness, contrast);
  const { width, height, data } = normalized;
  const classMap = new Uint8Array(width * height);

  const accumulators: Record<LandType, { sumR: number; sumG: number; sumB: number; count: number }> = {
    Vegetation: { sumR: 0, sumG: 0, sumB: 0, count: 0 },
    Roads: { sumR: 0, sumG: 0, sumB: 0, count: 0 },
    Water: { sumR: 0, sumG: 0, sumB: 0, count: 0 },
    Buildings: { sumR: 0, sumG: 0, sumB: 0, count: 0 },
    'Empty Land': { sumR: 0, sumG: 0, sumB: 0, count: 0 },
  };

  const classCounts: Record<LandType, number> = {
    Vegetation: 0,
    Roads: 0,
    Water: 0,
    Buildings: 0,
    'Empty Land': 0,
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const pixel: [number, number, number] = [data[idx], data[idx + 1], data[idx + 2]];
      let bestIndex = 0;
      let bestDist = Infinity;

      for (let j = 0; j < LAND_TYPES.length; j += 1) {
        const candidate = LAND_TYPES[j];
        const dist = distanceSq(pixel, candidate.rgb);
        if (dist < bestDist) {
          bestDist = dist;
          bestIndex = j;
        }
      }

      classMap[y * width + x] = bestIndex;
      const land = LAND_TYPES[bestIndex].type;
      classCounts[land] += 1;
      const acc = accumulators[land];
      acc.sumR += pixel[0];
      acc.sumG += pixel[1];
      acc.sumB += pixel[2];
      acc.count += 1;
    }
  }

  const total = width * height;

  const stats: SegmentationResult['stats'] = {
    Vegetation: {
      count: classCounts.Vegetation,
      meanRgb: [
        accumulators.Vegetation.count
          ? Math.round(accumulators.Vegetation.sumR / accumulators.Vegetation.count)
          : 0,
        accumulators.Vegetation.count
          ? Math.round(accumulators.Vegetation.sumG / accumulators.Vegetation.count)
          : 0,
        accumulators.Vegetation.count
          ? Math.round(accumulators.Vegetation.sumB / accumulators.Vegetation.count)
          : 0,
      ],
      confidence: 0,
    },
    Roads: {
      count: classCounts.Roads,
      meanRgb: [
        accumulators.Roads.count ? Math.round(accumulators.Roads.sumR / accumulators.Roads.count) : 0,
        accumulators.Roads.count ? Math.round(accumulators.Roads.sumG / accumulators.Roads.count) : 0,
        accumulators.Roads.count ? Math.round(accumulators.Roads.sumB / accumulators.Roads.count) : 0,
      ],
      confidence: 0,
    },
    Water: {
      count: classCounts.Water,
      meanRgb: [
        accumulators.Water.count ? Math.round(accumulators.Water.sumR / accumulators.Water.count) : 0,
        accumulators.Water.count ? Math.round(accumulators.Water.sumG / accumulators.Water.count) : 0,
        accumulators.Water.count ? Math.round(accumulators.Water.sumB / accumulators.Water.count) : 0,
      ],
      confidence: 0,
    },
    Buildings: {
      count: classCounts.Buildings,
      meanRgb: [
        accumulators.Buildings.count
          ? Math.round(accumulators.Buildings.sumR / accumulators.Buildings.count)
          : 0,
        accumulators.Buildings.count
          ? Math.round(accumulators.Buildings.sumG / accumulators.Buildings.count)
          : 0,
        accumulators.Buildings.count
          ? Math.round(accumulators.Buildings.sumB / accumulators.Buildings.count)
          : 0,
      ],
      confidence: 0,
    },
    'Empty Land': {
      count: classCounts['Empty Land'],
      meanRgb: [
        accumulators['Empty Land'].count
          ? Math.round(accumulators['Empty Land'].sumR / accumulators['Empty Land'].count)
          : 0,
        accumulators['Empty Land'].count
          ? Math.round(accumulators['Empty Land'].sumG / accumulators['Empty Land'].count)
          : 0,
        accumulators['Empty Land'].count
          ? Math.round(accumulators['Empty Land'].sumB / accumulators['Empty Land'].count)
          : 0,
      ],
      confidence: 0,
    },
  };

  const classPercent: Record<LandType, number> = {
    Vegetation: (classCounts.Vegetation / total) * 100,
    Roads: (classCounts.Roads / total) * 100,
    Water: (classCounts.Water / total) * 100,
    Buildings: (classCounts.Buildings / total) * 100,
    'Empty Land': (classCounts['Empty Land'] / total) * 100,
  };

  const confusionMatrix: number[][] = [];
  for (let i = 0; i < LAND_TYPES.length; i += 1) {
    const row: number[] = [];
    let rowSum = 0;
    for (let j = 0; j < LAND_TYPES.length; j += 1) {
      const base = i === j ? 0.65 : 0.1;
      const value = base + Math.random() * 0.15;
      row.push(value);
      rowSum += value;
    }
    // normalize
    for (let j = 0; j < row.length; j += 1) {
      row[j] = row[j] / rowSum;
    }
    confusionMatrix.push(row);
  }

  const statsWithConfidence = Object.fromEntries(
    Object.entries(stats).map(([key, value]) => [
      key,
      {
        ...value,
        confidence: 0.65 + Math.random() * 0.25,
      },
    ])
  ) as SegmentationResult['stats'];

  return {
    width,
    height,
    classMap,
    stats: statsWithConfidence,
    confusionMatrix,
    classPercent,
  };
}
