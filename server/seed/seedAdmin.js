const dotenv = require('dotenv');
const path = require('path');

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../.env') });

const User = require('../models/User');
const connectDB = require('../config/db');

const seedAdmin = async () => {
  try {
    console.log('[Seed] Connecting to MongoDB Atlas...');
    await connectDB();

    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminEmail || !adminPassword) {
      throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in server/.env before running seedAdmin.js');
    }

    console.log(`[Seed] Seeding Admin user (${adminEmail}) from .env...`);
    let admin =
      (await User.findOne({ email: adminEmail })) ||
      (await User.findOne({ email: 'admin@amazon.com' })) ||
      (await User.findOne({ role: 'admin' }));

    if (!admin) {
      admin = await User.create({
        name: 'Platform Administrator',
        email: adminEmail,
        password: adminPassword,
        role: 'admin',
        phone: '+91 98765 43210',
        referralCode: 'ADMIN-SR',
        emailVerified: true,
      });
      console.log(` -> Admin user created successfully: ${adminEmail}`);
    } else {
      admin.email = adminEmail;
      admin.password = adminPassword;
      admin.role = 'admin';
      admin.emailVerified = true;
      await admin.save();
      console.log(` -> Admin user updated: ${adminEmail}`);
    }

    console.log('[Seed] Admin seeding completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('[Seed] Error seeding admin:', err);
    process.exit(1);
  }
};

seedAdmin();
