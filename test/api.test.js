/* eslint-env mocha */
/* eslint-disable global-require, import/no-extraneous-dependencies */
// The Jest rules do not apply here: these tests use Mocha and Chai.
/* eslint-disable jest/lowercase-name, jest/prefer-expect-assertions, jest/valid-expect */
const os = require('os');
const path = require('path');
const fs = require('fs');
const chai = require('chai');
const chaiHttp = require('chai-http');

// These must be set before the application is loaded.
process.env.DB_DATABASE = 'files_manager_test';
process.env.FOLDER_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'files_manager_test_'));
process.env.PORT = process.env.TEST_PORT || '5055';

chai.use(chaiHttp);
const { expect } = chai;

const base64 = (text) => Buffer.from(text).toString('base64');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MISSING_ID = '0123456789abcdef01234567';

const waitFor = async (check) => {
  for (let i = 0; i < 100; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    if (await check()) return;
    // eslint-disable-next-line no-await-in-loop
    await wait(100);
  }
  throw new Error('Timed out');
};

describe('Files manager API', function suite() {
  this.timeout(15000);

  let app;
  let dbClient;
  let redisClient;
  let token;
  let otherToken;

  const api = () => chai.request(app);
  const connect = (email, password) => api().get('/connect').set('Authorization', `Basic ${base64(`${email}:${password}`)}`);
  const get = (url, as = token) => api().get(url).set('X-Token', as);
  const put = (url, as = token) => api().put(url).set('X-Token', as);
  const upload = (body, as = token) => api().post('/files').set('X-Token', as).send(body);

  before(async () => {
    dbClient = require('../utils/db').default;
    redisClient = require('../utils/redis').default;
    app = require('../server').default;
    require('../worker');
    await waitFor(() => dbClient.isAlive() && redisClient.isAlive());
    await dbClient.db.dropDatabase();
  });

  after(async () => {
    await dbClient.db.dropDatabase();
    fs.rmdirSync(process.env.FOLDER_PATH, { recursive: true });
  });

  describe('status and stats', () => {
    it('reports both connections', async () => {
      const res = await api().get('/status');
      expect(res).to.have.status(200);
      expect(res.body).to.deep.equal({ redis: true, db: true });
    });

    it('starts with no users or files', async () => {
      const res = await api().get('/stats');
      expect(res).to.have.status(200);
      expect(res.body).to.deep.equal({ users: 0, files: 0 });
    });
  });

  describe('users and sessions', () => {
    it('creates a user without returning or storing the password', async () => {
      const res = await api().post('/users').send({ email: 'a@example.com', password: 'pass:word' });
      expect(res).to.have.status(201);
      expect(res.body).to.have.all.keys('id', 'email');
      const user = await dbClient.getUser({ email: 'a@example.com' });
      expect(user.password).to.not.include('pass:word');
      await api().post('/users').send({ email: 'b@example.com', password: 'secret' });
    });

    it('rejects missing, invalid and repeated details', async () => {
      const cases = [
        [{ password: 'x' }, 'Missing email'],
        [{ email: { $gt: '' }, password: 'x' }, 'Missing email'],
        [{ email: 'c@example.com' }, 'Missing password'],
        [{ email: 'a@example.com', password: 'x' }, 'Already exist'],
      ];
      for (const [body, error] of cases) {
        // eslint-disable-next-line no-await-in-loop
        const res = await api().post('/users').send(body);
        expect(res).to.have.status(400);
        expect(res.body).to.deep.equal({ error });
      }
    });

    it('answers malformed JSON with a 400', async () => {
      const res = await api().post('/users').set('Content-Type', 'application/json').send('{bad');
      expect(res).to.have.status(400);
      expect(res.body).to.have.property('error');
    });

    it('rejects wrong or missing credentials', async () => {
      expect(await connect('a@example.com', 'wrong')).to.have.status(401);
      expect(await connect('nobody@example.com', 'x')).to.have.status(401);
      expect(await api().get('/connect')).to.have.status(401);
      expect(await api().get('/connect').set('Authorization', 'Basic !!')).to.have.status(401);
    });

    it('signs in and returns the current user', async () => {
      const res = await connect('a@example.com', 'pass:word');
      expect(res).to.have.status(200);
      token = res.body.token;
      otherToken = (await connect('b@example.com', 'secret')).body.token;
      const me = await get('/users/me');
      expect(me).to.have.status(200);
      expect(me.body.email).to.equal('a@example.com');
    });

    it('signs out', async () => {
      const { token: temporary } = (await connect('a@example.com', 'pass:word')).body;
      expect(await get('/disconnect', temporary)).to.have.status(204);
      expect(await get('/users/me', temporary)).to.have.status(401);
      expect(await get('/disconnect', temporary)).to.have.status(401);
    });
  });

  describe('files', () => {
    let folder;
    let file;

    it('requires a token', async () => {
      const responses = await Promise.all([
        api().get('/users/me'),
        api().post('/files').send({ name: 'x', type: 'folder' }),
        api().get('/files'),
        api().get(`/files/${MISSING_ID}`),
        api().put(`/files/${MISSING_ID}/publish`),
        api().put(`/files/${MISSING_ID}/unpublish`),
      ]);
      responses.forEach((res) => expect(res).to.have.status(401));
    });

    it('creates a folder and a file inside it', async () => {
      let res = await upload({ name: 'docs', type: 'folder' });
      expect(res).to.have.status(201);
      expect(res.body).to.include({
        name: 'docs', type: 'folder', isPublic: false, parentId: 0,
      });
      folder = res.body;

      res = await upload({
        name: 'hello.txt', type: 'file', data: base64('Hello'), parentId: folder.id,
      });
      expect(res).to.have.status(201);
      expect(res.body.parentId).to.equal(folder.id);
      expect(res.body).to.not.have.property('localPath');
      file = res.body;
    });

    it('validates uploads', async () => {
      const cases = [
        [{ type: 'file', data: 'eA==' }, 'Missing name'],
        [{ name: 'x', type: 'other', data: 'eA==' }, 'Missing type'],
        [{ name: 'x', type: 'file' }, 'Missing data'],
        [{ name: 'x', type: 'folder', parentId: MISSING_ID }, 'Parent not found'],
        [{ name: 'x', type: 'folder', parentId: 'bad' }, 'Parent not found'],
        [{ name: 'x', type: 'folder', parentId: file.id }, 'Parent is not a folder'],
      ];
      for (const [body, error] of cases) {
        // eslint-disable-next-line no-await-in-loop
        const res = await upload(body);
        expect(res).to.have.status(400);
        expect(res.body).to.deep.equal({ error });
      }
      const res = await upload({ name: 'x', type: 'folder', parentId: folder.id }, otherToken);
      expect(res).to.have.status(400);
    });

    it('accepts uploads above 100 KB', async () => {
      const data = Buffer.alloc(300 * 1024, 'a').toString('base64');
      expect(await upload({ name: 'large.txt', type: 'file', data }, otherToken)).to.have.status(201);
    });

    it('shows a file only to its owner', async () => {
      const res = await get(`/files/${file.id}`);
      expect(res).to.have.status(200);
      expect(res.body).to.deep.equal(file);
      expect(await get(`/files/${file.id}`, otherToken)).to.have.status(404);
      expect(await get(`/files/${MISSING_ID}`)).to.have.status(404);
      expect(await get('/files/bad')).to.have.status(404);
    });

    it('lists only the files of the user, by folder', async () => {
      const names = async (url, as) => (await get(url, as)).body.map(({ name }) => name);
      expect(await names('/files')).to.deep.equal(['docs']);
      expect(await names('/files', otherToken)).to.deep.equal(['large.txt']);
      expect(await names(`/files?parentId=${folder.id}`)).to.deep.equal(['hello.txt']);
      expect(await names(`/files?parentId=${folder.id}`, otherToken)).to.deep.equal([]);
      expect(await names('/files?parentId=bad')).to.deep.equal([]);
    });

    it('returns 20 files per page', async () => {
      const { id: parentId } = (await upload({ name: 'many', type: 'folder' })).body;
      for (let i = 0; i < 25; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await upload({ name: `f${i}`, type: 'folder', parentId });
      }
      const first = (await get(`/files?parentId=${parentId}`)).body;
      const second = (await get(`/files?parentId=${parentId}&page=1`)).body;
      expect(first).to.have.lengthOf(20);
      expect(second.map(({ name }) => name)).to.deep.equal(['f20', 'f21', 'f22', 'f23', 'f24']);
      expect((await get(`/files?parentId=${parentId}&page=2`)).body).to.deep.equal([]);
    });

    it('publishes and unpublishes a file', async () => {
      const url = `/files/${file.id}/data`;
      expect(await api().get(url)).to.have.status(404);
      expect(await get(url, otherToken)).to.have.status(404);
      expect(await put(`/files/${file.id}/publish`, otherToken)).to.have.status(404);

      let res = await put(`/files/${file.id}/publish`);
      expect(res).to.have.status(200);
      expect(res.body.isPublic).to.equal(true);
      res = await api().get(url);
      expect(res).to.have.status(200);
      expect(res).to.have.header('content-type', 'text/plain; charset=utf-8');
      expect(res.text).to.equal('Hello');

      res = await put(`/files/${file.id}/unpublish`);
      expect(res.body.isPublic).to.equal(false);
      expect(await api().get(url)).to.have.status(404);
      expect((await get(url)).text).to.equal('Hello');
    });

    it('refuses contents for folders and unknown sizes', async () => {
      expect(await get(`/files/${folder.id}/data`)).to.have.status(400);
      expect(await get(`/files/${file.id}/data?size=42`)).to.have.status(400);
      expect(await get(`/files/${file.id}/data?size=100`)).to.have.status(404);
      expect(await get('/files/bad/data')).to.have.status(404);
    });

    it('creates the three thumbnails of an image', async () => {
      const sharp = require('sharp');
      const image = await sharp({
        create: {
          width: 800, height: 400, channels: 3, background: '#336699',
        },
      }).png().toBuffer();
      const { id } = (await upload({ name: 'photo.png', type: 'image', data: image.toString('base64') })).body;

      for (const size of [500, 250, 100]) {
        const url = `/files/${id}/data?size=${size}`;
        // eslint-disable-next-line no-await-in-loop
        await waitFor(async () => (await get(url)).status === 200);
        // eslint-disable-next-line no-await-in-loop
        const res = await get(url).buffer();
        expect(res).to.have.header('content-type', 'image/png');
        // eslint-disable-next-line no-await-in-loop
        expect((await sharp(res.body).metadata()).width).to.equal(size);
      }
    });
  });
});
