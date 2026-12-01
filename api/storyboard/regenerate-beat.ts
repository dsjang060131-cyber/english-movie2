import { GoogleGenAI, Type } from '@google/genai';

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return Response.json(
        { error: 'GEMINI_API_KEY is not configured in environment variables.' },
        { status: 503 }
      );
    }

    const {
      beatNumber,
      beatLabel,
      timeRange,
      place,
      situation,
      styleName,
      expressions,
      otherBeatsSummary,
    } = (await request.json()) as {
      beatNumber: number;
      beatLabel: string;
      timeRange: string;
      place: string;
      situation: string;
      styleName: string;
      expressions: Array<{ expression: string; meaning: string; movie: string }>;
      otherBeatsSummary: string;
    };

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const exprList = expressions
      .map((e, i) => `${i + 1}. "${e.expression}" (${e.meaning} — from ${e.movie})`)
      .join('\n');

    const prompt = `You are writing one beat of a 30-second stylized animated short film called CinePhrase for Korean university English learners.

Regenerate ONLY Beat ${beatNumber} (${beatLabel}, ${timeRange}).
Setting: ${place}
Situation: ${situation}
Visual Style: ${styleName}
Characters available:
- Female Protagonist (voiceRole: "female_lead")
- Male Lead (voiceRole: "male_lead", short clean-cut men's haircut)
- Yellow figure (voiceRole: "yellow")
- Green figure (voiceRole: "green")
- Purple figure (voiceRole: "purple")
- Red figure (voiceRole: "red")

Other beats context:
${otherBeatsSummary}

Target expressions to include naturally where appropriate (keep exact wording):
${exprList}

Rules:
- Keep dialogue for this single beat around 12-18 words total so the full 4-beat film stays around 60-70 words and speaks clearly at 135-145 WPM.
- Provide 2 to 3 crisp, natural spoken lines with zero filler.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sceneDescription: { type: Type.STRING },
            lines: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  speaker: { type: Type.STRING },
                  voiceRole: {
                    type: Type.STRING,
                    description:
                      'One of: yellow, green, purple, red, female_lead, male_lead',
                  },
                  text: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    return Response.json(parsed);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to regenerate beat';
    return Response.json({ error: message }, { status: 500 });
  }
}
