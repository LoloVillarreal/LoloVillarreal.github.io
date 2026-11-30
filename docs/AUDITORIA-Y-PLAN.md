# PLAN Lolo & alexia · Auditoría de producto

30 de noviembre de 2026. Punto de partida del repositorio `8a0529c`. La revisión sigue el recorrido de Alexia desde que entra en el gimnasio hasta que consulta lo que hizo. Las prioridades se basan en las pantallas, el código, las pruebas y las dificultades descritas por la usuaria.

## Decisiones de diseño

1. **Dar libertad durante el entrenamiento.** Si una máquina está ocupada, Alexia debería poder cambiar el ejercicio en la sesión que tiene abierta y seguir desde donde estaba. Hevy sitúa las acciones de añadir, sustituir y ordenar dentro del entrenamiento. Adoptamos ese recorrido y conservamos la terminología en español de la app. [Hevy · Rutinas](https://www.hevyapp.com/features/gym-routines/)
2. **Poner contexto junto al dato.** Un total de sesiones o un récord resulta más fácil de interpretar cuando se conocen el periodo y las sesiones que lo sustentan. Strava permite alternar métricas y explorar la actividad de una semana. Strong permite elegir qué medida seguir para cada ejercicio. La prioridad aquí es la asistencia y la evolución del hip thrust de Alexia. [Strava · Historial de actividad](https://support.strava.com/en-us/articles/15402014-viewing-your-activity-history-on-strava) · [Strong · Métrica por ejercicio](https://help.strongapp.io/article/226-focus-metric)
3. **Usar el movimiento para confirmar acciones.** La transición debe ayudar a reconocer el destino al cambiar de pestaña o completar una acción. El texto y el estado seleccionado deben seguir siendo comprensibles con «Reducir movimiento». La animación puede resolverse en el dispositivo y funcionar sin conexión.

## Revisión de la aplicación

| Recorrido | Situación observada en la versión inicial | Prioridad y decisión |
|---|---|---|
| Acceso e Inicio | Hay una barrera de cuenta, una elección de actividad para el día y accesos rápidos. El contenido cambia al planificar, entrenar o registrar. | Mantener una acción principal por estado. La primera entrada debe preguntar qué desea hacer y, durante una sesión, facilitar volver al ejercicio. |
| Elegir la rutina | El planificador ofrece catálogo y reordenación. El miércoles se dedica a cardio o descanso y el viernes es opcional. | Conservar las reglas del día y la elección explícita. Distinguir las sugerencias del plan de lo que ya se ha registrado. |
| Entrenar y cambiar ejercicios | La sesión permite anotar series, copiar la última y consultar alternativas. La edición de la lista completa se concentra en la planificación. | **Primera entrega.** Un acceso visible para editar la sesión empezada. Añadir, sustituir, quitar y ordenar conservando el reloj, las series ya anotadas y la plantilla original. |
| Terminar y consultar el calendario | El resumen y el calendario conservan la rutina y las series del día. Hay registros antiguos sin duración o detalle de series. | Comprobar que, después de editar, el resumen conserva el trabajo realizado. Los días históricos siguen contando en asistencia. |
| Progreso | Hay asistencia, hitos de hip thrust y medidas manuales. Las series de las sesiones contienen información que permite explicar la evolución por ejercicio. | **Primera entrega.** Separar actividad general y evolución de un movimiento, comparar periodos equivalentes e indicar qué registros tienen detalle. |
| Herramientas, alimentación y fichas | La calculadora de discos y el temporizador tienen accesos directos. Desde un ejercicio se puede usar la calculadora y regresar. La alimentación es una guía secundaria. | Mantener los accesos cerca de la acción. Probar la ida y vuelta con el teclado abierto y con una serie a medio introducir. |
| Navegación móvil y accesibilidad | La barra inferior, el acceso flotante a la sesión y los márgenes de seguridad comparten espacio. Hay temas claro, oscuro y cristal, además de reglas para reducir movimiento. | Validar primero los controles inferiores y el desplazamiento del panel con pantalla estrecha, teclado y movimiento reducido. |
| PWA y material visual | El service worker almacena la aplicación y las imágenes. Los GIF se guardan por rutina a petición de la usuaria. | Probar instalación, descarga, recarga y reproducción tras apagar el servidor local de WebKit. En el teléfono de Alexia, comprobar la misma secuencia en modo avión. |
| Cuenta, datos y copias | El repositorio incluye reglas de acceso por propietario y copias JSON. El registro final y los datos de trabajo locales tienen ciclos de vida distintos. | Validar con datos sintéticos. Cualquier afirmación sobre la configuración de producción exige revisar sus metadatos. |
| Panel de Policía | La aplicación comparte el acceso inicial y comprueba la pertenencia al panel. Tiene calendario, tareas, estudio y café propios. | Probar como recorrido independiente. Comprobar que cambiar de apartado durante una sesión permite retomar el entrenamiento. |

## Plan de ejecución

| Orden | Responsable | Criterio de aceptación |
|---|---|---|
| 1 · Sesión editable | Implementación de entrenamiento | Con una serie ya guardada, sustituir un ejercicio pendiente, añadir otro y cambiar su orden. Cancelar descarta el borrador. Aplicar conserva los datos y la hora de inicio. Al terminar, el calendario refleja la sesión resultante. |
| 2 · Estadísticas | Implementación de progreso | Con dos periodos de ejemplo, verificar los resultados a mano. Comprobar el primer entrenamiento, un periodo sin actividad y un día antiguo sin detalle. Diferenciar kilos, repeticiones y duración. |
| 3 · Interacción y revisión cruzada | Integración y dirección de producto | Recorrer Inicio → Entrenos → calculadora → misma sesión → calendario → Progreso. Revisar foco, botones, temas, movimiento reducido y cambios pendientes con datos sintéticos. |
| 4 · Lanzamiento | Integración | Pasar las pruebas y compilar. Conservar una rama remota de la versión estable, comprobar la identidad de publicación y verificar el servicio web tras el despliegue. |

## Resultados de la revisión cruzada

Las pruebas de navegador se ejecutaron contra una compilación local de producción, en perfiles nuevos, con una cuenta ficticia y respuestas de Supabase simuladas. El navegador bloqueó el tráfico a servidores externos. Los valores que aparecen a continuación son datos de prueba.

| Prueba | Resultado observado |
|---|---|
| Serie, calculadora e historial | En Brave móvil, copiar 40 kg × 8, abrir «Calcular peso» y volver recuperó el mismo ejercicio y sus valores. «Ver evolución» abrió el historial completo de ese hip thrust. «Continuar» devolvió a la sesión pendiente. |
| Edición durante una sesión | Añadir jalón, sustituir peso muerto por prensa y bajar el hip thrust al segundo puesto conservó la serie y el reloj. Cancelar una eliminación conservó el ejercicio. El resumen presentó los cuatro movimientos en el orden guardado. |
| Repetir una rutina | En Inicio → Fuerza → Mis rutinas recientes, abrir una rutina anterior y cerrar dejó ambos días intactos. Guardar una copia con dos de sus tres ejercicios creó únicamente el plan de la fecha elegida. La nota de la sesión anterior siguió solo en su fecha original. |
| Retirada de un ejercicio con trabajo hecho | En una segunda prueba se anotaron 50 kg × 9 en hip thrust, se retiró el movimiento y se recargó la aplicación. Tras reanudar y terminar, el resumen mantuvo la serie como ejercicio retirado. Mostró la mejora respecto a los 42,5 kg anteriores. La tarjeta de hip thrust y el informe mensual coincidieron en 50 kg × 9. |
| Estadísticas verificadas a mano | Dos sesiones recientes más un cardio antiguo dieron dos días entrenados en 7 días y tres en 28. Una sesión de hip thrust sumó 40 × 8 + 42,5 × 9 = 702,5 kg de volumen. Otra sumó 320 kg. El enlace del historial abrió el resumen correspondiente. |
| Gráficas y privacidad de las medidas | En WebKit, los botones anterior y siguiente y un toque en la gráfica seleccionaron la fecha y carga correctas. El selector distinguió la carga de la barra y las marcas manuales. Dos pesos ficticios de 61,7 y 62,9 kg produjeron una media de 62,3 kg. Al activar «Ocultar peso y medidas», desaparecieron ambos valores y su gráfica. |
| Controles y distribución en móvil | La tarjeta de sesión compacta deja ver la primera serie a 390 × 844. Tras el registro, el resumen desplazaba también el documento 12 px. La corrección mantiene la barra inferior a 4 px del borde en Brave a 390 × 844 y WebKit a 320 × 568. El contenido sigue desplazándose en su panel. |
| Temas y apartados secundarios | En Brave a 1280 × 800 se recorrieron los temas oscuro, cristal y claro, la calculadora, el menú de guías y las cinco pestañas del panel policial simulado. Regresar desde Policía recuperó el ejercicio activo. |
| Rendimiento de las gráficas | El módulo de las curvas de peso e hip thrust pasó de 395 kB a unos 3,5 kB de JavaScript sin comprimir. Las nuevas curvas sitúan las mediciones según su fecha real y permiten consultar cada punto con el dedo o el teclado. |
| PWA y material visual | Se verificaron los 31 archivos del catálogo GIF contra sus tamaños declarados y formato. En WebKit, una rutina ficticia descargó tres GIF. Tras apagar el servidor y recargar la web, «Mis GIF sin conexión» abrió desde caché el hip thrust con imagen decodificada de 320 px. |
| Privacidad y límites de validación | Las migraciones del repositorio activan RLS y restringen los registros al propietario. El servicio de autenticación de producción respondió correctamente. El conector disponible carece de acceso a los metadatos de este proyecto y el panel de políticas de Brave solicitó iniciar sesión. La configuración RLS efectiva sigue pendiente de verificación. Los ensayos de sincronización usaron la cuenta ficticia. La instalación en pantalla de inicio y el comportamiento con el teclado de iOS siguen pendientes en un iPhone real. |

## Siguiente validación con Alexia

En una sesión real, observar tres tareas sin indicaciones. Primero, cambiar un ejercicio cuando una máquina está ocupada. Después, consultar los discos necesarios y volver a la misma serie. Por último, localizar en Progreso la última carga de hip thrust y saber a qué sesión corresponde. Anotar en qué paso duda, cuántas veces retrocede y si necesita ayuda. La siguiente mejora debe abordar el primer obstáculo repetido.

| Prioridad siguiente | Acción | Cómo decidir si está resuelta |
|---|---|---|
| 1 · Primer entrenamiento | Probar las tres tareas anteriores en el iPhone habitual de Alexia. | Puede completar las tres sin ayuda y explicar cómo volver a su sesión. |
| 2 · Gimnasio sin cobertura | Desde la app instalada, guardar una rutina, activar modo avión y volver a abrir sus imágenes. | La app distingue claramente el material descargado y el estado del guardado en la cuenta. |
| 3 · Elegir los próximos recursos visuales | Revisar qué ejercicios añadió Alexia al plan estándar y cuáles solo disponen de foto. | Las nuevas animaciones se eligen por uso real y cada movimiento muestra sus recursos disponibles antes de descargar. |
