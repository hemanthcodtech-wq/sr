const User = require('../models/User');

/**
 * Ensure the master admin account defined in environment variables
 * (ADMIN_EMAIL and ADMIN_PASSWORD) exists and retains role: 'admin'.
 */
const ensureAdmin = async () => {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    return null;
  }

  let admin =
    (await User.findOne({ email: adminEmail }).select('+password')) ||
    (await User.findOne({ email: 'admin@amazon.com' }).select('+password')) ||
    (await User.findOne({ role: 'admin' }).select('+password'));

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
    console.log(`[Admin Sync] Created master admin account: ${adminEmail}`);
    return admin;
  }

  let changed = false;
  if (admin.email !== adminEmail) {
    admin.email = adminEmail;
    changed = true;
  }
  if (admin.role !== 'admin') {
    admin.role = 'admin';
    changed = true;
  }
  if (!admin.emailVerified) {
    admin.emailVerified = true;
    changed = true;
  }

  const passwordMatches = await admin.matchPassword(adminPassword);
  if (!passwordMatches) {
    admin.password = adminPassword;
    changed = true;
  }

  if (changed) {
    await admin.save();
    console.log(`[Admin Sync] Synced master admin account: ${adminEmail}`);
  }

  return admin;
};

module.exports = ensureAdmin;
