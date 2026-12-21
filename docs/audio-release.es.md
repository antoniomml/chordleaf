# Chordleaf 1.8 · Qué cambia al importar audio

Comparación con la versión pública 1.7.0 (`4e634fb`). La 1.8 añade una segunda escucha local, propone tríadas para revisar en algunos huecos y comparte el cálculo de Chordleaf Wave entre etapas. También se optimizaron el historial del decodificador y las ventanas del análisis espectral. Las redes de progresiones, fusión, acordes complejos, [piano y bajos](audio-piano.es.md) siguen fuera de la aplicación.

## Uso

1. En **Nueva canción → Importar audio**, elige **Solo acordes** o **Letra y acordes**. El primer uso indica cuánto se descargará. El navegador guarda los modelos. El audio permanece en el dispositivo.
2. Elige la grabación. Si quieres letra y conoces el idioma, selecciónalo. Pulsa **Obtener acordes** u **Obtener letra y acordes**. El modo equilibrado usa Whisper Base para la letra en móvil y ordenador. Small y la separación de instrumentos quedan en los ajustes avanzados. La transcripción de letra no mejora los acordes.
3. En **Revisar acordes**, escucha el fragmento en bucle. Prueba las alternativas o abre **Inversiones y suspendidos**. Los botones de este desplegable se calculan a partir de las notas del símbolo actual al abrir la revisión. Son atajos de escritura, independientes de la confianza acústica. Puedes escribir otro símbolo.
4. **Aplicar** modifica una aparición salvo que marques todas las coincidencias. **Deshacer** restaura el cambio. Revisa los subrayados antes de imprimir o exportar.

## Comparación sobre el mismo audio

Se reconstruyeron ambas versiones a partir de las salidas guardadas de las mismas cinco redes de acordes, el audio y el espectro correspondientes. Se comprobó que la salida de la 1.8 coincide con los eventos de la referencia local en las 724 condiciones. Se excluyeron las 132 condiciones de desarrollo. Las 69 composiciones conservan todas sus variantes juntas. Se pondera el tiempo anotado, excluyendo silencio, y se exigen fundamental y notas exactas. El bajo se puntúa por separado. Estas pruebas son históricas, con decisiones previas informadas por el banco. Los 81 pasajes provisionales no intervienen.

| Medida automática                |      1.7 |      1.8 |
| -------------------------------- | -------: | -------: |
| Total, sin exigir bajo           | 65,804 % | 65,955 % |
| Total, exigiendo bajo            | 57,404 % | 57,552 % |
| Tríadas con bajo                 | 74,422 % | 74,647 % |
| Séptimas con bajo                | 45,004 % | 45,004 % |
| Inversiones con bajo             |  4,405 % |  4,405 % |
| Suspendidos con bajo             |  2,477 % |  2,477 % |
| Guitarra limpia con bajo         | 49,454 % | 49,454 % |
| Guitarra con variantes, con bajo | 46,364 % | 46,364 % |
| Piano y voz con bajo             | 49,226 % | 49,329 % |
| Bases AAM con bajo               | 85,485 % | 85,978 % |

Mejoraron 26 condiciones con bajo, 23 de AAM y tres de piano y voz. Las otras 698 empataron. El intervalo descriptivo del 95 % del cambio es de +0,078 a +0,242 puntos con 10.000 remuestreos por composición. La segunda escucha hizo 36 sustituciones. Ningún hueco cumplió los requisitos para proponer acordes en esta muestra. El cálculo usa la representación exacta del [estudio de acordes complejos](audio-complex.es.md). Difiere del recuento anterior que comparaba etiquetas de origen en el [primer estudio de segunda escucha](audio-second-listen.es.md).

## Cuánto se puede corregir sin escribir

Se simuló la elección perfecta de un solo botón por aparición completa, sin letra y sin simplificar para guitarra. Se comparó con el menú del mismo borrador antes de añadir los atajos. La cobertura incluye el propio acorde si era mejor. Los atajos se calculan con las fórmulas del editor y sin mirar la referencia.

