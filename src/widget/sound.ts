// The microphone and the speaker.
const MIC_RATE = 16_000;
const VOICE_RATE = 24_000;
/** People let go of the key a little early. */
const TAIL_MS = 180;
/** The mic stays ready for a while, so the next sentence loses no words. Then it is let go. */
const KEEP_MIC_MS = 45_000;

export class Mic {
  #open: Promise<{ context: AudioContext; stream: MediaStream; node: AudioWorkletNode }> | null = null;
  #idle: ReturnType<typeof setTimeout> | undefined;
  #recording = false;
  #always = false;
  #sound: (pcm: Uint8Array) => void;
  #done: () => void;
  level = 0;

  constructor(sound: (pcm: Uint8Array) => void, done: () => void) {
    this.#sound = sound;
    this.#done = done;
  }

  async start(): Promise<void> {
    clearTimeout(this.#idle);
    this.#recording = true;
    this.#open ??= this.#connect();
    try {
      await this.#open;
    } catch (error) {
      this.#open = null;
      this.#recording = false;
      throw error;
    }
  }

  /** Keeps the microphone open and passes everything on. What is speech is decided later, on this computer. */
  async stayOpen(on: boolean): Promise<void> {
    this.#always = on;
    if (on) {
      clearTimeout(this.#idle);
      this.#open ??= this.#connect();
      try {
        await this.#open;
      } catch (error) {
        this.#open = null;
        throw error;
      }
    } else if (!this.#recording) this.#release();
  }

  async stop(): Promise<void> {
    if (!this.#recording || !this.#open) return;
    const { node } = await this.#open;
    await new Promise((resolve) => setTimeout(resolve, TAIL_MS));
    node.port.postMessage("flush");
  }

  async #connect() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const context = new AudioContext({ sampleRate: MIC_RATE });
    await context.audioWorklet.addModule("recorder.js");
    const node = new AudioWorkletNode(context, "recorder", { numberOfOutputs: 0 });
    context.createMediaStreamSource(stream).connect(node);
    node.port.onmessage = (event: MessageEvent<Int16Array | "flushed">) => {
      if (!this.#recording && !this.#always) return;
      if (event.data === "flushed") {
        if (!this.#recording) return;
        this.#recording = false;
        this.level = 0;
        if (!this.#always) this.#idle = setTimeout(() => this.#release(), KEEP_MIC_MS);
        return this.#done();
      }
      let peak = 0;
      for (const sample of event.data) peak = Math.max(peak, Math.abs(sample));
      this.level = peak / 32767;
      this.#sound(new Uint8Array(event.data.buffer));
    };
    return { context, stream, node };
  }

  #release(): void {
    void this.#open?.then(({ context, stream }) => {
      for (const track of stream.getTracks()) track.stop();
      void context.close();
    });
    this.#open = null;
  }
}

export class Speaker {
  #context: AudioContext | null = null;
  #next = 0;
  #held = false;
  #playing = new Set<AudioBufferSourceNode>();

  play(pcm: Uint8Array): void {
    const context = (this.#context ??= new AudioContext({ sampleRate: VOICE_RATE, latencyHint: "interactive" }));
    if (context.state === "suspended" && !this.#held) void context.resume();
    const samples = new Int16Array(pcm.slice().buffer, 0, pcm.byteLength >> 1);
    if (!samples.length) return;
    const buffer = context.createBuffer(1, samples.length, VOICE_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) channel[i] = samples[i]! / 32768;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    this.#next = Math.max(this.#next, context.currentTime + 0.02);
    source.start(this.#next);
    this.#next += buffer.duration;
    this.#playing.add(source);
    source.onended = () => this.#playing.delete(source);
  }

  /** Time stands still in a suspended context, so everything carries on exactly where it was. */
  hold(on: boolean): void {
    this.#held = on;
    if (on) void this.#context?.suspend();
    else void this.#context?.resume();
  }

  hush(): void {
    if (this.#held) this.hold(false);
    for (const source of this.#playing) source.stop();
    this.#playing.clear();
    this.#next = 0;
  }
}
