const state = {
  users: [],
  tasks: [],
  categories: []
};

const STATUS_LABELS = {
  todo: 'To Do',
  in_progress: 'In Progress',
  completed: 'Completed'
};

const STATUS_FLOW = ['todo', 'in_progress', 'completed'];

const elements = {
  userForm: document.getElementById('user-form'),
  userList: document.getElementById('user-list'),
  assigneeSelect: document.getElementById('assignee-select'),
  taskForm: document.getElementById('task-form'),
  taskList: document.getElementById('task-list'),
  taskCount: document.getElementById('task-count'),
  teamCount: document.getElementById('team-count'),
  historyList: document.getElementById('history-list'),
  historyCount: document.getElementById('history-count'),
  historyFilterStatus: document.getElementById('history-filter-status'),
  historyFilterUser: document.getElementById('history-filter-user'),
  historyFilterFrom: document.getElementById('history-filter-from'),
  historyFilterTo: document.getElementById('history-filter-to'),
  historyFilterReset: document.getElementById('history-filter-reset'),
  modal: document.getElementById('task-modal'),
  modalBody: document.getElementById('modal-body'),
  modalClose: document.getElementById('modal-close'),
  filterStatus: document.getElementById('filter-status'),
  filterCategory: document.getElementById('filter-category'),
  filterUser: document.getElementById('filter-user'),
  filterReset: document.getElementById('filter-reset'),
  statUsers: document.getElementById('stat-users'),
  statTasks: document.getElementById('stat-tasks'),
  statCompleted: document.getElementById('stat-completed')
};

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Request failed.');
  }
  return data;
}

function setSelectOptions(select, options, placeholder) {
  select.innerHTML = '';
  if (placeholder) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = placeholder;
    select.appendChild(opt);
  }
  options.forEach((opt) => select.appendChild(opt));
}

function buildOption(value, label) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  return option;
}

function getAssigneeName(id) {
  if (!id) return 'Unassigned';
  const user = state.users.find((u) => u.id === id);
  return user ? user.name : 'Unknown';
}

function formatDate(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
}

function openTaskModal(task) {
  const rows = [
    { label: 'Title', value: task.title || 'Untitled' },
    { label: 'Description', value: task.description || 'No description provided.' },
    { label: 'Category', value: task.category || 'General' },
    { label: 'Status', value: STATUS_LABELS[task.status] || 'To Do' },
    { label: 'Assignee', value: getAssigneeName(task.assigneeId) },
    { label: 'Created', value: formatDate(task.createdAt) },
    { label: 'Updated', value: formatDate(task.updatedAt) }
  ];

  elements.modalBody.innerHTML = '';
  rows.forEach((row) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'detail-row';
    wrapper.innerHTML = `
      <div class="detail-label">${row.label}</div>
      <div class="detail-value">${row.value}</div>
    `;
    elements.modalBody.appendChild(wrapper);
  });

  elements.modal.classList.add('open');
  elements.modal.setAttribute('aria-hidden', 'false');
}

function closeTaskModal() {
  elements.modal.classList.remove('open');
  elements.modal.setAttribute('aria-hidden', 'true');
}

function updateStats() {
  elements.statUsers.textContent = state.users.length;
  elements.statTasks.textContent = state.tasks.length;
  const completedCount = state.tasks.filter((task) => task.status === 'completed').length;
  elements.statCompleted.textContent = completedCount;
}

function getNextStatus(current) {
  const index = STATUS_FLOW.indexOf(current);
  if (index === -1) return STATUS_FLOW[0];
  return STATUS_FLOW[Math.min(index + 1, STATUS_FLOW.length - 1)];
}

function getStatusButtonLabel(status) {
  switch (status) {
    case 'todo':
      return 'Start';
    case 'in_progress':
      return 'Complete';
    default:
      return 'Start';
  }
}

function parseDateInput(value, isEnd) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (isEnd) {
    date.setHours(23, 59, 59, 999);
  } else {
    date.setHours(0, 0, 0, 0);
  }
  return date.getTime();
}

