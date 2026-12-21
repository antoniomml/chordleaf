# Inversiones, suspendidos y grabaciones de contraste

[Continuación sobre notas de paso, inversiones y suspendidos](audio-temporal.es.md)

Continuación del [estudio de inversiones y regresiones](audio-voicing.es.md). La aplicación conserva el híbrido, la segunda escucha y la recuperación de huecos. Se compactó el historial de la secuencia de acordes y se simplificó el cálculo de las puntuaciones. **La precisión del producto se mantiene.** Los clasificadores nuevos siguen fuera del editor.

## Velocidad y memoria

Con la misma penalización para cualquier cambio de acorde, el predecesor de cada estado es el propio estado o el ganador del instante anterior. Se guarda un bit por estado y el índice de ese ganador por fotograma. Con 301 estados, el historial pasa de 602 a 42 bytes por fotograma, un 93,0 % menos. El resto de la memoria no entra en ese porcentaje. La suma de los seis logaritmos mantiene el orden y se conserva la comparación estricta en caso de empate.

| Decodificación JS | Entradas | Antes, ms por entrada | Ahora, ms por entrada | Reducción |
| ----------------- | -------: | --------------------: | --------------------: | --------: |
| Node 24           |      856 |                 20,97 |                 17,89 |    14,7 % |
| Chromium          |       36 |                 20,83 |                 18,21 |    12,6 % |
| WebKit            |       36 |                 12,88 |                 11,28 |    12,4 % |

Comparación local contra `870bd17`, alternando el orden sobre los mismos datos. En Node se comprobó la igualdad de los 18.605 eventos obtenidos de 1.940.811 fotogramas. En cada navegador sin conexión se tomó una entrada de cada 24, con una pasada de calentamiento y cuatro medidas. Coincidieron los 744 eventos de cada motor frente a su referencia. En un ensayo preliminar también se comparó guardar un byte por estado. Su tiempo fue similar, con mayor consumo de memoria. Las cifras miden desde las probabilidades precalculadas hasta la salida de `decodeChordProbabilities`. La inferencia neuronal, la lectura del archivo y las etapas posteriores quedan fuera. No se ha medido una mejora equivalente de la importación completa en un teléfono.

## Datos independientes

