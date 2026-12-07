import { FormEvent, useState } from 'react';
import { PasswordInput } from './PasswordInput';

type Props = {
  onSubmit: (username: string, password: string) => Promise<void>;
  onGoogleSignIn?: () => Promise<unknown>;
  firebaseMode?: boolean;
};

function authErrorMessage(error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  const messages: Record<string, string> = {
    'auth/unauthorized-domain': 'Firebase nie zezwala na logowanie z tej domeny. W Authorized domains dodaj dokładnie: localhost.',
    'auth/popup-blocked': 'Przeglądarka zablokowała okno Google. Zezwól na popupy dla localhost i spróbuj ponownie.',
    'auth/popup-closed-by-user': 'Okno Google zostało zamknięte przed zakończeniem logowania.',
    'auth/account-exists-with-different-credential': 'To konto istnieje już z innym dostawcą logowania. Ręcznie utworzone konto e-mail/hasło trzeba usunąć albo połączyć z Google.',
    'auth/operation-not-allowed': 'Logowanie Google nie jest włączone w Firebase Authentication.',
    'auth/network-request-failed': 'Nie udało się połączyć z Firebase. Sprawdź połączenie internetowe.',
  };
  return messages[code] ?? (error instanceof Error ? `${error.message}${code ? ` (${code})` : ''}` : 'Nie udało się zalogować');
}

export function LoginView({ onSubmit, onGoogleSignIn, firebaseMode = false }: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit(username.trim(), password);
    } catch (submitError) {
      setError(authErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function signInGoogle() {
    if (!onGoogleSignIn) return;
    setError(null);
    setIsGoogleSubmitting(true);
    try {
      await onGoogleSignIn();
    } catch (submitError) {
      setError(authErrorMessage(submitError));
    } finally {
      setIsGoogleSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-orb login-orb-one" />
      <div className="login-orb login-orb-two" />
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-brand"><span className="login-brand-mark">✦</span><span>Centrum Dowodzenia</span></div>
        <div className="login-copy">
          <p className="eyebrow">Prywatna przestrzeń</p>
          <h1 id="login-title">Witaj z powrotem.</h1>
          <p>Zaloguj się, żeby wrócić do swoich treningów, notatek i codziennych spraw.</p>
        </div>
        <form className="login-form" onSubmit={(event) => void submit(event)}>
          <label>
            <span>{firebaseMode ? 'E-mail' : 'Nazwa konta'}</span>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoFocus
              required
              placeholder={firebaseMode ? 'np. antek@example.com' : 'np. antek'}
            />
          </label>
          <label>
            <span>Hasło</span>
            <PasswordInput
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              required
              placeholder="Wpisz swoje hasło"
            />
          </label>
          {error && <p className="login-error" role="alert">{error}</p>}
          <button className="login-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Logowanie…' : 'Zaloguj się'}
          </button>
          {firebaseMode && onGoogleSignIn && (
            <>
              <div className="login-divider"><span>albo</span></div>
              <button className="login-google" type="button" onClick={() => void signInGoogle()} disabled={isSubmitting || isGoogleSubmitting}>
                {isGoogleSubmitting ? 'Łączenie z Google…' : 'Kontynuuj z Google'}
              </button>
            </>
          )}
        </form>
        <p className="login-note">Konta są tworzone administracyjnie. Nie ma publicznej rejestracji.</p>
      </section>
    </main>
  );
}
