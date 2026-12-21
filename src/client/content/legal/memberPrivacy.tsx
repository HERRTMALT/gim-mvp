import { LEGAL_CONFIG } from './config';
import { LegalList, LegalSection } from './components';

export function MemberPrivacyContent() {
  return (
    <>
      <LegalSection title="1. Responsable del tratamiento">
        <p>
          El gimnasio al que pertenecés («el Gimnasio») es el responsable de los datos personales de
          tus socios que administra en la Plataforma, incluidos tus datos de contacto, cuota,
          rutinas, entrenamiento y datos de salud. {LEGAL_CONFIG.legalName} («el Proveedor») opera
          la Plataforma {LEGAL_CONFIG.brandName} y actúa como encargado del tratamiento alojando y
          procesando esos datos según las instrucciones del Gimnasio.
        </p>
        <p>
          Para los datos técnicos de tu cuenta de acceso (email, contraseña cifrada, sesiones y
          seguridad), el Proveedor también actúa como responsable de su tratamiento. Si tenés dudas
          sobre quién responde por un dato, consultá primero con tu Gimnasio; también podés
          escribirnos a {LEGAL_CONFIG.email}.
        </p>
      </LegalSection>

      <LegalSection title="2. Datos que tratamos">
        <LegalList
          items={[
            'Identidad y contacto: nombre, apellido, DNI, email, teléfono, domicilio, fecha de nacimiento y contacto de emergencia, cuando el Gimnasio o vos los carguen.',
            'Datos de salud: condiciones declaradas, lesiones, medicación, apto médico, notas y fecha y versión del consentimiento. Son datos sensibles.',
            'Membresía y cuotas: plan, fechas de inicio y fin, precio histórico, estado, notas, anulaciones y su motivo.',
            'Rutinas y entrenamiento: rutinas asignadas y sus versiones, PDF, registros de entrenamiento semanal o mensual.',
            'Eventos: inscripciones y datos necesarios para la participación.',
            'Cuenta y seguridad: email, contraseña almacenada como hash, sesiones activas, verificaciones y eventos de auditoría sin datos de salud.',
            'Preferencias del dispositivo: modo de color, contraste, tamaño de texto y movimiento, guardados en el almacenamiento local de tu navegador.',
          ]}
        />
        <p>No almacenamos datos de tarjetas ni realizamos cobros automáticos.</p>
      </LegalSection>

      <LegalSection title="3. Finalidades y bases legales">
        <LegalList
          items={[
            'Prestar los servicios del Gimnasio y del Portal: gestionar tu ficha, membresía, cuotas, rutinas, entrenamiento y eventos.',
            'Adaptar el entrenamiento y resguardar tu seguridad a partir de los datos de salud que declarás, con tu consentimiento explícito.',
            'Autenticar tu acceso, mantener la sesión y proteger la seguridad de la cuenta y de la Plataforma.',
            'Enviar recordatorios de cuota o confirmaciones de eventos cuando el Gimnasio tenga esa función activa y tengas email cargado.',
            'Cumplir obligaciones legales, de auditoría y requerimientos de autoridades competentes.',
          ]}
        />
        <p>
          Las bases legales son la ejecución de la relación con el Gimnasio y el uso del Portal, tu
          consentimiento para datos de salud, el interés legítimo en la seguridad y el cumplimiento
          de obligaciones legales.
        </p>
      </LegalSection>

      <LegalSection title="4. Datos de salud">
        <p>
          Los datos de salud son tratados con especial protección y se usan únicamente para adaptar
          el entrenamiento y prevenir riesgos. No se utilizan para publicidad, venta ni fines
          ajenos al Gimnasio.
        </p>
        <LegalList
          items={[
            'El Gimnasio debe pedirte consentimiento explícito mediante una casilla. Se registran la fecha de firma y la versión del texto aceptado; si el texto cambia, se te pedirá firmar de nuevo.',
            'Sin consentimiento la ficha puede guardarse, pero los datos de salud quedan marcados como consentimiento pendiente.',
            'Solo los administradores autorizados de tu Gimnasio pueden verlos. El personal general de la plataforma no accede a ellos.',
            'No se escriben en logs ni en registros de auditoría. Las exportaciones y borrados quedan auditados sin incluir el contenido de salud.',
            'Podés pedir al Gimnasio que exporte o borre tus datos de salud. El borrado es irreversible.',
            'Los datos de salud se conservan mientras estés activo en el Gimnasio y, si te archivan, como máximo 12 meses desde el archivo, salvo obligación legal. El borrado es manual desde el panel del Gimnasio.',
          ]}
        />
      </LegalSection>

      <LegalSection title="5. Quién accede y con quién compartimos">
        <LegalList
          items={[
            'Los administradores de tu Gimnasio, que gestionan tu ficha y tus rutinas.',
            'El Proveedor y su personal técnico autorizado, solo para operar, mantener y dar soporte a la Plataforma.',
            'Proveedores de infraestructura, base de datos, alojamiento, correo transaccional y backups cifrados, que actúan como encargados con obligaciones de confidencialidad.',
            'Autoridades competentes cuando exista una obligación legal o un requerimiento válido.',
          ]}
        />
        <p>
          No vendemos ni alquilamos tus datos personales ni los compartimos con fines
          publicitarios. Tampoco acceden a ellos administradores de otros gimnasios.
        </p>
      </LegalSection>

      <LegalSection title="6. Conservación">
        <LegalList
          items={[
            'Datos de la ficha, cuotas, rutinas y entrenamiento: mientras estés vinculado al Gimnasio y, si te archivás, según la conservación que corresponda al Gimnasio. El historial de cuotas conserva su precio histórico.',
            'Datos de salud: mientras estés activo y como máximo 12 meses tras el archivo, salvo obligación legal; el borrado es manual a cargo del Gimnasio.',
            'Cuenta de acceso: hasta que elimines tu cuenta después de darte de baja del Gimnasio.',
            'Registros de auditoría y seguridad: durante el tiempo necesario para esos fines.',
            'Copias de seguridad: 30 copias diarias y 12 mensuales, cifradas; un dato eliminado puede permanecer en backups anteriores hasta que expiren.',
          ]}
        />
        <p>
          Al eliminar tu cuenta de acceso se borran tu usuario, sesiones y datos de autenticación,
          pero la ficha archivada y su historial en poder del Gimnasio se conservan según lo
          indicado.
        </p>
      </LegalSection>

      <LegalSection title="7. Seguridad">
        <LegalList
          items={[
            'Contraseñas almacenadas con hash y sesiones con tokens opacos en cookies httpOnly.',
            'Acceso por rol y aislamiento por gimnasio: solo ves tu información y solo tu Gimnasio administra su ficha.',
            'Auditoría de acciones sensibles sin incluir datos de salud ni contraseñas.',
            'Copias de seguridad cifradas y claves de cifrado resguardadas fuera del repositorio.',
          ]}
        />
        <p>
          Ningún sistema es completamente invulnerable. Si detectamos un incidente que afecte tus
          datos, lo gestionaremos y notificaremos cuando corresponda según la normativa aplicable.
        </p>
      </LegalSection>

      <LegalSection title="8. Tus derechos">
        <p>
          Podés solicitar acceso, rectificación, actualización o supresión de tus datos y oponerte a
          tratamientos basados en interés legítimo. Podés actualizar tus datos de contacto desde
          Ajustes y pedir al Gimnasio la exportación o el borrado de tus datos de salud.
        </p>
        <p>
          Para pedidos sobre tu ficha, cuotas, rutinas o datos de salud, contactá al Gimnasio. Para
          pedidos sobre tu cuenta de acceso o consultas sobre la Plataforma, escribinos a{' '}
          {LEGAL_CONFIG.email}. Procuramos responder dentro de los 30 días. Si considerás que tus
          derechos no fueron atendidos, podés presentar una denuncia ante la Agencia de Acceso a la
          Información Pública (AAIP) de la República Argentina.
        </p>
      </LegalSection>

      <LegalSection title="9. Cookies y almacenamiento local">
        <p>
          Usamos una cookie técnica estrictamente necesaria para mantener tu sesión iniciada y
          proteger tu acceso. El navegador también guarda tus preferencias visuales en el
          almacenamiento local del dispositivo. No usamos cookies publicitarias ni rastreadores de
          terceros. Si bloqueás las cookies de sesión, no podrás ingresar al Portal.
        </p>
      </LegalSection>

      <LegalSection title="10. Cambios y contacto">
        <p>
          Podemos actualizar esta Política. La versión vigente se publica con su fecha de última
          actualización y los cambios relevantes se comunicarán por medios razonables. El uso
          continuado del Portal implica la aceptación de la versión vigente.
        </p>
        <p>
          Contacto del Proveedor: {LEGAL_CONFIG.email}. Titular: {LEGAL_CONFIG.legalName} · CUIT{' '}
          {LEGAL_CONFIG.cuit} · Domicilio: {LEGAL_CONFIG.address}.
        </p>
      </LegalSection>
    </>
  );
}
