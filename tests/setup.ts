process.env.NODE_ENV = 'test';

// Los tests de API corren contra un PostgreSQL de prueba. Si no se define
// TEST_DATABASE_URL, esos tests se saltean y solo corren los unitarios.
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

process.env.DATABASE_URL ??= 'postgres://postgres:postgres@localhost:5432/gimnasio_test';
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ?? 'test-secret-con-mas-de-32-caracteres-para-firmar';
process.env.OWNER_EMAIL = process.env.OWNER_EMAIL ?? 'admin@gimnasio.local';
process.env.OWNER_PASSWORD = process.env.OWNER_PASSWORD ?? 'clave-de-prueba';
process.env.BREVO_WEBHOOK_TOKEN = process.env.BREVO_WEBHOOK_TOKEN ?? 'test-webhook-token-de-prueba';
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';

// Los tests nunca deben enviar emails reales aunque el .env local tenga Brevo.
process.env.BREVO_API_KEY = '';
process.env.EMAIL_FROM = 'test@gimnasio.local';
