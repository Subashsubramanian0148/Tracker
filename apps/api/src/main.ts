import { Logger } from 'nestjs-pino';
import { createApp } from './app.factory';
import { APP_CONFIG, type AppConfig } from './config/config';

async function bootstrap() {
  const app = await createApp();
  const config = app.get<AppConfig>(APP_CONFIG);
  app.enableShutdownHooks();

  await app.listen(config.PORT, config.HOST);
  app
    .get(Logger)
    .log(
      `API listening on ${config.HOST}:${config.PORT} (${config.NODE_ENV}, auth=${config.AUTH_MODE})`,
    );
}

bootstrap().catch((err: unknown) => {
  // Logger may not exist yet; write a single structured line and exit non-zero.
  process.stderr.write(
    `${JSON.stringify({ level: 'fatal', msg: err instanceof Error ? err.message : String(err) })}\n`,
  );
  process.exit(1);
});
