import redisClient from '../utils/redis';
import dbClient from '../utils/db';

class AppController {
  static async getStatus(request, response) {
    return response.status(200).send({
      redis: redisClient.isAlive(),
      db: dbClient.isAlive(),
    });
  }

  static async getStats(request, response) {
    const [users, files] = await Promise.all([dbClient.nbUsers(), dbClient.nbFiles()]);
    return response.status(200).send({ users, files });
  }
}

export default AppController;
