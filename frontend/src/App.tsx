import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { ProfileView } from './components/ProfileView';
import { WorkoutView } from './components/WorkoutView';
import type { CalendarDay, Exercise, Profile, ProfileSummary, WorkoutDay } from './types';
import { toIso } from './utils';

type View = 'workout' | 'profile';

export default function App() {
  const today = toIso(new Date());
  const [view, setView] = useState<View>('workout');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeProfile, setActiveProfile] = useState<Profile | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [selectedDate, setSelectedDate] = useState(today);
  const [month, setMonth] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [calendarDays, setCalendarDays] = useState<CalendarDay[]>([]);
  const [workout, setWorkout] = useState<WorkoutDay | null>(null);
  const [profileSummary, setProfileSummary] = useState<ProfileSummary | null>(null);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);

  const showNotice = useCallback((message: string, error = false) => {
    setNotice({ message, error });
    window.setTimeout(() => setNotice(null), 2800);
  }, []);

  const loadCalendar = useCallback(async (profileId: number, cursor: Date) => {
    const data = await api.calendar(cursor.getFullYear(), cursor.getMonth() + 1);
    setCalendarDays(data.days);
  }, []);

  const loadWorkout = useCallback(async (date: string) => {
    setWorkout(await api.workout(date));
  }, []);

  const loadProfileSummary = useCallback(async () => {
    setProfileSummary(await api.profileSummary());
  }, []);

  const refresh = useCallback(async () => {
    if (!activeProfile) return;
    await Promise.all([loadWorkout(selectedDate), loadCalendar(activeProfile.id, month)]);
  }, [activeProfile, loadCalendar, loadWorkout, month, selectedDate]);

  useEffect(() => {
    void (async () => {
      try {
        const [profileList, bootstrap] = await Promise.all([api.profiles(), api.bootstrap()]);
        setProfiles(profileList);
        setActiveProfile(bootstrap.profile);
        setExercises(bootstrap.exercises);
        setWorkout(await api.workout(selectedDate));
        await loadCalendar(bootstrap.profile.id, month);
      } catch (error) {
        showNotice(error instanceof Error ? error.message : 'Nie udało się uruchomić aplikacji', true);
      }
    })();
  }, [loadCalendar, showNotice]);

  useEffect(() => {
    if (!activeProfile) return;
    void loadCalendar(activeProfile.id, month).catch((error) => showNotice(error.message, true));
  }, [activeProfile, loadCalendar, month, showNotice]);

  useEffect(() => {
    if (!activeProfile) return;
    void loadWorkout(selectedDate).catch((error) => showNotice(error.message, true));
  }, [activeProfile, loadWorkout, selectedDate, showNotice]);

  useEffect(() => {
    if (view !== 'profile') return;
    void loadProfileSummary().catch((error) => showNotice(error.message, true));
  }, [loadProfileSummary, showNotice, view, activeProfile]);

  async function changeProfile(profileId: number) {
    try {
      await api.selectProfile(profileId);
      const bootstrap = await api.bootstrap();
      setActiveProfile(bootstrap.profile);
      setExercises(bootstrap.exercises);
      setSelectedDate(today);
      setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
      if (view === 'profile') await loadProfileSummary();
      showNotice(`Profil: ${bootstrap.profile.username}`);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'Nie udało się zmienić profilu', true);
    }
  }

  function selectDate(date: string) {
    setSelectedDate(date);
    const value = new Date(`${date}T12:00:00`);
    setMonth(new Date(value.getFullYear(), value.getMonth(), 1));
  }

  function changeMonth(offset: number) {
    const next = new Date(month.getFullYear(), month.getMonth() + offset, 1);
    setMonth(next);
    setSelectedDate(toIso(next));
  }

  if (!activeProfile || !workout) {
    return <div className="loading-screen">Ładowanie…</div>;
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">↗</span> Ruszaj się</div>
        <div className="profile-tools">
          <button className={`profile-switch${view === 'profile' ? ' active' : ''}`} type="button" onClick={() => setView((current) => current === 'profile' ? 'workout' : 'profile')}>{view === 'profile' ? 'Wróć do ćwiczeń' : 'Mój profil'}</button>
          <select className="user-select" value={activeProfile.id} aria-label="Wybierz profil" onChange={(event) => void changeProfile(Number(event.target.value))}>{profiles.map((profile) => <option value={profile.id} key={profile.id}>{profile.username}</option>)}</select>
        </div>
      </header>

      <section className="hero"><div><p className="eyebrow">Twój mały rytuał</p><h1>{view === 'profile' ? 'Twój profil.' : 'Małe kroki.\nRówne tempo.'}</h1></div><p className="hero-copy">{view === 'profile' ? 'Zobacz aktywność i dbaj o swoje dane.' : 'Zapisuj serie, odhaczaj aktywne dni i buduj regularność bez zbędnych komplikacji.'}</p></section>

      {view === 'profile' && profileSummary ? <ProfileView summary={profileSummary} onSaved={loadProfileSummary} onNotice={showNotice} /> : <WorkoutView date={selectedDate} month={month} calendarDays={calendarDays} exercises={exercises} workout={workout} onDateChange={selectDate} onMonthChange={changeMonth} onRefresh={refresh} onNotice={showNotice} />}
      {notice && <div className={`toast show${notice.error ? ' error' : ''}`}>{notice.message}</div>}
    </div>
  );
}
