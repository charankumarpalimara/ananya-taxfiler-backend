import mongoose from 'mongoose';
import { ENVIRONMENT } from './environment.js';
import { Logger } from '../utils/logger.js';

let isConnected = false;

export const connectDatabase = async (): Promise<void> => {
  if (isConnected || mongoose.connection.readyState === 1) {
    isConnected = true;
    return;
  }

  try {
    mongoose.set('strictQuery', true);
    await mongoose.connect(ENVIRONMENT.MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });
    isConnected = true;
    Logger.info(`🍃 Connected to MongoDB successfully (DB: ${mongoose.connection.name})`);
    try {
      await mongoose.connection.collection('users').dropIndex('id_1');
    } catch (_) {
      // index does not exist or already dropped
    }
  } catch (error) {
    Logger.error('❌ MongoDB Connection Error:', error);
  }
};
