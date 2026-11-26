# MedAsistencia

Sistema web de gestión para un centro médico, construido con **Python, Flask, Jinja2, JavaScript y SQLite**. La aplicación organiza usuarios, pacientes, médicos, citas, horarios, asistencia y consultas. La atención de soporte se gestiona mediante un chat en vivo entre usuarios autenticados y administradores.

> **Estado de esta entrega:** este README describe el código que contiene este paquete, no certifica que todos los flujos estén libres de errores. La revisión estática encontró defectos funcionales y de seguridad que deben resolverse antes de utilizar el sistema con información clínica real o exponerlo a una red.

---

## 1. Qué hace la aplicación

MedAsistencia es una aplicación web con dos partes:

- **Interfaz web:** páginas HTML renderizadas con Jinja2, estilos CSS y scripts JavaScript. Se accede desde un navegador.
- **Servidor:** Flask recibe las solicitudes, comprueba la sesión y el rol, ejecuta la lógica de cada módulo y consulta o actualiza SQLite.

### Módulos incluidos en el código

| Módulo | Función principal |
|---|---|
| Inicio y autenticación | Página pública, inicio de sesión, registro de pacientes y recuperación de contraseña por correo. |
| Paneles | Paneles diferenciados para administración, médicos, recepción y pacientes. |
| Usuarios | Administración de cuentas, roles, activación y desactivación. |
| Médicos | Perfiles profesionales, especialidades y directorio. |
| Pacientes | Datos de contacto y perfil del paciente. |
| Citas | Creación, consulta, confirmación, cancelación, reagendamiento y calendario. |
| Horarios | Bloques de atención de los médicos, consulta semanal y búsqueda de franjas horarias. |
| Consultas | Consulta de pacientes relacionados con el médico e historial clínico disponible. |
| Diagnósticos y perfusiones | Registro de diagnósticos y asignaciones asociadas al paciente. |
| Asistencia | Registro de entrada y salida y procesos para marcar ausencias. |
| Reportes | Indicadores de citas, cumplimiento, nuevos pacientes y ocupación médica. |
| Soporte en vivo | Chat autenticado para usuarios, con conversaciones atendidas exclusivamente por administradores. |
| MediBot | Respuestas predefinidas y consultas limitadas a información del sistema. |

**MediBot no es un modelo de inteligencia artificial generativa.** En esta versión funciona principalmente mediante palabras clave, respuestas predefinidas y algunas consultas a la base de datos. No se identifica una conexión con un proveedor externo de modelos de IA.

Algunas funcionalidades descritas arriba tienen incidencias pendientes. Por ejemplo, existen rutas de páginas que llaman a plantillas ausentes y hay problemas conocidos en los horarios y en el registro de asistencia. No debe interpretarse esta lista como una certificación de que cada módulo haya superado pruebas funcionales.

---

## 2. Roles de usuario

El sistema contempla cuatro roles. El antiguo rol Soporte (id_rol = 5) fue retirado. Los permisos de cada pantalla y de cada API se determinan en el servidor; ocultar un botón en el navegador no sustituye esa autorización.

| Rol | Uso previsto |
|---|---|
| **Administrador** | Gestionar usuarios, médicos, pacientes, citas, horarios, asistencia y configuración operativa. |
| **Médico** | Consultar su agenda y horario, atender pacientes relacionados, registrar diagnósticos y gestionar sus registros permitidos. |
| **Recepcionista** | Gestionar pacientes, agenda, citas, horarios y consultar directorios y reportes de recepción. |
| **Paciente** | Acceder a su panel, sus citas y la información propia que la aplicación habilite. El registro público queda pendiente de completar/activar el perfil. |

La aplicación crea estos roles durante la inicialización de una base de datos nueva. El código asocia actualmente los permisos a identificadores numéricos concretos; no se deben reordenar ni importar roles manualmente sin una migración controlada.

---

## 3. Requisitos del equipo

### Para desarrollo local en Windows

- Windows 10 u 11 de 64 bits.
- Python **3.10 o superior**. Como punto de partida, se recomienda probar con Python 3.11 o 3.12.
- El lanzador `py` de Python o el comando `python` disponible en PATH.
- Navegador actualizado: Microsoft Edge, Google Chrome o Firefox.
- Conexión a Internet para cargar las bibliotecas JavaScript y CSS que actualmente se sirven desde CDN. Sin conexión, algunas pantallas y gráficos pueden no funcionar correctamente.
- Permisos de escritura en la carpeta del proyecto para crear la base de datos, los archivos auxiliares de SQLite y los logs.

