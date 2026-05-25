import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import type { Logger } from 'pino';
import { DomainError } from '../domain/errors';
import type { NotificationPreferencesService } from '../domain/notificationPreferencesService';
import type { EvaluationRequest, UpdatePreferencesCommand } from '../domain/types';
import { parseEvaluationBody, parseUpdatePreferencesBody } from './validation';

const maxBodyBytes = 1_000_000;

export function createHttpServer(service: NotificationPreferencesService, logger: Logger) {
  return createServer(async (request, response) => {
    try {
      await routeRequest(service, request, response);
    } catch (error) {
      writeError(response, logger, error);
    }
  });
}

async function routeRequest(
  service: NotificationPreferencesService,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const userPreferencesMatch = url.pathname.match(/^\/users\/([^/]+)\/preferences$/);

  if (request.method === 'GET' && url.pathname === '/health') {
    writeJson(response, 200, { status: 'ok' });
    return;
  }

  if (request.method === 'GET' && userPreferencesMatch) {
    const userId = decodeURIComponent(userPreferencesMatch[1]);
    writeJson(response, 200, await service.getPreferences(userId));
    return;
  }

  if (request.method === 'POST' && userPreferencesMatch) {
    const userId = decodeURIComponent(userPreferencesMatch[1]);
    const body = await readJsonBody(request);
    const command: UpdatePreferencesCommand = parseUpdatePreferencesBody(body);
    writeJson(response, 200, await service.updatePreferences(userId, command));
    return;
  }

  if (request.method === 'POST' && url.pathname === '/evaluate') {
    const body = await readJsonBody(request);
    const evaluationRequest: EvaluationRequest = parseEvaluationBody(body);
    writeJson(response, 200, await service.evaluate(evaluationRequest));
    return;
  }

  writeJson(response, 404, { error: 'not_found', message: 'route not found' });
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;

    if (size > maxBodyBytes) {
      throw new DomainError('payload_too_large', 'request body is too large', 413);
    }

    chunks.push(buffer);
  }

  const rawBody = Buffer.concat(chunks).toString('utf8');
  if (!rawBody) {
    return {};
  }

  try {
    return JSON.parse(rawBody);
  } catch {
    throw new DomainError('invalid_json', 'request body must be valid JSON');
  }
}

function writeError(response: ServerResponse, logger: Logger, error: unknown): void {
  if (error instanceof DomainError) {
    writeJson(response, error.statusCode, {
      error: error.code,
      message: error.message
    });
    return;
  }

  logger.error({ err: error }, 'unhandled request error');
  writeJson(response, 500, {
    error: 'internal_error',
    message: 'internal server error'
  });
}

function writeJson(response: ServerResponse, statusCode: number, payload: unknown): void {
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8'
  });
  response.end(JSON.stringify(payload));
}
