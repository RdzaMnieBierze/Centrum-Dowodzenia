import { useCallback, useEffect, useState } from 'react';
import { api, setAccessToken } from './api';
import { CustomizableDashboardView } from './components/CustomizableDashboardView';
import { LoginView } from './components/LoginView';
import { NotesView } from './components/NotesView';
import { PasswordDialog } from './components/PasswordDialog';
import { ProfileView } from './components/ProfileView';
import { WorkoutView } from './components/WorkoutView';
import {
  changeFirebasePassword,
  firebaseAuth,
  firebaseEnabled,
  signInWithFirebase,
  signInWithGoogle,
  signOutFromFirebase,
  subscribeToProfileSync,
  watchIdToken,
} from './firebase';
import type { AuthSession, CalendarDay, DashboardPreferences, Exercise, Profile, ProfileSummary, WorkoutDay } from './types';
import { toIso } from './utils';

type View = 'dashboard' | 'workout' | 'notes' | 'profile';

export default function App() {
  const today = toIso(new Date());
  const [view, setView] = useState<View>('dashboard');
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [profileReturnView, setProfileReturnView] = useState<Exclude<View, 'profile'>>('dashboard');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeProfile, setActiveProfile] = useState<Profile | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [selectedDate, setSelectedDate] = useState(today);
  const [month, setMonth] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [calendarDays, setCalendarDays] = useState<CalendarDay[]>([]);
  const [workout, setWorkout] = useState<WorkoutDay | null>(null);
  const [profileSummary, setProfileSummary] = useState<ProfileSummary | null>(null);
  const [dashboardPreferences, setDashboardPreferences] = useState<DashboardPreferences | null>(null);
  const [realtimeVersion, setRealtimeVersion] = useState(0);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);

  const showNotice = useCallback((message: string, error = false) => {
    setNotice({ message, error });
    window.setTimeout(() => setNotice(null), 2800);
  }, []);

  const loadCalendar = useCallback(async (cursor: Date) => {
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
    await Promise.all([loadWorkout(selectedDate), loadCalendar(month)]);
  }, [activeProfile, loadCalendar, loadWorkout, month, selectedDate]);

  useEffect(() => {
    if (!firebaseEnabled) {
      void api.authSession()
        .then(setAuthSession)
        .catch((error) => showNotice(error instanceof Error ? error.message : 'Nie udało się sprawdzić sesji', true));
      return undefined;
    }

    return watchIdToken((user) => {
      void (async () => {
        try {
          setAccessToken(user ? await user.getIdToken() : null);
          setAuthSession(await api.authSession());
        } catch (error) {
          setAccessToken(null);
          await api.logout().catch(() => undefined);
          await signOutFromFirebase();
          setAuthSession({ auth_enabled: true, authenticated: false, auth_mode: 'firebase' });
          showNotice(error instanceof Error ? error.message : 'Nie udało się sprawdzić sesji Firebase', true);
        }
      })();
    });
  }, [showNotice]);

  useEffect(() => {
    if (!firebaseEnabled || !activeProfile) return undefined;
    return subscribeToProfileSync(activeProfile.id, () => setRealtimeVersion((version) => version + 1));
  }, [activeProfile]);

  useEffect(() => {
    if (!authSession || (authSession.auth_enabled && !authSession.authenticated)) return;
    void (async () => {
      try {
        const [profileList, bootstrap, dashboard] = await Promise.all([api.profiles(), api.bootstrap(), api.dashboardPreferences()]);
        setProfiles(profileList);
        setActiveProfile(bootstrap.profile);
        setExercises(bootstrap.exercises);
        setDashboardPreferences(dashboard);
        setWorkout(await api.workout(selectedDate));
        await loadCalendar(month);
      } catch (error) {
        showNotice(error instanceof Error ? error.message : 'Nie udało się uruchomić aplikacji', true);
      }
    })();
  }, [authSession, loadCalendar, showNotice]);

  useEffect(() => {
    if (!activeProfile) return;
    void loadCalendar(month).catch((error) => showNotice(error.message, true));
  }, [activeProfile, loadCalendar, month, showNotice]);

  useEffect(() => {
    if (!activeProfile) return;
    void loadWorkout(selectedDate).catch((error) => showNotice(error.message, true));
  }, [activeProfile, loadWorkout, selectedDate, showNotice]);

  useEffect(() => {
    if (view !== 'profile') return;
    void loadProfileSummary().catch((error) => showNotice(error.message, true));
  }, [loadProfileSummary, showNotice, view, activeProfile]);

  useEffect(() => {
    if (!firebaseEnabled || !activeProfile || realtimeVersion === 0) return;
    void Promise.all([
      loadWorkout(selectedDate),
      loadCalendar(month),
      api.dashboardPreferences().then(setDashboardPreferences),
      view === 'profile' ? loadProfileSummary() : Promise.resolve(),
    ]).catch((error) => showNotice(error instanceof Error ? error.message : 'Nie udało się odświeżyć danych', true));
  }, [activeProfile, loadCalendar, loadProfileSummary, loadWorkout, month, realtimeVersion, selectedDate, showNotice, view]);

  async function login(username: string, password: string) {
    if (firebaseEnabled) {
      await signInWithFirebase(username, password);
      return;
    }
    setAuthSession(await api.login(username, password));
  }

  async function logout() {
    try {
      if (firebaseEnabled) {
        setAccessToken(null);
        await api.logout();
        await signOutFromFirebase();
      } else {
        await api.logout();
      }
      setAuthSession({ auth_enabled: true, authenticated: false, auth_mode: firebaseEnabled ? 'firebase' : 'session' });
      setActiveProfile(null);
      setProfiles([]);
      setExercises([]);
      setWorkout(null);
      setProfileSummary(null);
      setDashboardPreferences(null);
      setView('dashboard');
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'Nie udało się wylogować', true);
    }
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    if (firebaseEnabled) {
      await changeFirebasePassword(currentPassword, newPassword);
      setAccessToken(firebaseAuth ? await firebaseAuth.currentUser?.getIdToken(true) ?? null : null);
      setAuthSession(await api.authSession());
    } else {
      setAuthSession(await api.changePassword(currentPassword, newPassword));
    }
    setPasswordDialogOpen(false);
    showNotice('Hasło zostało zmienione');
  }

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

  function openProfile(returnView: Exclude<View, 'profile'>) {
    setProfileReturnView(returnView);
    setView('profile');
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

  async function saveDashboardOrder(order: string[]) {
    const previous = dashboardPreferences;
    if (previous) {
      setDashboardPreferences({
        ...previous,
        order,
        apps: order.map((appId) => previous.apps.find((app) => app.id === appId)!),
      });
    }
    try {
      setDashboardPreferences(await api.saveDashboardOrder(order));
      showNotice('Kolejność aplikacji zapisana');
    } catch (error) {
      if (previous) setDashboardPreferences(previous);
      showNotice(error instanceof Error ? error.message : 'Nie udało się zapisać kolejności aplikacji', true);
    }
  }

  if (authSession?.auth_enabled && !authSession.authenticated) {
    return <LoginView onSubmit={login} onGoogleSignIn={firebaseEnabled ? signInWithGoogle : undefined} firebaseMode={firebaseEnabled} />;
  }

  if (!authSession || !activeProfile) {
    return <div className="loading-screen">Ładowanie…</div>;
  }

  return (
    <div className="shell">
      <header className="topbar">
        <button className="brand brand-button" type="button" onClick={() => setView('dashboard')} aria-label="Wróć do Centrum Dowodzenia">
          <span className="brand-mark">✦</span>
          <span className="brand-copy"><strong>Centrum Dowodzenia</strong><small>Twoje domowe podaplikacje</small></span>
        </button>
        <div className="profile-tools">
          {!authSession.auth_enabled && <select className="user-select" value={activeProfile.id} aria-label="Wybierz profil" onChange={(event) => void changeProfile(Number(event.target.value))}>{profiles.map((profile) => <option value={profile.id} key={profile.id}>{profile.username}</option>)}</select>}
          <div className="profile-nav">
            {view === 'dashboard' && <button className="profile-switch active" type="button" onClick={() => openProfile('dashboard')}>Mój profil</button>}
            {view === 'workout' && <button className="profile-switch" type="button" onClick={() => openProfile('workout')}>Mój profil</button>}
            {view === 'notes' && <button className="profile-switch" type="button" onClick={() => openProfile('notes')}>Mój profil</button>}
            {view === 'profile' && profileReturnView !== 'dashboard' && <button className="profile-switch" type="button" onClick={() => setView(profileReturnView)}>{profileReturnView === 'notes' ? 'Karteczki' : 'Rusz się'}</button>}
            {view !== 'dashboard' && <button className="profile-switch center-link" type="button" onClick={() => setView('dashboard')}>Centrum</button>}
          </div>
        </div>
      </header>

      <section className="hero"><div><p className="eyebrow">{view === 'dashboard' ? 'Twoje centrum' : view === 'profile' ? 'Mój profil' : 'Podaplikacja'}</p><h1>{view === 'dashboard' ? 'Wszystko pod ręką.' : view === 'profile' ? 'Twój profil.' : view === 'notes' ? 'Myśli na widoku.' : <>Małe kroki.<br />Równe tempo.</>}</h1></div><p className="hero-copy">{view === 'dashboard' ? 'Jedno miejsce na treningi, notatki, zakupy i codzienne sprawy.' : view === 'profile' ? 'Zobacz aktywność i dbaj o swoje dane.' : view === 'notes' ? 'Porządkuj codzienne sprawy na kolorowych tablicach.' : 'Zapisuj serie, odhaczaj aktywne dni i buduj regularność bez zbędnych komplikacji.'}</p></section>

      {view === 'dashboard' && (dashboardPreferences ? <CustomizableDashboardView apps={dashboardPreferences.apps} onOrderChange={(order) => void saveDashboardOrder(order)} onOpenWorkout={() => setView('workout')} onOpenNotes={() => setView('notes')} /> : <div className="loading-screen section-loading">Ładowanie Centrum Dowodzenia…</div>)}
      {view === 'profile' && (profileSummary ? <ProfileView summary={profileSummary} authEnabled={authSession.auth_enabled} onSaved={loadProfileSummary} onNotice={showNotice} onOpenPasswordDialog={() => setPasswordDialogOpen(true)} onLogout={() => void logout()} /> : <div className="loading-screen section-loading">Ładowanie profilu…</div>)}
      {view === 'workout' && (workout ? <WorkoutView date={selectedDate} month={month} calendarDays={calendarDays} exercises={exercises} workout={workout} onDateChange={selectDate} onMonthChange={changeMonth} onRefresh={refresh} onExerciseCreated={(exercise) => setExercises((current) => [...current, exercise])} onNotice={showNotice} /> : <div className="loading-screen section-loading">Ładowanie treningu…</div>)}
      {view === 'notes' && <NotesView profileId={activeProfile.id} profileUsername={activeProfile.username} onNotice={showNotice} refreshToken={realtimeVersion} />}
      {notice && <div className={`toast show${notice.error ? ' error' : ''}`}>{notice.message}</div>}
      {passwordDialogOpen && <PasswordDialog onClose={() => setPasswordDialogOpen(false)} onSubmit={changePassword} />}
    </div>
  );
}
