import { LEGAL_CONFIG } from './config';
import { LegalList, LegalSection } from './components';

export function MemberTermsContent() {
  return (
    <>
      <LegalSection title="1. Cuenta y aceptación">
        <p>
          Estos Términos de uso regulan el acceso y la utilización del portal de socios de{' '}
          {LEGAL_CONFIG.brandName} («el Portal»), operado por {LEGAL_CONFIG.legalName} («el
          Proveedor»). Al crear una cuenta o usar el Portal, aceptás estos Términos y la Política
          de privacidad del socio.
        </p>
        <p>
          Debés ser mayor de edad o contar con autorización de tu padre, madre o tutor para usar el
          Portal. Los datos que proporciones deben ser verdaderos, actuales y completos, y la cuenta
          es personal e intransferible.
        </p>
      </LegalSection>

      <LegalSection title="2. Rol del gimnasio y alcance del servicio">
        <p>
          El Portal es una herramienta informática para que puedas consultar tus rutinas, cuota,
          eventos y entrenamiento. El gimnasio al que pertenecés («el Gimnasio») es quien presta los
          servicios de entrenamiento, define los planes y cuotas, administra tu ficha y responde por
          la atención y el cobro.
        </p>
        <p>
          El Proveedor no es el gimnasio ni interviene en la relación comercial entre vos y el
          Gimnasio. Las consultas sobre pagos, adeudos, planes, horarios o servicios deben
          dirigirse al Gimnasio.
        </p>
      </LegalSection>

      <LegalSection title="3. Rutinas, entrenamiento y salud">
        <LegalList
          items={[
            'Las rutinas y sugerencias de entrenamiento son información general de actividad física y no constituyen diagnóstico, tratamiento ni consejo médico.',
            'Antes de comenzar o modificar un plan de entrenamiento consultá a un profesional de la salud, especialmente si tenés una condición médica, lesión, embarazo o dolor persistente.',
            'Los datos de salud que declarás son utilizados por el Gimnasio para adaptar el entrenamiento y resguardar tu seguridad. Debés informarlos con veracidad y actualizarlos si cambian.',
            'Si durante el entrenamiento sentís dolor, mareos o malestar, detenete y consultá a un profesional.',
            'El Gimnasio es responsable de la evaluación y supervisión de las rutinas que asigna; el Proveedor solo provee el sistema que las genera y muestra.',
          ]}
        />
      </LegalSection>

      <LegalSection title="4. Cuotas y pagos">
        <p>
          El Gimnasio registra tus cuotas y su historial de precios en la Plataforma. El Portal puede
          mostrar el estado de tu cuota, su vencimiento y los datos de transferencia que el Gimnasio
          cargue. La Plataforma no procesa cobros ni almacena datos de tarjetas.
        </p>
        <p>
          Los pagos, reintegros, anulaciones o reclamos sobre cuotas se gestionan directamente con
          el Gimnasio. Los recordatorios por correo son opcionales y dependen de la configuración
          del Gimnasio y de que tengas un email cargado.
        </p>
      </LegalSection>

      <LegalSection title="5. Eventos">
        <p>
          El Portal puede permitirte inscribirte a eventos organizados por el Gimnasio. La
          realización, cupos, cambios, cancelaciones y condiciones de cada evento son
          responsabilidad del Gimnasio. La Plataforma solo registra la inscripción y puede enviar
          un correo de confirmación.
        </p>
      </LegalSection>

      <LegalSection title="6. Uso aceptable">
        <LegalList
          items={[
            'No compartas tu contraseña ni permitas que otra persona use tu cuenta.',
            'No uses el Portal para actividades ilícitas, para acceder a cuentas o gimnasios ajenos ni para interferir en su funcionamiento.',
            'No copies, extraigas ni distribuyas contenido de la Plataforma sin autorización.',
            'El Gimnasio o el Proveedor pueden suspender el acceso ante un uso indebido o un riesgo de seguridad.',
          ]}
        />
      </LegalSection>

      <LegalSection title="7. Baja del gimnasio y eliminación de la cuenta">
        <p>
          Podés darte de baja del Gimnasio desde Ajustes. Si no tenés cuotas ni rutinas registradas,
          la baja es inmediata; si ya tenés historial, se requiere tener una cuota vigente para
          poder darte de baja. Al hacerlo, tu ficha queda archivada con su historial en el Gimnasio.
        </p>
        <p>
          Después de la baja, podés eliminar tu cuenta de acceso desde Ajustes. Se borran tu
          usuario, sesiones y datos de autenticación, pero se conserva la ficha archivada y su
          historial en poder del Gimnasio según la Política de privacidad. La eliminación de la
          cuenta no se puede deshacer.
        </p>
      </LegalSection>

      <LegalSection title="8. Propiedad intelectual">
        <p>
          La Plataforma, su software, marca y diseño pertenecen al Proveedor o a sus licenciantes.
          Las rutinas, el contenido del Gimnasio y tus datos personales conservan sus titulares
          correspondientes. Se te otorga una licencia personal y limitada para usar el Portal
          mientras tu cuenta esté activa.
        </p>
      </LegalSection>

      <LegalSection title="9. Disponibilidad y modificaciones">
        <p>
          El Portal se ofrece según disponibilidad y puede tener interrupciones por mantenimiento o
          causas ajenas. El Proveedor puede actualizar estos Términos y la Política de privacidad;
          la versión vigente se publica con su fecha de actualización. El uso continuado del Portal
          implica la aceptación de la versión vigente.
        </p>
      </LegalSection>

      <LegalSection title="10. Ley aplicable y contacto">
        <p>
          Estos Términos se rigen por las leyes de la República Argentina. Las partes se someten a
          la jurisdicción de los tribunales de {LEGAL_CONFIG.jurisdiction}, sin perjuicio de las
          normas imperativas que resulten aplicables.
        </p>
        <p>
          Consultas sobre el Portal: {LEGAL_CONFIG.email}. Consultas sobre tu membresía o datos en
          el Gimnasio: dirigilas al Gimnasio. Titular: {LEGAL_CONFIG.legalName} · CUIT{' '}
          {LEGAL_CONFIG.cuit} · Domicilio: {LEGAL_CONFIG.address}.
        </p>
      </LegalSection>
    </>
  );
}
