import {
  ArgumentsHost,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

function mockHost() {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ method: 'GET', originalUrl: '/api/v1/things' }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();

  it('formats HTTP exceptions', () => {
    const { host, status, json } = mockHost();
    filter.catch(new NotFoundException('Task not found'), host);
    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: {
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Task not found',
        },
        path: '/api/v1/things',
      }),
    );
  });

  it('lists validation problems as details', () => {
    const { host, json } = mockHost();
    filter.catch(new BadRequestException(['title must be a string']), host);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          statusCode: 400,
          message: 'Validation failed',
          details: ['title must be a string'],
        }),
      }),
    );
  });

  it('hides internal error details from the client', () => {
    const { host, status, json } = mockHost();
    vi.spyOn(filter['logger'], 'error').mockImplementation(() => undefined);
    filter.catch(new Error('password=secret leaked'), host);
    expect(status).toHaveBeenCalledWith(500);
    const body = json.mock.calls[0][0];
    expect(JSON.stringify(body)).not.toContain('secret');
    expect(body.error.code).toBe('INTERNAL_SERVER_ERROR');
  });
});
