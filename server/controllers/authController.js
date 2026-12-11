const mongoose = require('mongoose');
const User = require('../models/User');
const Store = require('../models/Store');
const Coupon = require('../models/Coupon');
const PlatformSetting = require('../models/PlatformSetting');
const jwt = require('jsonwebtoken');
const { mockUsers, mockStores, mockCoupons, mockSettings } = require('../config/mockStore');
const { uploadToS3 } = require('../config/s3');
const { createNotification } = require('./notificationController');

// Helper to generate JWT token
const sendTokenResponse = (user, statusCode, res, extraData = {}) => {
  const token = jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET || 'secret',
    { expiresIn: process.env.JWT_EXPIRE || '30d' }
  );

  res.status(statusCode).json({
    success: true,
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      avatar: user.avatar,
      referralCode: user.referralCode,
      walletBalance: user.walletBalance,
      address: user.address || '',
      savedAddresses: user.savedAddresses || [],
      preferences: user.preferences || { emailNotifications: true, smsUpdates: true, promoAlerts: false },
      store: user.store,
      emailVerified: user.emailVerified || false,
      documentUrl: user.documentUrl || user.panDocument || user.aadhaarDocument || '',
      documentType: user.documentType || '',
      documentOriginalName: user.documentOriginalName || '',
      aadhaarNumber: user.aadhaarNumber || '',
      aadhaarDocument: user.aadhaarDocument || '',
      panNumber: user.panNumber || '',
      panDocument: user.panDocument || '',
    },
    ...extraData,
  });
};

const { sendEmail, getOtpEmailTemplate } = require('../utils/sendEmail');

// In-memory OTP storage for rapid verification & mock fallback
const otpStore = new Map();

