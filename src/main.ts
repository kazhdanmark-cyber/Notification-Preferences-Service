import 'dotenv/config';
import { createHttpServer } from './api/httpServer';
import { NotificationPreferencesService } from './domain/notificationPreferencesService';
import { createLogger } from './logger';
import { createPostgresPool } from './infrastructure/postgres/postgresPool';
import { PostgresPreferencesRepository } from './infrastructure/postgres/postgresPreferencesRepository';

const logger = createLogger();
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL is required');
}

const port = Number(process.env.PORT ?? 3000);
const pool = createPostgresPool(databaseUrl);
const repository = new PostgresPreferencesRepository(pool);
const service = new NotificationPreferencesService(repository, logger);
const server = createHttpServer(service, logger);

server.listen(port, () => {
  logger.info({ event: 'server.started', port }, `notification preferences service listening on ${port}`);
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ event: 'server.shutdown', signal }, 'shutting down notification preferences service');
  server.close();
  await pool.end();
}

process.once('SIGINT', () => {
  void shutdown('SIGINT');
});

process.once('SIGTERM', () => {
  void shutdown('SIGTERM');
});
