import {
  getLocalDayOfWeek,
  getTodayIsoDate,
  type TaskInput,
} from '../types/task';

export async function parseTasksWithAI(text: string): Promise<TaskInput[]> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Please enter some text first.');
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

