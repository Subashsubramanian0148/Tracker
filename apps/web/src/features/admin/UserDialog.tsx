import type { AccountRole, UserAccount } from '@ado-metrics/shared';
import { Copy, RefreshCw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSaveAccount } from '../../api/admin';
import { isApiError } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, TextInput } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { useToast } from '../../components/ui/Toast';

export type UserDialogMode =
  | { kind: 'create' }
  | { kind: 'edit'; account: UserAccount }
  | { kind: 'reset'; account: UserAccount };

/** 14 characters without look-alikes (0/O, 1/l/I), easy to read out or type. */
function generatePassword(): string {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function UserDialog({
  mode: requested,
  onClose,
}: {
  mode: UserDialogMode | null;
  onClose: () => void;
}) {
  // Keep showing the last dialog while it animates closed, instead of an empty one.
  const [last, setLast] = useState(requested);
  if (requested && requested !== last) setLast(requested);
  const mode = requested ?? last;
  const title =
    mode?.kind === 'create'
      ? 'Add user'
      : mode?.kind === 'reset'
        ? `Reset password for ${mode.account.displayName}`
        : `Edit ${mode?.account.displayName ?? ''}`;
  const description =
    mode?.kind === 'edit'
      ? 'Changing the role signs them out, so it takes effect at their next log in.'
      : 'Share the password with them privately. They pick their own at first log in.';
  return (
    <Modal open={requested !== null} onClose={onClose} title={title} description={description}>
      {mode ? (
        <UserForm
          key={mode.kind === 'create' ? 'new' : `${mode.kind}-${mode.account.id}`}
          mode={mode}
          onDone={onClose}
        />
      ) : null}
    </Modal>
  );
}

type Errors = Partial<Record<'username' | 'displayName' | 'email' | 'password' | 'form', string>>;

function UserForm({ mode, onDone }: { mode: UserDialogMode; onDone: () => void }) {
  const save = useSaveAccount();
  const toast = useToast();
  const account = mode.kind === 'create' ? null : mode.account;
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState(account?.displayName ?? '');
  const [email, setEmail] = useState(account?.email ?? '');
  const [jobTitle, setJobTitle] = useState(account?.jobTitle ?? '');
  const [role, setRole] = useState<AccountRole>(account?.role ?? 'Member');
  const [password, setPassword] = useState(() => (mode.kind === 'edit' ? '' : generatePassword()));
  const [errors, setErrors] = useState<Errors>({});

  const showDetails = mode.kind !== 'reset';
  const showPassword = mode.kind !== 'edit';

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const v: Errors = {};
    if (mode.kind === 'create' && !/^[a-z0-9._@-]{3,64}$/.test(username.trim().toLowerCase()))
      v.username = '3–64 letters, numbers or . _ @ -';
    if (showDetails && !displayName.trim()) v.displayName = 'Enter their name.';
    if (showDetails && email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      v.email = 'That doesn’t look like an email.';
    if (showPassword && password.length < 10) v.password = 'At least 10 characters.';
    setErrors(v);
    if (Object.keys(v).length) return;

    const details = {
      displayName: displayName.trim(),
      email: email.trim(),
      jobTitle: jobTitle.trim(),
      role,
    };
    const request =
      mode.kind === 'create'
        ? { body: { ...details, username: username.trim().toLowerCase(), password } }
        : mode.kind === 'reset'
          ? { id: mode.account.id, body: { password } }
          : { id: mode.account.id, body: details };
    save.mutate(request, {
      onSuccess: (saved) => {
        toast.success(
          mode.kind === 'create'
            ? `${saved.displayName} added`
            : mode.kind === 'reset'
              ? 'Password reset'
              : 'Saved',
          showPassword ? 'Share the password with them; it’s not shown again.' : undefined,
        );
        onDone();
      },
      onError: (err) => {
        const detail = isApiError(err) ? (err.detail ?? err.title) : 'Try again.';
        setErrors(isApiError(err) && err.status === 409 ? { username: detail } : { form: detail });
      },
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {mode.kind === 'create' ? (
        <FieldWrapper
          id="u-username"
          label="Username"
          error={errors.username}
          required
          hint="What they type to log in"
        >
          <TextInput
            id="u-username"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            invalid={!!errors.username}
            placeholder="e.g. subash or subash.s@cspl.com"
          />
        </FieldWrapper>
      ) : null}
      {showDetails ? (
        <>
          <FieldWrapper id="u-name" label="Name" error={errors.displayName} required>
            <TextInput
              id="u-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              invalid={!!errors.displayName}
            />
          </FieldWrapper>
          <FieldWrapper
            id="u-email"
            label="Work email"
            error={errors.email}
            hint="Matches their Azure DevOps work"
          >
            <TextInput
              id="u-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              invalid={!!errors.email}
            />
          </FieldWrapper>
          <FieldWrapper id="u-title" label="Job title">
            <TextInput
              id="u-title"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper
            id="u-role"
            label="Role"
            hint={role === 'Admin' ? 'Also manages users, sync and settings' : 'Sees every project'}
          >
            <SegmentedControl
              label="Role"
              value={role}
              onChange={setRole}
              options={[
                { value: 'Member', label: 'Member' },
                { value: 'Admin', label: 'Admin' },
              ]}
            />
          </FieldWrapper>
        </>
      ) : null}
      {showPassword ? (
        <FieldWrapper
          id="u-password"
          label={mode.kind === 'reset' ? 'New temporary password' : 'Temporary password'}
          error={errors.password}
          required
        >
          <span className="flex gap-2">
            <TextInput
              id="u-password"
              autoComplete="new-password"
              spellCheck={false}
              className="font-mono"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              invalid={!!errors.password}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setPassword(generatePassword())}
              icon={<RefreshCw aria-hidden className="size-4" />}
            >
              <span className="sr-only">Generate another</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                void navigator.clipboard
                  .writeText(password)
                  .then(() => toast.success('Password copied'))
              }
              icon={<Copy aria-hidden className="size-4" />}
            >
              <span className="sr-only">Copy password</span>
            </Button>
          </span>
        </FieldWrapper>
      ) : null}
      {errors.form ? (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending
            ? 'Saving…'
            : mode.kind === 'create'
              ? 'Add user'
              : mode.kind === 'reset'
                ? 'Reset password'
                : 'Save'}
        </Button>
      </div>
    </form>
  );
}
