import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { UserModel } from '../../models/user.model.js';
import { RegistrationModel } from '../../models/registration.model.js';
import { SubmissionModel } from '../../models/submission.model.js';
import { ReferralModel } from '../../models/referral.model.js';
import { OtpModel } from '../../models/otp.model.js';
import { EmailService } from '../../services/email.service.js';
import { ApiResponse } from '../../utils/apiResponse.js';
import { ENVIRONMENT } from '../../config/environment.js';

const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes

const generateOtpCode = (): string =>
  String(Math.floor(100000 + Math.random() * 900000));

export const sendOtp = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, purpose, fullName } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    if (!normalizedEmail || !/\S+@\S+\.\S+/.test(normalizedEmail)) {
      ApiResponse.error(res, 'Please enter a valid email address', 400);
      return;
    }

    if (purpose !== 'register' && purpose !== 'login') {
      ApiResponse.error(res, 'Invalid OTP purpose', 400);
      return;
    }

    const existingUser = await UserModel.findOne({ email: normalizedEmail });

    if (purpose === 'register' && existingUser) {
      ApiResponse.error(res, 'An account with this email already exists. Please log in.', 400);
      return;
    }

    if (purpose === 'login' && !existingUser) {
      ApiResponse.error(res, 'No account found with this email. Please register first.', 404);
      return;
    }

    const otp = generateOtpCode();
    const otpHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS);

    await OtpModel.deleteMany({ email: normalizedEmail, purpose });
    await OtpModel.create({ email: normalizedEmail, otpHash, purpose, expiresAt });

    await EmailService.sendOtpEmail(
      normalizedEmail,
      otp,
      purpose,
      fullName || existingUser?.fullName
    );

    ApiResponse.success(
      res,
      { email: normalizedEmail, purpose, expiresInSeconds: OTP_EXPIRY_MS / 1000 },
      `Verification code sent to ${normalizedEmail}`
    );
  } catch (error: any) {
    ApiResponse.error(res, error.message || 'Failed to send verification code', 500);
  }
};

export const generateReferralCode = (): string => {
  const year = new Date().getFullYear();
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  return `IRS-${year}-${randomNum}`;
};

export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const { firstName, lastName, fullName, email, password, mobile, phone, referralBy, otp } = req.body;

    if (!email) {
      ApiResponse.error(res, 'Email is required', 400);
      return;
    }

    if (!otp || !String(otp).trim()) {
      ApiResponse.error(res, 'Verification OTP is required', 400);
      return;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existingUser = await UserModel.findOne({ email: normalizedEmail });
    if (existingUser) {
      ApiResponse.error(res, 'User with this email already exists', 400);
      return;
    }

    const otpRecord = await OtpModel.findOne({
      email: normalizedEmail,
      purpose: 'register',
    }).sort({ createdAt: -1 });

    if (!otpRecord || otpRecord.expiresAt < new Date()) {
      ApiResponse.error(res, 'OTP has expired. Please request a new code.', 400);
      return;
    }

    const isOtpValid = await bcrypt.compare(String(otp).trim(), otpRecord.otpHash);
    if (!isOtpValid) {
      ApiResponse.error(res, 'Invalid verification code. Please try again.', 400);
      return;
    }

    await OtpModel.deleteMany({ email: normalizedEmail, purpose: 'register' });

    const rawPassword = password ? String(password) : crypto.randomBytes(24).toString('hex');
    const hashedPassword = await bcrypt.hash(rawPassword, 10);
    const referralId = generateReferralCode();
    const computedName = fullName || `${firstName || ''} ${lastName || ''}`.trim() || 'Tax Filer User';

    const newUser = await UserModel.create({
      firstName: firstName || '',
      lastName: lastName || '',
      fullName: computedName,
      email: email.toLowerCase(),
      password: hashedPassword,
      mobile: mobile || phone || '',
      phone: phone || mobile || '',
      referralId,
      referralBy: referralBy || '',
      role: 'user',
      portalStatus: 'Active',
      accountType: 'Individual Tax Filer',
    });

    if (referralBy) {
      const inviter = await UserModel.findOne({ referralId: referralBy });
      if (inviter) {
        await ReferralModel.create({
          user: inviter._id,
          referredName: computedName,
          referredEmail: email.toLowerCase(),
          status: 'active',
          referralStatus: 'completed',
          rewardAmount: 50,
          rewardStatus: 'pending',
          referralCodeUsed: referralBy,
        });
      }
    }

    // Sync to RegistrationModel for Admin Portal directory visibility
    try {
      await RegistrationModel.findOneAndUpdate(
        { email: email.toLowerCase() },
        {
          $setOnInsert: {
            id: newUser.id || `reg_${Date.now()}`,
            firstName: newUser.firstName,
            lastName: newUser.lastName,
            fullName: newUser.fullName,
            email: newUser.email,
            password: hashedPassword,
            phone: newUser.phone,
            portalStatus: 'Active',
            accountType: newUser.accountType || 'Individual Tax Filer',
            createdAt: new Date().toISOString(),
            lastLogin: new Date().toISOString(),
          },
        },
        { upsert: true, new: true }
      );
    } catch {
      // Non-fatal sync
    }

    const token = jwt.sign(
      { id: newUser._id, email: newUser.email, role: newUser.role, fullName: newUser.fullName },
      ENVIRONMENT.JWT_SECRET,
      { expiresIn: ENVIRONMENT.JWT_EXPIRES_IN as any }
    );

    const userObj = newUser.toObject();
    delete (userObj as any).password;

    ApiResponse.success(
      res,
      {
        token,
        user: userObj,
      },
      'User registered successfully',
      201
    );
  } catch (error: any) {
    ApiResponse.error(res, error.message || 'Registration failed', 500);
  }
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      ApiResponse.error(res, 'Email and password are required', 400);
      return;
    }

    const user = await UserModel.findOne({ email: email.toLowerCase() });
    if (!user) {
      ApiResponse.error(res, 'Invalid credentials', 401);
      return;
    }

    const isMatch = await bcrypt.compare(password, user.password || '');
    if (!isMatch) {
      ApiResponse.error(res, 'Invalid credentials', 401);
      return;
    }

    user.lastLogin = new Date().toISOString();
    await user.save();

    const token = jwt.sign(
      { id: user._id, email: user.email, role: user.role, fullName: user.fullName },
      ENVIRONMENT.JWT_SECRET,
      { expiresIn: ENVIRONMENT.JWT_EXPIRES_IN as any }
    );

    const userObj = user.toObject();
    delete (userObj as any).password;

    ApiResponse.success(
      res,
      {
        token,
        user: userObj,
      },
      'Login successful'
    );
  } catch (error: any) {
    ApiResponse.error(res, error.message || 'Login failed', 500);
  }
};

