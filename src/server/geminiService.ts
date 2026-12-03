import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export async function generateQuestionPaperAI(params: {
  subject: string;
  className: string;
  topic: string;
  difficulty: string;
  questionCount: number;
}) {
  const ai = getAiClient();
  const count = Math.min(Math.max(params.questionCount || 5, 2), 12);

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Generate an academic assessment paper for Class ${params.className}, Subject: ${params.subject}, Topic: ${params.topic}, Difficulty: ${params.difficulty}. Create ${count} multiple-choice questions and 2 structured short-answer prompts with clear grading rubrics.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are an experienced school curriculum specialist. Produce accurate, age-appropriate academic questions with unambiguous answer keys.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            paperTitle: { type: Type.STRING },
            instructions: { type: Type.STRING },
            mcqs: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  questionText: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  marks: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
              },
            },
            shortAnswers: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  prompt: { type: Type.STRING },
                  marks: { type: Type.INTEGER },
                  rubric: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    })
  );

  return JSON.parse((response.text ?? '{}').trim());
}

export async function analyzeStudentRiskAI(params: {
  schoolName: string;
  studentsSummary: Array<{
    name: string;
    className: string;
    attendancePct: number;
    avgScorePct: number;
    pendingFees: number;
  }>;
}) {
  const ai = getAiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze academic risk indicators for ${params.schoolName} students based on attendance %, exam scores, and engagement signals: ${JSON.stringify(params.studentsSummary.slice(0, 25))}. Provide explainable advisory recommendations only — humans always make final academic decisions.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are an academic counselor assistant. Provide transparent, explainable, supportive intervention recommendations grounded strictly in the provided numbers. Never make deterministic pass/fail decisions.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            cohortSummary: { type: Type.STRING },
            assessments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  studentName: { type: Type.STRING },
                  riskLevel: { type: Type.STRING },
                  reasoning: { type: Type.STRING },
                  recommendedAction: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    })
  );

  return JSON.parse((response.text ?? '{}').trim());
}

export async function askSchoolAssistantAI(params: {
  question: string;
  role: string;
  schoolContext: string;
}) {
  const ai = getAiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `User Role: ${params.role}\nSchool Snapshot:\n${params.schoolContext}\n\nUser Question: ${params.question}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are Academia Nova Assistant, a helpful, concise school operations, homework, timetable, and analytics assistant. Keep responses practical, explainable, under 220 words, and clearly mark recommendations as advisory.',
      },
    })
  );

  return { answer: response.text ?? 'Unable to generate response.' };
}
