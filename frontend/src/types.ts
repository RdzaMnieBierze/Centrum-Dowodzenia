export type TrackingType = 'reps' | 'duration' | 'distance_duration' | 'weighted_reps';

export type Profile = {
  id: number;
  username: string;
  created_at?: string;
};

export type Exercise = {
  id: number;
  name: string;
  tracking_type: TrackingType;
};

export type ExerciseSet = {
  id: number;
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
