export const ENVIRONMENT = {
  PORT: process.env.PORT || 5002,
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://13.140.254.208:27017/ananya-taxco',
  JWT_SECRET: process.env.JWT_SECRET || 'taxfiler_super_secret_jwt_key_2026',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  NOTIFICATION_EMAIL: process.env.NOTIFICATION_EMAIL || 'nexgengroup2026@gmail.com',
  SMTP_HOST: process.env.SMTP_HOST || 'smtppro.zoho.com',
  SMTP_PORT: parseInt(process.env.SMTP_PORT || '465', 10),
  SMTP_SECURE: process.env.SMTP_SECURE === 'true' || process.env.SMTP_PORT === '465' || !process.env.SMTP_PORT,
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || '',
  CORS_ORIGINS: ['http://localhost:3000', 'http://localhost:5173', 'http://localhost:3001', '*'],
};

