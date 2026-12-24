import { Router } from 'express';
import { z } from 'zod';
import { INDIAN_VOICE_PRESETS, synthesizeIndianSpeech } from '../services/voiceService.js';

export const voiceRouter = Router();

const ttsSchema = z.object({
  text: z.string().min(1).max(1200),
  lang: z.enum(['auto', 'en-IN', 'hi-IN']).optional(),
  gender: z.enum(['female', 'male']).optional(),
});

voiceRouter.get('/voice/voices', (_req, res) => {
  res.json({
    voices: INDIAN_VOICE_PRESETS,
    voiceStudioConfigured: Boolean(process.env.VOICESTUDIO_URL?.trim()),
  });
});

voiceRouter.post('/voice/tts', async (req, res) => {
  const parsed = ttsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid TTS request', details: parsed.error.flatten() });
    return;
  }

  try {
    const result = await synthesizeIndianSpeech(parsed.data);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Voice-Id', result.voiceId);
    res.setHeader('X-Voice-Lang', result.lang);
    res.setHeader('X-Voice-Provider', result.provider);
    res.send(result.buffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'TTS synthesis failed';
    res.status(502).json({ error: message });
  }
});
