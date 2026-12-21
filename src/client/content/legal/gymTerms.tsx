import { LEGAL_CONFIG } from './config';
import { LegalList, LegalSection } from './components';

export function GymTermsContent() {
  return (
    <>
      <LegalSection title="1. Objeto y alcance">
        <p>
          Estos Términos de uso regulan el acceso y la utilización de {LEGAL_CONFIG.brandName} (en
          adelante, «la Plataforma»), un sistema de gestión para gimnasios operado por{' '}
          {LEGAL_CONFIG.legalName} (en adelante, «el Proveedor»).
        </p>
        <p>
          La Plataforma permite administrar socios, cuotas, rutinas, eventos, planes, datos
          operativos y el portal de socios de cada gimnasio. Al contratar, crear o utilizar una
          cuenta de administrador, el gimnasio (en adelante, «el Gimnasio») acepta estos Términos.
          Si no está de acuerdo, no debe utilizar el servicio.
        </p>
      </LegalSection>

      <LegalSection title="2. Cuenta de administrador y seguridad">
        <LegalList
          items={[
            'El acceso al panel se realiza mediante cuentas de administrador creadas por el Proveedor o por quien este autorice.',
            'Las credenciales son personales e intransferibles. El Gimnasio es responsable de su custodia y de las acciones realizadas desde sus cuentas.',
            'El Proveedor puede solicitar la verificación del correo al ingresar desde un navegador nuevo y puede exigir el cambio de contraseña cuando lo considere necesario por seguridad.',
            'El Gimnasio debe notificar de inmediato cualquier uso no autorizado o sospecha de acceso indebido.',
            'El Proveedor puede suspender o deshabilitar cuentas ante incumplimientos, falta de pago o riesgos de seguridad.',
          ]}
        />
      </LegalSection>

      <LegalSection title="3. Planes, suscripción y pagos">
        <p>
          Las funcionalidades disponibles dependen del plan contratado (por ejemplo, el portal de
          socios está disponible en el plan Premium). El precio, la modalidad de pago y la vigencia
          de la suscripción se informan al Gimnasio al contratar o se acuerdan por separado.
        </p>
        <LegalList
          items={[
            'El pago de la suscripción del sistema se realiza por los medios informados por el Proveedor. La Plataforma no procesa cobros automáticos ni almacena datos de tarjetas.',
            'Los pagos registrados en el panel son informados por el Proveedor con fines administrativos.',
            'La falta de pago puede dar lugar a la suspensión del servicio, previo aviso cuando sea posible.',
            'El Gimnasio es responsable del cobro de las cuotas de sus propios socios. El Proveedor no interviene en esa relación comercial ni en los medios de pago que el Gimnasio utilice.',
          ]}
        />
      </LegalSection>

      <LegalSection title="4. Suspensión y baja del servicio">
        <p>
          El Proveedor puede suspender el servicio por incumplimiento de estos Términos, falta de
          pago o riesgo para la seguridad de la Plataforma o de otros gimnasios. El Gimnasio puede
          solicitar la baja comunicándose con el Proveedor.
        </p>
        <p>
          Antes de finalizar, el Gimnasio puede exportar sus datos utilizando las herramientas de
          exportación disponibles en el panel. Luego de la baja, el Proveedor conservará la
          información estrictamente necesaria por obligaciones legales, contables o de seguridad,
          según lo descripto en la Política de privacidad y en la retención de backups.
        </p>
      </LegalSection>

      <LegalSection title="5. Uso aceptable">
        <LegalList
          items={[
            'No utilizar la Plataforma para actividades ilícitas, fraudulentas o que afecten derechos de terceros.',
            'No cargar datos falsos, ofensivos o de terceros sin autorización.',
            'No intentar vulnerar la seguridad, acceder a datos de otro gimnasio o interferir en el funcionamiento del servicio.',
            'No realizar extracción masiva, automatizada o reventa del servicio sin autorización escrita del Proveedor.',
            'Respetar la privacidad de los socios y las normas aplicables en materia de protección de datos personales.',
          ]}
        />
      </LegalSection>

      <LegalSection title="6. Datos de los socios y roles">
        <p>
          El Gimnasio es el responsable de los datos personales de sus socios que carga y trata en
          la Plataforma. El Proveedor actúa como encargado del tratamiento y proveedor de
          infraestructura: aloja, conserva y procesa esos datos únicamente para prestar el servicio
          contratado y según las instrucciones del Gimnasio.
        </p>
        <LegalList
          items={[
            'El Gimnasio declara contar con base legal y los consentimientos necesarios para cargar los datos de sus socios.',
            'El Gimnasio debe informar a sus socios qué datos registra y para qué, y atender sus pedidos de acceso, rectificación o supresión.',
            'El Proveedor no vende ni utiliza los datos de los socios con fines publicitarios o ajenos a la prestación del servicio.',
            'El acceso está aislado por gimnasio: un administrador solo puede ver los socios de su propio gimnasio.',
            'El personal de plataforma con rol general administra gimnasios, cuentas de administrador y suscripciones, y no accede a las fichas de socios ni a sus datos de salud.',
          ]}
        />
      </LegalSection>

      <LegalSection title="7. Datos de salud">
        <p>
          Los datos de salud de los socios (condiciones declaradas, lesiones, medicación, apto
          médico y notas) son datos sensibles. Se registran únicamente para adaptar el entrenamiento
          y resguardar la seguridad del socio.
        </p>
        <LegalList
          items={[
            'El Gimnasio debe obtener el consentimiento explícito del socio antes de cargar estos datos. La Plataforma registra la fecha de firma y la versión del texto aceptado.',
            'Sin consentimiento, la ficha puede guardarse pero los datos de salud quedan marcados como consentimiento pendiente.',
            'Estos datos no se usan para publicidad, venta ni fines ajenos al gimnasio, no se escriben en los registros de auditoría ni en los logs de la aplicación.',
            'El Gimnasio puede exportar o borrar los datos de salud de un socio desde su ficha. El borrado es irreversible y queda auditado sin guardar el contenido de salud.',
            'Al archivar un socio, los datos de salud deben conservarse como máximo 12 meses desde el archivo, salvo obligación legal. El borrado es manual a cargo del Gimnasio.',
          ]}
        />
        <p>
          El Proveedor puede actualizar el texto de consentimiento; cuando eso ocurra, la Plataforma
          solicitará al Gimnasio volver a obtener la firma del socio.
        </p>
      </LegalSection>

      <LegalSection title="8. Propiedad intelectual">
        <p>
          El software, la marca, el diseño, la documentación y los componentes de la Plataforma
          pertenecen al Proveedor o a sus licenciantes. Se otorga al Gimnasio una licencia limitada,
          no exclusiva, no transferible y revocable para usar el servicio mientras la suscripción
          esté vigente.
        </p>
        <p>
          El Gimnasio conserva los derechos sobre sus propios datos, contenidos, marcas y la
          información de sus socios. No está permitido copiar, modificar, descompilar, distribuir ni
          revender la Plataforma sin autorización escrita.
        </p>
      </LegalSection>

      <LegalSection title="9. Disponibilidad, backups y limitaciones">
        <p>
          El Proveedor realiza esfuerzos razonables para mantener el servicio disponible y seguro,
          pero no garantiza que funcione sin interrupciones ni errores. Se realizan copias de
          seguridad cifradas con una retención de 30 copias diarias y 12 mensuales.
        </p>
        <LegalList
          items={[
            'El servicio se presta «tal como está» y según disponibilidad, sin garantía de adecuación a un propósito específico distinto del descripto.',
            'El Proveedor no responde por daños indirectos, lucro cesante o pérdida de datos derivados de un uso indebido, de causas de fuerza mayor o de fallas de servicios de terceros, en la medida permitida por la ley.',
            'El Gimnasio debe conservar sus propias copias o exportaciones cuando la información sea crítica para su operación.',
            'La Plataforma no reemplaza las obligaciones legales, sanitarias, laborales ni comerciales del Gimnasio.',
          ]}
        />
      </LegalSection>

      <LegalSection title="10. Modificaciones">
        <p>
          El Proveedor puede actualizar estos Términos y la Política de privacidad. La versión
          vigente se publica en la Plataforma con su fecha de última actualización. Los cambios
          relevantes se comunicarán por medios razonables; el uso continuado del servicio después de
          la publicación implica su aceptación.
        </p>
      </LegalSection>

      <LegalSection title="11. Ley aplicable y contacto">
        <p>
          Estos Términos se rigen por las leyes de la República Argentina. Las partes se someten a
          la jurisdicción de los tribunales de {LEGAL_CONFIG.jurisdiction}, sin perjuicio de las
          normas imperativas que resulten aplicables.
        </p>
        <p>
          Consultas sobre el servicio o estos Términos: {LEGAL_CONFIG.email}.
        </p>
        <p>
          Titular: {LEGAL_CONFIG.legalName} · CUIT {LEGAL_CONFIG.cuit} · Domicilio:{' '}
          {LEGAL_CONFIG.address}.
        </p>
      </LegalSection>
    </>
  );
}
