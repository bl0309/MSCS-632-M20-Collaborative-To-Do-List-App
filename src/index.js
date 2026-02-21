import { randomUUID } from 'crypto';
import { readData, updateData, appendHistory, getDataFilePath } from './storage.js';

const COMMANDS = new Set([
  'help',
  'user:add',
  'user:list',
  'user:remove',
  'task:add',
  'task:list',
  'task:complete',
  'task:status',
  'task:remove',
  'task:assign',
  'category:list',
  'simulate'
]);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i += 1;
      }
    } else if (!args._) {
      args._ = token;
    }
  }
  return args;
}

function formatTask(task, usersById) {
  const assignee = usersById.get(task.assigneeId);
  const assigneeName = assignee ? assignee.name : 'Unassigned';
  return `${task.id} | ${task.title} | ${assigneeName} | ${task.category} | ${task.status}`;
}

function normalizeStatus(status) {
  if (!status) return 'todo';
  const normalized = status.toLowerCase();
  if (normalized === 'pending') return 'todo';
  if (normalized === 'todo') return 'todo';
  if (normalized === 'in-progress') return 'in_progress';
  if (normalized === 'in_progress') return 'in_progress';
  if (normalized === 'completed') return 'completed';
  return null;
}

async function addUser({ name }) {
  if (!name) throw new Error('Missing --name for user:add.');
  return updateData((data) => {
    const existing = data.users.find((user) => user.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      return existing;
    }
    const user = { id: randomUUID(), name };
    data.users.push(user);
    return user;
  });
}

async function listUsers() {
  const data = await readData();
  if (data.users.length === 0) {
    console.log('No users found.');
    return;
  }
  data.users.forEach((user) => {
    console.log(`${user.id} | ${user.name}`);
  });
}

async function removeUser({ id, name }) {
  if (!id && !name) throw new Error('Provide --id or --name for user:remove.');
  return updateData((data) => {
    let userIndex = -1;
    if (id) {
      userIndex = data.users.findIndex((user) => user.id === id);
    } else if (name) {
      userIndex = data.users.findIndex((user) => user.name.toLowerCase() === name.toLowerCase());
    }

    if (userIndex === -1) {
      throw new Error('User not found.');
    }

    const user = data.users[userIndex];
    const hasTasks = data.tasks.some((task) => task.assigneeId === user.id);
    if (hasTasks) {
      throw new Error('Cannot delete user with assigned tasks.');
    }

    data.users.splice(userIndex, 1);
    return user;
  });
}

async function addTask({ title, description, category, user, userId }) {
  if (!title) throw new Error('Missing --title for task:add.');
  const taskCategory = category || 'General';
  const status = 'todo';
  return updateData((data) => {
    let assigneeId = null;
    if (userId) {
      const existing = data.users.find((u) => u.id === userId);
      if (!existing) {
        throw new Error(`User not found for id: ${userId}`);
      }
      assigneeId = existing.id;
    } else if (user) {
      let existing = data.users.find((u) => u.name.toLowerCase() === user.toLowerCase());
      if (!existing) {
        existing = { id: randomUUID(), name: user };
        data.users.push(existing);
      }
      assigneeId = existing.id;
    }

    const now = new Date().toISOString();
    const task = {
      id: randomUUID(),
      title,
      description: description || '',
      category: taskCategory,
      assigneeId,
      status,
      createdAt: now,
      updatedAt: now
    };
    data.tasks.push(task);
    return task;
  });
}

async function listTasks({ user, userId, category, status }) {
  const data = await readData();
  const usersById = new Map(data.users.map((u) => [u.id, u]));
  const normalizedStatus = status ? normalizeStatus(status) : null;
  if (status && !normalizedStatus) {
    throw new Error('Invalid status. Use todo, in_progress, or completed.');
  }

  const filtered = data.tasks.filter((task) => {
    if (userId && task.assigneeId !== userId) return false;
    if (user) {
      const assignee = usersById.get(task.assigneeId);
      if (!assignee || assignee.name.toLowerCase() !== user.toLowerCase()) return false;
    }
    if (category && task.category.toLowerCase() !== category.toLowerCase()) return false;
    if (normalizedStatus && task.status !== normalizedStatus) return false;
    return true;
  });

  if (filtered.length === 0) {
    console.log('No tasks found.');
    return;
  }

  filtered.forEach((task) => {
    console.log(formatTask(task, usersById));
  });
}

async function completeTask({ id }) {
  if (!id) throw new Error('Missing --id for task:complete.');
  return updateData((data) => {
    const task = data.tasks.find((t) => t.id === id);
    if (!task) throw new Error(`Task not found for id: ${id}`);
    task.status = 'completed';
    task.updatedAt = new Date().toISOString();
    return task;
  });
}

async function updateTaskStatus({ id, status }) {
  if (!id) throw new Error('Missing --id for task:status.');
  const normalized = normalizeStatus(status);
  if (!normalized) throw new Error('Invalid status. Use todo, in_progress, or completed.');
  return updateData((data) => {
    const task = data.tasks.find((t) => t.id === id);
    if (!task) throw new Error(`Task not found for id: ${id}`);
    task.status = normalized;
    task.updatedAt = new Date().toISOString();
    return task;
  });
}

