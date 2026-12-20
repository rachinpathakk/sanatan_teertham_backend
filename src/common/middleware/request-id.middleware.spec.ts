import type { NextFunction, Request, Response } from 'express';

import { requestIdMiddleware, resolveRequestId } from './request-id.middleware';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('request id', () => {
  describe('resolveRequestId', () => {
    it('reuses a well-formed incoming id', () => {
      expect(resolveRequestId('gateway-abc-123')).toBe('gateway-abc-123');
    });

    it.each([
      ['missing', undefined],
      ['too short', 'abc'],
      ['unsafe characters', 'abc123\n{"level":"fatal"}'],
      ['too long', 'a'.repeat(200)],
    ])('generates a UUID when the incoming id is %s', (_case, incoming) => {
      expect(resolveRequestId(incoming)).toMatch(UUID);
    });

    it('takes the first value of a repeated header', () => {
      expect(resolveRequestId(['first-id-0001', 'second-id-0002'])).toBe(
        'first-id-0001',
      );
    });
  });

  describe('requestIdMiddleware', () => {
    it('sets req.id, normalises the request header and echoes it in the response', () => {
      const req = { headers: {} } as Request & { id?: string };
      const setHeader = jest.fn();
      const next: NextFunction = jest.fn();

      requestIdMiddleware(req, { setHeader } as unknown as Response, next);

      expect(req.id).toMatch(UUID);
      expect(req.headers['x-request-id']).toBe(req.id);
      expect(setHeader).toHaveBeenCalledWith('x-request-id', req.id);
      expect(next).toHaveBeenCalledTimes(1);
    });
  });
});
