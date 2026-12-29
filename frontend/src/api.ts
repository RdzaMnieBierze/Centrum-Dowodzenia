import type {
  CalendarDay,
  AuthSession,
  DashboardPreferences,
  Exercise,
  ExerciseStats,
  NoteAccessScope,
  NoteColor,
  NotesOverview,
  Profile,
  ProfileSummary,
  TrackingType,
  WorkoutDay,
  EntityId,
} from './types';
import type { DartsPlayer } from './darts/game';
import type {
  DartsMatch, DartsMatchSummary, DartsMatchWrite, DartsStatistics,
  DartsTrainingSession, DartsTrainingSessionWrite,
} from './darts/types';

const apiBaseUrl = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const response = await fetch(`${apiBaseUrl}${url}`, {
    ...options,
    credentials: accessToken ? 'omit' : 'same-origin',
    headers,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof body.detail === 'string' ? body.detail : `Żądanie nie powiodło się (${response.status})`;
    throw new ApiError(message, response.status);
  }
  return body as T;
}

export const api = {
  authSession: () => request<AuthSession>('/api/auth/session'),
  login: (username: string, password: string) => request<AuthSession>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  }),
  changePassword: (currentPassword: string, newPassword: string) => request<AuthSession>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  }),
  logout: () => request<{ authenticated: false }>('/api/auth/logout', { method: 'POST' }),
  profiles: () => request<Profile[]>('/api/profiles'),
  bootstrap: () => request<{ profile: Profile; exercises: Exercise[] }>('/api/bootstrap'),
  createExercise: (name: string, trackingType: TrackingType) => request<Exercise>('/api/exercises', {
    method: 'POST',
    body: JSON.stringify({ name, tracking_type: trackingType }),
  }),
  dashboardPreferences: () => request<DashboardPreferences>('/api/dashboard/preferences'),
  dartsPlayers: () => request<DartsPlayer[]>('/api/darts/players'),
  createDartsGuest: (name: string) => request<DartsPlayer>('/api/darts/guests', {
    method: 'POST',
    body: JSON.stringify({ name }),
  }),
  dartsMatches: () => request<DartsMatchSummary[]>('/api/darts/matches'),
  dartsMatch: (id: string) => request<DartsMatch>('/api/darts/matches/' + id),
  deleteDartsMatch: (id: string, revision: number) => request<void>(`/api/darts/matches/${id}?revision=${revision}`, {
    method: 'DELETE',
  }),
  saveDartsMatch: (id: string, body: DartsMatchWrite) => request<DartsMatch>('/api/darts/matches/' + id, {
    method: 'PUT',
    body: JSON.stringify(body),
  }),
  saveDashboardOrder: (order: string[]) => request<DashboardPreferences>('/api/dashboard/preferences/order', {
    method: 'PUT',
    body: JSON.stringify({ order }),
  }),
  selectProfile: (profileId: EntityId) => request(`/api/profiles/${profileId}/select`, { method: 'POST' }),
  calendar: (year: number, month: number) => request<{ days: CalendarDay[] }>(`/api/calendar?year=${year}&month=${month}`),
  workout: (date: string) => request<WorkoutDay>(`/api/workouts?workout_date=${date}`),
  deleteWorkout: (date: string) => request(`/api/workouts/${date}`, { method: 'DELETE' }),
  addSet: (date: string, payload: Record<string, number | string>) => request<WorkoutDay>(`/api/workouts/${date}/sets`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  deleteSet: (setId: EntityId) => request(`/api/sets/${setId}`, { method: 'DELETE' }),
  completeDay: (date: string, completed: boolean) => request<WorkoutDay>(`/api/workouts/${date}`, {
    method: 'PATCH',
    body: JSON.stringify({ completed }),
  }),
  saveSession: (date: string, activeSeconds: number, breakSeconds: number) => request(`/api/workouts/${date}/session`, {
    method: 'PUT',
    body: JSON.stringify({ active_seconds: activeSeconds, break_seconds: breakSeconds }),
  }),
  exerciseStats: (exerciseId: EntityId, fromDate: string, toDate: string) => {
    const params = new URLSearchParams();
    if (fromDate) params.set('from_date', fromDate);
    if (toDate) params.set('to_date', toDate);
    const query = params.toString();
    return request<ExerciseStats>(`/api/stats/exercises/${exerciseId}${query ? `?${query}` : ''}`);
  },
  profileSummary: () => request<ProfileSummary>('/api/profile'),
  dartsStatistics: () => request<DartsStatistics>('/api/profile/darts'),
  dartsTrainingSessions: () => request<DartsTrainingSession[]>('/api/darts/training/sessions'),
  saveDartsTrainingSession: (id: string, body: DartsTrainingSessionWrite) =>
    request<DartsTrainingSession>('/api/darts/training/sessions/' + id, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  saveHeight: (heightCm: number) => request('/api/profile/height', {
    method: 'PUT',
    body: JSON.stringify({ height_cm: heightCm }),
  }),
  saveWeight: (date: string, weightKg: number) => request('/api/profile/weight/' + date, {
    method: 'PUT',
    body: JSON.stringify({ weight_kg: weightKg }),
  }),
  deleteWeight: (date: string) => request(`/api/profile/weight/${date}`, { method: 'DELETE' }),
  notes: () => request<NotesOverview>('/api/notes'),
  createNoteBoard: (name: string, accessScope: NoteAccessScope) => request<{ id: EntityId; name: string; access_scope: NoteAccessScope }>('/api/notes/boards', {
    method: 'POST',
    body: JSON.stringify({ name, access_scope: accessScope }),
  }),
  updateNoteBoard: (boardId: EntityId, name: string, accessScope: NoteAccessScope) => request<{ id: EntityId }>('/api/notes/boards/' + boardId, {
    method: 'PATCH',
    body: JSON.stringify({ name, access_scope: accessScope }),
  }),
  deleteNoteBoard: (boardId: EntityId) => request(`/api/notes/boards/${boardId}`, { method: 'DELETE' }),
  createStickyNote: (boardId: EntityId, content: string, color: NoteColor, dueDate: string | null) => request<{ id: EntityId }>('/api/notes/boards/' + boardId + '/notes', {
    method: 'POST',
    body: JSON.stringify({ content, color, due_date: dueDate }),
  }),
  updateStickyNote: (noteId: EntityId, content: string, color: NoteColor, dueDate: string | null) => request<{ id: EntityId }>('/api/notes/' + noteId, {
    method: 'PATCH',
    body: JSON.stringify({ content, color, due_date: dueDate }),
  }),
  deleteStickyNote: (noteId: EntityId) => request(`/api/notes/${noteId}`, { method: 'DELETE' }),
};
