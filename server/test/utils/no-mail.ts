// A mail server in .env must not get messages from the tests.
process.env.SMTP_HOST = '';