async function removeTask({ id }) {
  if (!id) throw new Error('Missing --id for task:remove.');
  const removed = await updateData((data) => {
    const index = data.tasks.findIndex((t) => t.id === id);
    if (index === -1) throw new Error(`Task not found for id: ${id}`);
    const [removed] = data.tasks.splice(index, 1);
    return removed;
  });
  await appendHistory({ ...removed, deletedAt: new Date().toISOString() });
  return removed;
}

async function assignTask({ id, user, userId }) {
  if (!id) throw new Error('Missing --id for task:assign.');
  if (!user && !userId) throw new Error('Provide --user or --userId for task:assign.');
  return updateData((data) => {
    const task = data.tasks.find((t) => t.id === id);
    if (!task) throw new Error(`Task not found for id: ${id}`);

    let assignee = null;
    if (userId) {
      assignee = data.users.find((u) => u.id === userId);
      if (!assignee) throw new Error(`User not found for id: ${userId}`);
    } else if (user) {
      assignee = data.users.find((u) => u.name.toLowerCase() === user.toLowerCase());
      if (!assignee) {
        assignee = { id: randomUUID(), name: user };
        data.users.push(assignee);
      }
    }

    task.assigneeId = assignee ? assignee.id : null;
    task.updatedAt = new Date().toISOString();
    return task;
  });
}

async function listCategories() {
  const data = await readData();
  const categories = new Set(data.tasks.map((task) => task.category));
  if (categories.size === 0) {
    console.log('No categories found.');
    return;
  }
  [...categories].sort().forEach((category) => console.log(category));
}

async function simulateConcurrentAccess() {
  console.log('Simulating concurrent task updates...');

  const users = ['Alice', 'Bob', 'Charlie'];
  await Promise.all(
    users.map((name) =>
      addUser({ name })
    )
  );

  const tasks = Array.from({ length: 5 }).map((_, index) => ({
    title: `Task ${index + 1}`,
    description: 'Generated during concurrency simulation.',
    category: index % 2 === 0 ? 'Work' : 'Personal',
    user: users[index % users.length]
  }));

  await Promise.all(
    tasks.map(async (task) => {
      await delayRandom();
      return addTask(task);
    })
  );

  const data = await readData();
  const toComplete = data.tasks.slice(0, 2).map((task) => task.id);

  await Promise.all(
    toComplete.map(async (id) => {
      await delayRandom();
      return completeTask({ id });
    })
  );

  console.log('Simulation complete. Use task:list to view tasks.');
}

async function delayRandom() {
  const ms = 100 + Math.floor(Math.random() * 400);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function printHelp() {
  console.log(`\nCollaborative To-Do List Commands\n`);
  console.log('Usage: node src/index.js <command> [options]');
  console.log('\nCommands:');
  console.log('  help');
  console.log('  user:add --name "Alice"');
  console.log('  user:list');
  console.log('  user:remove --id <userId> | --name "Alice"');
  console.log('  task:add --title "Write report" --user "Alice" --category "Work"');
  console.log('  task:list [--user "Alice"] [--category "Work"] [--status todo|in_progress|completed]');
  console.log('  task:complete --id <taskId>');
  console.log('  task:status --id <taskId> --status todo|in_progress|completed');
  console.log('  task:remove --id <taskId>');
  console.log('  task:assign --id <taskId> --user "Bob"');
  console.log('  category:list');
  console.log('  simulate');
  console.log(`\nData file: ${getDataFilePath()}\n`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._ || 'help';

  if (!COMMANDS.has(command)) {
    console.error(`Unknown command: ${command}`);
    printHelp();
    process.exit(1);
  }

  try {
    switch (command) {
      case 'help':
        printHelp();
        break;
      case 'user:add': {
        const user = await addUser({ name: args.name });
        console.log(`User ready: ${user.id} | ${user.name}`);
        break;
      }
      case 'user:list':
        await listUsers();
        break;
      case 'user:remove': {
        const user = await removeUser({ id: args.id, name: args.name });
        console.log(`User removed: ${user.id} | ${user.name}`);
        break;
      }
      case 'task:add': {
        const task = await addTask({
          title: args.title,
          description: args.description,
          category: args.category,
          user: args.user,
          userId: args.userId
        });
        console.log(`Task added: ${task.id}`);
        break;
      }
      case 'task:list':
        await listTasks({
          user: args.user,
          userId: args.userId,
          category: args.category,
          status: args.status
        });
        break;
      case 'task:complete': {
        const task = await completeTask({ id: args.id });
        console.log(`Task completed: ${task.id}`);
        break;
      }
      case 'task:status': {
        const task = await updateTaskStatus({ id: args.id, status: args.status });
        console.log(`Task updated: ${task.id} -> ${task.status}`);
        break;
      }
      case 'task:remove': {
        const task = await removeTask({ id: args.id });
        console.log(`Task removed: ${task.id}`);
        break;
      }
      case 'task:assign': {
        const task = await assignTask({
          id: args.id,
          user: args.user,
          userId: args.userId
        });
        console.log(`Task assigned: ${task.id}`);
        break;
      }
      case 'category:list':
        await listCategories();
        break;
      case 'simulate':
        await simulateConcurrentAccess();
        break;
      default:
        printHelp();
    }
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

await main();
