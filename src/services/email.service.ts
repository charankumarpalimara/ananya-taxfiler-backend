import nodemailer from 'nodemailer';
import { ENVIRONMENT } from '../config/environment.js';
import { Submission, Registration } from '../types/index.js';
import { Logger } from '../utils/logger.js';

export class EmailService {
  private static transporter = nodemailer.createTransport({
    host: ENVIRONMENT.SMTP_HOST,
    port: ENVIRONMENT.SMTP_PORT,
    secure: ENVIRONMENT.SMTP_SECURE,
    auth: ENVIRONMENT.SMTP_USER && ENVIRONMENT.SMTP_PASS ? {
      user: ENVIRONMENT.SMTP_USER,
      pass: ENVIRONMENT.SMTP_PASS,
    } : undefined,
  });

  public static async verifyConnection(): Promise<boolean> {
    if (!ENVIRONMENT.SMTP_USER || !ENVIRONMENT.SMTP_PASS) {
      Logger.info('ℹ️ Zoho Mail / SMTP credentials not fully configured in server/.env (SMTP_USER or SMTP_PASS missing). Email alerts will log to console.');
      return false;
    }
    try {
      await EmailService.transporter.verify();
      Logger.info(`✅ [Zoho Mail / SMTP] Successfully connected to ${ENVIRONMENT.SMTP_HOST}:${ENVIRONMENT.SMTP_PORT} as ${ENVIRONMENT.SMTP_USER}`);
      return true;
    } catch (error) {
      Logger.error(`❌ [Zoho Mail / SMTP] Connection failed for ${ENVIRONMENT.SMTP_HOST}:`, error);
      return false;
    }
  }

  public static async sendSubmissionNotification(submission: Submission): Promise<void> {
    try {
      if (!ENVIRONMENT.SMTP_USER || !ENVIRONMENT.SMTP_PASS) {
        Logger.info(`📧 [EMAIL NOTIFICATION LOG] New Submission Received for ${submission.clientName} (${submission.email}). (Configure Zoho SMTP in server/.env to enable live dispatch)`);
        return;
      }

      const servicesList = Array.isArray(submission.services)
        ? submission.services.join(', ')
        : submission.services || 'General Inquiry';

      const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; padding: 20px; background-color: #ffffff;">
          <h2 style="color: #123262; border-bottom: 2px solid #D48316; padding-bottom: 10px;">New Client Form Submission</h2>
          <p><strong>A new inquiry/booking has been submitted via the website:</strong></p>
          
          <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold; width: 35%;">Client Name:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${submission.clientName}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Email:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;"><a href="mailto:${submission.email}">${submission.email}</a></td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Phone:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${submission.phone || 'N/A'}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Language:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${submission.preferredLanguage || 'English'}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Scheduled Date:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${submission.scheduledDate || 'Not Scheduled'}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Scheduled Time:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${submission.scheduledTime || 'N/A'}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Services:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${servicesList}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Lead Source:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${submission.leadSource || 'Website Direct'}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Notes:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${submission.notes || 'None'}</td></tr>
          </table>

          <p style="margin-top: 20px; font-size: 12px; color: #777777;">
            Sent automatically by Ananya Tax Co Backend Server
          </p>
        </div>
      `;

      await EmailService.transporter.sendMail({
        from: `"Ananya Tax Co" <${ENVIRONMENT.SMTP_USER}>`,
        to: ENVIRONMENT.NOTIFICATION_EMAIL,
        subject: `New Ananya Tax Co Inquiry: ${submission.clientName}`,
        html: htmlContent,
      });

      Logger.info(`✉️ Email notification sent successfully to ${ENVIRONMENT.NOTIFICATION_EMAIL} for submission ${submission.id}`);
    } catch (error) {
      Logger.error('Failed to send submission email notification:', error);
    }
  }

  public static async sendRegistrationNotification(registration: Registration): Promise<void> {
    try {
      if (!ENVIRONMENT.SMTP_USER || !ENVIRONMENT.SMTP_PASS) {
        Logger.info(`📧 [EMAIL NOTIFICATION LOG] New Registration Received for ${registration.fullName} (${registration.email}). (Set SMTP_USER & SMTP_PASS in server/.env to enable live email delivery via SMTP)`);
        return;
      }

      const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; padding: 20px; background-color: #ffffff;">
          <h2 style="color: #123262; border-bottom: 2px solid #D48316; padding-bottom: 10px;">New Client Portal Registration</h2>
          <p><strong>A new user has registered for the client portal:</strong></p>
          
          <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold; width: 35%;">Client Name:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${registration.fullName}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Email:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;"><a href="mailto:${registration.email}">${registration.email}</a></td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Phone:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${registration.phone || 'N/A'}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Account Type:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${registration.accountType || 'Business Portal'}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #eeeeee; font-weight: bold;">Portal Status:</td><td style="padding: 8px; border-bottom: 1px solid #eeeeee;">${registration.portalStatus}</td></tr>
          </table>

          <p style="margin-top: 20px; font-size: 12px; color: #777777;">
            Sent automatically by Ananya Tax Co Backend Server
          </p>
        </div>
      `;

      await EmailService.transporter.sendMail({
        from: `"Ananya Tax Co" <${ENVIRONMENT.SMTP_USER}>`,
        to: ENVIRONMENT.NOTIFICATION_EMAIL,
        subject: `New Client Portal Signup: ${registration.fullName}`,
        html: htmlContent,
      });

      Logger.info(`✉️ Email notification sent successfully to ${ENVIRONMENT.NOTIFICATION_EMAIL} for registration ${registration.id}`);
    } catch (error) {
      Logger.error('Failed to send registration email notification:', error);
    }
  }

