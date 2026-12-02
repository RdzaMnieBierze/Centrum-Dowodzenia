import type {
  CalendarDay,
  Exercise,
  Profile,
  ProfileSummary,
  WorkoutDay,
} from './types';

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
    ...options,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.detail ?? `Żądanie nie powiodło się (${response.status})`);
  }
  return body as T;
}

export const api = {
  profiles: () => request<Profile[]>('/api/profiles'),
  bootstrap: () => request<{ profile: Profile; exercises: Exercise[] }>('/api/bootstrap'),
  selectProfile: (profileId: number) => request(`/api/profiles/${profileId}/select`, { method: 'POST' }),
  calendar: (year: number, month: number) => request<{ days: CalendarDay[] }>(`/api/calendar?year=${year}&month=${month}`),
  workout: (date: string) => request<WorkoutDay>(`/api/workouts?workout_date=${date}`),
  addSet: (date: string, payload: Record<string, number>) => request<WorkoutDay>(`/api/workouts/${date}/sets`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  deleteSet: (setId: number) => request(`/api/sets/${setId}`, { method: 'DELETE' }),
  completeDay: (date: string, completed: boolean) => request<WorkoutDay>(`/api/workouts/${date}`, {
    method: 'PATCH',
    body: JSON.stringify({ completed }),
  }),
  saveSession: (date: string, activeSeconds: number, breakSeconds: number) => request(`/api/workouts/${date}/session`, {
    method: 'PUT',
    body: JSON.stringify({ active_seconds: activeSeconds, break_seconds: breakSeconds }),
  }),
  profileSummary: () => request<ProfileSummary>('/api/profile'),
  saveHeight: (heightCm: number) => request('/api/profile/height', {
    method: 'PUT',
    body: JSON.stringify({ height_cm: heightCm }),
  }),
  saveWeight: (date: string, weightKg: number) => request('/api/profile/weight/' + date, {
    method: 'PUT',
    body: JSON.stringify({ weight_kg: weightKg }),
  }),
};
