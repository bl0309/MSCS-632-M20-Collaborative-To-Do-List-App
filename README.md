# Collaborative To-Do List Application

Command-line to-do list with multi-user support, task categorization, status tracking, and JSON file storage. The app uses async/await plus a lightweight file lock to simulate concurrent access safely.

## Requirements
- Node.js 18+

## Setup
```bash
npm install
```

## Run
```bash
node src/index.js help
```

## Web UI
Start the web server and open the UI in a browser:
```bash
npm run web
```
Then visit `http://localhost:3000`.

## Examples
```bash
node src/index.js user:add --name "Alice"
node src/index.js task:add --title "Write report" --user "Alice" --category "Work"
node src/index.js task:add --title "Buy groceries" --user "Bob" --category "Personal"
node src/index.js task:list --status todo
node src/index.js task:complete --id <taskId>
node src/index.js task:status --id <taskId> --status in_progress
node src/index.js task:list --user "Alice"
node src/index.js category:list
node src/index.js user:remove --id <userId>
```

## Concurrency Simulation
```bash
node src/index.js simulate
```

This launches multiple async operations (adds and updates) in parallel with randomized delays. A lock file (`data/tasks.lock`) ensures consistent JSON writes during concurrent access.

## Data Storage
Data is stored in `data/tasks.json` with a simple schema:
- `users`: id, name
- `tasks`: id, title, description, category, assigneeId, status, createdAt, updatedAt

Deleted tasks are archived to `data/history.json` with an extra `deletedAt` timestamp.
Tasks marked Done from the web UI are archived with a `doneAt` timestamp.

## Notes
- `task:add` and `task:assign` can auto-create users when you pass `--user` by name.
- All commands are asynchronous and use promises under the hood.
- The web UI uses the same JSON storage via `src/server.js` and exposes REST endpoints under `/api`.
