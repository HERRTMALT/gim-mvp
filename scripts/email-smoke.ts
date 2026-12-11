import { sendTestEmail } from '../src/server/infra/email';

const to = process.argv[2];

if (!to) {
  console.error('Uso: npm run email:test -- destino@ejemplo.com');
  process.exit(1);
}

const result = await sendTestEmail(to);

if (!result.ok) {
  console.error(`Fallo el envío de prueba: ${result.reason}`);
  if (result.reason === 'not_configured') {
    console.error('Configurá BREVO_API_KEY y EMAIL_FROM en el entorno.');
  }
  process.exit(1);
}

console.log(`Email de prueba aceptado por Brevo${result.messageId ? ` (messageId: ${result.messageId})` : ''}.`);
