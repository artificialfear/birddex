/**
 * Birddex Sound ID worker.
 * Runs the BirdNET acoustic model (CC BY-SA 4.0, BirdNET Team / Cornell Lab & TU Chemnitz) with TensorFlow.js.
 * The MelSpecLayerSimple layer and WebGL STFT kernel below are copied from BirdNET Live
 * (https://github.com/birdnet-team/real-time-pwa, MIT License, (c) 2025 BirdNET-Team), which is based on
 * https://github.com/georg95/birdnet-web. Everything else is Birddex code.
 */
importScripts('tf-4.14.0.min.js');

const SAMPLE_RATE = 48000;
const WINDOW_SAMPLES = 144000; // 3 s
let model = null;
let gwinnett = null; // { labelIndex: 'Species Name' }

/* ==========================================================================
   3. CUSTOM LAYERS & KERNELS
   ========================================================================== */

/**
 * Custom Mel Spectrogram Layer.
 * Performs STFT and Mel-filterbank conversion within the TFJS graph.
 * Required because the model expects raw audio input.
 */
class MelSpecLayerSimple extends tf.layers.Layer {
  constructor(config) {
    super(config);
    this.sampleRate = config.sampleRate;
    this.specShape = config.specShape;
    this.frameStep = config.frameStep;
    this.frameLength = config.frameLength;
    this.melFilterbank = tf.tensor2d(config.melFilterbank);
  }

  build() {
    this.magScale = this.addWeight(
      'magnitude_scaling', [], 'float32',
      tf.initializers.constant({ value: 1.23 })
    );
    super.build();
  }

  computeOutputShape(inputShape) {
    return [inputShape[0], this.specShape[0], this.specShape[1], 1];
  }

  call(inputs) {
    return tf.tidy(() => {
      const x = inputs[0];
      // Process each item in batch
      return tf.stack(x.split(x.shape[0]).map(input => {
        let spec = input.squeeze();
        // Normalize
        spec = tf.sub(spec, tf.min(spec, -1, true));
        spec = tf.div(spec, tf.max(spec, -1, true).add(1e-6));
        spec = tf.sub(spec, 0.5).mul(2.0);
        
        // STFT (using custom kernel registered below)
        spec = tf.engine().runKernel('STFT', {
          signal: spec,
          frameLength: this.frameLength,
          frameStep: this.frameStep
        });
        
        // Mel Projection
        spec = tf.matMul(spec, this.melFilterbank).pow(2.0);
        spec = spec.pow(tf.div(1.0, tf.add(1.0, tf.exp(this.magScale.read()))));
        
        // Orientation fix
        spec = tf.reverse(spec, -1);
        spec = tf.transpose(spec).expandDims(-1);
        return spec;
      }));
    });
  }

  static get className() { return 'MelSpecLayerSimple'; }
}

