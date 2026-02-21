import fs from 'fs/promises';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'tasks.json');
const LOCK_FILE = path.join(DATA_DIR, 'tasks.lock');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

const DEFAULT_DATA = {
  users: [],
  tasks: []
};

function normalizeStatus(value) {
  if (!value) return 'todo';
  const normalized = value.toLowerCase();
  if (normalized === 'pending') return 'todo';
  if (normalized === 'todo') return 'todo';
  if (normalized === 'in-progress') return 'in_progress';
  if (normalized === 'in_progress') return 'in_progress';
  if (normalized === 'completed') return 'completed';
  return 'todo';
}

function normalizeData(data) {
  if (!Array.isArray(data.users)) data.users = [];
  if (!Array.isArray(data.tasks)) data.tasks = [];
  data.tasks.forEach((task) => {
    task.status = normalizeStatus(task.status);
    if (!task.category) task.category = 'General';
  });
  return data;
}

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireLock(retries = 50, waitMs = 100) {
  await ensureDataDir();
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const handle = await fs.open(LOCK_FILE, 'wx');
      return handle;
    } catch (error) {
      if (error.code !== 'EEXIST') {
        throw error;
      }
      if (attempt === retries) {
        throw new Error('Failed to acquire lock: another operation is still in progress.');
      }
      await delay(waitMs);
    }
  }
  throw new Error('Failed to acquire lock.');
}

async function releaseLock(handle) {
  try {
    await handle.close();
  } finally {
    await fs.unlink(LOCK_FILE).catch(() => {});
  }
}

async function readDataUnsafe() {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    const data = { ...DEFAULT_DATA, ...parsed };
    return normalizeData(data);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return { ...DEFAULT_DATA };
    }
    throw error;
  }
}

async function writeDataUnsafe(data) {
  await ensureDataDir();
  const json = JSON.stringify(data, null, 2);
  await fs.writeFile(DATA_FILE, `${json}\n`, 'utf-8');
}

async function readHistoryUnsafe() {
  try {
    const raw = await fs.readFile(HISTORY_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

async function writeHistoryUnsafe(history) {
  await ensureDataDir();
  const json = JSON.stringify(history, null, 2);
  await fs.writeFile(HISTORY_FILE, `${json}\n`, 'utf-8');
}

export async function readData() {
  const lock = await acquireLock();
  try {
    return await readDataUnsafe();
  } finally {
    await releaseLock(lock);
  }
}

export async function updateData(mutator) {
  const lock = await acquireLock();
  try {
    const data = normalizeData(await readDataUnsafe());
    const result = await mutator(data);
    normalizeData(data);
    await writeDataUnsafe(data);
    return result;
  } finally {
    await releaseLock(lock);
  }
}

export async function readHistory() {
  const lock = await acquireLock();
  try {
    return await readHistoryUnsafe();
  } finally {
    await releaseLock(lock);
  }
}

export async function appendHistory(record) {
  const lock = await acquireLock();
  try {
    const history = await readHistoryUnsafe();
    history.push(record);
    await writeHistoryUnsafe(history);
  } finally {
    await releaseLock(lock);
  }
}

export function getDataFilePath() {
  return DATA_FILE;
}

export function getHistoryFilePath() {
  return HISTORY_FILE;
}
