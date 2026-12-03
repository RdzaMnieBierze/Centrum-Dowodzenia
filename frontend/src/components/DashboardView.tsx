import type { Profile } from '../types';

type Props = {
  activeProfile: Profile;
  onOpenWorkout: () => void;
  onOpenNotes: () => void;
};

type AppCard = {
  name: string;
  developerName: string;
  description: string;
  icon: string;
  status: string;
  enabled: boolean;
};

const apps: AppCard[] = [
  { name: 'Rusz się', developerName: 'workouts', description: 'Treningi, serie, kalendarz i progres.', icon: '↗', status: 'Otwórz aplikację', enabled: true },
  { name: 'Karteczki', developerName: 'notes', description: 'Tablice i kolorowe notatki dla Was.', icon: '▤', status: 'Otwórz aplikację', enabled: true },
  { name: 'Spiżarnia', developerName: 'pantry', description: 'Zakupy i aktualny stan produktów w domu.', icon: '⌂', status: 'Wkrótce', enabled: false },
  { name: 'Rachunki i wydatki', developerName: 'finances', description: 'Rachunki, subskrypcje i codzienne wydatki.', icon: '₿', status: 'Wkrótce', enabled: false },
  { name: 'Kitku', developerName: 'cat_things', description: 'Wizyty u weterynarza i opieka nad kotem.', icon: '♡', status: 'Wkrótce', enabled: false },
];

function CardContent({ app }: { app: AppCard }) {
  return (
    <>
      <div className="app-card-top">
        <span className="app-card-icon" aria-hidden="true">{app.icon}</span>
        <span className={`app-card-status${app.enabled ? ' ready' : ''}`}>{app.status}</span>
      </div>
      <div className="app-card-copy">
        <p className="app-card-dev">{app.developerName}</p>
        <h2>{app.name}</h2>
        <p>{app.description}</p>
      </div>
      <span className="app-card-arrow" aria-hidden="true">{app.enabled ? '→' : '· · ·'}</span>
    </>
  );
}

export function DashboardView({ activeProfile, onOpenWorkout, onOpenNotes }: Props) {
  return (
    <main className="dashboard">
      <section className="dashboard-heading">
        <div><p className="eyebrow">Centrum pod ręką</p><h2>Wybierz podaplikację.</h2></div>
        <p className="dashboard-profile">Aktywny profil: <strong>{activeProfile.username}</strong></p>
      </section>
      <div className="app-grid">
        {apps.map((app) => app.enabled ? (
          <button className="app-card active" type="button" key={app.name} onClick={app.developerName === 'notes' ? onOpenNotes : onOpenWorkout}>
            <CardContent app={app} />
          </button>
        ) : (
          <article className="app-card disabled" key={app.name}><CardContent app={app} /></article>
        ))}
      </div>
    </main>
  );
}
