import type { UserAccount } from '@ado-metrics/shared';
import { KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useAccounts, useDeleteAccount } from '../../api/admin';
import { isApiError } from '../../api/client';
import { SectionToolbar } from '../../app/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Modal } from '../../components/ui/Modal';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { Table, Td, Th, Tr } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import { useMe } from '../../lib/auth';
import { formatRelative } from '../../lib/format';
import { useNow } from '../../lib/hooks';
import { UserDialog, type UserDialogMode } from './UserDialog';

/** Who can log in with a username and password. */
export function UsersTab() {
  const accounts = useAccounts();
  const remove = useDeleteAccount();
  const toast = useToast();
  const { user: me } = useMe();
  const [dialog, setDialog] = useState<UserDialogMode | null>(null);
  const [removing, setRemoving] = useState<UserAccount | null>(null);
  const now = useNow();

  return (
    <div>
      <SectionToolbar
        title="Users"
        right={
          <Button
            variant="primary"
            icon={<Plus aria-hidden className="size-4" />}
            onClick={() => setDialog({ kind: 'create' })}
          >
            Add user
          </Button>
        }
      />
      {accounts.isError ? (
        <ErrorState error={accounts.error} onRetry={() => void accounts.refetch()} />
      ) : accounts.isPending ? (
        <SkeletonRows rows={4} label="Loading users…" />
      ) : accounts.data.length === 0 ? (
        <EmptyState title="No users yet" description="Add the people who should log in." />
      ) : (
        <Table caption="Users">
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Username</Th>
              <Th>Role</Th>
              <Th>Last log in</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {accounts.data.map((a) => (
              <Tr key={a.id}>
                <Td>
                  <span className="block font-medium">{a.displayName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {a.jobTitle ?? a.email ?? ''}
                  </span>
                </Td>
                <Td className="font-mono text-sm">{a.username}</Td>
                <Td>
                  <span className="flex flex-wrap gap-1.5">
                    {a.role === 'Admin' ? <Badge tone="teal">Admin</Badge> : <Badge>Member</Badge>}
                    {a.locked ? <Badge tone="danger">Locked</Badge> : null}
                    {a.mustChangePassword ? (
                      <Badge
                        tone="amber"
                        title="Logs in with the password you gave, then picks their own"
                      >
                        Temporary password
                      </Badge>
                    ) : null}
                  </span>
                </Td>
                <Td className="text-sm whitespace-nowrap text-muted-foreground">
                  {a.lastLoginAt ? formatRelative(a.lastLoginAt, now) : 'Never'}
                </Td>
                <Td className="text-right whitespace-nowrap">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDialog({ kind: 'edit', account: a })}
                    icon={<Pencil aria-hidden className="size-4" />}
                  >
                    Edit<span className="sr-only"> {a.displayName}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDialog({ kind: 'reset', account: a })}
                    icon={<KeyRound aria-hidden className="size-4" />}
                  >
                    Reset password<span className="sr-only"> for {a.displayName}</span>
                  </Button>
                  {a.id !== me.id ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setRemoving(a)}
                      icon={<Trash2 aria-hidden className="size-4" />}
                    >
                      <span className="sr-only">Remove {a.displayName}</span>
                    </Button>
                  ) : null}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      <UserDialog mode={dialog} onClose={() => setDialog(null)} />
      <Modal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        size="sm"
        title={`Remove ${removing?.displayName ?? ''}?`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() =>
                removing &&
                remove.mutate(removing.id, {
                  onSuccess: () => {
                    toast.success(`${removing.displayName} removed`);
                    setRemoving(null);
                  },
                  onError: (err) =>
                    toast.error(
                      'Couldn’t remove the user',
                      isApiError(err) ? (err.detail ?? err.title) : undefined,
                    ),
                })
              }
            >
              Remove
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          They’re signed out at once and can’t log in again. Their work in Azure DevOps stays.
        </p>
      </Modal>
    </div>
  );
}
