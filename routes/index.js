import express from 'express';
import AppController from '../controllers/AppController';
import UsersController from '../controllers/UsersController';
import AuthController from '../controllers/AuthController';
import FilesController from '../controllers/FilesController';

const router = express.Router();

// Express 4 does not catch errors from async functions, so pass them on.
const handle = (action) => (request, response, next) => action(request, response).catch(next);

const routeController = (app) => {
  app.use('/', router);

  router.get('/status', handle(AppController.getStatus));
  router.get('/stats', handle(AppController.getStats));

  router.post('/users', handle(UsersController.postNew));
  router.get('/users/me', handle(UsersController.getMe));

  router.get('/connect', handle(AuthController.getConnect));
  router.get('/disconnect', handle(AuthController.getDisconnect));

  router.post('/files', handle(FilesController.postUpload));
  router.get('/files', handle(FilesController.getIndex));
  router.get('/files/:id', handle(FilesController.getShow));
  router.put('/files/:id/publish', handle(FilesController.putPublish));
  router.put('/files/:id/unpublish', handle(FilesController.putUnpublish));
  router.get('/files/:id/data', handle(FilesController.getFile));
};

export default routeController;