async function loadUsers() {
  state.users = await fetchJson('/api/users');
  elements.userList.innerHTML = '';
  elements.teamCount.textContent = state.users.length;
  state.users.forEach((user) => {
    const item = document.createElement('li');
    const info = document.createElement('div');
    info.className = 'user-info';
    info.innerHTML = `<span>${user.name}</span><span class="muted">${user.id.slice(0, 6)}</span>`;

    const deleteButton = document.createElement('button');
    deleteButton.className = 'btn small ghost';
    deleteButton.textContent = 'Delete';
    deleteButton.addEventListener('click', async () => {
      try {
        const confirmed = confirm('Delete this user? This cannot be undone.');
        if (!confirmed) return;
        await fetchJson(`/api/users/${user.id}`, { method: 'DELETE' });
        await loadUsers();
        await loadTasks();
      } catch (error) {
        alert(error.message);
      }
    });

    item.appendChild(info);
    item.appendChild(deleteButton);
    elements.userList.appendChild(item);
  });

  const assigneeOptions = state.users.map((user) => buildOption(user.id, user.name));
  const filterOptions = [
    buildOption('unassigned', 'Unassigned'),
    ...state.users.map((user) => buildOption(user.id, user.name))
  ];
  setSelectOptions(elements.assigneeSelect, assigneeOptions, 'Unassigned');
  setSelectOptions(elements.filterUser, filterOptions, 'All');

  const historyUserOptions = [
    buildOption('unassigned', 'Unassigned'),
    ...state.users.map((user) => buildOption(user.id, user.name))
  ];
  setSelectOptions(elements.historyFilterUser, historyUserOptions, 'All');
}

async function loadCategories() {
  state.categories = await fetchJson('/api/categories');
  const options = state.categories.map((category) => buildOption(category, category));
  setSelectOptions(elements.filterCategory, options, 'All');
}

async function loadHistory() {
  const history = await fetchJson('/api/history');
  const statusFilter = elements.historyFilterStatus.value;
  const userFilter = elements.historyFilterUser.value;
  const fromTime = parseDateInput(elements.historyFilterFrom.value, false);
  const toTime = parseDateInput(elements.historyFilterTo.value, true);

  const filtered = history.filter((record) => {
    if (statusFilter === 'done' && !record.doneAt) return false;
    if (statusFilter === 'deleted' && !record.deletedAt) return false;
    if (userFilter === 'unassigned' && record.assigneeId) return false;
    if (userFilter && userFilter !== 'unassigned' && record.assigneeId !== userFilter) return false;

    const timeValue = record.doneAt || record.deletedAt;
    const timeMs = timeValue ? new Date(timeValue).getTime() : null;
    if (fromTime && (!timeMs || timeMs < fromTime)) return false;
    if (toTime && (!timeMs || timeMs > toTime)) return false;
    return true;
  });

  elements.historyList.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'muted';
    empty.textContent = 'No deleted tasks yet.';
    elements.historyList.appendChild(empty);
  } else {
    filtered.slice(0, 30).forEach((record) => {
      const item = document.createElement('li');
      const doneAt = record.doneAt ? new Date(record.doneAt) : null;
      const deletedAt = record.deletedAt ? new Date(record.deletedAt) : null;
      const when = doneAt || deletedAt;
      const label = doneAt ? 'Done' : deletedAt ? 'Deleted' : 'Archived';
      const whenText = when ? when.toLocaleString() : 'Unknown time';
      item.innerHTML = `
        <div class="history-title">${record.title || 'Untitled task'}</div>
        <div class="history-meta">
          <span>${label}</span>
          <span>${record.category || 'General'}</span>
          <span>Assignee: ${getAssigneeName(record.assigneeId)}</span>
          <span>${whenText}</span>
        </div>
      `;
      elements.historyList.appendChild(item);
    });
  }
  elements.historyCount.textContent = `${filtered.length} shown`;
}

