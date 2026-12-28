# Files manager

The back end of a file storage service: users sign in, upload files, organise them in folders and choose which ones are public. A background worker creates image thumbnails.

Built for the ALX backend specialisation with Node.js, Express, MongoDB, Redis and Bull.

## Run it

You need Node.js 16, 18 or 20, and MongoDB and Redis running locally. With Docker:

```bash
docker run -d -p 27017:27017 mongo:4.4
docker run -d -p 6379:6379 redis:6
```

Install the project and start the API:

```bash
git clone https://github.com/Marwan-Mostafa/alx-files_manager.git
cd alx-files_manager
npm ci
npm run start-server
```

In a second terminal, start the worker:

```bash
npm run start-worker
```

Then create a user, sign in and upload a file:

```bash
curl -X POST localhost:5000/users -H "Content-Type: application/json" -d '{"email":"test@example.com","password":"secret"}'
curl -u test@example.com:secret localhost:5000/connect
curl -X POST localhost:5000/files -H "X-Token: <token>" -H "Content-Type: application/json" -d '{"name":"hello.txt","type":"file","data":"SGVsbG8="}'
```

Replace `<token>` with the one returned by the second command.

## Test it

Stop the worker, then run this with MongoDB and Redis still running:

```bash
npm test
```

The tests use their own database, `files_manager_test`, and delete it when they finish. GitHub Actions runs them on every pull request.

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
- Users can only see and list their own files. The contents of a public file are open to anyone with its link.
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
| `GET` | `/files/:id/data` | Returns the contents, or an image thumbnail with `size` set to `500`, `250` or `100` |

## Project structure

| Path | Contents |
| --- | --- |
| `server.js` | Starts the API |
| `worker.js` | Creates thumbnails and handles the welcome message |
| `routes/index.js` | Connects each path to a controller |
| `controllers/` | Request handling |
| `utils/` | MongoDB and Redis clients, queues, password hashing and user lookup |
| `test/` | Tests for every endpoint and the worker |

## Settings

| Variable | Default |
| --- | --- |
| `PORT` | `5000` |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE` | `localhost`, `27017`, `files_manager` |
| `FOLDER_PATH` | `/tmp/files_manager` |

Redis is expected on its default local port. An upload request can be up to 20 MB, including the Base64 encoding.

## Author

[Marwan Mostafa](https://github.com/Marwan-Mostafa)
