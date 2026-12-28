import dbClient from '../utils/db';
import { hashPassword } from '../utils/password';
import { userQueue } from '../utils/queues';
import { getCurrentUser } from '../utils/users';

class UsersController {
  static async postNew(request, response) {
    const { email, password } = request.body;
    if (!email || typeof email !== 'string') return response.status(400).json({ error: 'Missing email' });
    if (!password || typeof password !== 'string') return response.status(400).json({ error: 'Missing password' });

    if (await dbClient.getUser({ email })) return response.status(400).json({ error: 'Already exist' });

    const { insertedId } = await dbClient.users.insertOne({
      email,
      password: await hashPassword(password),
    });
    await userQueue.add({ userId: insertedId.toString() });
    return response.status(201).json({ id: insertedId, email });
  }

  static async getMe(request, response) {
    const user = await getCurrentUser(request);
    if (!user) return response.status(401).json({ error: 'Unauthorized' });
    return response.status(200).json({ id: user._id, email: user.email });
  }
}

export default UsersController;
