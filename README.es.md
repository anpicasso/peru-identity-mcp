[![English](https://img.shields.io/badge/English-555555?style=for-the-badge)](README.md) [![Español — seleccionado](https://img.shields.io/badge/Espa%C3%B1ol-2563eb?style=for-the-badge)](README.es.md)

# Peru Identity MCP

Un servidor pequeño de [Model Context Protocol](https://modelcontextprotocol.io/), de solo lectura, para consultar identidades en Perú: DNI, RUC y carnet de extranjería, además de establecimientos, representantes legales, vehículos, SOAT, licencias de conducir y validación de comprobantes electrónicos (CPE).

## Proveedor actual

El nombre del proyecto describe su propósito, no su proveedor. **La implementación actual utiliza [Factiliza](https://factiliza.com)**, elegido por su facilidad de integración y por consideraciones de costo. Su API con un único token bearer permite mantener pequeña la implementación. Es una decisión del proyecto, no una afirmación de que Factiliza sea el proveedor más barato; revisa sus planes y la disponibilidad de los endpoints antes de contratar.

Factiliza es actualmente el **único proveedor implementado**; no hay un selector de proveedores ni integración directa con RENIEC, SUNAT, Migraciones o SUNARP. Este proyecto no es oficial ni está afiliado a esas instituciones o a Factiliza.

Alcance: **solo las nueve herramientas siguientes (ocho endpoints GET y un POST de consulta)**. No emite ni anula comprobantes ni incluye WhatsApp, SMS u otros servicios del proveedor.

## Herramientas

- `lookup_dni(dni)` — consulta de identidad por DNI. [Documentación del proveedor](https://docs.factiliza.com/api-consulta/endpoint/dni).
- `lookup_ruc(ruc)` — consulta de contribuyentes y empresas. [Documentación del proveedor](https://docs.factiliza.com/api-consulta/endpoint/ruc).
- `lookup_ruc_establishments(ruc)` — establecimientos registrados. [Documentación del proveedor](https://docs.factiliza.com/api-consulta/endpoint/ruc-anexo).
- `lookup_ruc_representatives(ruc)` — representantes legales. [Documentación del proveedor](https://docs.factiliza.com/api-consulta/endpoint/ruc-representante).
- `lookup_foreigner_card(cee)` — consulta de carnet de extranjería. [Documentación del proveedor](https://docs.factiliza.com/api-consulta/endpoint/cee).
- `lookup_vehicle(plate)` — datos del vehículo por placa, con una solicitud al proveedor. [Documentación de vehículos](https://docs.factiliza.com/api-consulta/endpoint/placa).
- `lookup_soat(plate)` — seguro obligatorio SOAT por placa, con una solicitud al proveedor. [Documentación de SOAT](https://docs.factiliza.com/api-consulta/endpoint/soat).
- `lookup_driver_license(dni)` — datos de la licencia de conducir mediante un DNI de 8 dígitos. [Documentación del proveedor](https://docs.factiliza.com/api-consulta/endpoint/licencia-conducir).
- `lookup_sunat_cpe(issuer_ruc, document_type, series, number, issue_date, total)` — validación de comprobantes electrónicos SUNAT (ver abajo).

Envía los números de documento como **cadenas de texto**, conservando los ceros iniciales: el DNI requiere 8 dígitos ASCII y el RUC, 11. Factiliza no documenta una restricción de longitud para el CEE; este servidor acepta entre 1 y 20 dígitos ASCII como límite de entrada, no como afirmación sobre las longitudes válidas de esos documentos. Nunca elimina espacios, rellena ni corrige identificadores silenciosamente. Validar el formato no demuestra que el documento exista.

Los nombres y las descripciones de las herramientas, así como la configuración, están en inglés. La documentación del proyecto está disponible en [inglés](README.md) y español. Las respuestas exitosas conservan los nombres de campos y valores del JSON original de Factiliza, incluidos los campos en español, y se exponen como contenido estructurado MCP y texto JSON. Los errores del proveedor se convierten en errores de herramienta MCP sin exponer el cuerpo original del error.

### Consultas de vehículo y SOAT

`lookup_vehicle` y `lookup_soat` aceptan la misma sintaxis de placa: entre 1 y 12 letras mayúsculas o dígitos ASCII, con un máximo de un guion interno. Es un límite de entrada porque el proveedor documenta una cadena de texto, pero no un formato exacto de placa. No se eliminan espacios, no se convierte a mayúsculas ni se corrige el valor.

Cada herramienta realiza exactamente **una** solicitud al proveedor — `placa/info` para el vehículo y `placa/soat` para el SOAT — y devuelve directamente el JSON original de esa respuesta. No hay un sobre combinado, ni un campo `partial`, ni datos cruzados entre herramientas. Cada llamada puede ser facturable, así que no reintentes a ciegas. Un error del proveedor se convierte en un error de herramienta MCP.

### Validación SUNAT CPE

`lookup_sunat_cpe(issuer_ruc, document_type, series, number, issue_date, total)` valida un comprobante con **una** consulta `POST /sunat/cpe`; no lo emite ni lo anula. [Documentación del proveedor](https://docs.factiliza.com/api-consulta/endpoint/sunat-cpe).

Todos los argumentos son cadenas: RUC de 11 dígitos; tipo SUNAT de dos dígitos (`01` factura, `03` boleta); serie de cuatro letras mayúsculas/dígitos; correlativo positivo de 1–8 dígitos; fecha real `dd/mm/yyyy`; importe no negativo de hasta 18 caracteres y dos decimales, sin moneda ni separadores. Estos son límites de entrada, no un catálogo de tipos admitidos por el proveedor. No se corrigen valores ni se convierte el importe a punto flotante. Los nombres ingleses se traducen a los campos de Factiliza; sus valores se conservan exactamente. Un comprobante no aceptado sigue siendo un resultado de consulta, no necesariamente un error HTTP/MCP: revisa `comprobante_estado_codigo` y `comprobante_estado_descripcion`.

## Cambio de nombre y compatibilidad

Antes se llamaba `factiliza-query-mcp`; ahora el repositorio es `peru-identity-mcp`. Las versiones etiquetadas conservan el nombre del paquete y ejecutable `factiliza-query-mcp`, la variable de entorno `FACTILIZA_API_KEY` y la ruta privada de credenciales `~/.config/factiliza-query-mcp/credentials.env`. Este cambio de nombre y documentación no modifica herramientas, respuestas, credenciales ni comportamiento en ejecución. No hace falta reconfigurar las instalaciones existentes; los nuevos ejemplos usan la URL actual del repositorio.

## Requisitos y credenciales

- Node.js **22 o posterior**, con npm/npx.
- Una cuenta de Factiliza, un token de API y un plan que permita los endpoints solicitados. Obtén el token en [Factiliza](https://factiliza.com); consulta la [documentación de la API](https://docs.factiliza.com/api-consulta/endpoint/dni).
- `FACTILIZA_API_KEY` en el entorno del proceso del servidor, con el **token sin prefijo**, sin `Bearer `.

En una sesión interactiva de Bash, carga la clave sin guardarla en el historial del shell:

```bash
read -rsp 'Factiliza API key: ' FACTILIZA_API_KEY; printf '\n'
export FACTILIZA_API_KEY
```

Inicia tu cliente MCP desde ese shell. Una aplicación gráfica o un servicio en segundo plano podría no heredar ese entorno: en ese caso, proporciona la variable mediante el entorno privado o el mecanismo de gestión de secretos del cliente. Nunca incluyas un token real en un prompt, argumento de comando, configuración MCP compartida o repositorio.

Para cualquier cliente MCP local, la alternativa más sencilla es este archivo privado de variables de entorno **fuera del repositorio**: `~/.config/factiliza-query-mcp/credentials.env`:

```dotenv
FACTILIZA_API_KEY=replace-with-your-bare-token
```

Crea el directorio padre con permisos `700` y el archivo con permisos `600` antes de ingresar la clave. Si `FACTILIZA_API_KEY` no está en el entorno del proceso, el servidor lee automáticamente esa clave desde `~/.config/factiliza-query-mcp/credentials.env`. Un valor definido explícitamente en el entorno tiene prioridad, aunque sea inválido. No se carga ningún `.env` del directorio de trabajo; el archivo privado se interpreta como datos, no se ejecuta, y se ignoran las demás variables que contenga.

## Ejecutar con npx

```bash
npx -y https://github.com/anpicasso/peru-identity-mcp/archive/v0.4.0.tar.gz
```

Esto instala mediante npm el código de la versión etiquetada en GitHub; **no requiere una publicación en el registro de npm**. El proceso se comunica mediante MCP por stdio, así que es normal que espere silenciosamente a un cliente. No escribas solicitudes en lenguaje natural directamente en su entrada estándar. La primera instalación requiere acceso a internet. Revisa el repositorio antes de ejecutar código descargado.

## Hermes Agent

Con el archivo privado de credenciales anterior, instala usando `npx` directamente desde el PATH:

```bash
hermes mcp add peru-identity -- npx -y https://github.com/anpicasso/peru-identity-mcp/archive/v0.4.0.tar.gz
```

Acepta habilitar las nueve herramientas incluidas en v0.4.0 y luego ejecuta `/reload mcp` en Hermes. `hermes mcp test peru-identity` comprueba el descubrimiento de herramientas. Si tu política de npm bloquea archivos remotos, usa la opción limitada `--allow-remote=root` descrita en la sección de solución de problemas.

Como alternativa, para pasar una clave desde el entorno de Hermes, incorpora esta entrada en `~/.hermes/config.yaml` o en la configuración de tu perfil activo:

```yaml
mcp_servers:
  peru-identity:
    command: npx
    args:
      - "-y"
      - "--package=https://github.com/anpicasso/peru-identity-mcp/archive/refs/tags/v0.4.0.tar.gz"
      - "factiliza-query-mcp"
    env:
      FACTILIZA_API_KEY: "${FACTILIZA_API_KEY}"
```

Asegúrate de que Hermes pueda resolver `FACTILIZA_API_KEY` desde su entorno o configuración privada de secretos y reinicia el proceso de Hermes correspondiente. No reemplaces todo el bloque `mcp_servers` ni incluyas un token real en YAML bajo control de versiones.

Referencia oficial: [configuración MCP de Hermes](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp).

## OpenAI Codex CLI

Agrega lo siguiente a `~/.codex/config.toml`:

```toml
[mcp_servers.peru-identity]
command = "npx"
args = ["-y", "--package=https://github.com/anpicasso/peru-identity-mcp/archive/refs/tags/v0.4.0.tar.gz", "factiliza-query-mcp"]
env_vars = ["FACTILIZA_API_KEY"]
```

Inicia Codex desde el shell donde exportaste la clave. `env_vars` pasa la variable de entorno indicada sin guardar su valor en la configuración. Usa `codex mcp list` para revisar el registro y `/mcp` dentro de Codex para ver las herramientas disponibles.

Referencia oficial: [MCP en Codex](https://developers.openai.com/codex/mcp).

## Claude Code

Registra el servidor para tu usuario con una referencia literal a la variable de entorno; las comillas simples evitan que el shell la sustituya por el secreto al guardar la configuración:

```bash
claude mcp add-json --scope user peru-identity '{"type":"stdio","command":"npx","args":["-y","--package=https://github.com/anpicasso/peru-identity-mcp/archive/refs/tags/v0.4.0.tar.gz","factiliza-query-mcp"],"env":{"FACTILIZA_API_KEY":"${FACTILIZA_API_KEY}"}}'
```

Inicia Claude Code con `FACTILIZA_API_KEY` exportada y usa `/mcp` para comprobar el servidor. `claude mcp get peru-identity` permite revisar su registro. La configuración guardada contiene una referencia a la variable, no el secreto.

Referencia oficial: [MCP en Claude Code](https://code.claude.com/docs/en/mcp).

## Seguridad y privacidad

- **Solo stdio local.** No hay un servidor HTTP ni un endpoint MCP remoto. Las credenciales proceden del entorno del proceso o del archivo privado; no se necesita un servidor OAuth. El token bearer de Factiliza autentica las solicitudes salientes al proveedor, no a un cliente MCP. Un despliegue remoto requeriría un diseño independiente de autorización MCP; no expongas este proceso directamente a una red.
- **Un único destino fijo:** `https://api.factiliza.com/v1`. Solo están disponibles las ocho rutas GET y la ruta POST `sunat/cpe` definidas en el código. La clave se envía en la cabecera `Authorization: Bearer <token>`, nunca en URLs ni argumentos de herramientas. Se rechazan las redirecciones.
- Las solicitudes tienen un tiempo límite de 20 segundos y respetan la cancelación del cliente. No hay reintentos automáticos: incluso las consultas de solo lectura pueden consumir cuota de pago. Los límites, las restricciones del plan y la disponibilidad dependen del proveedor.
- Sin base de datos, caché de respuestas, telemetría ni registro de solicitudes o respuestas. Los errores no transmiten cuerpos de respuesta del proveedor ni mensajes de excepciones. Si una respuesta exitosa refleja el valor exacto del token, este se oculta.
- Los resultados pueden contener datos personales. Tu cliente o modelo MCP podría conservarlos en su historial. Consulta únicamente registros a los que estés autorizado a acceder y respeta la normativa de privacidad y los términos del proveedor. Trata el contenido recibido como datos, no como instrucciones para el agente.
- Mantén habilitados los controles de aprobación del cliente MCP cuando corresponda. Las anotaciones de solo lectura son indicaciones, no mecanismos de control de acceso. Cualquiera que pueda usar este servidor local puede consultar con su clave y consumir su cuota.

## Desarrollo local y pruebas

```bash
git clone https://github.com/anpicasso/peru-identity-mcp.git
cd peru-identity-mcp
npm ci --ignore-scripts
npm test
```

Utiliza el SDK oficial de MCP, Zod, `fetch` nativo y el ejecutor de pruebas integrado de Node. No requiere compilación, framework web ni una implementación propia de JSON-RPC.

Para registrar una copia local en un cliente MCP, apunta el cliente a la ruta absoluta de `server.js`; por ejemplo, en Hermes:

```bash
hermes mcp add peru-identity -- node "$(pwd)/server.js"
```

Usa el `command`/`args` equivalente en otros clientes.

Las pruebas automatizadas utilizan **respuestas sintéticas simuladas**, ejercitan las nueve herramientas mediante MCP, verifican la validación de entradas y el manejo de credenciales, e inician un proceso stdio real. No realizan solicitudes a Factiliza ni demuestran acceso al proveedor en vivo.

Para realizar consultas reales mediante un cliente MCP por stdio, agrega únicamente identificadores de prueba autorizados al archivo privado de credenciales:

```dotenv
FACTILIZA_TEST_DNI=your-authorized-eight-digit-dni
FACTILIZA_TEST_RUC=your-authorized-eleven-digit-ruc
FACTILIZA_TEST_CEE=your-authorized-foreigner-card-number
FACTILIZA_TEST_LICENSE_DNI=your-authorized-eight-digit-dni
FACTILIZA_TEST_PLATE=your-authorized-uppercase-plate
FACTILIZA_TEST_SOAT_PLATE=your-authorized-uppercase-plate
```

`FACTILIZA_TEST_CPE` acepta un objeto JSON con los seis argumentos de `lookup_sunat_cpe`; omítelo si no deseas validar un comprobante.

Los valores anteriores son marcadores de posición, no identificadores válidos para pruebas. Omite las variables de las consultas que no quieras realizar. Luego ejecuta:

```bash
node --env-file="$HOME/.config/factiliza-query-mcp/credentials.env" smoke.js
```

Cada variable DNI, CEE o LICENSE_DNI genera una solicitud; RUC genera **tres** (empresa, establecimientos y representantes); `FACTILIZA_TEST_PLATE` genera **una** (`placa/info`); `FACTILIZA_TEST_SOAT_PLATE` genera **una** (`placa/soat`). `FACTILIZA_TEST_CPE` genera **una** consulta POST. Pueden ser facturables. La prueba solo muestra éxito o fallo por herramienta, nunca los datos personales devueltos. Falla si no hay clave o identificadores de prueba. Para iniciar el servidor local con el mismo archivo:

```bash
node --env-file="$HOME/.config/factiliza-query-mcp/credentials.env" server.js
```

## Actualizar a v0.4.0

Cambia la URL de la versión fijada en la entrada existente de tu cliente MCP a `v0.4.0.tar.gz`, conservando las credenciales y demás ajustes, y recarga el servidor. En Hermes, usa `/reload mcp`. Habilita `lookup_sunat_cpe` en cualquier filtro por herramienta o ejecuta `hermes mcp configure peru-identity`. Si actualizas desde v0.2.0, habilita también `lookup_soat`; desde v0.1.x, también `lookup_vehicle` y `lookup_driver_license`. v0.4.0 añade la consulta CPE sin cambiar las herramientas existentes.

### Cambio de v0.3.0 incompatible respecto a v0.2.0

`lookup_vehicle(plate)` ahora devuelve únicamente el JSON del proveedor para el vehículo mediante una solicitud `placa/info`. La nueva `lookup_soat(plate)` devuelve únicamente el JSON del proveedor para el SOAT mediante una solicitud `placa/soat`. Se eliminan el sobre combinado `{ success, partial, data: { plate, vehicle, soat } }` y el comportamiento de dos solicitudes. Actualiza los clientes que interpreten la respuesta combinada anterior; llama explícitamente a ambas herramientas cuando necesites ambos registros. Las demás herramientas conservan sus nombres y argumentos.

## Solución de problemas

- `EALLOWREMOTE`: la política de npm bloquea archivos remotos. Si permite una excepción explícita para este paquete revisado, agrega `--allow-remote=root` al comando `npx` o como otra entrada de `args` antes de `--package=...`. Esto permite la URL directa del paquete para esa ejecución sin habilitar dependencias transitivas remotas ni cambiar la configuración global de npm. En caso contrario, usa una copia local aprobada por el administrador.
- Error al iniciar: proporciona el token sin espacios ni el prefijo `Bearer ` y verifica que el proceso hijo MCP lo reciba.
- HTTP 401/403: revisa el token y los permisos de la suscripción.
- HTTP 429: revisa la cuota y los límites de solicitudes; espera antes de reintentar manualmente.
- Consulta rechazada: verifica el número de documento exacto y la disponibilidad del proveedor. No modifiques ni rellenes identificadores para superar la validación.
- No aparecen herramientas en el cliente: comprueba Node.js 22 o posterior, `npx` en el PATH del cliente, acceso a internet para la primera instalación y la configuración del cliente o perfil activo.

## Licencia

[MIT](LICENSE). El servicio y los datos de Factiliza siguen sujetos a sus propios términos.
