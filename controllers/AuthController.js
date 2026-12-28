import { v4 as uuidv4 } from 'uuid';
import redisClient from '../utils/redis';
import dbClient from '../utils/db';
import { verifyPassword } from '../utils/password';
import { getIdAndKey } from '../utils/users';

const TOKEN_DURATION = 60 * 60 * 24;

const readCredentials = (request) => {
  const [scheme, encoded] = (request.header('Authorization') || '').split(' ');
  if (scheme !== 'Basic' || !encoded) return null;

  const decoded = Buffer.from(encoded, 'base64').toString();
  const separator = decoded.indexOf(':');
  if (separator < 1) return null;
  return { email: decoded.slice(0, separator), password: decoded.slice(separator + 1) };
};

class AuthController {
  static async getConnect(request, response) {
    const credentials = readCredentials(request);
    if (!credentials) return response.status(401).json({ error: 'Unauthorized' });

    const user = await dbClient.getUser({ email: credentials.email });
    if (!user || !(await verifyPassword(credentials.password, user.password))) {
      return response.status(401).json({ error: 'Unauthorized' });
    }

    const token = uuidv4();
    await redisClient.set(`auth_${token}`, user._id.toString(), TOKEN_DURATION);
    return response.status(200).json({ token });
  }

  static async getDisconnect(request, response) {
    const { userId, key } = await getIdAndKey(request);
    if (!userId) return response.status(401).json({ error: 'Unauthorized' });

    await redisClient.del(key);
    return response.status(204).end();
  }
}

export default AuthController;
