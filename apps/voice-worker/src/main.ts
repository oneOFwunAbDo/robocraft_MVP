import { fileURLToPath } from 'node:url';
import { VOICE_SPEED } from '@friday/contracts';
import {
  cli,
  defineAgent,
  inference,
  type JobContext,
  ServerOptions,
  voice,
} from '@livekit/agents';
import { BrainBridge } from './brain.js';
import { BrainLLM } from './brain-llm.js';

/**
 * Friday's voice worker (ADR-0003): joins each call's LiveKit room, hears the person through
 * Deepgram and speaks with the voice the business chose (via LiveKit Inference), and leaves every decision to
 * core over the brain protocol.
 */

const CORE_URL = process.env.FRIDAY_CORE_URL ?? 'http://localhost:3000';
const AGENT_NAME = process.env.FRIDAY_AGENT_NAME ?? 'friday';
const STT_MODEL = process.env.FRIDAY_STT_MODEL ?? 'deepgram/nova-3';
const TTS_MODEL = process.env.FRIDAY_TTS_MODEL ?? 'cartesia/sonic-3.5';
/** Cartesia "Jacqueline": a calm, clear voice that also speaks Arabic. */
const TTS_VOICE = process.env.FRIDAY_TTS_VOICE ?? '9626c31c-bec5-4cca-baa8-f8ba9e84c8bc';

interface CallMetadata {
  callSessionId?: string;
  lang?: string;
}

export default defineAgent({
  entry: async (ctx: JobContext) => {
    const token = process.env.BRAIN_SERVICE_TOKEN;
    if (!token) throw new Error('Set BRAIN_SERVICE_TOKEN (the same value as in core)');
    const meta = JSON.parse(ctx.job.metadata || '{}') as CallMetadata;
    if (!meta.callSessionId) throw new Error('Dispatched without a callSessionId');
    const lang = meta.lang === 'ar' ? 'ar' : 'en';

    await ctx.connect();
    let hangingUp = false;
    let agentState = 'initializing';
    let left = false;
    const leave = () => {
      if (left) return;
      left = true;
      ctx.shutdown('friday hung up');
    };
    // Core sends the business's voice and pace on open and whenever they change (brain.voice).
    const tts = new inference.TTS({
      model: TTS_MODEL,
      voice: TTS_VOICE,
      language: lang,
      modelOptions: { speed: VOICE_SPEED.default },
    });
    let currentVoice = TTS_VOICE;
    const brain = new BrainBridge(CORE_URL, token, meta.callSessionId, lang, {
      onVoice: ({ speed, model, voice }) => {
        if (model && voice && (model !== tts.model || voice !== currentVoice)) {
          tts.updateOptions({ model: model as typeof TTS_MODEL, voice });
          currentVoice = voice;
        }
        tts.updateOptions({ modelOptions: { speed } });
        // Tell core how this voice can be shaped (pauses, pace, laughs), or that it can't.
        brain.markup(tts.markup.llmInstructions() ?? '');
        console.log(
          `[call ${meta.callSessionId?.slice(0, 8)}] ${tts.model} ${currentVoice} at ${speed}x`,
        );
      },
      // Friday ended the call: leave once the goodbye has been spoken (or after 15s at most).
      onHangup: () => {
        hangingUp = true;
        if (agentState !== 'speaking' && agentState !== 'thinking') leave();
        else setTimeout(leave, 15_000);
      },
      onError: (message) => console.warn(`[brain] ${message}`),
    });
    ctx.addShutdownCallback(async () => brain.close());

    const session = new voice.AgentSession({
      stt: new inference.STT({ model: STT_MODEL, language: lang }),
      tts,
      llm: new BrainLLM(brain),
      // Friday's voice markers become the TTS's own markup and never reach captions.
      expressive: true,
      turnHandling: {
        // People pause mid-sentence; half a second (the default) cut sentences into turns that
        // cancelled each other. Learn each caller's rhythm, between 0.9s and 4s of silence.
        endpointing: { mode: 'dynamic', minDelay: 900, maxDelay: 4000 },
        // "Okay", "mm" or a cough while Friday talks isn't a turn: it takes two words to cut in.
        interruption: { minWords: 2, minDuration: 600 },
      },
    });
    const started = Date.now();
    const log = (msg: string) =>
      console.log(
        `[call ${meta.callSessionId?.slice(0, 8)} +${((Date.now() - started) / 1000).toFixed(1)}s] ${msg}`,
      );
    session.on(voice.AgentSessionEventTypes.AgentStateChanged, (e) => {
      agentState = e.newState;
      log(`agent ${e.newState}`);
      if (hangingUp && e.newState === 'listening') leave();
    });
    session.on(voice.AgentSessionEventTypes.Error, (e) => log(`error: ${String(e.error)}`));
    session.on(voice.AgentSessionEventTypes.Close, (e) => log(`closed: ${e.reason}`));
    await session.start({
      agent: new voice.Agent({ instructions: 'Replies come from Friday core.' }),
      room: ctx.room,
    });
    // While Friday works (a lookup can take a while), soft typing instead of a dead line.
    const background = new voice.BackgroundAudioPlayer({
      thinkingSound: { source: voice.BuiltinAudioClip.KEYBOARD_TYPING, volume: 0.35 },
    });
    await background.start({ room: ctx.room, agentSession: session });
    ctx.addShutdownCallback(async () => background.close());
    await brain.ready;
    log('brain ready, greeting');
    // The opening line plays whole: a "Hello?" while it starts shouldn't cut it off.
    session.say(ReadableStream.from(brain.greeting()), { allowInterruptions: false });
  },
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.LIVEKIT_URL || !process.env.BRAIN_SERVICE_TOKEN) {
    // Optional piece: without LiveKit, calls use the browser's own speech.
    console.log('Voice worker off: set LIVEKIT_* and BRAIN_SERVICE_TOKEN to run calls on LiveKit.');
  } else {
    cli.runApp(
      new ServerOptions({
        agent: fileURLToPath(import.meta.url),
        agentName: AGENT_NAME,
        // One warm process is plenty for a business; loading can be slow on network drives.
        numIdleProcesses: 1,
        initializeProcessTimeout: 60_000,
      }),
    );
  }
}