No se requiere instalar un servidor SQL independiente: se utiliza el módulo `sqlite3` incluido con Python.

### Dependencias Python

Las dependencias declaradas en `requirements.txt` son:

- `Flask`
- `Flask-Cors`
- `Flask-WTF`
- `PyJWT`
- `reportlab`
- `Werkzeug`

El archivo actual no fija versiones ni incluye un archivo de bloqueo de dependencias. Por tanto, la instalación puede resolver versiones distintas con el tiempo. `PyJWT` no aparece utilizado por los módulos Python revisados; debe confirmarse si se conserva o se elimina en una futura limpieza.

---

## 4. Instalación en Windows 10/11

Los siguientes pasos están pensados para una copia del proyecto descomprimida en una carpeta local, por ejemplo `C:\Proyectos\MedAsistencia`.

### 4.1. Comprobar Python

Abre **PowerShell** o **Símbolo del sistema (CMD)** y ejecuta:

```powershell
py -3 --version
```

Si `py` no está disponible, prueba:

```powershell
python --version
```

Debe mostrarse Python 3.10 o superior. Si Windows no reconoce ninguno de los comandos, instala Python desde [python.org](https://www.python.org/downloads/) y habilita la opción para añadir Python al PATH. Cierra y vuelve a abrir la terminal después de instalarlo.

### 4.2. Abrir la carpeta del proyecto

En PowerShell:

```powershell
cd C:\Proyectos\MedAsistencia
```

En CMD:

```cmd
cd /d C:\Proyectos\MedAsistencia
```

Sustituye la ruta por la ubicación real en tu equipo. Ejecuta los comandos siguientes desde la carpeta que contiene `run.py` y `requirements.txt`.

### 4.3. Crear las carpetas de trabajo

La aplicación guarda SQLite en `instance\MedAsistencia.db`. El código crea la carpeta `logs` al iniciar, pero no crea automáticamente la carpeta `instance`; por eso hay que crearla antes del primer arranque:

PowerShell:

```powershell
New-Item -ItemType Directory -Force .\instance | Out-Null
```

CMD:

```cmd
if not exist instance mkdir instance
```

### 4.4. Crear un entorno virtual

Es importante crear un entorno virtual **en Windows**. No reutilices la carpeta `venv` que pueda venir dentro de una copia generada en Linux: los ejecutables y rutas de un entorno virtual no son portables entre sistemas operativos.

PowerShell o CMD:

```powershell
py -3 -m venv .venv
```

Si no dispones del lanzador `py`, usa `python -m venv .venv`.

### 4.5. Activar el entorno virtual

En PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

Si PowerShell bloquea la activación por la política de ejecución, permite scripts únicamente en la terminal actual y vuelve a activar:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

En CMD:

```cmd
.venv\Scripts\activate.bat
```

Cuando el entorno está activo, normalmente aparece `(.venv)` al inicio de la línea de comandos.

### 4.6. Instalar dependencias

Con el entorno virtual activo:

```powershell
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Si la instalación falla, comprueba primero que estás en la carpeta correcta y que el entorno virtual aparece activo. No instales paquetes globalmente como primera solución.

### 4.7. Iniciar por primera vez

```powershell
python run.py
```

En el arranque directo, `run.py` crea las tablas que falten e inserta los roles, especialidades y la cuenta administrativa inicial. Cuando el servidor esté listo, abre en el navegador:

**http://127.0.0.1:5000**

La configuración predeterminada escucha únicamente en `127.0.0.1`, por lo que la aplicación queda accesible desde el mismo equipo y no desde otros dispositivos de la red.

Para detener el servidor, vuelve a la terminal y pulsa `Ctrl+C`.

---

## 5. Inicializar la base de datos y cargar datos de demostración

### 5.1. Base de datos vacía

No necesitas ejecutar un comando SQL manual. En un inicio directo con `python run.py`, la función `init_database()` se ejecuta antes de iniciar el servidor. La base de datos se crea en:

```text
instance/MedAsistencia.db
```

**Importante:** `init_database()` crea tablas que faltan y agrega algunas columnas heredadas. No es un sistema completo de migraciones versionadas y no debe suponerse que actualizar el código sobre cualquier base antigua sea siempre seguro.

### 5.2. Datos de demostración

`seed.py` inserta registros de ejemplo: médicos, personal de recepción, pacientes, citas, horarios y diagnósticos. Para cargar esos datos en una base nueva:

1. Inicia una vez la aplicación con `python run.py` para crear el esquema.
2. Detén el servidor con `Ctrl+C`.
3. Ejecuta:

   ```powershell
   python seed.py
   ```

4. Vuelve a iniciar la aplicación:

   ```powershell
   python run.py
   ```

No ejecutes el sembrado sobre una base que contenga información de trabajo. Aunque el script comprueba algunos registros existentes, no es una herramienta de migración ni debe utilizarse para reparar o mezclar bases con datos reales. Para una prueba limpia, crea una copia nueva del proyecto con una base de datos vacía o realiza una copia de seguridad antes de sustituir la base actual.

### 5.3. Credenciales de demostración

En una **base de datos nueva**, la inicialización crea esta cuenta administrativa:

| Usuario | Contraseña | Rol |
|---|---|---|
| `admin` | `admin123` | Administrador |

Después de ejecutar `seed.py`, se crean las cuentas de ejemplo siguientes:

| Usuario | Contraseña | Rol |
|---|---|---|
| `mgonzalez` | `medico123` | Médico |
| `crodriguez` | `medico123` | Médico |
| `aperez` | `medico123` | Médico |
| `lmartinez` | `recepcion123` | Recepcionista |
| `paciente1` a `paciente6` | `paciente123` | Paciente |

Estas credenciales son públicas dentro del código y **solo sirven para pruebas con datos de demostración**. Cambia o elimina todas antes de cualquier despliegue compartido. La creación inicial del administrador usa `INSERT OR IGNORE`: si ya existe un usuario `admin`, volver a iniciar el sistema no garantiza que su contraseña se restablezca a `admin123`.

### 5.4. Registro público de pacientes

El formulario público crea cuentas con rol de paciente; no permite asignarse el rol de médico, administrador o recepción enviando un valor desde el navegador. Sin embargo, el registro no deja al usuario listo para entrar: el código de autenticación comprueba que exista el perfil correspondiente en la tabla `Pacientes`. Por tanto, la cuenta nueva requiere que administración complete/active la asociación del perfil antes de que pueda iniciar sesión.

---

## 6. Configuración mediante variables de entorno

La configuración se lee desde las variables de entorno del proceso. El proyecto no incluye `python-dotenv`, por lo que crear un archivo `.env` por sí solo **no** hace que Flask lea esas variables.

### 6.1. Variables disponibles

| Variable | Valor predeterminado | Descripción |
|---|---|---|
| `PORT` | `5000` | Puerto del servidor de desarrollo. |
| `FLASK_HOST` | `127.0.0.1` | Interfaz de red donde escucha Flask. |
| `FLASK_DEBUG` | `1` | Activa el modo debug si vale `1`, `true` o `yes`. El valor predeterminado actual activa debug. |
| `SECRET_KEY` | Aleatoria por proceso | Clave que firma las sesiones Flask. Debe ser estable y secreta para un entorno persistente. |
| `FLASK_ENV` | Sin definir | Si vale `production`, la aplicación exige `SECRET_KEY` y marca la cookie como `Secure`. |
| `EMAIL_SENDER` | Dirección de Gmail configurada en el código | Dirección usada como usuario/remitente SMTP. |
| `SMTP_SERVER` | `smtp.gmail.com` | Servidor SMTP. |
| `SMTP_PORT` | `587` | Puerto SMTP; debe ser un número. |
| `EMAIL_PASSWORD` | Vacía | Credencial SMTP o contraseña de aplicación del proveedor. |

### 6.2. Definir variables en PowerShell

Los valores definidos con `$env:` duran durante esa sesión de PowerShell y se heredan por los procesos iniciados desde ella.

```powershell
$env:PORT = "5000"
$env:FLASK_HOST = "127.0.0.1"
$env:FLASK_DEBUG = "1"
```

Para generar una clave aleatoria de sesión, ejecuta:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Copia el resultado y asígnalo a `SECRET_KEY` antes de iniciar el servidor:

```powershell
$env:SECRET_KEY = "PEGA_AQUI_LA_CLAVE_GENERADA"
```

Usa la misma clave en los reinicios de esa instalación. No la publiques, no la incluyas en Git y no compartas capturas que la muestren. Si la clave cambia, las sesiones firmadas con la anterior dejarán de ser válidas.

### 6.3. Configurar el correo de recuperación

Para que el envío de códigos de recuperación funcione, deben configurarse las credenciales SMTP válidas del remitente. Ejemplo de PowerShell:

```powershell
$env:EMAIL_SENDER = "cuenta-del-sistema@dominio.com"
$env:SMTP_SERVER = "smtp.gmail.com"
$env:SMTP_PORT = "587"
$env:EMAIL_PASSWORD = "CREDENCIAL_SMTP_O_CONTRASENA_DE_APLICACION"
```

Usa la configuración que indique tu proveedor de correo. No utilices la contraseña habitual de una cuenta personal cuando el proveedor requiera una contraseña de aplicación. El código actual no incorpora un gestor de secretos ni una pantalla de configuración SMTP.

---

## 7. Uso básico por rol

Los nombres de las páginas y las opciones visibles dependen del rol de la sesión. Este resumen describe el recorrido funcional previsto y los módulos localizados en el código.

### Administrador

1. Entra en `/login` con una cuenta administrativa.
2. Desde el panel administrativo puede acceder a usuarios, médicos, pacientes, citas, horarios y asistencia.
3. Crea o activa las cuentas y perfiles que deban utilizar el sistema.
4. Gestiona las citas y los horarios del personal.
5. Abre **Soporte en Vivo** para responder conversaciones abiertas, marcarlas como resueltas o clasificarlas como spam.

### Recepción

1. Entra con una cuenta de recepción activa.
2. Utiliza el panel de recepción para consultar la agenda y los indicadores.
3. Registra o actualiza los perfiles de pacientes.
4. Agenda y gestiona citas, consulta horarios y utiliza el directorio médico.
5. Consulta los reportes de recepción disponibles.

### Médico

1. Entra con una cuenta asociada a un perfil en `Medicos`.
2. Consulta su panel, sus citas y su horario.
3. Accede a los pacientes con los que tenga una relación asistencial registrada.
4. Consulta el historial disponible y registra diagnósticos o asignaciones permitidas.
5. Registra su asistencia conforme a las reglas definidas por el sistema.

### Paciente

1. Completa el registro público.
2. Espera a que administración complete/active su perfil.
3. Accede al panel para consultar sus citas y la información habilitada para su cuenta.

### Soporte en vivo

1. MediBot responde primero las consultas frecuentes. Cuando no encuentra una respuesta adecuada, ofrece la opción **Hablar con un humano**.
2. El usuario debe iniciar sesión para abrir el chat. La página FAQ también ofrece el botón **Contactar Soporte**, sujeto a la misma autenticación.
3. Cada usuario puede mantener una sola conversación abierta a la vez. Las conversaciones resueltas permiten iniciar otra; una conversación marcada como spam bloquea nuevas solicitudes de ese usuario.
4. El backend limita a **un mensaje cada 15 minutos** por usuario para prevenir spam. Un segundo mensaje dentro de esa ventana recibe HTTP `429 Too Many Requests`.
5. Solo los administradores pueden consultar la bandeja global y responder desde `/admin/soporte`. El historial solo puede consultarlo el propietario de la conversación o un administrador.
6. El panel actualiza la bandeja y el historial mediante polling cada cinco segundos. Al marcar una conversación como spam, el bloqueo se aplica en el servidor, no solo en la interfaz.

#### API del chat

Todas las rutas `POST` requieren la sesión autenticada correspondiente y el token CSRF de la página (`X-CSRFToken`). Los cuerpos y respuestas usan JSON.

| Método y ruta | Permiso | Función |
|---|---|---|
| `POST /api/chat/solicitar` | Usuario autenticado | Devuelve la conversación abierta existente o crea una nueva. Responde `403` si el usuario está bloqueado por spam. |
| `POST /api/chat/enviar` | Propietario o Admin | Envía un mensaje de hasta 2.000 caracteres. Límite de usuario: 1 mensaje cada 15 minutos. El exceso responde `429` con cabecera `Retry-After: 900`. |
| `GET /api/chat/mensajes/<id_conversacion>` | Propietario o Admin | Devuelve el historial y marca como leídos los mensajes recibidos por quien lo consulta. |
| `GET /api/chat/conversaciones` | Solo Admin | Devuelve las conversaciones abiertas, ordenadas por actividad, con nombre y mensajes no leídos. |
| `POST /api/chat/archivar` | Solo Admin | Acepta `estado: "Resuelto"` o `estado: "Spam"`. Spam impide futuras solicitudes de chat de esa cuenta. |

El límite de mensajes se aplica en SQLite dentro de una transacción de escritura (`BEGIN IMMEDIATE`), por lo que solicitudes simultáneas de la misma cuenta no pueden saltarse el contador mediante concurrencia. El índice único parcial de la base también impide que existan dos conversaciones abiertas del mismo usuario.

---

## 8. Arquitectura y estructura de carpetas

La aplicación sigue un patrón de fábrica Flask (`create_app`) y separa la lógica por *Blueprints*. `run.py` es el punto de arranque para desarrollo local.

```text
MedAsistencia/
│
├── app/
│   ├── __init__.py              # Fábrica Flask y registro de Blueprints
│   ├── config.py                # Rutas y configuración de correo
│   ├── extensions.py            # Conexiones y compatibilidad con sqlite3
│   ├── middleware.py            # Sesión, autenticación y permisos por rol
│   ├── blueprints/              # Rutas y lógica de cada módulo
│   ├── schema/                  # Creación y evolución inicial del esquema
│   └── utils/                   # Validadores y normalización de fechas
│
├── templates/                   # HTML/Jinja2 y parciales compartidos
├── static/
│   ├── css/                     # Estilos
│   ├── js/                      # Lógica del navegador
│   └── img/                     # Imágenes y recursos gráficos
│
├── instance/                    # Base SQLite local (se crea/usa en ejecución)
├── logs/                        # Logs de la aplicación
├── requirements.txt             # Dependencias Python
├── run.py                       # Entrada para desarrollo local
├── seed.py                      # Datos de demostración
├── README.md                    # Esta guía
```

### Blueprints principales

- `views.py`: páginas HTML y navegación.
- `auth.py`: registro e inicio de sesión.
- `users.py`: gestión de usuarios y recuperación de contraseña.
- `doctors.py` y `patients.py`: perfiles de médicos y pacientes.
- `appointments.py`: citas, diagnósticos y perfusiones.
- `schedules.py`: horarios y franjas.
- `asistencia.py`: registros de asistencia.
- `consultas.py`: consulta de pacientes e historial.
- `dashboard.py` y `reports.py`: indicadores y reportes.
- `chatbot.py`: MediBot.
- `live_chat.py`: API del chat de soporte en vivo y controles anti-spam.
- `user_profile.py`: perfil del usuario autenticado.

### Flujo de una solicitud

1. El navegador solicita una página o endpoint `/api/...`.
2. Flask enruta la solicitud al Blueprint correspondiente.
3. Los decoradores `login_required` y `role_required` comprueban sesión y rol cuando se aplican.
4. La función de ruta valida los datos, consulta SQLite mediante `get_db_connection()` y ejecuta la operación.
5. El servidor devuelve HTML o JSON y JavaScript actualiza la interfaz.

Las consultas SQL utilizan parámetros `?` para enlazar valores. No se debe introducir concatenación de datos del usuario en SQL. Las consultas dinámicas que construyen fragmentos SQL deben limitar los nombres de columnas a listas internas permitidas.

---

## 9. Base de datos y archivos generados

### Base de datos

La ubicación configurada es:

```text
instance/MedAsistencia.db
```

El esquema actual incluye tablas para roles, usuarios, especialidades, médicos, pacientes, citas, perfusiones, asignaciones de perfusiones, diagnósticos, horarios, tokens de recuperación, turnos, asistencias, `Chat_Conversaciones` y `Chat_Mensajes`. Las instalaciones nuevas ya no crean la tabla heredada de tickets.

La conexión habilita claves foráneas de SQLite y modo WAL. En modo WAL pueden aparecer archivos auxiliares junto al archivo principal, por ejemplo `MedAsistencia.db-wal` y `MedAsistencia.db-shm`. Son parte del funcionamiento normal mientras la base de datos está abierta.

Al ejecutar `init_database.py` sobre una base existente, las cuentas que aún tengan `id_rol = 5` se desactivan y se reasignan al rol Paciente para no conceder privilegios. Después se elimina el registro del rol Soporte. Si la base antigua contiene una tabla `soporte` de tickets, se conserva como dato histórico, pero la aplicación ya no ofrece endpoints ni paneles para gestionarla.

### Copias de seguridad

- Detén la aplicación antes de realizar una copia manual sencilla del archivo SQLite.
- Si la aplicación está activa y utiliza WAL, no copies únicamente el archivo `.db` como si fuera una instantánea garantizada: utiliza la API de backup de SQLite o detén correctamente el servicio y verifica la copia.
- Guarda los respaldos fuera de la carpeta pública del servidor, con acceso restringido y cifrado de almacenamiento conforme a la política del centro.
- Prueba periódicamente que puedes restaurar una copia en una instancia separada.
- No subas una base de datos con datos personales o clínicos a un repositorio, servicio de intercambio o conversación pública.

### Logs

La aplicación escribe en:

```text
logs/app.log
```

Los logs pueden contener mensajes técnicos y, según las rutas actuales, información sensible enviada por los formularios. No compartas ese archivo sin revisarlo y anonimizarlo. La rotación, retención y protección de acceso de los logs deben configurarse antes de un despliegue compartido.

---

## 10. Recursos del navegador y conectividad

Las plantillas cargan varias bibliotecas desde CDNs externos, entre ellas Bootstrap, jQuery, DataTables, Chart.js, FullCalendar, Flatpickr, Select2, Font Awesome, jsPDF, pdfmake y JSZip. Por eso:

- El navegador necesita acceso a Internet para descargar esos recursos, aunque Flask y SQLite funcionen localmente.
- Una caída, bloqueo de red o cambio de versión en un CDN puede afectar tablas, calendarios, gráficos o exportaciones.
- La aplicación utiliza versiones distintas de algunas bibliotecas en diferentes páginas. Conviene centralizar y fijar las versiones.
- No se ha preparado ni verificado un modo totalmente desconectado (*offline*).

---

## 11. Comandos habituales

| Acción | Comando |
|---|---|
| Activar entorno en PowerShell | `.\.venv\Scripts\Activate.ps1` |
| Activar entorno en CMD | `.venv\Scripts\activate.bat` |
| Instalar dependencias | `python -m pip install -r requirements.txt` |
| Actualizar pip | `python -m pip install --upgrade pip` |
| Ejecutar la aplicación | `python run.py` |
| Cargar datos de ejemplo | `python seed.py` (después de inicializar el esquema) |
| Detener el servidor | `Ctrl+C` |
| Desactivar entorno virtual | `deactivate` |

Para utilizar otro puerto en PowerShell:

```powershell
$env:PORT = "5050"
python run.py
```

Después abre `http://127.0.0.1:5050`.

---

## 12. Solución de problemas en Windows

### `py` o `python` no se reconoce

Python no está en PATH o no está instalado. Instala Python, habilita la integración PATH, cierra la terminal y vuelve a abrirla. Comprueba con `py -3 --version` o `python --version`.

### PowerShell no permite activar `.venv`

Ejecuta `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` en esa misma ventana y vuelve a ejecutar `\.venv\Scripts\Activate.ps1`. La opción `Process` no cambia permanentemente la política del equipo.

### Error al abrir o crear `instance/MedAsistencia.db`

Comprueba que existe la carpeta `instance` junto a `run.py` y que tu usuario de Windows tiene permiso de escritura. No ejecutes simultáneamente dos copias del proyecto apuntando al mismo archivo de base de datos.

### El puerto 5000 está ocupado

Cambia temporalmente el puerto:

```powershell
$env:PORT = "5050"
python run.py
```

En CMD:

```cmd
set PORT=5050
python run.py
```

### La recuperación de contraseña no envía el correo

Verifica `EMAIL_SENDER`, `SMTP_SERVER`, `SMTP_PORT` y `EMAIL_PASSWORD`, revisa las restricciones de autenticación del proveedor y comprueba que el equipo tenga salida de red. Sin una credencial SMTP configurada el envío no está preparado.

### Las páginas cargan sin estilos, gráficos o calendarios

Comprueba la conexión a Internet y que la red permita los dominios CDN utilizados por las plantillas. El paquete no contiene copias locales de todas esas bibliotecas.

### El usuario tiene que volver a iniciar sesión después de reiniciar

En modo de desarrollo, si `SECRET_KEY` no se define, Flask genera una clave nueva al arrancar y las cookies de sesiones anteriores dejan de ser válidas. Define una clave estable en el entorno antes de iniciar la aplicación.

### Aparece `no such table` o faltan roles

En el arranque habitual con `python run.py` se llama a `init_database()`. Si ejecutas un script directamente, una herramienta WSGI o una consola Python, esa inicialización no se ejecuta necesariamente. Para una base vacía, inicia primero el programa mediante `python run.py`; solo después ejecuta `python seed.py`.

### SQLite informa que la base está bloqueada

Detén las otras instancias que utilicen el mismo archivo, evita ubicar la base en carpetas sincronizadas o recursos de red y revisa los logs. SQLite está pensado aquí para una instalación local sencilla; no debe compartirse el archivo `.db` entre múltiples servidores o procesos independientes como si fuera un servicio de base de datos central.

---

## 13. Seguridad, privacidad y límites de uso

**La versión revisada no está lista para producción ni para almacenar historias clínicas reales.** Antes de usarla en un centro médico, deben resolverse como mínimo los problemas de autorización, CSRF, exposición de datos, contenido HTML no confiable, validación de operaciones y consistencia de base de datos.

Puntos importantes:

- Cambia las credenciales de demostración y elimina las cuentas de ejemplo.
- Define `SECRET_KEY` como secreto estable y privado.
- No publiques la aplicación con el servidor de desarrollo de Flask ni con `FLASK_DEBUG=1`.
- El valor predeterminado de `FLASK_DEBUG` en el código es `1`; desactívalo expresamente antes de cualquier prueba compartida.
- La configuración CORS actual permite cualquier origen en `/api/*`; no expongas el servidor a Internet ni a una red no confiable.
- No se encontró una implementación que permita afirmar que el sistema utiliza cifrado de extremo a extremo ni evidencia de auditoría o certificación HIPAA. La frase que afirma esas garantías en el mensaje del chatbot no está respaldada por la implementación revisada.
- El uso de HTTPS, la gestión de secretos, el control de acceso a logs y respaldos, la política de retención, la auditoría de accesos, los procedimientos de recuperación y la revisión legal/regulatoria deben definirse para el entorno real.
- La contraseña de administrador inicial `admin123` es conocida y no se fuerza su cambio desde el código.

El valor predeterminado de `FLASK_HOST` es `127.0.0.1`. Cambiarlo a `0.0.0.0` hace que el servidor escuche en otras interfaces, pero **no es una recomendación para publicarlo**: no lo hagas hasta completar la revisión de seguridad, configurar HTTPS y firewall y definir un método de despliegue adecuado.

---

## 14. Estado de pruebas de esta revisión

Sobre el contenido de este paquete se realizaron comprobaciones estáticas:

- **24** archivos Python analizados; `compileall` terminó sin errores de sintaxis.
- **39** plantillas HTML/Jinja2 parseadas; no se detectaron errores de parseo ni referencias ausentes en `extends`/`include`.
- **27** archivos JavaScript revisados con `node --check`; no se detectaron errores sintácticos.
- **12** archivos CSS localizados. No se realizó una validación visual completa en todos los tamaños de pantalla.
- Las 3 rutas que llamaban a plantillas inexistentes (`/demo`, `/perfil`, `/perfil_recepcion`) fueron corregidas y ahora redirigen a páginas válidas.
- No había un conjunto automatizado de pruebas funcionales en el paquete.

No se pudo ejecutar el servidor ni un cliente de pruebas Flask en el entorno de auditoría porque allí no estaban instalados Flask, Flask-Cors, Flask-WTF ni Werkzeug. Por eso no se afirma que el inicio de sesión, las consultas reales, los correos, los calendarios, las exportaciones o los flujos de cada rol hayan sido probados de extremo a extremo.

---

## 15. Archivos de referencia

- [`requirements.txt`](requirements.txt): dependencias Python declaradas.
- [`run.py`](run.py): punto de entrada de desarrollo.
- [`seed.py`](seed.py): conjunto de datos de demostración.