- **Viento.** Stefan Balke, Axel Berndt y Meinard Müller, [ChoraleBricks](https://www.audiolabs-erlangen.com/resources/MIR/2025-ChoraleBricks), [versión 1.1.0](https://doi.org/10.5281/zenodo.20849469), [artículo](https://doi.org/10.5334/tismir.252), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Diez obras con voces grabadas individualmente. Se sumaron cuatro pistas normalizadas por mezcla, con tres instrumentaciones por obra, sin cambiar tempo ni altura. Las mezclas comparten intérpretes y algunas tomas. Son 20,2 minutos entre las 30 mezclas. Se usaron las notas sonoras alineadas de cada voz. Se descartaron discrepancias de clase con la partitura o desvíos de más de 45 cents. Se quitaron 60 ms a cada extremo de cada nota y se exigieron cuatro voces estables durante al menos seis fotogramas. El bajo es la nota MIDI más grave.
- **Guitarra.** [Isolated Guitar Chords, severyn-k](https://huggingface.co/datasets/severyn-k/isolated-guitar-chords), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Se usaron las 144 tomas de prueba de tríadas, seis por clase, de un único músico y una guitarra acústica. Se excluyeron los tres clips de ruido. La etiqueta identifica fundamental y modo para el archivo, sin bajo ni tiempos. Se sumó la duración de cada acorde sin bajo y se eligió el de mayor duración, excluyendo el silencio detectado. Un archivo sin acordes cuenta como fallo. No se entrenó con ninguna de estas grabaciones.
- Ambos conjuntos se convirtieron a mono de 22.050 Hz. Se ejecutaron las cinco redes locales, el decodificador y los refinamientos en Node con WASM, sin límites de referencia. Se conservan las fuentes, los audios transformados y los resultados por pista en local bajo `artifacts/real-chords`, fuera de Git.

Se repitió el motor completo sin instrumentación después de cambiar el decodificador. Coincidieron con la referencia los 966 eventos de viento y los 295 de guitarra, incluidas las alternativas y las marcas de revisión. Las dos ejecuciones tuvieron distinta carga de CPU. No se usan sus tiempos para inferir la aceleración del producto. Pasaron las 304 pruebas de `pnpm check`, las cuatro pruebas de referencias y las pruebas de navegador de audio, incluidas la importación sin conexión y la corrección con deshacer en vistas móviles y de escritorio.

En los corales se obtuvieron 24.856 fotogramas evaluables, unos 577 s de acordes reconocibles por el vocabulario elegido. Se compara el conjunto exacto de clases de altura y, por separado, el bajo absoluto. Los nombres de acorde son derivados. Por ejemplo, do–fa–sol admite Csus4 y Fsus2. Los 43 tramos compatibles con suspendidos suman 986 fotogramas en nueve obras. No equivalen a 43 anotaciones expertas de la función armónica. Se aislaron también 119 fotogramas ambiguos entre m7 y sexta mayor, sin atribuirles inversión. Las 2.537 muestras de inversión corresponden a tríadas inequívocas. El banco de viento por sí solo resulta insuficiente para valorar séptimas.

## Clasificación y resultados

Se añadió el registro Mi1–Re♯2 al análisis experimental, reutilizando los picos de la misma FFT. Para cada clase se añaden intensidad, persistencia, máximo y coincidencia con la octava. Se verificó la igualdad de las 24 medidas anteriores. V2 tiene 40 entradas por nota, capas ocultas de 12 y 8 unidades y dos salidas para presencia y bajo. Se entrenó en CPU durante 24 épocas sobre 32.768 acordes procedurales del reparto previo de entrenamiento de McGill. Los pesos ocupan 6.421 bytes frente a 11.874 de V1. Cambiaron también los timbres, el volumen de entrenamiento y la arquitectura. La diferencia no puede atribuirse únicamente a la octava grave.

V1 y V2 usan la misma regla con contexto. La variante estricta de V2 exige puntuación de bajo de 0,99 y persistencia de 0,75 en una octava. Para proponer una suspensión exige además fundamental, quinta y segunda o cuarta claras, terceras débiles y bajo en la fundamental. Conserva el tipo de las séptimas. La abierta rebaja los umbrales a 0,85 y 0,35 y admite una lectura alternativa desde el bajo. Son puntuaciones internas sin calibrar. Las reglas se comprobaron en las 132 condiciones web y 62 secuencias de desarrollo antes de calcular sus resultados de evaluación. Ni estas grabaciones nuevas ni las 724 condiciones históricas de evaluación se utilizaron para ajustar pesos o umbrales.

### Simulación de cambios automáticos

Porcentaje de tiempo correcto **exigiendo bajo**, incluso en las filas de tríadas y séptimas. Inversiones y suspendidos pueden solaparse con otras filas. La web y la síntesis exigen también la fundamental anotada. Las variantes de una obra se mantienen juntas. La web y la síntesis ya se habían medido en estudios anteriores.

| Conjunto y referencia   | Híbrido |     V1 |     V2 | Estricta | Abierta |
| ----------------------- | ------: | -----: | -----: | -------: | ------: |
| Web, 69 composiciones   |  57,552 | 54,838 | 55,132 |   57,259 |  53,946 |
| Web, inversiones        |   4,405 | 13,048 | 12,255 |    8,566 |  12,472 |
| Web, suspendidos        |   2,477 |  4,974 |  5,404 |    2,477 |   4,133 |
| Web, tríadas            |  74,647 | 71,347 | 71,722 |   74,209 |  70,396 |
| Web, séptimas           |  45,004 | 43,011 | 43,856 |   45,831 |  42,383 |
| Viento, 10 obras        |  78,995 | 77,136 | 78,074 |   78,343 |  78,146 |
| Viento, inversiones     |  30,784 | 33,307 | 32,479 |   32,203 |  32,479 |
| Viento, suspendidos     |   4,361 |  4,361 | 20,892 |    9,533 |  27,485 |
| Viento, tríadas         |  82,270 | 80,325 | 80,620 |   81,373 |  80,422 |
| Síntesis, 72 secuencias |  70,700 | 71,792 | 72,007 |   71,690 |  71,917 |

Sin exigir bajo, el total web del híbrido fue 65,955 %, frente a 65,600 % de V1 y 65,185 % de V2. En viento fue 82,041 %, 81,880 % y 82,222 %. En síntesis fue 74,301 %, 74,830 % y 74,895 %. En guitarra aislada el híbrido, V1, V2 y la variante estricta acertaron las mismas 137 de 144 etiquetas, 68 mayores y 69 menores. La abierta perdió una mayor. Aplicar esa misma regla abierta a V1 perdió tres. V2 propuso un cambio de bajo en 46 archivos, que no pueden puntuarse con estas etiquetas.

El cambio de V2 frente al híbrido con bajo se remuestreó 10.000 veces por composición dentro de cada familia, manteniendo las variantes juntas y usando semilla 42. En viento, la mejora en suspendidos procede solo de dos de nueve obras y la de inversiones de tres de nueve. Los intervalos descriptivos del 95 % en puntos porcentuales son [0,00, +32,03] y [0,00, +3,02]. Las tríadas pierden en siete de diez obras, con intervalo [−3,38, −0,40]. En web las inversiones mejoran en 31 de 36 composiciones, con intervalo [+5,10, +11,27]. Los suspendidos mejoran en cuatro de once, con intervalo [+0,27, +9,40]. Las tríadas retroceden en 52 de 69. El saldo global web con bajo es negativo, con intervalo [−3,58, −1,51]. Estos intervalos no corrigen comparaciones múltiples.

En las 33 regresiones históricas del adaptador, V2 sola mejora una, empata 21 y empeora 11 frente al híbrido sin bajo. La estricta empata 30 y empeora tres, con 14 pérdidas en las 724 condiciones. No supera el resultado anterior de ocho pérdidas con el filtro conservador y veto. Se mantienen aparte los 81 pasajes provisionales pendientes de revisión humana.

### Alternativas manuales

La cobertura estima qué ocurriría si se eligiese la opción más acertada para **toda** una aparición del editor. Se mantienen el original y las cinco opciones disponibles, se descartan duplicados y coincidencias parciales y se permite una opción extra. Se comprueba que la corrección local puede revertirse. La elección ideal se calcula por separado con bajo y sin él. Optimizar el total de una aparición puede perjudicar un subtramo de otra familia.

| Cobertura con bajo  | Editor actual | Con V1 | Con V2 | Con estricta |
| ------------------- | ------------: | -----: | -----: | -----------: |
| Web, total          |        65,963 | 67,525 | 67,384 |       66,730 |
| Web, inversiones    |         7,504 | 15,131 | 14,456 |       11,306 |
| Web, suspendidos    |        11,047 | 13,940 | 13,974 |       11,047 |
| Viento, total       |        86,776 | 86,856 | 86,832 |       86,832 |
| Viento, inversiones |        38,628 | 40,008 | 39,180 |       39,180 |
| Viento, suspendidos |        67,951 | 67,951 | 67,951 |       67,951 |

En web, de las 1.110 propuestas nuevas de V2, 213 ganan tiempo correcto frente al original, 438 pierden y 459 empatan. Solo 212 aportan algo sobre todo el menú. La estricta ofrece 315, con 110 mejoras, 117 pérdidas y 88 empates. La cobertura de suspendidos de viento ya estaba disponible en el menú. La diferencia entre acierto automático y cobertura muestra cuánto depende el resultado de que la persona elija bien.

Se ensayó además una restricción de progresión, como análisis exploratorio posterior. Se exigió un bajo de paso entre dos pasos de uno o dos semitonos en la misma dirección, o un bajo pedal. Para una suspensión se buscó una tercera en un vecino con la misma fundamental. Con V2 se redujo a 146 propuestas web, con 33 mejoras, 54 pérdidas y 59 empates. La cobertura de inversiones quedó en 8,585 %. Se pierde gran parte de la ayuda. No se activa ninguna variante.

El coste medio de proponer en Node sobre las 724 entradas, con características disponibles, fue 0,36 ms para V1 y 0,22 ms para V2. En otra comparación alternada sobre 856 entradas y 30 mezclas, la extracción espectral pasó de 50,64 a 50,78 ms. La diferencia es pequeña y no establece que añadir V2 fuese gratis. Los pesos, la medición del registro grave y las propuestas quedan en los experimentos.

## Reproducción local

Desde la raíz se requiere el banco anterior completo en `artifacts/voicing`, las dependencias de audio y acceso al commit de referencia. Usar una carpeta nueva. Las descargas de fuentes públicas son opcionales si se reutilizan los ficheros locales. La inferencia es local. El script de guitarra descarga solo las tomas de prueba de la revisión fijada. Las pruebas de comparación de navegadores empaquetan el código en memoria y se ejecutan sin conexión.

```sh
source artifacts/audit/entorno.sh
E=experiments/audio
D=artifacts/real-repeat
mkdir -p "$D/progression"
curl -fLsS 'https://zenodo.org/records/20849469/files/01_AudioAndAnnotations.zip?download=1' -o "$D/chorale.zip"
curl -fLsS 'https://huggingface.co/api/datasets/severyn-k/isolated-guitar-chords/revision/873968c2499d528e57e9909001d4329917f3d677' -o "$D/guitar.json"
python "$E/test_register.py"
python "$E/prepare-chorales.py" "$D"
python "$E/prepare-triads.py" "$D"
node "$E/listen-chorales.mjs" "$D"
node "$E/listen-chorales.mjs" "$D/triads"
node "$E/cache-register.mjs" "$D"
node "$E/render-voicing.mjs" "$D" train --register
python "$E/train-voicing.py" "$D" --register
for part in dev test; do
  node "$E/render-voicing.mjs" "$D" "$part" --register
  node "$E/replay-register.mjs" "$D" "$part"
  python "$E/score-register.py" "$D" "$part"
  node "$E/replay-register.mjs" "$D" "$part" "$D/progression"
  python "$E/score-register.py" "$D/progression" "$part" "$D"
done
python "$E/register-intervals.py" "$D"
node "$E/score-triads.mjs" "$D"
node "$E/check-decoder.mjs" "$D" node
node "$E/check-decoder.mjs" "$D" browser
node "$E/verify-real-audio.mjs" "$D"
pnpm check
```
