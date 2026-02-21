import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readData, updateData, appendHistory, readHistory } from './storage.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8'
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(`${body}\n`);
}

function sendText(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(`${message}\n`);
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        req.destroy();
        reject(new Error('Request too large.'));
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (error) {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

function parseUrl(req) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  return { pathname: url.pathname, searchParams: url.searchParams };
}

function normalizeStatus(status) {
  if (!status) return null;
  const normalized = status.toLowerCase();
  if (normalized === 'pending') return 'todo';
  if (normalized === 'todo') return 'todo';
  if (normalized === 'in-progress') return 'in_progress';
  if (normalized === 'in_progress') return 'in_progress';
  if (normalized === 'completed') return 'completed';
  return null;
}

async function handleApi(req, res) {
  const { pathname, searchParams } = parseUrl(req);

  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'GET' && pathname === '/api/users') {
    const data = await readData();
    return sendJson(res, 200, data.users);
  }

  if (req.method === 'POST' && pathname === '/api/users') {
    const body = await readBody(req);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return sendJson(res, 400, { error: 'Name is required.' });
    }
    const user = await updateData((data) => {
      const existing = data.users.find((u) => u.name.toLowerCase() === name.toLowerCase());
      if (existing) return existing;
      const created = { id: randomUUID(), name };
      data.users.push(created);
      return created;
    });
    return sendJson(res, 201, user);
  }

  if (req.method === 'DELETE' && pathname.startsWith('/api/users/')) {
    const userId = pathname.split('/').pop();
    try {
      const user = await updateData((data) => {
        const index = data.users.findIndex((u) => u.id === userId);
        if (index === -1) throw new Error('User not found.');
        const hasTasks = data.tasks.some((task) => task.assigneeId === userId);
        if (hasTasks) throw new Error('Cannot delete user with assigned tasks.');
        const [removed] = data.users.splice(index, 1);
        return removed;
      });
      return sendJson(res, 200, user);
    } catch (error) {
      return sendJson(res, 400, { error: error.message });
    }
  }

  if (req.method === 'GET' && pathname === '/api/tasks') {
    const data = await readData();
    const statusParam = searchParams.get('status');
    const status = normalizeStatus(statusParam);
    if (statusParam && !status) {
      return sendJson(res, 400, { error: 'Invalid status. Use todo, in_progress, or completed.' });
    }
    const category = searchParams.get('category');
    const userId = searchParams.get('userId');
    const filterUnassigned = userId === 'unassigned';

    const tasks = data.tasks.filter((task) => {
      if (status && task.status !== status) return false;
      if (category && task.category.toLowerCase() !== category.toLowerCase()) return false;
      if (filterUnassigned) {
        if (task.assigneeId) return false;
      } else if (userId && task.assigneeId !== userId) {
        return false;
      }
      return true;
    });
    return sendJson(res, 200, tasks);
  }

  if (req.method === 'POST' && pathname === '/api/tasks') {
    const body = await readBody(req);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      return sendJson(res, 400, { error: 'Title is required.' });
    }
    const category = typeof body.category === 'string' && body.category.trim()
      ? body.category.trim()
      : 'General';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const assigneeId = typeof body.assigneeId === 'string' && body.assigneeId.trim()
      ? body.assigneeId.trim()
      : null;

    try {
      const task = await updateData((data) => {
        if (assigneeId) {
          const user = data.users.find((u) => u.id === assigneeId);
          if (!user) throw new Error('Assignee not found.');
        }
        const now = new Date().toISOString();
        const created = {
          id: randomUUID(),
          title,
          description,
          category,
          assigneeId,
          status: 'todo',
          createdAt: now,
          updatedAt: now
        };
        data.tasks.push(created);
        return created;
      });
      return sendJson(res, 201, task);
    } catch (error) {
      return sendJson(res, 400, { error: error.message });
    }
  }

  if (req.method === 'POST' && pathname.startsWith('/api/tasks/') && pathname.endsWith('/done')) {
    const parts = pathname.split('/').filter(Boolean);
    const taskId = parts[2];
    try {
      const task = await updateData((data) => {
        const index = data.tasks.findIndex((t) => t.id === taskId);
        if (index === -1) throw new Error('Task not found.');
        const existing = data.tasks[index];
        if (existing.status !== 'completed') {
          throw new Error('Task must be completed before marking done.');
        }
        const [removed] = data.tasks.splice(index, 1);
        return removed;
      });
      await appendHistory({ ...task, doneAt: new Date().toISOString() });
      return sendJson(res, 200, task);
    } catch (error) {
      return sendJson(res, 400, { error: error.message });
    }
  }

  if (req.method === 'PATCH' && pathname.startsWith('/api/tasks/')) {
    const taskId = pathname.split('/').pop();
    const body = await readBody(req);
    const statusParam = body.status;
    const nextStatus = normalizeStatus(statusParam);
    const hasAssigneeId = Object.prototype.hasOwnProperty.call(body, 'assigneeId');
    let nextAssigneeId = null;
    if (hasAssigneeId) {
      if (body.assigneeId === null || body.assigneeId === '') {
        nextAssigneeId = null;
      } else if (typeof body.assigneeId === 'string' && body.assigneeId.trim()) {
        nextAssigneeId = body.assigneeId.trim();
      } else {
        nextAssigneeId = null;
      }
    }
    const nextTitle = typeof body.title === 'string' ? body.title.trim() : null;
    const nextDescription = typeof body.description === 'string' ? body.description.trim() : null;
    const nextCategory = typeof body.category === 'string' ? body.category.trim() : null;

    try {
      const task = await updateData((data) => {
        const existing = data.tasks.find((t) => t.id === taskId);
        if (!existing) throw new Error('Task not found.');

        if (statusParam !== undefined && !nextStatus) {
          throw new Error('Invalid status. Use todo, in_progress, or completed.');
        }

        if (hasAssigneeId && nextAssigneeId) {
          const user = data.users.find((u) => u.id === nextAssigneeId);
          if (!user) throw new Error('Assignee not found.');
        }

        if (nextStatus) existing.status = nextStatus;
        if (hasAssigneeId) existing.assigneeId = nextAssigneeId;
        if (nextTitle !== null && nextTitle !== '') existing.title = nextTitle;
        if (nextDescription !== null) existing.description = nextDescription;
        if (nextCategory !== null && nextCategory !== '') existing.category = nextCategory;

        existing.updatedAt = new Date().toISOString();
        return existing;
      });
      return sendJson(res, 200, task);
    } catch (error) {
      return sendJson(res, 400, { error: error.message });
    }
  }

  if (req.method === 'DELETE' && pathname.startsWith('/api/tasks/')) {
    const taskId = pathname.split('/').pop();
    try {
      const task = await updateData((data) => {
        const index = data.tasks.findIndex((t) => t.id === taskId);
        if (index === -1) throw new Error('Task not found.');
        const [removed] = data.tasks.splice(index, 1);
        return removed;
      });
      await appendHistory({ ...task, deletedAt: new Date().toISOString() });
      return sendJson(res, 200, task);
    } catch (error) {
      return sendJson(res, 404, { error: error.message });
    }
  }

  if (req.method === 'GET' && pathname === '/api/categories') {
    const data = await readData();
    const categories = [...new Set(data.tasks.map((task) => task.category))].sort();
    return sendJson(res, 200, categories);
  }

  if (req.method === 'GET' && pathname === '/api/history') {
    const history = await readHistory();
    const sorted = history
      .slice()
      .sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
    return sendJson(res, 200, sorted);
  }

  return sendJson(res, 404, { error: 'Not found.' });
}

async function serveStatic(req, res) {
  const { pathname } = parseUrl(req);
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    return sendText(res, 403, 'Forbidden.');
  }

  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath);
    const contentType = CONTENT_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return sendText(res, 404, 'Not found.');
    }
    return sendText(res, 500, 'Server error.');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/api/')) {
      await handleApi(req, res);
    } else {
      await serveStatic(req, res);
    }
  } catch (error) {
    sendJson(res, 500, { error: error.message });
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Web UI running at http://localhost:${PORT}`);
});
