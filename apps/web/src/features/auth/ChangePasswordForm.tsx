import { useState, type FormEvent } from 'react';
import { useChangePassword } from '../../api/auth';
import { isApiError } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, TextInput } from '../../components/ui/Field';

const MIN = 10;

/** Current password, then the new one twice. Used at first sign-in and from the account menu. */
export function ChangePasswordForm({
  onDone,
  submitLabel = 'Save new password',
}: {
  onDone: () => void;
  submitLabel?: string;
}) {
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (next.length < MIN) return setError(`Use at least ${MIN} characters.`);
    if (next !== again) return setError('The two new passwords don’t match.');
    if (next === current) return setError('Pick a password different from the current one.');
    setError(null);
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: onDone,
        onError: (err) =>
          setError(
            isApiError(err) && err.status === 400
              ? (err.detail ?? err.title)
              : 'Couldn’t save the password. Try again.',
          ),
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <FieldWrapper id="pw-current" label="Current password" required>
        <TextInput
          id="pw-current"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          required
        />
      </FieldWrapper>
      <FieldWrapper
        id="pw-new"
        label="New password"
        hint={next.length >= MIN ? 'Long enough' : `${MIN - next.length} more characters`}
        required
      >
        <TextInput
          id="pw-new"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
        />
      </FieldWrapper>
      <FieldWrapper id="pw-again" label="New password again" required>
        <TextInput
          id="pw-again"
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          required
        />
      </FieldWrapper>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" disabled={change.isPending}>
        {change.isPending ? 'Saving…' : submitLabel}
      </Button>
    </form>
  );
}
