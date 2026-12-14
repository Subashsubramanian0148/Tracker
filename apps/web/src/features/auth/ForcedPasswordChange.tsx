import { useLogout } from '../../api/auth';
import { CoreWordmark } from '../../components/ui/icons';
import { useMe } from '../../lib/auth';
import { ChangePasswordForm } from './ChangePasswordForm';

/** First sign-in (or after an Admin reset): pick your own password before anything else. */
export function ForcedPasswordChange() {
  const { user } = useMe();
  const logout = useLogout();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface p-6">
      <div className="w-full max-w-sm">
        <span className="flex flex-col items-center gap-1.5">
          <CoreWordmark className="text-[28px]" />
          <span className="text-xs font-medium text-ink-soft">by DesignFlow</span>
        </span>
        <h1 className="mt-8 text-center text-2xl font-semibold tracking-tight text-ink">
          Set your own password
        </h1>
        <p className="mt-2 mb-8 text-center text-sm text-ink-soft">
          Hi {user.displayName}. Replace the password you were given with one only you know.
        </p>
        <ChangePasswordForm onDone={() => undefined} submitLabel="Save and continue" />
        <button
          type="button"
          onClick={() => logout.mutate()}
          className="mt-4 w-full text-center text-sm text-ink-soft hover:underline"
        >
          Sign out
        </button>
      </div>
    </main>
  );
}