export const loginWithOtp = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, otp } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    if (!normalizedEmail || !otp || !String(otp).trim()) {
      ApiResponse.error(res, 'Email and verification OTP are required', 400);
      return;
    }

    const user = await UserModel.findOne({ email: normalizedEmail });
    if (!user) {
      ApiResponse.error(res, 'No account found with this email', 404);
      return;
    }

    const otpRecord = await OtpModel.findOne({
      email: normalizedEmail,
      purpose: 'login',
    }).sort({ createdAt: -1 });

    if (!otpRecord || otpRecord.expiresAt < new Date()) {
      ApiResponse.error(res, 'OTP has expired. Please request a new code.', 400);
      return;
    }

    const isOtpValid = await bcrypt.compare(String(otp).trim(), otpRecord.otpHash);
    if (!isOtpValid) {
      ApiResponse.error(res, 'Invalid verification code. Please try again.', 400);
      return;
    }

    await OtpModel.deleteMany({ email: normalizedEmail, purpose: 'login' });

    user.lastLogin = new Date().toISOString();
    await user.save();

    const token = jwt.sign(
      { id: user._id, email: user.email, role: user.role, fullName: user.fullName },
      ENVIRONMENT.JWT_SECRET,
      { expiresIn: ENVIRONMENT.JWT_EXPIRES_IN as any }
    );

    const userObj = user.toObject();
    delete (userObj as any).password;

    ApiResponse.success(
      res,
      {
        token,
        user: userObj,
      },
      'Login successful'
    );
  } catch (error: any) {
    ApiResponse.error(res, error.message || 'OTP login failed', 500);
  }
};

export const consultationcreate = async (req: Request, res: Response): Promise<void> => {
  try {
    const { firstName, lastName, clientName, email, phone, services, notes, preferredLanguage } = req.body;

    const nameToUse = clientName || `${firstName || ''} ${lastName || ''}`.trim() || 'Consultation Lead';

    const submission = await SubmissionModel.create({
      id: `SUB-${Date.now()}`,
      type: 'consultation',
      firstName: firstName || '',
      lastName: lastName || '',
      clientName: nameToUse,
      email: email || '',
      phone: phone || '',
      preferredLanguage: preferredLanguage || 'English',
      services: Array.isArray(services) ? services : services ? [services] : ['General Tax Consultation'],
      notes: notes || '',
      status: 'New',
      createdAt: new Date().toISOString(),
    });

    ApiResponse.success(res, submission, 'Consultation request submitted successfully', 201);
  } catch (error: any) {
    ApiResponse.error(res, error.message || 'Failed to submit consultation request', 500);
  }
};