function buildTaskCard(task) {
  const card = document.createElement('div');
  card.className = 'task-card';

  const statusLabel = STATUS_LABELS[task.status] || 'To Do';
  const isAssigned = Boolean(task.assigneeId);
  const badgeHtml = isAssigned
    ? `<span class="badge ${task.status}">${statusLabel}</span>`
    : `<span class="badge unassigned">Unassigned</span>`;

  card.innerHTML = `
    <div class="task-header">
      <div class="task-title">${task.title}</div>
      ${badgeHtml}
    </div>
    <div class="task-meta task-desc">${task.description || 'No description provided.'}</div>
    <div class="task-meta">Category: ${task.category}</div>
    <div class="task-meta">Assignee: ${getAssigneeName(task.assigneeId)}</div>
    <div class="task-meta">Created: ${formatDate(task.createdAt)}</div>
    <div class="task-meta">Updated: ${formatDate(task.updatedAt)}</div>
  `;

  const actions = document.createElement('div');
  actions.className = 'task-actions';

  const viewButton = document.createElement('button');
  viewButton.className = 'btn small ghost';
  viewButton.textContent = 'View';
  viewButton.addEventListener('click', () => openTaskModal(task));

  if (isAssigned) {
    if (task.status !== 'completed') {
      const statusButton = document.createElement('button');
      statusButton.className = 'btn small primary';
      statusButton.textContent = getStatusButtonLabel(task.status);
      statusButton.addEventListener('click', async () => {
        const nextStatus = getNextStatus(task.status);
        await fetchJson(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus })
        });
        await loadTasks();
      });
      actions.appendChild(statusButton);
    } else {
      const doneButton = document.createElement('button');
      doneButton.className = 'btn small primary';
      doneButton.textContent = 'Done';
      doneButton.addEventListener('click', async () => {
        await fetchJson(`/api/tasks/${task.id}/done`, { method: 'POST' });
        await loadTasks();
        await loadCategories();
        await loadHistory();
      });
      actions.appendChild(doneButton);
    }

    const unassignButton = document.createElement('button');
    unassignButton.className = 'btn small ghost';
    unassignButton.textContent = 'Unassign';
    unassignButton.addEventListener('click', async () => {
      await fetchJson(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ assigneeId: null })
      });
      await loadTasks();
    });
    actions.appendChild(unassignButton);
  } else {
    const assignSelect = document.createElement('select');
    assignSelect.appendChild(buildOption('', 'Assign user'));
    state.users.forEach((user) => assignSelect.appendChild(buildOption(user.id, user.name)));
    assignSelect.value = task.assigneeId || '';
    assignSelect.addEventListener('change', async () => {
      await fetchJson(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ assigneeId: assignSelect.value || null })
      });
      await loadTasks();
    });
    actions.appendChild(assignSelect);
    if (task.status === 'completed') {
      const doneButton = document.createElement('button');
      doneButton.className = 'btn small primary';
      doneButton.textContent = 'Done';
      doneButton.addEventListener('click', async () => {
        await fetchJson(`/api/tasks/${task.id}/done`, { method: 'POST' });
        await loadTasks();
        await loadCategories();
        await loadHistory();
      });
      actions.appendChild(doneButton);
    }
  }

  actions.appendChild(viewButton);
  const deleteButton = document.createElement('button');
  deleteButton.className = 'btn small ghost';
  deleteButton.textContent = 'Delete';
  deleteButton.addEventListener('click', async () => {
    await fetchJson(`/api/tasks/${task.id}`, { method: 'DELETE' });
    await loadTasks();
    await loadCategories();
    await loadHistory();
  });

  actions.appendChild(deleteButton);
  card.appendChild(actions);

  return card;
}