// Register STFT Kernel (WebGL implementation for spectrogram generation)
tf.registerKernel({
  kernelName: 'STFT',
  backendName: 'webgl',
  kernelFunc: ({ backend, inputs: { signal, frameLength, frameStep } }) => {
    const innerDim = frameLength / 2;
    const batch = (signal.size - frameLength + frameStep) / frameStep | 0;

    // Stage 1: Windowing & Bit-Reversal
    let currentTensor = backend.runWebGLProgram({
      variableNames: ['x'],
      outputShape: [batch, frameLength],
      userCode: `void main(){
        ivec2 c=getOutputCoords();
        int p=c[1]%${innerDim};
        int k=0;
        for(int i=0;i<${Math.log2(innerDim)};++i){
          if((p & (1<<i))!=0){ k|=(1<<(${Math.log2(innerDim) - 1}-i)); }
        }
        int i=2*k;
        if(c[1]>=${innerDim}){ i=2*(k%${innerDim})+1; }
        int q=c[0]*${frameLength}+i;
        float val=getX((q/${frameLength})*${frameStep}+ q % ${frameLength});
        float cosArg=${2.0 * Math.PI / frameLength}*float(q);
        float mul=0.5-0.5*cos(cosArg);
        setOutput(val*mul);
      }`
    }, [signal], 'float32');

    // Stage 2: FFT Butterflies
    for (let len = 1; len < innerDim; len *= 2) {
      let prevTensor = currentTensor;
      currentTensor = backend.runWebGLProgram({
        variableNames: ['x'],
        outputShape: [batch, innerDim * 2],
        userCode: `void main(){
          ivec2 c=getOutputCoords();
          int b=c[0];
          int i=c[1];
          int k=i%${innerDim};
          int isHigh=(k%${len * 2})/${len};
          int highSign=(1 - isHigh*2);
          int baseIndex=k - isHigh*${len};
          float t=${Math.PI / len}*float(k%${len});
          float a=cos(t);
          float bsin=sin(-t);
          float oddK_re=getX(b, baseIndex+${len});
          float oddK_im=getX(b, baseIndex+${len + innerDim});
          if(i<${innerDim}){
            float evenK_re=getX(b, baseIndex);
            setOutput(evenK_re + (oddK_re*a - oddK_im*bsin)*float(highSign));
          } else {
            float evenK_im=getX(b, baseIndex+${innerDim});
            setOutput(evenK_im + (oddK_re*bsin + oddK_im*a)*float(highSign));
          }
        }`
      }, [prevTensor], 'float32');
      backend.disposeIntermediateTensorInfo(prevTensor);
    }

    // Stage 3: Real RFFT Output
    const real = backend.runWebGLProgram({
      variableNames: ['x'],
      outputShape: [batch, innerDim + 1],
      userCode: `void main(){
        ivec2 c=getOutputCoords();
        int b=c[0];
        int i=c[1];
        int zI=i%${innerDim};
        int conjI=(${innerDim}-i)%${innerDim};
        float Zk0=getX(b,zI);
        float Zk1=getX(b,zI+${innerDim});
        float Zk_conj0=getX(b,conjI);
        float Zk_conj1=-getX(b,conjI+${innerDim});
        float t=${-2.0 * Math.PI}*float(i)/float(${innerDim * 2});
        float diff0=Zk0 - Zk_conj0;
        float diff1=Zk1 - Zk_conj1;
        float result=(Zk0+Zk_conj0 + cos(t)*diff1 + sin(t)*diff0)*0.5;
        setOutput(result);
      }`
    }, [currentTensor], 'float32');
    backend.disposeIntermediateTensorInfo(currentTensor);
    return real;
  }
});


async function init() {
  try {
    await tf.setBackend('webgl');
    tf.serialization.registerClass(MelSpecLayerSimple);
    gwinnett = await fetch('gwinnett-map.json').then(r => r.json());
    model = await tf.loadLayersModel('model/model.json', {
      onProgress: p => postMessage({ message: 'progress', progress: Math.round(p * 90) })
    });
    postMessage({ message: 'progress', progress: 95 });
    tf.tidy(() => { model.predict(tf.zeros([1, WINDOW_SAMPLES])); });
    postMessage({ message: 'ready', backend: tf.getBackend() });
  } catch (e) {
    postMessage({ message: 'error', error: String(e && e.message || e) });
  }
}
init();

/** pcm: Float32Array at 48 kHz, any length >= 3 s. Returns Gwinnett species scores pooled over 3 s windows. */
onmessage = async ({ data }) => {
  if (data.message !== 'predict' || !model) return;
  const pcm = data.pcm;
  const hop = 72000; // 1.5 s overlap
  const frames = Math.max(1, Math.ceil(Math.max(0, pcm.length - WINDOW_SAMPLES) / hop) + 1);
  const framed = new Float32Array(frames * WINDOW_SAMPLES);
  for (let f = 0; f < frames; f++) framed.set(pcm.subarray(f * hop, Math.min(f * hop + WINDOW_SAMPLES, pcm.length)), f * WINDOW_SAMPLES);
  const input = tf.tensor2d(framed, [frames, WINDOW_SAMPLES]);
  const out = model.predict(input);
  const rows = await out.array();
  input.dispose(); out.dispose();
  // Smooth-max pooling across windows (log-mean-exp), only for Gwinnett labels
  const best = {};
  for (const [idx, name] of Object.entries(gwinnett)) {
    let s = 0;
    for (const r of rows) s += Math.exp(5 * r[idx]);
    const score = Math.log(s / rows.length) / 5;
    if (!best[name] || score > best[name]) best[name] = score;
  }
  const results = Object.entries(best).filter(([, c]) => c >= (data.minConf || 0.15))
    .sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, confidence]) => ({ name, confidence }));
  postMessage({ message: 'results', id: data.id, results });
};
