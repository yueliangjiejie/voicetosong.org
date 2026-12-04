export type StretchNode = AudioWorkletNode & {
  addBuffers: (channels: Float32Array[]) => Promise<number>;
  schedule: (settings: { active?: boolean; input?: number; output?: number; rate?: number; semitones?: number }) => Promise<unknown>;
  setUpdateInterval: (seconds: number, callback: (inputTime: number) => void) => Promise<unknown>;
  inputTime: number;
};
type Factory = ((context: BaseAudioContext, options?: AudioWorkletNodeOptions) => Promise<StretchNode>) & { moduleUrl: string };
const runtimeUrl = '/vendor/signalsmith-stretch-1.3.2/SignalsmithStretch.mjs';
let factory: Promise<Factory> | undefined;
export async function createSpeedNode(context: BaseAudioContext): Promise<StretchNode> {
  if (!context.audioWorklet) throw new Error('Pitch-preserving playback needs Web Audio Worklet support. Try a current browser over HTTPS or localhost.');
  factory ??= import(/* webpackIgnore: true */ runtimeUrl).then(module => {
    const create = module.default as Factory;
    create.moduleUrl = runtimeUrl;
    return create;
  }).catch(error => { factory = undefined; throw error; });
  let timer: ReturnType<typeof setTimeout>;
  let expired = false;
  try {
    return await Promise.race([
      factory.then(create => create(context, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] })).then(node => {
        if (expired) { node.disconnect(); node.port.close(); throw new Error('Local speed engine initialization timed out.'); }
        return node;
      }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => { expired = true; reject(new Error('Could not initialize the local speed engine. Reload or try another browser.')); }, 15000); }),
    ]);
  } finally { clearTimeout(timer!); }

}
export function speedSemitones(rate: number, keepPitch: boolean): number {
  return keepPitch ? 0 : 12 * Math.log2(rate);
}
export function renderSpeed(input: AudioBuffer, rate: number, keepPitch: boolean, signal: AbortSignal): Promise<AudioBuffer> {
  return renderStretch(input, rate, speedSemitones(rate, keepPitch), signal);
}
export function renderPitch(input: AudioBuffer, semitones: number, signal: AbortSignal): Promise<AudioBuffer> {
  return renderStretch(input, 1, semitones, signal);
}
async function renderStretch(input: AudioBuffer, rate: number, semitones: number, signal: AbortSignal): Promise<AudioBuffer> {
  signal.throwIfAborted();
  const context = new OfflineAudioContext(2, Math.max(1, Math.round(input.length / rate)), input.sampleRate);
  const node = await createSpeedNode(context);
  try {
    signal.throwIfAborted();
    const left = input.getChannelData(0).slice();
    const right = input.getChannelData(Math.min(1, input.numberOfChannels - 1)).slice();
    await node.addBuffers([left, right]);
    signal.throwIfAborted();
    node.connect(context.destination);
    await node.schedule({ output: 0, input: 0, active: true, rate, semitones });
    const rendered = await context.startRendering();
    signal.throwIfAborted();
    return rendered;
  } finally { node.disconnect(); node.port.close(); }
}
