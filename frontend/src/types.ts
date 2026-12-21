export type TrackingType = 'reps' | 'duration' | 'distance_duration' | 'weighted_reps';
export type EntityId = string | number;

export type Profile = {
  id: EntityId;
  username: string;
  created_at?: string;
};

export type AuthSession = {
  auth_enabled: boolean;
  authenticated: boolean;
  auth_mode: 'development-no-login' | 'session' | 'firebase';
  profile?: Profile | null;
  expires_at?: string | null;
};

export type Exercise = {
  id: EntityId;
  name: string;
  tracking_type: TrackingType;
};

export type ExerciseSet = {
  id: EntityId;
  number: number;
  repetitions: number | null;
  weight_kg: number | null;
  distance_km: number | null;
  duration_seconds: number | null;
};

export type WorkoutExercise = Exercise & {
  sets: ExerciseSet[];
};

export type WorkoutSession = {
  active_seconds: number;
  break_seconds: number;
};

export type WorkoutDay = {
  date: string;
  completed: boolean;
  exercises: WorkoutExercise[];
  session: WorkoutSession;
};

export type CalendarDay = {
  date: string;
  completed: boolean;
  set_count: number;
};

export type ProfileSummary = {
  profile: Profile;
  stats: {
    completed_days: number;
    active_seconds: number;
    break_seconds: number;
    last_workout: string | null;
  };
  height_cm: number | null;
  weights: Array<{ measurement_date: string; weight_kg: number }>;
};

export type DashboardApp = {
  id: string;
  name: string;
  description: string;
  icon: string;
  status: string;
  enabled: boolean;
  color: 'mint' | 'amber' | 'orange' | 'violet' | 'pink' | 'blue' | 'coral';
};

export type DashboardPreferences = {
  apps: DashboardApp[];
  order: string[];
  default_order: string[];
};

export type ExerciseStats = {
  exercise_id: EntityId;
  exercise_name: string;
  tracking_type: TrackingType;
  from_date: string | null;
  to_date: string | null;
  metric: 'repetitions' | 'weight_kg' | 'duration_seconds' | 'distance_km';
  metric_label: string;
  summary: {
    total_sets: number;
    active_days: number;
    total_repetitions: number;
    best_repetitions: number | null;
    best_weight_kg: number | null;
    total_volume_kg: number | null;
    total_distance_km: number | null;
    best_distance_km: number | null;
    total_duration_seconds: number;
    best_duration_seconds: number | null;
    tracking_type: TrackingType;
  };
  points: Array<{ date: string; value: number }>;
  entries: Array<{
    date: string;
    set_number: number;
    repetitions: number | null;
    weight_kg: number | null;
    distance_km: number | null;
    duration_seconds: number | null;
  }>;
};

export type NoteAccessScope = 'antek' | 'julka' | 'shared';
export type NoteColor = 'sun' | 'peach' | 'coral' | 'rose' | 'lavender' | 'violet' | 'sky' | 'mint' | 'lime' | 'cream';

export type StickyNote = {
  id: EntityId;
  board_id: EntityId;
  content: string;
  color: NoteColor;
  due_date: string | null;
  created_at: string;
  updated_at: string;
};

export type NoteBoard = {
  id: EntityId;
  name: string;
  access_scope: NoteAccessScope;
  created_at: string;
  notes: StickyNote[];
};

export type NotesOverview = {
  boards: NoteBoard[];
  colors: NoteColor[];
};
