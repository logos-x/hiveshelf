import { RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';

const SAFE_ID = /^[\w-]{8,128}$/;

export const requestIdMiddleware: RequestHandler = (req, res, next) => {
  const incoming = req.headers['x-request-id'];

  const id =
    typeof incoming === 'string' && SAFE_ID.test(incoming)
      ? incoming
      : randomUUID();

  req.id = id;
  res.setHeader('x-request-id', id);

  next();
};
