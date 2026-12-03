import { FormEvent, useState } from 'react';
import { PasswordInput } from './PasswordInput';

type Props = {
  onSubmit: (username: string, password: string) => Promise<void>;
};

export function LoginView({ onSubmit }: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit(username.trim(), password);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Nie udało się zalogować');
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
        <form className="login-form" onSubmit={(event) => void submit(event)}>
          <label>
            <span>Nazwa konta</span>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoFocus
              required
              placeholder="np. antek"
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
        </form>
        <p className="login-note">Konta są tworzone administracyjnie. Nie ma publicznej rejestracji ani resetu przez e-mail.</p>
      </section>
    </main>
  );
}
