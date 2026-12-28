# Files manager

The back end of a file storage service: users sign in, upload files, organise them in folders and choose which ones are public. A background worker creates image thumbnails.

Built for the ALX backend specialisation with Node.js, Express, MongoDB, Redis and Bull.

> **Status: unfinished.** The API does not start yet. See [What is missing](#what-is-missing).

## Design

```mermaid
flowchart LR
    C[Client] --> A[Express API]
    A -->|users and files| M[(MongoDB)]
    A -->|session tokens| R[(Redis)]
    A -->|file contents| D[Disk]
    A -->|image jobs| Q[Bull queue]
    Q --> W[Worker]
    W -->|thumbnails| D
```

- Signing in returns a token that Redis keeps for 24 hours. Later requests send it in the `X-Token` header.
- MongoDB stores each file's name, type, owner and folder. The contents go to disk under a random name.
- The worker makes thumbnails 500, 250 and 100 pixels wide.

## Endpoints

| Method | Path | Does |
| --- | --- | --- |
| `GET` | `/status` | Reports whether Redis and MongoDB are connected |
| `GET` | `/stats` | Counts users and files |
| `POST` | `/users` | Creates a user |
| `GET` | `/connect` | Signs in with Basic authentication and returns a token |
| `GET` | `/disconnect` | Signs out |
| `GET` | `/users/me` | Returns the signed-in user |
| `POST` | `/files` | Uploads a file or image as Base64, or creates a folder |
| `GET` | `/files` | Lists files, 20 per page, with `parentId` and `page` |
| `GET` | `/files/:id` | Returns one file's details |
| `PUT` | `/files/:id/publish`, `/files/:id/unpublish` | Makes a file public or private |
| `POST` | `/files/:id/data` | Returns the contents, or a thumbnail with `size` |

## Project structure

| Path | Contents |
| --- | --- |
| `server.js` | Starts the API |
| `worker.js` | Creates thumbnails and handles the welcome message |
| `routes/index.js` | Connects each path to a controller |
| `controllers/` | Request handling |
| `utils/` | MongoDB and Redis clients |

## Settings

| Variable | Default |
| --- | --- |
| `PORT` | `5000` |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE` | `localhost`, `27017`, `files_manager` |
| `FOLDER_PATH` | `/tmp/files_manager` |

Redis is expected on its default local port. `npm run start-server` and `npm run start-worker` start the two processes. Only the worker runs today.

## What is missing

- [ ] `utils/users.js`, with `getIdAndKey` and `isValidUser`. The files controller imports it, so the server stops at start-up.
- [ ] `users` and `files` collections on the database client, which the files controller uses
- [ ] One queue name: uploads go to `fileQ`, but the worker listens to `fileQueue`
- [ ] `GET` instead of `POST` for `/files/:id/data`
- [ ] A stronger password hash than SHA-1, and no user records in the logs
- [ ] Automated tests

## Author

[Marwan Mostafa](https://github.com/Marwan-Mostafa)
