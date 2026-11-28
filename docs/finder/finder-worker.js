/** Birddex bird finder: runs a small CenterNet COCO detector and returns "bird" boxes. */
importScripts('../birdnet/tf-4.14.0.min.js');
const SIZE = 512, BIRD = 14;
let model = null, loading = null;

function load() {
  return (loading ||= (async () => {
    try { await tf.setBackend('webgl'); } catch { await tf.setBackend('cpu'); }
    await tf.ready();
    // Load the files ourselves: tf's default loader trips over this model's mixed float16/float32 weights.
    const [j, bin] = await Promise.all([fetch('centernet.json').then(r => r.json()), fetch('centernet.bin').then(r => r.arrayBuffer())]);
    model = await tf.loadGraphModel({ load: async () => ({
      modelTopology: j.modelTopology, format: j.format, generatedBy: j.generatedBy, convertedBy: j.convertedBy, signature: j.signature,
      weightSpecs: j.weightsManifest.flatMap(m => m.weights), weightData: bin }) });
    postMessage({ message: 'ready', backend: tf.getBackend() });
  })());
}

/** pixels: RGBA Uint8ClampedArray, SIZE x SIZE. Returns [{x,y,w,h,score}] in 0..1 of the tile. */
async function detect(pixels) {
  const input = tf.tidy(() => tf.tensor3d(pixels, [SIZE, SIZE, 4], 'int32').slice([0, 0, 0], [-1, -1, 3]).toFloat().expandDims(0));
  const out = model.execute(input, 'tower_0/detections');
  const rows = (await out.array())[0];
  tf.dispose([input, out]);
  return rows.filter(r => r[5] === BIRD && r[4] >= 0.2).map(r => {
    const x1 = Math.max(0, r[0] / SIZE), y1 = Math.max(0, r[1] / SIZE), x2 = Math.min(1, r[2] / SIZE), y2 = Math.min(1, r[3] / SIZE);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1, score: r[4] };
  }).filter(b => b.w > 0.01 && b.h > 0.01);
}

onmessage = async ({ data }) => {
  try {
    await load();
    if (data.tiles) {
      const results = [];
      for (const t of data.tiles) results.push(await detect(t));
      postMessage({ message: 'results', id: data.id, results, backend: tf.getBackend() });
    } else postMessage({ message: 'loaded', id: data.id });
  } catch (e) {
    postMessage({ message: 'error', id: data.id, error: String(e && e.message || e) });
  }
};
