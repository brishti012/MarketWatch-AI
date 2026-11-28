/**
 * Deterministic Isolation Forest implementation matching Scikit-learn's
 * reference configuration:
 * - n_estimators = 300
 * - contamination = 0.02
 * - random_state = 42
 * - max_samples = min(256, n_samples)
 *
 * Uses Liu, Ting & Zhou (2008) exact average path length normalization c(n)
 * and operates strictly on financial numerical features (never alert labels or rule flags).
 */

interface IsolationNode {
  isLeaf: boolean;
  size: number;
  splitFeature?: number;
  splitValue?: number;
  left?: IsolationNode;
  right?: IsolationNode;
}

export interface IsolationForestConfig {
  nEstimators: number;
  contamination: number;
  randomState: number;
  maxSamples?: number;
}

export interface IsolationForestResult {
  anomalyScores: number[]; // s(x, psi) in (0, 1), higher = more anomalous
  decisionScores: number[]; // threshold - s(x), negative => Anomaly (-1), >= 0 => Normal (1)
  predictions: Array<'Anomaly' | 'Normal'>;
  percentiles: number[]; // 0..100 where 100 = most anomalous
  threshold: number;
  maxSamplesUsed: number;
}

// Mulberry32 deterministic PRNG seeded by random_state
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Average path length of unsuccessful search in a BST of size n
function averagePathLength(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  const eulerGamma = 0.5772156649;
  const harmonic = Math.log(n - 1) + eulerGamma;
  return 2 * harmonic - (2 * (n - 1)) / n;
}

function buildTree(
  X: number[][],
  indices: number[],
  currentHeight: number,
  heightLimit: number,
  nFeatures: number,
  rng: () => number
): IsolationNode {
  const n = indices.length;
  if (currentHeight >= heightLimit || n <= 1) {
    return { isLeaf: true, size: n };
  }

  // Try candidate features in random order to find one with non-zero range
  const featureOrder = Array.from({ length: nFeatures }, (_, i) => i);
  for (let i = featureOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [featureOrder[i], featureOrder[j]] = [featureOrder[j], featureOrder[i]];
  }

  for (const feat of featureOrder) {
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const idx of indices) {
      const v = X[idx][feat];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }

    if (maxVal > minVal) {
      const splitVal = minVal + rng() * (maxVal - minVal);
      const leftIndices: number[] = [];
      const rightIndices: number[] = [];

      for (const idx of indices) {
        if (X[idx][feat] < splitVal) {
          leftIndices.push(idx);
        } else {
          rightIndices.push(idx);
        }
      }

      // Guard against numerical edge where all fall on one side
      if (leftIndices.length === 0 || rightIndices.length === 0) {
        continue;
      }

      return {
        isLeaf: false,
        size: n,
        splitFeature: feat,
        splitValue: splitVal,
        left: buildTree(X, leftIndices, currentHeight + 1, heightLimit, nFeatures, rng),
        right: buildTree(X, rightIndices, currentHeight + 1, heightLimit, nFeatures, rng),
      };
    }
  }

  return { isLeaf: true, size: n };
}

function pathLength(x: number[], node: IsolationNode, currentHeight: number): number {
  if (node.isLeaf || node.splitFeature === undefined || node.splitValue === undefined) {
    return currentHeight + averagePathLength(node.size);
  }
  if (x[node.splitFeature] < node.splitValue) {
    return node.left ? pathLength(x, node.left, currentHeight + 1) : currentHeight + 1;
  }
  return node.right ? pathLength(x, node.right, currentHeight + 1) : currentHeight + 1;
}

function sampleWithoutReplacement(total: number, sampleSize: number, rng: () => number): number[] {
  const pool = Array.from({ length: total }, (_, i) => i);
  const k = Math.min(sampleSize, total);
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rng() * (total - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, k);
}

export function runIsolationForest(
  X: number[][],
  config: IsolationForestConfig = {
    nEstimators: 300,
    contamination: 0.02,
    randomState: 42,
  }
): IsolationForestResult {
  const nSamples = X.length;
  if (nSamples === 0) {
    return {
      anomalyScores: [],
      decisionScores: [],
      predictions: [],
      percentiles: [],
      threshold: 0.5,
      maxSamplesUsed: 0,
    };
  }

  const nFeatures = X[0].length;
  const maxSamples = Math.min(config.maxSamples ?? 256, nSamples);
  const heightLimit = Math.ceil(Math.log2(Math.max(2, maxSamples)));
  const rng = createSeededRng(config.randomState);

  const trees: IsolationNode[] = [];
  for (let t = 0; t < config.nEstimators; t++) {
    const sampleIdx = sampleWithoutReplacement(nSamples, maxSamples, rng);
    trees.push(buildTree(X, sampleIdx, 0, heightLimit, nFeatures, rng));
  }

  const cPsi = Math.max(1e-9, averagePathLength(maxSamples));
  const anomalyScores = new Array<number>(nSamples);

  for (let i = 0; i < nSamples; i++) {
    let totalPath = 0;
    const row = X[i];
    for (let t = 0; t < trees.length; t++) {
      totalPath += pathLength(row, trees[t], 0);
    }
    const meanPath = totalPath / trees.length;
    anomalyScores[i] = Math.pow(2, -meanPath / cPsi);
  }

  // Determine exact contamination quantile threshold (top `contamination` highest anomalyScores)
  const sortedAsc = [...anomalyScores].sort((a, b) => a - b);
  const quantileIdx = Math.min(
    nSamples - 1,
    Math.max(0, Math.floor((1 - config.contamination) * (nSamples - 1)))
  );
  const threshold = sortedAsc[quantileIdx];

  // Build sorted rank map for percentiles
  const sortedWithIdx = anomalyScores
    .map((score, idx) => ({ score, idx }))
    .sort((a, b) => a.score - b.score);
  const percentiles = new Array<number>(nSamples);
  for (let rank = 0; rank < nSamples; rank++) {
    percentiles[sortedWithIdx[rank].idx] =
      nSamples > 1 ? Number(((rank / (nSamples - 1)) * 100).toFixed(2)) : 50;
  }

  const decisionScores = anomalyScores.map((s) => Number((threshold - s).toFixed(6)));
  const predictions = decisionScores.map((d) => (d < 0 ? 'Anomaly' : 'Normal'));

  return {
    anomalyScores: anomalyScores.map((s) => Number(s.toFixed(6))),
    decisionScores,
    predictions,
    percentiles,
    threshold: Number(threshold.toFixed(6)),
    maxSamplesUsed: maxSamples,
  };
}
