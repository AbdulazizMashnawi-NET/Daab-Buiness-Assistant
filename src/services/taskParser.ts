import {
  getLocalDayOfWeek,
  getTodayIsoDate,
  type TaskInput,
} from '../types/task';

export async function parseTasksWithAI(text: string): Promise<TaskInput[]> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Please enter or speak some text first.');
  }

  const response = await fetch('/api/parse-tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: trimmed,
      todayIso: getTodayIsoDate(),
      dayOfWeek: getLocalDayOfWeek(),
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    tasks?: TaskInput[];
    error?: string;
  };

  if (!response.ok) {
    throw new Error(payload.error || 'Could not parse tasks with AI.');
  }

  if (!Array.isArray(payload.tasks) || payload.tasks.length === 0) {
    throw new Error('No actionable tasks were extracted from that text.');
  }

  return payload.tasks;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        reject(new Error('Could not read recorded audio data.'));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => {
      reject(new Error('Failed to read recorded audio.'));
    };
    reader.readAsDataURL(blob);
  });
}

export async function transcribeAudioWithAI(
  audioBlob: Blob,
  language: 'en-US' | 'ar-SA'
): Promise<string> {
  if (audioBlob.size === 0) {
    throw new Error('No audio was captured. Please try speaking again.');
  }

  const audioBase64 = await blobToBase64(audioBlob);
  const response = await fetch('/api/transcribe-audio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      mimeType: audioBlob.type || 'audio/webm',
      language,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    transcript?: string;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(payload.error || 'Could not transcribe voice recording.');
  }

  const transcript = (payload.transcript ?? '').trim();
  if (!transcript) {
    throw new Error('No speech was detected in the recording. Please try again.');
  }

  return transcript;
}

