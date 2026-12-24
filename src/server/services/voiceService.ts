import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export type VoiceLangOption = 'auto' | 'en-IN' | 'hi-IN';
export type VoiceGenderOption = 'female' | 'male';

export interface IndianVoicePreset {
  id: string;
  label: string;
  lang: 'en-IN' | 'hi-IN';
  gender: VoiceGenderOption;
  edgeVoice: string;
  description: string;
}

export const INDIAN_VOICE_PRESETS: IndianVoicePreset[] = [
  {
    id: 'en-in-neerja',
    label: 'Neerja (Indian English)',
    lang: 'en-IN',
    gender: 'female',
    edgeVoice: 'en-IN-NeerjaNeural',
    description: 'Warm, natural Indian English female neural voice',
  },
  {
    id: 'en-in-prabhat',
    label: 'Prabhat (Indian English)',
    lang: 'en-IN',
    gender: 'male',
    edgeVoice: 'en-IN-PrabhatNeural',
    description: 'Clear, friendly Indian English male neural voice',
  },
  {
    id: 'hi-in-swara',
    label: 'Swara (Hindi)',
    lang: 'hi-IN',
    gender: 'female',
    edgeVoice: 'hi-IN-SwaraNeural',
    description: 'Warm, natural Hindi & Hinglish female neural voice',
  },
  {
    id: 'hi-in-madhur',
    label: 'Madhur (Hindi)',
    lang: 'hi-IN',
    gender: 'male',
    edgeVoice: 'hi-IN-MadhurNeural',
    description: 'Clear, friendly Hindi male neural voice',
  },
];

const HINGLISH_MARKERS =
  /\b(namaste|dhanyawad|shukriya|chahiye|karo|karna|batao|dikhao|khana|bhai|yaar|theek|bilkul|kitna|rupaye|aaj|abhi|kaunsa|kuch|mujhe|mera|aapka|haan|nahi|khaiye|mangao|order karo|spicy|kam)\b/i;

export function cleanSpeechText(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/\|[^\n]*\|/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#*_`~>]/g, ' ')
    .replace(/₹\s*(\d+)/g, '$1 rupees ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}

export function detectIndianLanguage(text: string): 'en-IN' | 'hi-IN' {
  if (/[\u0900-\u097F]/.test(text)) {
    return 'hi-IN';
  }
  const matches = text.match(new RegExp(HINGLISH_MARKERS.source, 'gi'));
  if (matches && matches.length >= 1) {
    return 'hi-IN';
  }
  return 'en-IN';
}

export function resolveIndianVoice(lang: VoiceLangOption, gender: VoiceGenderOption, text: string): IndianVoicePreset {
  const resolvedLang: 'en-IN' | 'hi-IN' = lang === 'auto' ? detectIndianLanguage(text) : lang;
  return (
    INDIAN_VOICE_PRESETS.find((v) => v.lang === resolvedLang && v.gender === gender) ||
    INDIAN_VOICE_PRESETS.find((v) => v.lang === resolvedLang) ||
    INDIAN_VOICE_PRESETS[0]
  );
}

async function tryVoiceStudioTts(
  cleanText: string,
  preset: IndianVoicePreset,
): Promise<{ buffer: Buffer; contentType: string; provider: string } | null> {
  const baseUrl = process.env.VOICESTUDIO_URL?.trim().replace(/\/+$/, '');
  if (!baseUrl) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${baseUrl}/v1/audio/speech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'omnivoice',
        input: cleanText,
        voice: preset.id,
        language: preset.lang === 'hi-IN' ? 'hi' : 'en',
        response_format: 'mp3',
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 128) return null;
    return {
      buffer: Buffer.from(arr),
      contentType: res.headers.get('content-type') || 'audio/mpeg',
      provider: 'voicestudio',
    };
  } catch {
    return null;
  }
}

export async function synthesizeIndianSpeech(params: {
  text: string;
  lang?: VoiceLangOption;
  gender?: VoiceGenderOption;
}): Promise<{
  buffer: Buffer;
  contentType: string;
  voiceId: string;
  voiceLabel: string;
  lang: 'en-IN' | 'hi-IN';
  provider: string;
}> {
  const cleanText = cleanSpeechText(params.text);
  if (!cleanText) {
    throw new Error('No speakable text provided.');
  }

  const lang = params.lang || 'auto';
  const gender = params.gender || 'female';
  const preset = resolveIndianVoice(lang, gender, cleanText);

  const voiceStudioResult = await tryVoiceStudioTts(cleanText, preset);
  if (voiceStudioResult) {
    return {
      ...voiceStudioResult,
      voiceId: preset.id,
      voiceLabel: preset.label,
      lang: preset.lang,
    };
  }

  const tts = new MsEdgeTTS();
  await tts.setMetadata(preset.edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(cleanText);
  const chunks: Buffer[] = [];
  for await (const chunk of audioStream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const buffer = Buffer.concat(chunks);

  return {
    buffer,
    contentType: 'audio/mpeg',
    voiceId: preset.edgeVoice,
    voiceLabel: preset.label,
    lang: preset.lang,
    provider: 'neural-indian-tts',
  };
}
