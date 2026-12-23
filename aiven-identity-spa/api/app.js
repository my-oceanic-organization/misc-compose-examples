import express from 'express';
import { fileURLToPath } from 'node:url';

import { requireAdmin, requireUser, sameOriginWrites } from './auth.js';

const dist = fileURLToPath(new URL('../dist', import.meta.url));

export function createApp(config) {
  const app = express();
  app.disable('x-powered-by');

  // In memory, to keep the example short. A real app would use a database.
  const notes = [];
  let nextId = 1;

  const api = express.Router();
  // Every route below this line has a verified req.user.
  api.use(requireUser(config), sameOriginWrites, express.json());
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  api.get('/me', (req, res) => res.json(req.user));

  api.get('/notes', (req, res) => res.json(notes));

  api.post('/notes', (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 500) return res.status(400).json({ error: 'A note needs 1-500 characters.' });
    // The author comes from the token, never from the request body.
    const note = { id: nextId++, text, author: req.user.email ?? req.user.id };
    notes.push(note);
    res.status(201).json(note);
  });

  api.delete('/notes/:id', requireAdmin, (req, res) => {
    const index = notes.findIndex((note) => note.id === Number(req.params.id));
    if (index === -1) return res.status(404).json({ error: 'No such note.' });
    notes.splice(index, 1);
    res.status(204).end();
  });

  api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use('/api', api);

  // The SPA itself holds no secrets, so these files are served without checking the token.
  app.use('/assets', express.static(`${dist}/assets`, { immutable: true, maxAge: '1y' }));
  app.use('/assets', (req, res) => res.status(404).end());
  app.get('/{*path}', (req, res) => {
    // Never cached, so that a reload always reaches the proxy, which can then start a new login.
    res.set('Cache-Control', 'no-store');
    res.sendFile('index.html', { root: dist, cacheControl: false });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status ?? 500;
    if (status >= 500) console.error(error);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong.' : error.message });
  });

  return app;
}
