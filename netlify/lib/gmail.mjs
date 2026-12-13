import nodemailer from 'nodemailer';

export function gmailConfiguration(env = process.env) {
  const user = (env.GMAIL_USER || '').trim();
  // Google displays app passwords in four-character groups. Remove formatting
  // separators and accidental quotes from values copied into Netlify.
  const password = (env.GMAIL_APP_PASSWORD || '').replace(/[^a-zA-Z0-9]/g, '');
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(user) || user === 'your-sender@gmail.com') {
    throw new Error('Set GMAIL_USER to the Google account that will send project emails.');
  }
  if (!password) {
    throw new Error('GMAIL_APP_PASSWORD is missing from the production Functions environment.');
  }
  if (!/^[a-zA-Z0-9]{16}$/.test(password)) {
    throw new Error(`GMAIL_APP_PASSWORD has ${password.length} alphanumeric characters after removing formatting; Google App Passwords must have 16.`);
  }
  return {
    from: { name: 'Subtrack', address: user },
    transport: {
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass: password },
      connectionTimeout: 4000,
      greetingTimeout: 4000,
      socketTimeout: 5000,
      dnsTimeout: 4000,
      disableFileAccess: true,
      disableUrlAccess: true,
      logger: false,
      debug: false,
    },
  };
}

export function createGmailMailer(env = process.env) {
  const configuration = gmailConfiguration(env);
  return { from: configuration.from, mailer: nodemailer.createTransport(configuration.transport) };
}
