import type {
  AuthModeResponse,
  ChangePasswordBody,
  LogoutResponse,
  MeResponse,
} from '@ado-metrics/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiUrl, navigation, safeReturnTo, setCsrfToken } from './client';
import { qk } from './queryKeys';

export function useMeQuery() {
  return useQuery({
    queryKey: qk.me,
    queryFn: async ({ signal }) => {
      const me = await api.get<MeResponse>('/auth/me', undefined, signal);
      setCsrfToken(me.csrfToken);
      return me;
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/**
 * Where to go after sign-out: the IdP end-session URL (https only) or a same-origin
 * relative path. Anything else (javascript:, http:, protocol-relative) falls back to '/'.
 */
export function safeLogoutTarget(logoutUrl: string | null | undefined): string {
  if (!logoutUrl) return '/';
  if (logoutUrl.startsWith('/')) return safeReturnTo(logoutUrl);
  try {
    const u = new URL(logoutUrl);
    return u.protocol === 'https:' ? u.toString() : '/';
  } catch {
    return '/';
  }
}

export function useLogout() {
  return useMutation({
    mutationFn: () => api.post<LogoutResponse | undefined>('/auth/logout'),
    onSuccess: (res) => {
      setCsrfToken(null);
      // Full navigation drops all cached data (single sign-out via Entra when configured).
      navigation.assign(res?.logoutUrl ? safeLogoutTarget(res.logoutUrl) : '/signin?signedOut');
    },
    onError: () => {
      setCsrfToken(null);
      navigation.assign('/signin?signedOut');
    },
  });
}

/** Public: which sign-in form to show. Plain fetch, so a signed-out visitor isn't redirected. */
export function useAuthMode() {
  return useQuery({
    queryKey: qk.authMode,
    queryFn: async ({ signal }) => {
      const res = await fetch(apiUrl('/auth/mode'), { signal, credentials: 'include' });
      if (!res.ok) throw new Error('Could not reach the server');
      return ((await res.json()) as AuthModeResponse).authMode;
    },
    staleTime: Infinity,
    retry: 1,
  });
}

/**
 * Username + password sign-in. Plain fetch (not `api`): there is no session or CSRF token yet,
 * and a wrong password must show a message instead of bouncing to the sign-in page.
 */
export async function passwordLogin(username: string, password: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(apiUrl('/auth/password-login'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ username, password }),
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  if (res.ok) return;
  if (res.status === 429) {
    const body = (await res.json().catch(() => null)) as { detail?: string } | null;
    throw new Error(body?.detail ?? 'Too many tries. Wait a few minutes and try again.');
  }
  if (res.status === 401 || res.status === 400)
    throw new Error('That username or password is not right.');
  throw new Error('Something went wrong. Try again.');
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangePasswordBody) => api.post<{ ok: true }>('/auth/password', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.me }),
  });
}
