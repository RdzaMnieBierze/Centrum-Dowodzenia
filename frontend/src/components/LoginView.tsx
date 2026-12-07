import { useState } from 'react';

type Props = {
  onGoogleSignIn: () => Promise<unknown>;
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

export function LoginView({ onGoogleSignIn }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  async function signInGoogle() {
    setError(null);
    setIsSubmitting(true);
    try {
      await onGoogleSignIn();
    } catch (submitError) {
      setError(authErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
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
        <div className="login-form">
          {error && <p className="login-error" role="alert">{error}</p>}
          <button className="login-google" type="button" onClick={() => void signInGoogle()} disabled={isSubmitting}>
            {isSubmitting ? 'Łączenie z Google…' : 'Kontynuuj z Google'}
          </button>
        </div>
        <p className="login-note">Dostęp jest przyznawany administracyjnie. Logowanie odbywa się wyłącznie przez Google.</p>
      </section>
    </main>
  );
}
