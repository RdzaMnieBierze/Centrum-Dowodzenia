import { FormEvent, useState } from 'react';
import { PasswordInput } from './PasswordInput';

type Props = {
  onClose: () => void;
  onSubmit: (currentPassword: string, newPassword: string) => Promise<void>;
};

export function PasswordDialog({ onClose, onSubmit }: Props) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (newPassword.length < 10) {
      setError('Nowe hasło musi mieć co najmniej 10 znaków.');
      return;
    }
    if (newPassword !== confirmation) {
      setError('Powtórzone hasła nie są identyczne.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit(currentPassword, newPassword);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Nie udało się zmienić hasła');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="password-dialog" role="dialog" aria-modal="true" aria-labelledby="password-dialog-title">
        <div className="password-dialog-heading"><div><p className="eyebrow">Bezpieczeństwo</p><h2 id="password-dialog-title">Zmień hasło</h2></div><button className="dialog-close" type="button" onClick={onClose} aria-label="Zamknij">×</button></div>
        <p className="password-dialog-copy">Po zmianie wszystkie pozostałe sesje tego konta zostaną wylogowane.</p>
        <form className="password-form" onSubmit={(event) => void submit(event)}>
          <label><span>Obecne hasło</span><PasswordInput value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" required /></label>
          <label><span>Nowe hasło</span><PasswordInput value={newPassword} onChange={setNewPassword} autoComplete="new-password" minLength={10} required /></label>
          <label><span>Powtórz nowe hasło</span><PasswordInput value={confirmation} onChange={setConfirmation} autoComplete="new-password" minLength={10} required /></label>
          {error && <p className="login-error" role="alert">{error}</p>}
          <div className="password-dialog-actions"><button className="dialog-secondary" type="button" onClick={onClose}>Anuluj</button><button className="login-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Zapisywanie…' : 'Zapisz nowe hasło'}</button></div>
        </form>
      </section>
    </div>
  );
}
