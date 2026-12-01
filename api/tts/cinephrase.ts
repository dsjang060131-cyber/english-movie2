import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';

interface TtsLineRequest {
  id: string;
  speaker: string;
  voiceRole: 'yellow' | 'green' | 'purple' | 'red' | 'female_lead' | 'male_lead';
  text: string;
}

interface TtsClipPayload {
  id: string;
  speaker: string;
  mimeType: string;
  audioBase64: string;
}

const ttsCache = new Map<string, TtsClipPayload>();

function getVoiceProfile(role: TtsLineRequest['voiceRole']): {
  voiceName: 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
  style: string;
} {
  switch (role) {
    case 'yellow':
      return {
        voiceName: 'Zephyr',
        style:
          'Natural, crisp conversational pace around 140 words per minute. Cheerful, sparkly, bright young female voice with clear enunciation.',
      };
    case 'green':
      return {
        voiceName: 'Kore',
        style:
          'Natural, crisp conversational pace around 140 words per minute. Chic, sassy, mildly unimpressed young female voice with sharp articulation.',
      };
    case 'purple':
      return {
        voiceName: 'Kore',
        style:
          'Natural, crisp conversational pace around 135 words per minute. Calm, slightly lethargic sighing young female voice, very clear and easy to follow.',
      };
    case 'red':
      return {
        voiceName: 'Fenrir',
        style:
          'Natural, punchy conversational pace around 142 words per minute. Energetic, fiery hot-headed short male voice speaking firmly and clearly.',
      };
    case 'male_lead':
      return {
        voiceName: 'Charon',
        style:
          'Natural, warm conversational pace around 138 words per minute. Gentle, earnest, handsome young male voice with crisp English pronunciation.',
      };
    case 'female_lead':
    default:
      return {
        voiceName: 'Zephyr',
        style:
          'Natural, warm conversational pace around 138 words per minute. Charming, clear young female voice with friendly Korean-learner-friendly clarity.',
      };
  }
}

async function synthesizeLine(ai: GoogleGenAI, line: TtsLineRequest): Promise<TtsClipPayload> {
  const cleanText = line.text.replace(/\*\*/g, '').trim();
  const profile = getVoiceProfile(line.voiceRole);
  const cacheKey = crypto
    .createHash('sha1')
    .update(`${line.voiceRole}:${cleanText}`)
    .digest('hex');

  const cached = ttsCache.get(cacheKey);
  if (cached) {
    return { ...cached, id: line.id, speaker: line.speaker };
  }

  const spokenInput =
    line.voiceRole === 'purple' ? `<breath> ${cleanText}` : cleanText;

  const response = await ai.models.generateContent({
    model: 'gemini-3.8-flash-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: spokenInput,
            speechMetadata: {
              speaker: line.speaker,
              style: profile.style,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: profile.voiceName },
        },
      },
    },
  });

  const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) {
    throw new Error(`No audio returned from TTS for line ${line.id}`);
  }

  const payload: TtsClipPayload = {
    id: line.id,
    speaker: line.speaker,
    mimeType: inline.mimeType || 'audio/wav',
    audioBase64: inline.data,
  };
  ttsCache.set(cacheKey, payload);
  return payload;
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return Response.json(
        { error: 'GEMINI_API_KEY is not configured in environment variables.' },
        { status: 503 }
      );
    }

    const body = (await request.json()) as { lines?: TtsLineRequest[] };
    const lines = body?.lines ?? [];
    if (!Array.isArray(lines) || lines.length === 0) {
      return Response.json({ error: 'lines array is required' }, { status: 400 });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const results: TtsClipPayload[] = [];
    for (let i = 0; i < lines.length; i += 5) {
      const batch = lines.slice(i, i + 5);
      const batchOut = await Promise.all(batch.map((l) => synthesizeLine(ai, l)));
      results.push(...batchOut);
    }

    return Response.json({
      source: 'gemini-3.8-flash-tts',
      clips: results,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown TTS synthesis error';
    return Response.json({ error: message }, { status: 500 });
  }
}
