import { loadConfig } from '../src/config/config';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../src/auth/passwords';

describe('password hashing', () => {
  it('verifies the right password and rejects others', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(hash).toMatch(/^scrypt\$65536\$8\$1\$/);
    expect(hash).not.toContain('correct horse');
    await expect(verifyPassword('correct horse battery', hash)).resolves.toBe(true);
    await expect(verifyPassword('correct horse batterY', hash)).resolves.toBe(false);
    await expect(verifyPassword('', hash)).resolves.toBe(false);
  });

  it('salts every hash', async () => {
    const [a, b] = await Promise.all([
      hashPassword('same-password'),
      hashPassword('same-password'),
    ]);
    expect(a).not.toBe(b);
  });

  it('never accepts anything against the dummy or a malformed hash', async () => {
    await expect(verifyPassword('anything', DUMMY_HASH)).resolves.toBe(false);
    await expect(verifyPassword('anything', 'plain-text')).resolves.toBe(false);
  });
});

describe('password sign-in config', () => {
  const base = {
    PUBLIC_BASE_URL: 'https://core.example.com',
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://u:p@db.example:5432/db?sslmode=verify-full',
    SESSION_SECRET: 'x'.repeat(64),
    ADO_ORG_URL: 'https://dev.azure.com/org',
    ADO_PAT: 'pat',
    HOST: '0.0.0.0',
  };

  it('is the default and needs no Microsoft settings', () => {
    const config = loadConfig(base);
    expect(config.AUTH_MODE).toBe('password');
  });

  it('wants a long first-admin password', () => {
    expect(() => loadConfig({ ...base, INITIAL_ADMIN_PASSWORD: 'short' })).toThrow(
      /INITIAL_ADMIN_PASSWORD/,
    );
    expect(() =>
      loadConfig({ ...base, INITIAL_ADMIN_PASSWORD: 'a-long-enough-one' }),
    ).not.toThrow();
  });
});
