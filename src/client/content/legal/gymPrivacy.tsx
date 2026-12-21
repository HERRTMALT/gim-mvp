import { LEGAL_CONFIG } from './config';
import { LegalList, LegalSection } from './components';

export function GymPrivacyContent() {
  return (
    <>
      <LegalSection title="1. Responsable y alcance">
        <p>
          Esta Política de privacidad explica cómo {LEGAL_CONFIG.legalName} («el Proveedor»)
          trata los datos personales asociados a las cuentas de gimnasios y administradores de{' '}
          {LEGAL_CONFIG.brandName} («la Plataforma»).
        </p>
        <p>
          Respecto de los datos de los socios que cada gimnasio carga en la Plataforma, el gimnasio
          es el responsable del tratamiento y el Proveedor actúa como encargado, brindando el
          servicio de alojamiento y gestión. El alcance de ese tratamiento se describe en la
          sección 4.
        </p>
      </LegalSection>

      <LegalSection title="2. Datos que tratamos">
        <p>Para operar la Plataforma podemos tratar las siguientes categorías de datos:</p>
        <LegalList
          items={[
            'Datos del gimnasio: nombre, slug, dirección, teléfono, apariencia visual, configuración del portal de socios, estado del servicio, plan contratado y datos de transferencia informados para el pago de la suscripción.',
            'Datos de administradores: email, contraseña almacenada como hash, estado de la cuenta, sesiones activas, navegadores o dispositivos confiables, verificaciones de ingreso y eventos de seguridad.',
            'Datos de suscripción y pagos: registros de pagos informados, importes, períodos, anulaciones con motivo y referencias administrativas. No se almacenan datos de tarjetas.',
            'Datos de uso y auditoría: acciones sensibles realizadas en el panel (altas, modificaciones, exportaciones, fusiones, anulaciones, cambios de permisos), con fecha, usuario y gimnasio. La auditoría no guarda datos de salud ni contraseñas.',
            'Datos técnicos y copias de seguridad: registros operativos necesarios para seguridad y diagnóstico, y backups cifrados de la base de datos.',
          ]}
        />
      </LegalSection>

      <LegalSection title="3. Finalidades y bases">
        <LegalList
          items={[
            'Prestar el servicio contratado, habilitar el panel y el portal de socios y administrar las funcionalidades del plan.',
            'Autenticar usuarios, verificar accesos, prevenir abusos y proteger la seguridad de las cuentas y de la Plataforma.',
            'Gestionar la suscripción, registrar pagos, emitir avisos de vencimiento y administrar altas, suspensiones o bajas.',
            'Brindar soporte técnico y responder consultas.',
            'Cumplir obligaciones legales, contables, de auditoría y requerimientos de autoridades competentes.',
            'Elaborar información agregada o estadística interna para mejorar el servicio, sin identificar a socios individuales.',
          ]}
        />
        <p>
          Las bases legales son la ejecución del contrato de servicio, el interés legítimo en
          mantener la seguridad y el correcto funcionamiento de la Plataforma, el cumplimiento de
          obligaciones legales y, cuando corresponda, el consentimiento.
        </p>
      </LegalSection>

      <LegalSection title="4. Datos de socios tratados por cuenta del gimnasio">
        <p>
          El Proveedor aloja y procesa los datos de los socios únicamente para prestar el servicio
          al Gimnasio y según sus instrucciones. No los vende, alquila ni utiliza para publicidad o
          fines propios.
        </p>
        <LegalList
          items={[
            'Cada gimnasio solo puede acceder a los datos de sus propios socios. El aislamiento se aplica por gimnasio y por rol.',
            'Los usuarios con rol general de plataforma administran gimnasios, cuentas de administrador y suscripciones; no acceden a las fichas de socios ni a sus datos de salud.',
            'Los datos pueden incluir identidad y contacto, DNI, fecha de nacimiento, domicilio, contacto de emergencia, datos de salud, cuotas y precios históricos, rutinas, registros de entrenamiento, inscripciones a eventos y notas.',
            'Los datos de salud son sensibles y se rigen por las reglas de la sección 7 y por la Política de datos de salud del sistema.',
            'El Gimnasio debe responder los pedidos de derechos de sus socios. El Proveedor colabora con el Gimnasio para atenderlos cuando corresponda.',
          ]}
        />
      </LegalSection>

      <LegalSection title="5. Encargados y terceros">
        <p>
          Para operar la Plataforma utilizamos proveedores de servicios que pueden tratar datos por
          cuenta nuestra o del Gimnasio:
        </p>
        <LegalList
          items={[
            'Proveedores de infraestructura, alojamiento, base de datos y despliegue donde se ejecuta la aplicación.',
            'Proveedores de correo transaccional para enviar verificaciones de ingreso, recuperación de contraseña, recordatorios de cuota, confirmaciones de eventos y alertas operativas.',
            'Almacenamiento de copias de seguridad cifradas y herramientas de monitoreo o alerta.',
          ]}
        />
        <p>
          Estos proveedores acceden a los datos solo en la medida necesaria para prestar el
          servicio y bajo obligaciones de confidencialidad y seguridad. Cuando corresponda,
          aplicamos cláusulas contractuales adecuadas para transferencias internacionales. También
          podemos divulgar información cuando exista una obligación legal o un requerimiento válido
          de autoridad competente.
        </p>
        <p>No vendemos ni cedemos datos personales con fines comerciales.</p>
      </LegalSection>

      <LegalSection title="6. Conservación">
        <LegalList
          items={[
            'Los datos de la cuenta del Gimnasio y de sus administradores se conservan mientras el servicio esté activo y, luego, durante los plazos necesarios para obligaciones legales, contables o de defensa de derechos.',
            'Los registros de auditoría y seguridad se conservan durante el tiempo necesario para esos fines.',
            'Las copias de seguridad se conservan con una retención de 30 copias diarias y 12 mensuales; están cifradas y pueden contener información eliminada hasta que expiren.',
            'Los datos de los socios se conservan según las instrucciones y la política del Gimnasio. Los datos de salud deben conservarse mientras el socio esté activo y, tras el archivo, como máximo 12 meses, salvo obligación legal; el borrado es manual desde el panel.',
          ]}
        />
      </LegalSection>

      <LegalSection title="7. Seguridad">
        <p>Aplicamos medidas técnicas y organizativas razonables para proteger la información:</p>
        <LegalList
          items={[
            'Contraseñas almacenadas con hash y sesiones mediante tokens opacos guardados de forma hash en la base de datos, en cookies httpOnly.',
            'Control de acceso por rol y aislamiento de datos por gimnasio, con validación de todas las entradas.',
            'Limitación de intentos de ingreso y verificación de correo para accesos administrativos desde navegadores nuevos.',
            'Auditoría de acciones sensibles sin incluir datos de salud, contraseñas ni secretos.',
            'Copias de seguridad cifradas y claves de cifrado gestionadas fuera del repositorio.',
          ]}
        />
        <p>
          Ningún sistema es completamente invulnerable. Si detectamos un incidente que afecte datos
          personales, lo gestionaremos y notificaremos a los afectados y autoridades cuando
          corresponda según la normativa aplicable.
        </p>
      </LegalSection>

      <LegalSection title="8. Derechos de los administradores">
        <p>
          Como titular de datos de tu cuenta de administrador, podés solicitar acceso,
          rectificación, actualización o supresión de tus datos, y oponerte a tratamientos basados
          en interés legítimo. Podés actualizar algunos datos desde el panel o escribirnos a{' '}
          {LEGAL_CONFIG.email}.
        </p>
        <p>
          Los pedidos relacionados con socios deben dirigirse al Gimnasio, que es su responsable. Si
          considerás que tus derechos no fueron atendidos, podés presentar una denuncia ante la
          Agencia de Acceso a la Información Pública (AAIP) de la República Argentina.
        </p>
      </LegalSection>

      <LegalSection title="9. Cookies y almacenamiento local">
        <p>
          La Plataforma utiliza cookies técnicas estrictamente necesarias para mantener la sesión
          iniciada y reconocer accesos verificados. El navegador también guarda preferencias
          visuales (modo, contraste, tamaño de texto y movimiento) en el almacenamiento local del
          dispositivo. No utilizamos cookies publicitarias ni rastreadores de terceros.
        </p>
      </LegalSection>

      <LegalSection title="10. Cambios y contacto">
        <p>
          Podemos actualizar esta Política. La versión vigente se publica con su fecha de última
          actualización y los cambios relevantes se comunicarán por medios razonables. El uso
          continuado del servicio implica la aceptación de la versión vigente.
        </p>
        <p>
          Consultas o pedidos: {LEGAL_CONFIG.email}. Titular: {LEGAL_CONFIG.legalName} · CUIT{' '}
          {LEGAL_CONFIG.cuit} · Domicilio: {LEGAL_CONFIG.address}.
        </p>
      </LegalSection>
    </>
  );
}