// @desc    Send 6-Digit Email Verification OTP
// @route   POST /api/auth/send-otp
// @access  Public
exports.sendEmailOtp = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email || !email.includes('@')) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

    otpStore.set(email.toLowerCase(), { otp, expiresAt, verified: false });

    // In live DB mode or mock mode, also save to User record if user already exists
    if (mongoose.connection.readyState === 1) {
      await User.findOneAndUpdate(
        { email: email.toLowerCase() },
        { emailOtp: otp, emailOtpExpires: new Date(expiresAt) }
      );
    } else {
      const mockU = mockUsers.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if (mockU) {
        mockU.emailOtp = otp;
        mockU.emailOtpExpires = expiresAt;
      }
    }

    console.log(`[Amezon Auth] OTP for ${email}: ${otp}`);

    // Send email via Nodemailer App Password Connection
    let emailSent = false;
    let mailErrorMessage = '';
    try {
      const emailResult = await sendEmail({
        to: email.toLowerCase(),
        subject: `Your SR Marketplace Verification Code: ${otp}`,
        text: `Your 6-digit verification code is: ${otp}. It expires in 10 minutes.`,
        html: getOtpEmailTemplate(otp, email.toLowerCase()),
      });
      emailSent = emailResult?.success === true;
    } catch (mailErr) {
      mailErrorMessage = mailErr.message;
      console.warn(`[Nodemailer Dispatch Note] Could not send live email: ${mailErr.message}`);
    }

    if (!emailSent) {
      console.error(`[Amezon Auth Error] Failed to send email to ${email}: ${mailErrorMessage}`);
      const isBadCreds = mailErrorMessage?.includes('535') || mailErrorMessage?.includes('BadCredentials');

      // In development mode, log OTP to server terminal so developer is aware
      if (process.env.NODE_ENV === 'development') {
        console.log(`\n======================================================`);
        console.log(`[Amezon Auth] Verification OTP for ${email}: ${otp}`);
        console.log(`(Email dispatch status: ${mailErrorMessage})`);
        console.log(`======================================================\n`);
        return res.status(200).json({
          success: true,
          emailSent: false,
          message: isBadCreds
            ? 'Gmail rejected App Password (BadCredentials). Check credentials.'
            : `Verification email failed: ${mailErrorMessage}`,
        });
      }

      return res.status(500).json({
        success: false,
        emailSent: false,
        message: isBadCreds
          ? 'Gmail rejected EMAIL_PASS (BadCredentials / Invalid App Password). Please generate a new 16-character App Password at https://myaccount.google.com/apppasswords.'
          : `Failed to send verification email: ${mailErrorMessage || 'Please verify email configuration'}`,
      });
    }

    res.status(200).json({
      success: true,
      emailSent: true,
      message: `A 6-digit verification code has been dispatched to ${email}`,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Verify 6-Digit Email Verification OTP
// @route   POST /api/auth/verify-otp
// @access  Public
exports.verifyEmailOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'Email and verification code are required' });
    }

    const record = otpStore.get(email.toLowerCase());
    const isValidMemory = record && record.otp === otp.trim() && record.expiresAt > Date.now();

    let isValidDb = false;
    let verifiedUser = null;

    if (mongoose.connection.readyState === 1) {
      const user = await User.findOne({ email: email.toLowerCase() });
      if (user && ((user.emailOtp === otp.trim() && user.emailOtpExpires > new Date()) || isValidMemory)) {
        isValidDb = true;
        user.emailVerified = true;
        user.emailOtp = null;
        user.emailOtpExpires = null;
        await user.save();
        verifiedUser = user;
      }
    } else {
      const mockU = mockUsers.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if (mockU && (isValidMemory || (mockU.emailOtp === otp.trim() && mockU.emailOtpExpires > Date.now()))) {
        isValidDb = true;
        mockU.emailVerified = true;
        mockU.emailOtp = null;
        mockU.emailOtpExpires = null;
        verifiedUser = mockU;
      }
    }

    if (!isValidMemory && !isValidDb) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification code. Please request a new one.',
      });
    }

    if (record) {
      record.verified = true;
    }

    if (verifiedUser) {
      return sendTokenResponse(verifiedUser, 200, res, {
        message: 'Email address verified successfully!',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Email address verified successfully!',
      user: verifiedUser,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Upload document standalone to AWS S3
// @route   POST /api/auth/upload-document
// @access  Public
exports.uploadDocumentStandalone = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No document file provided' });
    }

    const uploadResult = await uploadToS3(
      req.file.buffer,
      'amezon_documents',
      req.file.originalname,
      req.file.mimetype
    );

    res.status(200).json({
      success: true,
      documentUrl: uploadResult.secure_url,
      documentPublicId: uploadResult.key,
      documentKey: uploadResult.key,
      downloadUrl: `/api/files/download?key=${encodeURIComponent(uploadResult.key)}`,
      documentOriginalName: req.file.originalname,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Register new user (Customer or Merchant)
// @route   POST /api/auth/register
// @access  Public
exports.register = async (req, res, next) => {
  try {
    const {
      name,
      email,
      password,
      role = 'customer',
      phone,
      referralCode,
      documentType,
      aadhaarNumber,
      panNumber,
    } = req.body;

    if (!email || !String(email).includes('@')) {
      return res.status(400).json({ success: false, message: 'Valid email address is required' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const isLiveDb = mongoose.connection.readyState === 1;

    const isAccountBlockedFromReregister = (userRec, storeRec) => {
      if (!userRec) return false;
      if (userRec.emailVerified === true) return true;
      if (
        storeRec &&
        (storeRec.status === 'active' ||
          storeRec.status === 'pending_admin_approval' ||
          Number(storeRec.enrollmentFeePaid || 0) > 0 ||
          Boolean(storeRec.feePaidAt))
      ) {
        return true;
      }
      return false;
    };

    // Check existing account BEFORE KYC file checks / S3 uploads:
    // - Verified or paid/active accounts cannot re-register.
    // - Unverified accounts (OTP not yet completed) are allowed to resume/update and receive a fresh OTP.
    let existingUser = null;
    let existingStore = null;

    if (isLiveDb) {
      existingUser = await User.findOne({ email: cleanEmail });
      if (existingUser?.store) {
        existingStore = await Store.findById(existingUser.store);
      }
      if (isAccountBlockedFromReregister(existingUser, existingStore)) {
        return res.status(400).json({
          success: false,
          message: 'An account with this email already exists. Please sign in instead.',
        });
      }
    } else {
      existingUser = mockUsers.find((u) => u.email.toLowerCase() === cleanEmail) || null;
      if (existingUser?.store) {
        existingStore = mockStores.find((s) => s._id === existingUser.store) || null;
      }
      if (isAccountBlockedFromReregister(existingUser, existingStore)) {
        return res.status(400).json({
          success: false,
          message: 'An account with this email already exists. Please sign in instead.',
        });
      }
    }

    // Clean numbers
    const cleanAadhaarNumber = aadhaarNumber ? String(aadhaarNumber).replace(/\s/g, '').trim() : '';
    const cleanPanNumber = panNumber ? String(panNumber).trim().toUpperCase() : '';

    // Extract uploaded files from req.files or req.file
    const aadhaarFile = req.files?.aadhaar?.[0] || null;
    const panFile = req.files?.pan?.[0] || null;
    const genericDocFile = req.files?.document?.[0] || req.file || null;
    const avatarFile = req.files?.avatar?.[0] || req.files?.profilePic?.[0] || null;

    const priorAadhaarDoc = existingUser?.aadhaarDocument || '';
    const priorPanDoc = existingUser?.panDocument || '';

    // Document Validation: Only Merchants require KYC documents and numbers!
    if (role === 'vendor') {
      if (!cleanAadhaarNumber || cleanAadhaarNumber.length !== 12) {
        return res.status(400).json({
          success: false,
          message: 'Please enter a valid 12-digit Aadhaar Number.',
        });
      }
      if (!cleanPanNumber || cleanPanNumber.length !== 10) {
        return res.status(400).json({
          success: false,
          message: 'Please enter a valid 10-character PAN Number (e.g. ABCDE1234F).',
        });
      }
      if (!aadhaarFile && !req.body.aadhaarDocument && !priorAadhaarDoc) {
        return res.status(400).json({
          success: false,
          message: 'Aadhaar Card document upload is mandatory for Merchant / Seller registration.',
        });
      }
      if (!panFile && !req.body.panDocument && !priorPanDoc) {
        return res.status(400).json({
          success: false,
          message: 'PAN Card document upload is mandatory for Merchant / Seller registration.',
        });
      }
    }

    let aadhaarDocument = req.body.aadhaarDocument || priorAadhaarDoc || '';
    let aadhaarPublicId = req.body.aadhaarPublicId || existingUser?.aadhaarPublicId || '';
    let panDocument = req.body.panDocument || priorPanDoc || '';
    let panPublicId = req.body.panPublicId || existingUser?.panPublicId || '';
    let documentUrl = req.body.documentUrl || existingUser?.documentUrl || '';
    let documentPublicId = req.body.documentPublicId || existingUser?.documentPublicId || '';
    let avatarUrl = req.body.avatar || existingUser?.avatar || '';

    // Upload Profile Picture / Avatar if provided during registration
    if (avatarFile) {
      try {
        console.log(`[Amezon Auth] Uploading Profile Picture to S3: ${avatarFile.originalname} (${avatarFile.size} bytes)`);
        const uploadResult = await uploadToS3(
          avatarFile.buffer,
          'amezon_avatars',
          avatarFile.originalname,
          avatarFile.mimetype
        );
        avatarUrl = uploadResult.secure_url || '';
        console.log(`[Amezon Auth] Profile Picture uploaded: ${avatarUrl}`);
      } catch (err) {
        console.warn('[S3 Profile Picture Note]', err.message);
        avatarUrl = `data:${avatarFile.mimetype};base64,${avatarFile.buffer.toString('base64')}`;
      }
    }

    // Upload Aadhaar to AWS S3
    if (aadhaarFile) {
      try {
        console.log(`[Amezon Auth] Uploading Aadhaar to S3: ${aadhaarFile.originalname} (${aadhaarFile.size} bytes)`);
        const uploadResult = await uploadToS3(
          aadhaarFile.buffer,
          'amezon_documents',
          aadhaarFile.originalname,
          aadhaarFile.mimetype
        );
        aadhaarDocument = uploadResult.secure_url || '';
        aadhaarPublicId = uploadResult.key || '';
        console.log(`[Amezon Auth] Aadhaar uploaded: ${aadhaarDocument}`);
      } catch (err) {
        console.error('[S3 Aadhaar Upload Error]', err);
        return res.status(500).json({
          success: false,
          message: 'Failed to upload Aadhaar card to AWS S3: ' + err.message,
        });
      }
    }

    // Upload PAN to AWS S3
    if (panFile) {
      try {
        console.log(`[Amezon Auth] Uploading PAN to S3: ${panFile.originalname} (${panFile.size} bytes)`);
        const uploadResult = await uploadToS3(
          panFile.buffer,
          'amezon_documents',
          panFile.originalname,
          panFile.mimetype
        );
        panDocument = uploadResult.secure_url || '';
        panPublicId = uploadResult.key || '';
        console.log(`[Amezon Auth] PAN uploaded: ${panDocument}`);
      } catch (err) {
        console.error('[S3 PAN Upload Error]', err);
        return res.status(500).json({
          success: false,
          message: 'Failed to upload PAN card to AWS S3: ' + err.message,
        });
      }
    }

    // Fallback or generic document
    if (genericDocFile && !documentUrl) {
      try {
        const uploadResult = await uploadToS3(
          genericDocFile.buffer,
          'amezon_documents',
          genericDocFile.originalname,
          genericDocFile.mimetype
        );
        documentUrl = uploadResult.secure_url || '';
        documentPublicId = uploadResult.key || '';
      } catch (s3Err) {
        console.warn('[S3 generic doc upload note]', s3Err.message);
      }
    }

    // Primary document URL reference
    if (!documentUrl) {
      documentUrl = panDocument || aadhaarDocument || '';
    }

    const myReferralCode =
      role === 'vendor'
        ? `VEND-${Math.random().toString(36).substring(2, 8).toUpperCase()}`
        : `CUST-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    // Check if email was OTP-verified
    const otpRecord = otpStore.get(cleanEmail);
    const isEmailVerified = otpRecord?.verified === true;

    // Check in-memory mock fallback
    if (!isLiveDb) {
      // Check referral code
      let referredBy = existingUser?.referredBy || null;
      if (referralCode && referralCode.trim()) {
        const referrer = mockUsers.find(
          (u) => u.referralCode && u.referralCode.toUpperCase() === referralCode.trim().toUpperCase()
        );
        if (referrer) {
          referredBy = referrer._id;
        }
      }

      if (existingUser) {
        existingUser.name = name || existingUser.name;
        existingUser.role = role;
        existingUser.phone = phone || '';
        existingUser.referredBy = referredBy;
        existingUser.emailVerified = false;
        existingUser.avatar = avatarUrl || existingUser.avatar || '';
        existingUser.aadhaarNumber = cleanAadhaarNumber;
        existingUser.aadhaarDocument = aadhaarDocument;
        existingUser.aadhaarPublicId = aadhaarPublicId;
        existingUser.panNumber = cleanPanNumber;
        existingUser.panDocument = panDocument;
        existingUser.panPublicId = panPublicId;
        existingUser.documentUrl = documentUrl;
        existingUser.documentPublicId = documentPublicId;
        existingUser.documentType = role === 'vendor' ? 'Aadhaar + PAN' : '';
        if (!existingUser.referralCode || (role === 'vendor' && existingUser.referralCode.startsWith('CUST-'))) {
          existingUser.referralCode = myReferralCode;
        }

        if (role === 'vendor') {
          if (existingStore) {
            existingStore.storeName = req.body.storeName || existingStore.storeName || `${existingUser.name}'s Official Store`;
            existingStore.phone = phone || existingStore.phone || '';
            existingStore.documents = {
              aadhaarNumber: cleanAadhaarNumber,
              aadhaarDocument,
              panNumber: cleanPanNumber,
              panDocument,
            };
            existingStore.referralCodeUsed = referralCode ? referralCode.trim().toUpperCase() : existingStore.referralCodeUsed || '';
            existingStore.status = 'pending_payment';
            existingStore.enrollmentFeePaid = 0;
          } else {
            const newStore = {
              _id: `store_${Date.now()}`,
              vendor: existingUser._id,
              storeName: req.body.storeName || `${existingUser.name}'s Official Store`,
              category: 'General',
              description: 'Official verified merchant on SR Marketplace',
              phone: phone || '',
              email: cleanEmail,
              documents: {
                aadhaarNumber: cleanAadhaarNumber,
                aadhaarDocument,
                panNumber: cleanPanNumber,
                panDocument,
              },
              referralCodeUsed: referralCode ? referralCode.trim().toUpperCase() : '',
              status: 'pending_payment',
              enrollmentFeePaid: 0,
              createdAt: new Date(),
            };
            mockStores.unshift(newStore);
            existingUser.store = newStore._id;
          }
        } else if (existingStore && existingStore.status === 'pending_payment' && !existingStore.enrollmentFeePaid) {
          const storeIdx = mockStores.findIndex((s) => s._id === existingStore._id);
          if (storeIdx !== -1) mockStores.splice(storeIdx, 1);
          existingUser.store = null;
        }

        const registrationOtp = Math.floor(100000 + Math.random() * 900000).toString();
        const expiresAt = Date.now() + 10 * 60 * 1000;
        otpStore.set(cleanEmail, { otp: registrationOtp, expiresAt, verified: false });
        existingUser.emailOtp = registrationOtp;
        existingUser.emailOtpExpires = expiresAt;

        sendEmail({
          to: cleanEmail,
          subject: `Your SR Marketplace Verification Code: ${registrationOtp}`,
          text: `Your 6-digit verification code is: ${registrationOtp}. It expires in 10 minutes.`,
          html: getOtpEmailTemplate(registrationOtp, cleanEmail),
        }).catch((mailErr) => {
          console.warn(`[Amezon Auth Note] Email dispatch: ${mailErr.message}`);
        });

        console.log(`\n======================================================`);
        console.log(`[Amezon Auth] Resumed Unverified OTP for ${role} ${cleanEmail}: ${registrationOtp}`);
        console.log(`======================================================\n`);

        return sendTokenResponse(existingUser, 200, res, {
          otpSent: true,
          resumedUnverified: true,
        });
      }

      let newStore = null;
      if (role === 'vendor') {
        newStore = {
          _id: `store_${Date.now()}`,
          vendor: `user_${Date.now()}`,
          storeName: req.body.storeName || `${name}'s Official Store`,
          category: 'General',
          description: 'Official verified merchant on SR Marketplace',
          phone: phone || '',
          email: cleanEmail,
          documents: {
            aadhaarNumber: cleanAadhaarNumber,
            aadhaarDocument,
            panNumber: cleanPanNumber,
            panDocument,
          },
          referralCodeUsed: referralCode ? referralCode.trim().toUpperCase() : '',
          status: 'pending_payment',
          enrollmentFeePaid: 0,
          createdAt: new Date(),
        };
        mockStores.unshift(newStore);
      }

      const newUser = {
        _id: `user_${Date.now()}`,
        name,
        email: cleanEmail,
        role,
        phone: phone || '',
        referralCode: myReferralCode,
        referredBy,
        walletBalance: 0,
        store: newStore ? newStore._id : null,
        emailVerified: isEmailVerified,
        avatar: avatarUrl || '',
        aadhaarNumber: cleanAadhaarNumber,
        aadhaarDocument,
        aadhaarPublicId,
        panNumber: cleanPanNumber,
        panDocument,
        panPublicId,
        documentUrl,
        documentPublicId,
        documentType: role === 'vendor' ? 'Aadhaar + PAN' : '',
      };
      if (newStore) newStore.vendor = newUser._id;

      let registrationOtp = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = Date.now() + 10 * 60 * 1000;
      otpStore.set(cleanEmail, { otp: registrationOtp, expiresAt, verified: false });
      newUser.emailOtp = registrationOtp;
      newUser.emailOtpExpires = expiresAt;

      sendEmail({
        to: email.toLowerCase(),
        subject: `Your SR Marketplace Verification Code: ${registrationOtp}`,
        text: `Your 6-digit verification code is: ${registrationOtp}. It expires in 10 minutes.`,
        html: getOtpEmailTemplate(registrationOtp, email.toLowerCase()),
      }).catch((mailErr) => {
        console.warn(`[Amezon Auth Note] Email dispatch: ${mailErr.message}`);
      });

      console.log(`\n======================================================`);
      console.log(`[Amezon Auth] OTP for ${role} ${email}: ${registrationOtp}`);
      console.log(`======================================================\n`);

      // Customer Referral Coupon Awarding in Mock Mode
      if (referredBy && role === 'customer') {
        const referrerUser = mockUsers.find((u) => u._id === referredBy);
        const refDiscount = mockSettings.customerReferralDiscountAmount || 100;
        const refMinSpend = mockSettings.customerReferralMinSpend || 499;
        const refCode = `REF${refDiscount}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
        if (Array.isArray(mockCoupons)) {
          mockCoupons.push({
            _id: `cpn_ref_${Date.now()}`,
            code: refCode,
            discountType: 'flat',
            discountAmount: refDiscount,
            minOrderAmount: refMinSpend,
            assignedTo: referredBy,
            isReferralReward: true,
            referredUser: newUser._id,
            description: `₹${refDiscount} Referral Reward Voucher! Your friend ${newUser.name} joined the platform`,
            badge: 'Referral Reward Voucher',
            isActive: true,
            expiresAt: new Date(Date.now() + 60 * 86400000),
          });
        }
        createNotification({
          recipient: referredBy,
          role: 'customer',
          type: 'customer_referral',
          title: '🎟️ Referral Voucher Earned!',
          message: `Your friend ${newUser.name} joined! You received a ₹${refDiscount} discount voucher (${refCode}).`,
          link: '/profile',
          metadata: { couponCode: refCode, discountAmount: refDiscount },
        }).catch(() => {});

        // Welcome voucher for new customer
        const welcomeCode = `WELCOME100-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
        if (Array.isArray(mockCoupons)) {
          mockCoupons.push({
            _id: `cpn_wel_${Date.now()}`,
            code: welcomeCode,
            discountType: 'flat',
            discountAmount: 100,
            minOrderAmount: 299,
            assignedTo: newUser._id,
            isReferralReward: false,
            description: `Welcome ₹100 Gift Voucher for joining via referral invite from ${referrerUser?.name || 'a friend'}!`,
            badge: 'Welcome Gift Voucher',
            isActive: true,
            expiresAt: new Date(Date.now() + 30 * 86400000),
          });
        }
        createNotification({
          recipient: newUser._id,
          role: 'customer',
          type: 'customer_referral',
          title: '🎉 Welcome ₹100 Discount Voucher!',
          message: `Welcome to SR Marketplace! Use coupon code ${welcomeCode} on orders above ₹299.`,
          link: '/products',
          metadata: { couponCode: welcomeCode, discountAmount: 100 },
        }).catch(() => {});
      }

      mockUsers.push(newUser);
      return sendTokenResponse(newUser, 201, res, {
        otpSent: true,
      });
    }

    // Live MongoDB Branch
    let referredBy = existingUser?.referredBy || null;
    if (referralCode && referralCode.trim()) {
      const referrer = await User.findOne({
        referralCode: referralCode.trim().toUpperCase(),
      });
      if (referrer) {
        referredBy = referrer._id;
      }
    }

    if (existingUser) {
      existingUser.name = name || existingUser.name;
      if (password) {
        existingUser.password = password; // hashed via pre('save')
      }
      existingUser.role = role;
      existingUser.phone = phone || '';
      existingUser.referredBy = referredBy;
      existingUser.emailVerified = false;
      existingUser.avatar = avatarUrl || existingUser.avatar || '';
      existingUser.aadhaarNumber = cleanAadhaarNumber;
      existingUser.aadhaarDocument = aadhaarDocument;
      existingUser.aadhaarPublicId = aadhaarPublicId;
      existingUser.panNumber = cleanPanNumber;
      existingUser.panDocument = panDocument;
      existingUser.panPublicId = panPublicId;
      existingUser.documentUrl = documentUrl;
      existingUser.documentPublicId = documentPublicId;
      existingUser.documentType = role === 'vendor' ? 'Aadhaar + PAN' : '';
      if (!existingUser.referralCode || (role === 'vendor' && existingUser.referralCode.startsWith('CUST-'))) {
        existingUser.referralCode = myReferralCode;
      }

      if (role === 'vendor') {
        if (existingStore) {
          existingStore.storeName = req.body.storeName || existingStore.storeName || `${existingUser.name}'s Official Store`;
          existingStore.phone = existingUser.phone || '';
          existingStore.email = cleanEmail;
          existingStore.documents = {
            aadhaarNumber: cleanAadhaarNumber,
            aadhaarDocument,
            panNumber: cleanPanNumber,
            panDocument,
          };
          if (referralCode && referralCode.trim()) {
            existingStore.referralCodeUsed = referralCode.trim().toUpperCase();
          }
          existingStore.status = 'pending_payment';
          existingStore.enrollmentFeePaid = 0;
          await existingStore.save();
        } else {
          const store = await Store.create({
            vendor: existingUser._id,
            storeName: req.body.storeName || `${existingUser.name}'s Official Store`,
            category: 'General',
            description: 'Official verified merchant on SR Marketplace',
            phone: existingUser.phone || '',
            email: cleanEmail,
            documents: {
              aadhaarNumber: cleanAadhaarNumber,
              aadhaarDocument,
              panNumber: cleanPanNumber,
              panDocument,
            },
            referralCodeUsed: referralCode ? referralCode.trim().toUpperCase() : '',
            status: 'pending_payment',
            enrollmentFeePaid: 0,
          });
          existingUser.store = store._id;
        }
      } else if (existingStore && existingStore.status === 'pending_payment' && !existingStore.enrollmentFeePaid) {
        await Store.findByIdAndDelete(existingStore._id);
        existingUser.store = null;
      }

      const registrationOtp = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = Date.now() + 10 * 60 * 1000;
      otpStore.set(cleanEmail, { otp: registrationOtp, expiresAt, verified: false });

      existingUser.emailOtp = registrationOtp;
      existingUser.emailOtpExpires = new Date(expiresAt);
      await existingUser.save();

      sendEmail({
        to: cleanEmail,
        subject: `Your SR Marketplace Verification Code: ${registrationOtp}`,
        text: `Your 6-digit verification code is: ${registrationOtp}. It expires in 10 minutes.`,
        html: getOtpEmailTemplate(registrationOtp, cleanEmail),
      }).catch((mailErr) => {
        console.warn(`[Amezon Auth Note] Email dispatch: ${mailErr.message}`);
      });

      console.log(`\n======================================================`);
      console.log(`[Amezon Auth] Resumed Unverified OTP for ${role} ${cleanEmail}: ${registrationOtp}`);
      console.log(`======================================================\n`);

      return sendTokenResponse(existingUser, 200, res, {
        otpSent: true,
        resumedUnverified: true,
      });
    }

    const user = await User.create({
      name,
      email: cleanEmail,
      password,
      role,
      phone: phone || '',
      avatar: avatarUrl || '',
      referralCode: myReferralCode,
      referredBy,
      emailVerified: isEmailVerified,
      aadhaarNumber: cleanAadhaarNumber,
      aadhaarDocument,
      aadhaarPublicId,
      panNumber: cleanPanNumber,
      panDocument,
      panPublicId,
      documentUrl,
      documentPublicId,
      documentType: role === 'vendor' ? 'Aadhaar + PAN' : '',
    });

    if (role === 'vendor') {
      const store = await Store.create({
        vendor: user._id,
        storeName: req.body.storeName || `${user.name}'s Official Store`,
        category: 'General',
        description: 'Official verified merchant on SR Marketplace',
        phone: user.phone || '',
        email: user.email,
        documents: {
          aadhaarNumber: cleanAadhaarNumber,
          aadhaarDocument,
          panNumber: cleanPanNumber,
          panDocument,
        },
        referralCodeUsed: referralCode ? referralCode.trim().toUpperCase() : '',
        status: 'pending_payment',
        enrollmentFeePaid: 0,
      });
      user.store = store._id;
      await user.save();
    }

    let registrationOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 10 * 60 * 1000;
    otpStore.set(email.toLowerCase(), { otp: registrationOtp, expiresAt, verified: false });

    user.emailOtp = registrationOtp;
    user.emailOtpExpires = new Date(expiresAt);
    await user.save();

    // Customer Referral Coupon Awarding: ONLY when referred by another customer
    try {
      if (referredBy && role === 'customer') {
        const settings = await PlatformSetting.findOne();
        const refDiscount = settings?.customerReferralDiscountAmount || 100;
        const refMinSpend = settings?.customerReferralMinSpend || 499;

        // Find referrer user to fetch their details
        const referrerUser = await User.findById(referredBy);

        // 1. Reward coupon awarded to the REFERRER for referring this customer
        const refSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
        const refCode = `REF${refDiscount}-${refSuffix}`;
        await Coupon.create({
          code: refCode,
          discountType: 'flat',
          discountAmount: refDiscount,
          minOrderAmount: refMinSpend,
          assignedTo: referredBy,
          isReferralReward: true,
          referredUser: user._id,
          description: `₹${refDiscount} Referral Reward Voucher! Your friend ${user.name} joined the platform`,
          badge: 'Referral Reward Voucher',
          isActive: true,
          usageLimit: 1,
        });

        await createNotification({
          recipient: referredBy,
          role: 'customer',
          type: 'customer_referral',
          title: '🎟️ Referral Voucher Earned!',
          message: `Your friend ${user.name} joined! You received a ₹${refDiscount} discount voucher (${refCode}).`,
          link: '/profile',
          metadata: { couponCode: refCode, discountAmount: refDiscount },
        });

        // 2. Welcome bonus voucher for the new friend who registered
        const welcomeSuffix = user._id.toString().slice(-4).toUpperCase();
        const welcomeCode = `WELCOME100-${welcomeSuffix}`;
        await Coupon.create({
          code: welcomeCode,
          discountType: 'flat',
          discountAmount: 100,
          minOrderAmount: 299,
          assignedTo: user._id,
          isReferralReward: false,
          description: `Welcome ₹100 Gift Voucher for joining via referral invite from ${referrerUser?.name || 'a friend'}!`,
          badge: 'Welcome Gift',
          isActive: true,
          usageLimit: 1,
        });

        await createNotification({
          recipient: user._id,
          role: 'customer',
          type: 'customer_referral',
          title: '🎉 Welcome ₹100 Discount Voucher!',
          message: `Welcome to SR Marketplace! Use coupon code ${welcomeCode} on orders above ₹299.`,
          link: '/products',
          metadata: { couponCode: welcomeCode, discountAmount: 100 },
        });
      }
    } catch (couponErr) {
      console.warn('Coupon creation note on register:', couponErr.message);
    }

    sendEmail({
      to: email.toLowerCase(),
      subject: `Your SR Marketplace Verification Code: ${registrationOtp}`,
      text: `Your 6-digit verification code is: ${registrationOtp}. It expires in 10 minutes.`,
      html: getOtpEmailTemplate(registrationOtp, email.toLowerCase()),
    }).catch((mailErr) => {
      console.warn(`[Amezon Auth Note] Email dispatch: ${mailErr.message}`);
    });

    console.log(`\n======================================================`);
    console.log(`[Amezon Auth] OTP for ${role} ${email}: ${registrationOtp}`);
    console.log(`======================================================\n`);

    sendTokenResponse(user, 201, res, {
      otpSent: true,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Login user
// @route   POST /api/auth/login
// @access  Public
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide an email and password' });
    }

    const cleanEmail = email.trim().toLowerCase();

    if (mongoose.connection.readyState !== 1) {
      const user = mockUsers.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!user) {
        return res.status(401).json({ success: false, message: 'Invalid credentials' });
      }
      return sendTokenResponse(user, 200, res);
    }

    let user = await User.findOne({ email: cleanEmail }).select('+password').populate('store');
    if (!user) {
      // Case-insensitive regex fallback
      user = await User.findOne({ email: { $regex: new RegExp(`^${cleanEmail}$`, 'i') } }).select('+password').populate('store');
    }
    // Handle single-d typo alias for convenience
    if (!user && cleanEmail === 'ramarajukoyyalagada@gmail.com') {
      user = await User.findOne({ email: 'ramarajukoyyalagadda@gmail.com' }).select('+password').populate('store');
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    sendTokenResponse(user, 200, res);
  } catch (err) {
    next(err);
  }
};

// @desc    Get current logged in user
// @route   GET /api/auth/me
// @access  Private
exports.getMe = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      const user = mockUsers.find((u) => u._id === req.user.id || u._id === req.user._id);
      return res.status(200).json({ success: true, user: user || req.user });
    }

    const user = await User.findById(req.user.id).populate('store');
    res.status(200).json({
      success: true,
      user,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Update user profile
// @route   PUT /api/auth/profile
// @access  Private
exports.updateProfile = async (req, res, next) => {
  try {
    let { name, phone, avatar, address, preferences } = req.body;

    if (req.file) {
      try {
        const uploadResult = await uploadToS3(
          req.file.buffer,
          'amezon_avatars',
          req.file.originalname,
          req.file.mimetype
        );
        avatar = uploadResult.secure_url || '';
      } catch (err) {
        avatar = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
      }
    }

    if (mongoose.connection.readyState !== 1) {
      const user = mockUsers.find((u) => u._id === req.user.id || u._id === req.user._id);
      if (user) {
        if (name !== undefined) user.name = name;
        if (phone !== undefined) user.phone = phone;
        if (avatar !== undefined) user.avatar = avatar;
        if (address !== undefined) user.address = address;
        if (preferences !== undefined) user.preferences = { ...user.preferences, ...preferences };
        return res.status(200).json({ success: true, message: 'Profile updated successfully', user });
      }
    }

    const updateFields = {};
    if (name !== undefined) updateFields.name = name;
    if (phone !== undefined) updateFields.phone = phone;
    if (avatar !== undefined) updateFields.avatar = avatar;
    if (address !== undefined) updateFields.address = address;
    if (preferences !== undefined) updateFields.preferences = preferences;

    const user = await User.findByIdAndUpdate(
      req.user.id || req.user._id,
      updateFields,
      { new: true, runValidators: true }
    ).populate('store');

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      user,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Change user password
// @route   PUT /api/auth/change-password
// @access  Private
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Please provide both current and new password' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
    }

    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({ success: true, message: 'Password updated successfully' });
    }

    const user = await User.findById(req.user.id || req.user._id).select('+password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Current password does not match' });
    }

    user.password = newPassword;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password updated successfully',
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get user saved addresses
// @route   GET /api/auth/addresses
// @access  Private
exports.getAddresses = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      const user = mockUsers.find((u) => u._id === req.user.id || u._id === req.user._id);
      return res.status(200).json({ success: true, addresses: user?.savedAddresses || [] });
    }

    const user = await User.findById(req.user.id || req.user._id);
    res.status(200).json({
      success: true,
      addresses: user?.savedAddresses || [],
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Add new saved address
// @route   POST /api/auth/addresses
// @access  Private
exports.addAddress = async (req, res, next) => {
  try {
    const { fullName, phone, street, city, state, zipCode, country, tag, isDefault } = req.body;

    if (!fullName || !phone || !street || !city || !zipCode) {
      return res.status(400).json({ success: false, message: 'Please provide all required address details' });
    }

    const newAddr = {
      fullName,
      phone,
      street,
      city,
      state: state || '',
      zipCode,
      country: country || 'India',
      tag: tag || 'Home',
      isDefault: isDefault === true,
    };

    if (mongoose.connection.readyState !== 1) {
      const user = mockUsers.find((u) => u._id === req.user.id || u._id === req.user._id);
      if (user) {
        if (!user.savedAddresses) user.savedAddresses = [];
        if (newAddr.isDefault) {
          user.savedAddresses.forEach((a) => (a.isDefault = false));
        }
        newAddr._id = `addr_${Date.now()}`;
        user.savedAddresses.push(newAddr);
        return res.status(201).json({ success: true, message: 'Address saved successfully', addresses: user.savedAddresses });
      }
    }

    const user = await User.findById(req.user.id || req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (newAddr.isDefault && user.savedAddresses.length > 0) {
      user.savedAddresses.forEach((a) => {
        a.isDefault = false;
      });
    }

    if (user.savedAddresses.length === 0) {
      newAddr.isDefault = true;
    }

    user.savedAddresses.push(newAddr);
    if (!user.address) {
      user.address = `${street}, ${city}, ${state} - ${zipCode}`;
    }
    await user.save();

    res.status(201).json({
      success: true,
      message: 'Address saved successfully',
      addresses: user.savedAddresses,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete saved address
// @route   DELETE /api/auth/addresses/:addressId
// @access  Private
exports.deleteAddress = async (req, res, next) => {
  try {
    const { addressId } = req.params;

    if (mongoose.connection.readyState !== 1) {
      const user = mockUsers.find((u) => u._id === req.user.id || u._id === req.user._id);
      if (user && user.savedAddresses) {
        user.savedAddresses = user.savedAddresses.filter((a) => a._id?.toString() !== addressId);
        return res.status(200).json({ success: true, message: 'Address removed', addresses: user.savedAddresses });
      }
    }

    const user = await User.findById(req.user.id || req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    user.savedAddresses = user.savedAddresses.filter((a) => a._id?.toString() !== addressId);
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Address removed successfully',
      addresses: user.savedAddresses,
    });
  } catch (err) {
    next(err);
  }
};