| Tiempo correcto con bajo si siempre se elige bien | Botones habituales | Con el desplegable |
| ------------------------------------------------- | -----------------: | -----------------: |
| Total                                             |            65,96 % |            72,91 % |
| Inversiones                                       |             7,50 % |            41,70 % |
| Suspendidos                                       |            11,05 % |            27,59 % |
| Guitarra limpia                                   |            56,08 % |            68,51 % |
| Piano y voz                                       |            60,36 % |            64,61 % |

Se amplió la cobertura general en 360 condiciones. Son límites teóricos para los botones. No se midió la capacidad de las personas para elegir el acorde de oído ni el tiempo de corrección. La interfaz mantiene los cinco botones habituales y ofrece los atajos adicionales plegados.

En los 64 montajes independientes del [estudio de piano](audio-piano.es.md), la cobertura teórica pasó del 51,97 al 61,90 % en total, del 18,07 al 26,97 % en inversiones y del 26,81 al 49,39 % en suspendidos. Los aciertos automáticos se mantienen en el 42,23 %, 17,20 % y 7,23 %, respectivamente.

## Tiempo y límites

En este Mac, con Chromium en CPU, un MP3 de 180,06 segundos de Jam-ALT y los modelos ya guardados, el tiempo desde pulsar el botón de análisis hasta poder revisar la hoja fue de 17,906 y 17,903 segundos en 1.7 y 17,909 y 17,904 en 1.8, solo acordes. Se alternó el orden. La diferencia es despreciable. En otra prueba, el procesamiento desde las salidas neuronales hasta los acordes pasó de 72,21 a 67,35 ms de media por entrada en Node. Es solo una parte del tiempo total. No se debe extrapolar a todos los móviles o grabaciones.

Para la misma grabación en inglés, con letra y acordes, detección automática del idioma y Whisper Base, el tiempo hasta abrir la hoja fue de 47,54 s en 1.7 y 47,62 s en 1.8. Coincidieron los 222 intervalos de palabras y los 55 eventos de acordes. Ambas versiones avisaron del ajuste aproximado de la letra. Con Whisper Small fueron 117,97 s en la candidata, con otras comprobaciones en paralelo durante parte de la medida. Se mantiene Base como opción inicial por coste y tamaño. Estos ensayos no evalúan la fidelidad de la letra.

En WebKit con vista móvil emulada en el mismo Mac, un fragmento WAV de 30 s tardó 3,36 y 3,34 s en 1.7 y 3,87 y 3,35 s en 1.8, solo acordes. El primer intento fue más lento en 1.8. Se repitió cinco veces por versión. La mediana de las siete medidas fue de 3,344 s en 1.7 y 3,352 s en 1.8. No se puede asegurar paridad en un iPhone real. Se comprobó que la pantalla de revisión no desborda horizontalmente y que se puede aplicar y deshacer un cambio de bajo o suspendido.

Con las referencias actuales conviene pausar el ajuste de modelos. La ganancia del adaptador experimental incluye 33 regresiones. En piano, varias redes recuperan inversiones a costa de introducirlas en tríadas con la fundamental en el bajo. Harían falta más interpretaciones completas con bajos, notas de paso y suspendidos anotados de forma independiente, y medir cuánto tarda una persona en dejar la hoja lista.

## Reproducción privada

Con el entorno y los bancos privados de los estudios anteriores, usar una carpeta nueva. Las medidas de navegador requieren servir las compilaciones de 1.7 y 1.8 en 127.0.0.1, puertos 5174 y 5173, respectivamente. Elige un audio local autorizado. Los comandos no publican resultados.

```sh
source artifacts/audit/entorno.sh
Q=artifacts/release-repeat
E=experiments/audio
mkdir -p "$Q/baseline"
git archive 4e634fb | tar -xf - -C "$Q/baseline"
node "$E/release-compare.mjs" "$Q"
python "$E/release-compare.py" "$Q"
node "$E/time-import.mjs" "$Q" "$AUDIO" chromium 2
node "$E/time-import.mjs" "$Q" "$AUDIO" webkit 2
```