async function loadTasks() {
  const params = new URLSearchParams();
  if (elements.filterStatus.value) params.set('status', elements.filterStatus.value);
  if (elements.filterCategory.value) params.set('category', elements.filterCategory.value);
  if (elements.filterUser.value) params.set('userId', elements.filterUser.value);

  const query = params.toString();
  state.tasks = await fetchJson(`/api/tasks${query ? `?${query}` : ''}`);
  state.tasks.sort((a, b) => {
    const aTime = new Date(a.createdAt || 0).getTime();
    const bTime = new Date(b.createdAt || 0).getTime();
    if (aTime !== bTime) return aTime - bTime;
    const aUpdated = new Date(a.updatedAt || 0).getTime();
    const bUpdated = new Date(b.updatedAt || 0).getTime();
    return aUpdated - bUpdated;
  });

  const visibleTasks = state.tasks;

  elements.taskList.innerHTML = '';
  const isFiltered = Boolean(
    elements.filterStatus.value ||
    elements.filterCategory.value ||
    elements.filterUser.value
  );

  if (visibleTasks.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = 'No tasks yet. Create one to get started.';
    elements.taskList.appendChild(empty);
  } else if (isFiltered) {
    elements.taskList.className = 'task-grid';
    visibleTasks.forEach((task) => elements.taskList.appendChild(buildTaskCard(task)));
  } else {
    elements.taskList.className = 'task-columns';
    const columns = [
      {
        key: 'unassigned',
        label: 'Unassigned',
        filter: (task) => !task.assigneeId
      },
      {
        key: 'todo',
        label: 'To Do',
        filter: (task) => task.status === 'todo' && task.assigneeId
      },
      {
        key: 'in_progress',
        label: 'In Progress',
        filter: (task) => task.status === 'in_progress' && task.assigneeId
      },
      {
        key: 'completed',
        label: 'Completed',
        filter: (task) => task.status === 'completed' && task.assigneeId
      }
    ];

    columns.forEach((column) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'task-column';

      const header = document.createElement('div');
      header.className = 'task-column-header';
      header.innerHTML = `<h3>${column.label}</h3><span class=\"muted\">${
        visibleTasks.filter(column.filter).length
      }</span>`;

      const list = document.createElement('div');
      list.className = 'task-column-list';

      visibleTasks
        .filter(column.filter)
        .forEach((task) => list.appendChild(buildTaskCard(task)));

      if (!list.children.length) {
        const empty = document.createElement('div');
        empty.className = 'muted';
        empty.textContent = 'No tasks here yet.';
        list.appendChild(empty);
      }

      wrapper.appendChild(header);
      wrapper.appendChild(list);
      elements.taskList.appendChild(wrapper);
    });
  }

  elements.taskCount.textContent = `${visibleTasks.length} task${visibleTasks.length === 1 ? '' : 's'}`;
  updateStats();
}

async function handleUserSubmit(event) {
  event.preventDefault();
  const formData = new FormData(elements.userForm);
  const name = formData.get('name').trim();
  if (!name) return;
  await fetchJson('/api/users', {
    method: 'POST',
    body: JSON.stringify({ name })
  });
  elements.userForm.reset();
  await loadUsers();
  await loadTasks();
}

async function handleTaskSubmit(event) {
  event.preventDefault();
  const formData = new FormData(elements.taskForm);
  const payload = {
    title: formData.get('title').trim(),
    description: formData.get('description').trim(),
    category: formData.get('category').trim() || 'General',
    assigneeId: formData.get('assigneeId') || null
  };
  if (!payload.title) return;
  await fetchJson('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  elements.taskForm.reset();
  await loadTasks();
  await loadCategories();
}

function bindEvents() {
  elements.userForm.addEventListener('submit', handleUserSubmit);
  elements.taskForm.addEventListener('submit', handleTaskSubmit);
  elements.filterStatus.addEventListener('change', loadTasks);
  elements.filterCategory.addEventListener('change', loadTasks);
  elements.filterUser.addEventListener('change', loadTasks);
  elements.filterReset.addEventListener('click', () => {
    elements.filterStatus.value = '';
    elements.filterCategory.value = '';
    elements.filterUser.value = '';
    loadTasks();
  });
  elements.historyFilterStatus.addEventListener('change', loadHistory);
  elements.historyFilterUser.addEventListener('change', loadHistory);
  elements.historyFilterFrom.addEventListener('change', loadHistory);
  elements.historyFilterTo.addEventListener('change', loadHistory);
  elements.historyFilterReset.addEventListener('click', () => {
    elements.historyFilterStatus.value = '';
    elements.historyFilterUser.value = '';
    elements.historyFilterFrom.value = '';
    elements.historyFilterTo.value = '';
    loadHistory();
  });
  elements.modalClose.addEventListener('click', closeTaskModal);
  elements.modal.addEventListener('click', (event) => {
    if (event.target && event.target.dataset && event.target.dataset.close) {
      closeTaskModal();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeTaskModal();
  });
}

async function init() {
  bindEvents();
  await loadUsers();
  await loadCategories();
  await loadTasks();
  await loadHistory();
}

init().catch((error) => {
  console.error(error);
  alert(error.message);
});
