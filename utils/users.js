import { ObjectId } from 'mongodb';
import dbClient from './db';
import redisClient from './redis';

export const isValidId = (id) => typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id);

export const isValidUser = isValidId;

export const getIdAndKey = async (request) => {
  const token = request.header('X-Token');
  if (!token) return { userId: null, key: null };

  const key = `auth_${token}`;
  const userId = await redisClient.get(key);
  return { userId, key };
};

export const getCurrentUser = async (request) => {
  const { userId } = await getIdAndKey(request);
  if (!isValidUser(userId)) return null;
  return dbClient.users.findOne({ _id: ObjectId(userId) });
};