  public static async sendOtpEmail(
    email: string,
    otp: string,
    purpose: 'register' | 'login',
    name?: string
  ): Promise<void> {
    const actionLabel = purpose === 'register' ? 'Account Verification' : 'Portal Sign-In';
    const greeting = name ? `Hello ${name},` : 'Hello,';

    try {
      if (!ENVIRONMENT.SMTP_USER || !ENVIRONMENT.SMTP_PASS) {
        Logger.info(
          `📧 [OTP EMAIL LOG] ${actionLabel} OTP for ${email}: ${otp} (Configure Zoho SMTP in server/.env to enable live dispatch)`
        );
        return;
      }

      const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #EAE4D5; border-radius: 12px; overflow: hidden; background-color: #ffffff;">
          <div style="background-color: #123262; padding: 20px 24px; border-bottom: 3px solid #D48316;">
            <h2 style="margin: 0; color: #ffffff; font-size: 20px;">Ananya Tax Co</h2>
            <p style="margin: 4px 0 0; color: #F5B838; font-size: 12px; letter-spacing: 0.5px;">${actionLabel} Code</p>
          </div>
          <div style="padding: 24px; color: #1E293B;">
            <p style="margin: 0 0 12px; font-size: 14px;">${greeting}</p>
            <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.5; color: #475569;">
              Use the one-time verification code below to complete your ${purpose === 'register' ? 'account registration' : 'sign-in'} on the Ananya Tax Co client portal.
            </p>
            <div style="background-color: #FDFBF7; border: 1px dashed #D48316; border-radius: 10px; padding: 16px; text-align: center; margin-bottom: 20px;">
              <span style="font-family: monospace; font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #123262;">${otp}</span>
            </div>
            <p style="margin: 0; font-size: 12px; color: #64748B;">
              This code expires in <strong>10 minutes</strong>. If you did not request this code, you can safely ignore this email.
            </p>
          </div>
          <div style="background-color: #FDFBF7; padding: 12px 24px; border-top: 1px solid #EAE4D5; font-size: 11px; color: #64748B; text-align: center;">
            Sent automatically by Ananya Tax Co Client Portal
          </div>
        </div>
      `;

      await EmailService.transporter.sendMail({
        from: `"Ananya Tax Co" <${ENVIRONMENT.SMTP_USER}>`,
        to: email,
        subject: `${otp} is your Ananya Tax Co ${actionLabel} code`,
        html: htmlContent,
      });

      Logger.info(`✉️ OTP email sent successfully to ${email} (${purpose})`);
    } catch (error) {
      Logger.error(`Failed to send OTP email to ${email}:`, error);
      throw new Error('Failed to send OTP email. Please try again.');
    }
  }
}
