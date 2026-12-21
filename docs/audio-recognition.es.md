# Reconocimiento local de audio en la web

Revisión de la beta del 19 de diciembre de 2026. La referencia anterior es `5c74cf2`. El objetivo es abrir una canción editable para corregirla y exportar el PDF. Conviene mantener la etiqueta beta.

[Segunda escucha local, banco de canciones y resultados reproducibles](audio-second-listen.es.md)

[Entrenamiento temporal con canciones de bandas y solistas](audio-progressions.es.md)

[Banco de pasajes anotados y fusión de detectores](audio-fusion.es.md)

[Comparación de las versiones 1.7 y 1.8](audio-release.es.md)

## Primera importación en la web

En **Nueva canción → Importar audio**, elige **Solo acordes** o **Letra y acordes** y pulsa **Descargar y continuar**. Se indica cuánto falta por guardar en este navegador. El modo equilibrado usa Whisper Base para la letra en móvil y ordenador. Puedes elegir Small desde los ajustes avanzados. Los dos modos de importación utilizan el mismo detector de acordes. Si sabes en qué idioma está cantada la canción, selecciónalo antes de analizar.

La separación se reserva para los casos en que la voz tapa el acompañamiento. En **Ajustes avanzados** puedes probar Spleeter o, en ordenador, HTDemucs. Este último dio mejor resultado en el ensayo de guitarras con voz, pero puede tardar más que la propia grabación. Si ya preparaste el navegador, abre **Modelos y ajustes → Volver al modo equilibrado** para restaurar la selección.

Cuando el detector principal deja un hueco interior de al menos doce segundos, Chordleaf Wave busca tríadas con evidencia de sus tres notas y cambios que se repiten en un entorno de diez segundos a cada lado. Las propuestas aparecen subrayadas para revisión. El sistema conserva los acordes existentes y deja sin completar las partes con evidencia insuficiente, incluidas las introducciones y los finales sin acordes detectados.

## Corregir acordes después de importar

En el editor, abre **Revisar acordes** o pulsa un acorde en la vista previa con la edición de la hoja desactivada. La revisión empieza por la primera duda si hay alguna. Las flechas recorren todos los acordes, incluidos los que el detector considera seguros.

1. Pulsa **Escuchar** para oír el tramo de la grabación original. Activa **En bucle** para repetirlo mientras pruebas el acorde en la guitarra.
2. Pulsa una alternativa o escribe el acorde. En **Inversiones y suspendidos** puedes elegir otro bajo del acorde o probar sus2 y sus4. Son atajos manuales que no indican qué nota sonó. Las propuestas combinan opciones del análisis web y variantes musicales habituales. En guitarra simplificada también puedes recuperar el acorde original. Si se agruparon varios acordes seguidos, el cambio afecta al tramo agrupado.
3. Pulsa **Confirmar** si ya sonaba bien o **Aplicar** para cambiarlo. Por defecto solo cambia esa aparición. La casilla de repeticiones indica cuántas apariciones vinculadas coinciden exactamente. Por ejemplo, sustituir G deja intactos G7 y G/B. **Deshacer** revierte el cambio completo.
4. Si el acorde es correcto pero cae en otra sílaba, pulsa **Ajustar posición** para moverlo en la hoja. Esto conserva el tiempo de escucha.

Las correcciones se guardan como texto normal. La grabación y los tiempos solo están disponibles durante la sesión de importación. No se incluyen en el proyecto ni en el PDF. Si modificas la estructura de los acordes a mano, algunas líneas pueden perder el enlace al audio. Si el navegador no puede reproducir un formato, aún puedes revisar el texto.

### Comprobación reproducible

Con los resultados locales de `replay-partials.mjs`, ejecuta `node experiments/audio/check-review.mjs artifacts/compare26/cache artifacts/vocal artifacts/neural/aam`. El script compara la importación con y sin sugerencias en modo completo y simplificado, comprueba los tiempos y la posición de cada acorde y ensaya una sustitución múltiple. Reutiliza análisis guardados y no mide la precisión musical. Para repetir la prueba de interfaz en WebKit usa `REVIEW_WEBKIT=1 node tests/audio-import-browser.mjs` con el servidor local de pruebas activo.

## Revisión espectral de los acordes con voz

La versión web añade una segunda comprobación acústica después de Chordleaf Wave v1. El objetivo es que una nota de la voz no se convierta en una séptima que luego haya que borrar del PDF. Se mantienen los tiempos, los bajos de inversión y las suspensiones. Las correcciones quedan marcadas para revisión. El análisis se ejecuta en el dispositivo y no cambia la letra, la separación de fuentes ni el motor nativo.

### Validación final con 14 canciones nuevas

Antes de evaluar las pistas 0037 a 0050 de AAM se fijaron los pesos y las reglas de decisión. Cada pista se procesó dos veces, primero como instrumental y después con canto humano superpuesto. Las 28 versiones corresponden a **14 acompañamientos**. En cada condición se midieron 88.771 instantes anotados con acorde.

| Entrada      | Exacto antes → ahora | Fácil antes → ahora | Ediciones estimadas | Mejoran / empatan / empeoran |
| ------------ | -------------------: | ------------------: | ------------------: | ---------------------------: |
| Instrumental |    90,19 % → 90,35 % |   92,98 % → 93,05 % |           124 → 121 |                   3 / 11 / 0 |
| Con voz      |    87,21 % → 88,35 % |   92,17 % → 92,17 % |           158 → 142 |                    6 / 8 / 0 |

La ganancia de 1,14 puntos con voz equivale a 1.010 instantes correctos adicionales. El intervalo descriptivo del 95 % al remuestrear los 14 acompañamientos va de +0,24 a +2,27 puntos (10.000 remuestreos, semilla 42). Se reutilizaron cuatro fragmentos vocales, por lo que este intervalo no mide la variabilidad entre cantantes. El acierto del modo fácil quedó igual. Las operaciones representan distancia de edición entre secuencias de acordes, no clics ni segundos de trabajo.

**Qué se está midiendo.** [AAM](https://zenodo.org/records/5794629) aporta composiciones generadas con muestras instrumentales y acordes anotados. [Vocadito](https://zenodo.org/records/5578807) aporta las voces humanas. Cada fragmento vocal se repite o recorta y se mezcla a igual energía RMS, sin sincronizar la melodía, la tonalidad ni el tempo. Las voces 37 a 40 no se usaron en las primeras 36 mezclas de AAM. Todos los ejemplos vocales se reservan para evaluación. Este ensayo mide la resistencia al canto superpuesto en música mayor y menor. Sigue pendiente medir canciones completas interpretadas por grupos humanos con voces y acordes complejos anotados.

Las pistas 0001 a 0018 se usaron para desarrollo. En la primera evaluación con 0019 a 0036 se detectaron quintas sin tercera espurias. Después se reforzó la protección de la tercera y se volvieron a medir esas pistas. En ese conjunto de ajuste, el acierto exacto con voz pasó del 79,01 % al 80,73 % y el fácil del 87,08 % al 87,03 %. En instrumental pasó del 86,01 % al 87,05 % y del 90,81 % al 90,78 %. Esas cifras no forman parte de la validación final.

### Guitarras reales y separadores

Se volvieron a generar las mezclas con voz y las salidas de los dos separadores desde las 177 grabaciones originales. Antes de reutilizar las predicciones anteriores se comparan las energías de las doce notas en cada ventana con la caché de referencia. Se compara Wave v1 con Wave v1 más la revisión espectral. Cada fila incluye 233.195 instantes con acorde. La segunda evaluación también deja fuera del ajuste al guitarrista de cada toma.

| Entrada         | Exacto antes → ahora | Fácil antes → ahora | Ediciones estimadas | Exacto excluyendo también al intérprete |
| --------------- | -------------------: | ------------------: | ------------------: | --------------------------------------: |
| Guitarra limpia |    59,00 % → 59,23 % |   75,48 % → 75,77 % |           963 → 954 |                       57,60 % → 57,74 % |
| Guitarra y voz  |    51,54 % → 51,51 % |   69,11 % → 69,16 % |       1.128 → 1.126 |                       50,61 % → 50,80 % |
| Spleeter        |    54,48 % → 54,93 % |   71,14 % → 71,53 % |       1.023 → 1.014 |                       52,76 % → 53,26 % |
| HTDemucs        |    57,35 % → 57,57 % |   73,95 % → 74,17 % |           989 → 981 |                       55,95 % → 56,15 % |

En los 708 casos, que reutilizan las mismas 177 interpretaciones, la media exacta pasa del 55,59 % al 55,81 % y la del modo fácil del 72,42 % al 72,66 %. Hay 31 casos mejores, 13 peores y 664 empates. El avance es pequeño y no es uniforme.

La selección de reglas tuvo en cuenta las mediciones de este banco histórico. Las mediciones por partición excluyen la composición evaluada del entrenamiento de sus pesos, pero el banco ya se ha utilizado para desarrollar el método.

### Cómo funciona

- Se mantienen las ventanas cortas para localizar cambios. Una FFT de 8.192 muestras a 22.050 Hz reduce la separación entre frecuencias de 10,77 a 2,69 Hz. Cada 2.048 muestras se miden la energía relativa de los picos, su persistencia y sus posibles armónicos a lo largo de tres octavas. Se omiten silencios y eventos de menos de 460 ms.
- Una red compartida para las doce clases de nota usa 24 entradas, una capa oculta de 12 unidades y una salida. Se entrenó con 24.686 ejemplos de presencia o ausencia de una nota tomados de los acordes interpretados de GuitarSet. No toma el nombre del acorde como entrada. El ajuste final usa todas las guitarras limpias. Los modelos por partición se usan únicamente para evaluar.
- La primera variante añadía extensiones y confundía notas cantadas con notas del acompañamiento. La versión integrada no añade sextas, séptimas ni novenas. Contrasta los acordes que se repiten con el espectro de cada aparición. Solo convierte una tríada en quinta si la evidencia acústica es fuerte y hay indicios previos de quintas en la canción.
- Los pesos ocupan 3.819 bytes antes de comprimir. En Node, con otros cálculos en marcha, la revisión tardó una mediana de 285 ms por mezcla en las pistas 0019 a 0036. Es el coste adicional de la revisión en el equipo de desarrollo, no el tiempo total de importación ni una medición en un teléfono.
- Se importó la mezcla vocal 0020 en Chromium y WebKit con pantalla móvil simulada. En ambos coincidieron las 98 etiquetas en el punto medio de cada evento con las del ensayo local, incluida la corrección. La prueba comprueba también que no se contacta con servidores externos.

### Repetir la comparación

Partir de la caché completa del ensayo Wave v1 descrito más abajo, incluidos los resultados por composición y por intérprete. Reutilizar el entorno de Python, los modelos de separación locales, los ZIP originales de GuitarSet y Vocadito y las anotaciones de AAM. La descarga adicional para las pistas nuevas es de 192 MiB. Los ficheros quedan en `artifacts`, fuera de Git.

```sh
V=artifacts/vocal
N=artifacts/neural
C=artifacts/compare26/cache
mkdir -p "$V"
cp artifacts/research/guitarset/audio_mono-mic.zip "$V/"
cp artifacts/research/vocadito.zip "$V/"
cp "$N/annotations.zip" "$V/"
curl -fsSL --range 531023090-732349681 --max-filesize 201326592 \
  'https://zenodo.org/records/5794629/files/0001-1000-audio-mixes.zip?download=1' -o "$V/validation.part"
python experiments/audio/vocal-challenge.py "$V" "$C" guitar
python experiments/audio/vocal-challenge.py "$V" "$C" separated
python experiments/audio/vocal-challenge.py "$V" "$C" demucs
python experiments/audio/vocal-challenge.py "$V" "$N" singing
python experiments/audio/prepare-aam.py "$V" --validation
sh experiments/audio/check-partials.sh "$V" "$N" "$C"
```

El último comando reconstruye las entradas, entrena de nuevo y compara los coeficientes con los incluidos en la aplicación. Genera `scores.json` en la carpeta de trabajo, `control` para instrumentales nuevas y `holdout` para sus mezclas con canto. Los coeficientes pueden variar con la versión de las bibliotecas numéricas. Para repetir la prueba de la interfaz con el servidor de producción local en el puerto 5188, ejecutar `CHORDLEAF_VOCAL_TEST=artifacts/vocal/singing/0020 CHORDLEAF_URL=http://127.0.0.1:5188 node tests/audio-safari-browser.mjs`.

## Chordleaf Wave v1

**Dónde mejora.** En las 18 composiciones completas reservadas de AAM, el acierto exacto por tiempo pasa del 80,68 % al 86,01 %. En las grabaciones de guitarra la media se mantiene en el 55,59 %. La beta aún necesita corrección manual, especialmente en acordes complejos y canciones con voz.

El navegador ejecuta la red automáticamente en el mismo trabajador local que analiza los acordes. Reutiliza el análisis espectral del audio, sin enviar la canción ni descargar otro modelo. La red propia se puede evaluar sin LV-Chordia, pero en el editor trabaja junto al detector anterior para conservar los bajos, las inversiones y los acordes complejos. En canciones con mayoría de tríadas, al menos 12 y un mínimo del 60 %, permite retirar extensiones débiles si la tríada aparece en otro lugar o el detector ya dudaba. Puede recuperar la tercera de una quinta y cambiar de mayor a menor o viceversa en tríadas dudosas. Cada corrección queda marcada para revisión. No modifica la letra, la separación ni los límites temporales.

**Entrenamiento.** Se sintetizaron 204.800 ventanas de audio PCM a 22.050 Hz con 16 tipos de acorde, distintas disposiciones, timbres armónicos de guitarra y piano, bajo, percusión, ruido, eco y desviaciones de afinación. La melodía con vibrato simula interferencias vocales. No es canto humano. Cada ejemplo usa una ventana Hann de 2.048 muestras del mismo extractor FFT de la web. La red recibe el perfil espectral de doce notas, sin datos de otros modelos. Se ajustaron dos capas ocultas de 32 y 16 unidades con 196.608 ejemplos y tres rotaciones por ejemplo. Cuatro salidas por nota estiman presencia, fundamental y carácter mayor o menor. Un decodificador Viterbi combina 24 posibles tríadas con cambios aprendidos de los 605 temas de entrenamiento de McGill. Se reinicia en silencio. Los pesos ocupan unos 13 kB sin comprimir.

En los 8.192 ejemplos restantes del mismo generador, la detección de notas obtuvo precisión del 92,13 %, sensibilidad del 90,46 % y F1 del 91,28 %. Acierto de la fundamental del 79,60 %. Estas métricas de ventanas sintéticas no predicen el acierto del acorde completo en una grabación.

### Pruebas sobre canciones completas

Se procesaron 36 mezclas completas de [Artificial Audio Multitracks Dataset](https://zenodo.org/records/5794629), de Fabian Ostermann e Igor Vatolkin (CC BY 4.0), unos 93 minutos de audio. Se mezclaron los canales a mono, se remuestrearon y se ejecutaron los cinco modelos del navegador con ONNX Runtime. Las canciones se generaron con muestras instrumentales reales. En esta muestra las etiquetas con acorde son exclusivamente mayores y menores. El banco permite detectar extensiones inventadas, pero no mide si se conservan las séptimas auténticas de una banda. No contiene una prueba de canciones comerciales cantadas.

| AAM                        | Exacto anterior | Exacto híbrido | Red sola¹ | Fácil anterior → ahora | Operaciones antes → ahora |
| -------------------------- | --------------: | -------------: | --------: | ---------------------: | ------------------------: |
| Desarrollo 0001–0006       |         73,14 % |        78,46 % |   71,44 % |      85,21 % → 85,21 % |                  105 → 86 |
| Piloto 0007–0018           |         84,37 % |        87,25 % |   88,68 % |      88,67 % → 88,67 % |                 146 → 117 |
| Evaluación final 0019–0036 |         80,68 % |        86,01 % |   86,78 % |      90,81 % → 90,81 % |                 291 → 229 |

¹ La red sola únicamente devuelve mayor, menor o silencio. Se mide frente a la referencia simplificada. Se mantuvo la combinación porque el repertorio de acordes del editor es más amplio.

Las primeras 18 piezas sirvieron para elegir la política de revisión. Después se evaluó la versión fijada con otras 18, sin ajustar los pesos con AAM. En 111.329 instantes con acorde se pasó de 89.816 a 95.752 aciertos, con 12 canciones mejores, 6 iguales y ninguna peor. Las operaciones son distancias de edición de secuencias, sin contar clics ni cambios de posición. En una importación completa de la pista 0019 (145,5 s) en Chromium y WebKit con pantalla móvil simulada coincidieron las 38 etiquetas en el punto medio de cada evento con el ensayo local, incluidas las tres revisiones. Esto comprueba la concordancia entre implementaciones.

### Repetición con GuitarSet

Se repitieron 708 casos con las mismas ventanas espectrales del audio y las salidas del detector anterior por partición. No se repitieron los separadores ni Whisper. Las voces añadidas son de Vocadito y no están sincronizadas musicalmente. El acierto exacto exige la fundamental y los intervalos, sin evaluar el bajo de inversión. El denominador de cada fila es de 233.195 instantes anotados con acorde.

| Entrada        | Exacto anterior → ahora | Fácil anterior → ahora | Red sola frente a referencia fácil | Exacto excluyendo también al guitarrista |
| -------------- | ----------------------: | ---------------------: | ---------------------------------: | ---------------------------------------: |
| Guitarra       |       59,02 % → 59,00 % |      75,39 % → 75,48 % |                            59,69 % |                        57,57 % → 57,60 % |
| Guitarra y voz |       51,55 % → 51,54 % |      69,11 % → 69,11 % |                            51,52 % |                        50,56 % → 50,61 % |
| Spleeter       |       54,48 % → 54,48 % |      71,14 % → 71,14 % |                            57,67 % |                        52,79 % → 52,76 % |
| HTDemucs       |       57,31 % → 57,35 % |      73,86 % → 73,95 % |                            59,37 % |                        55,93 % → 55,95 % |

La primera combinación cambiaba algunas tríadas fiables. Tras exigir una duda previa para invertir el carácter mayor o menor, la media exacta cambió en +0,003 puntos y en +0,016 al excluir también al intérprete. No hay un avance apreciable en GuitarSet. Queda por medir el resultado en grabaciones humanas completas de grupos con canto y acordes complejos anotados.

### Reproducción local

Preparar los datos de McGill y los resultados de GuitarSet de la sección siguiente, incluidos `bands.json` y `bands-strict.json`. Usar el mismo entorno Python con soundfile y onnxruntime. La generación de PCM y el entrenamiento se ejecutan sin conexión. El ajuste escribe `src/browser-audio/wave.json`.

```sh
N=artifacts/neural
mkdir -p "$N"
node experiments/audio/render-chords.mjs "$N"
python experiments/audio/train-wave.py "$N" artifacts/bands
node_modules/.bin/prettier --write src/browser-audio/wave.json
```

Para la prueba independiente se necesitan las anotaciones y dos rangos del archivo de mezclas de Zenodo. El preparador valida las tres huellas SHA-256 antes de leer los datos. Solo se toman los 18 FLAC completos de cada rango. El siguiente bloque descarga algo más de 512 MiB en total.

```sh
url=https://zenodo.org/records/5794629/files
curl -fsSL "$url/0001-1000-annotations-v1.1.0.zip" -o "$N/annotations.zip"
curl -fsSL --range 0-268435455 --max-filesize 268435456 "$url/0001-1000-audio-mixes.zip?download=1" -o "$N/mixes.part"
curl -fsSL --range 263549466-531984921 --max-filesize 268435456 "$url/0001-1000-audio-mixes.zip?download=1" -o "$N/second.part"
python experiments/audio/prepare-aam.py "$N"
python experiments/audio/prepare-aam.py "$N" --second
node experiments/audio/replay-wave.mjs artifacts/compare26/cache "$N"
python experiments/audio/score-wave.py artifacts/compare26/cache "$N"
```

Con el servidor local de producción ya iniciado, ejecutar `CHORDLEAF_AAM=artifacts/neural/aam/0019 CHORDLEAF_URL=http://127.0.0.1:5188 node tests/audio-safari-browser.mjs` para la comprobación opcional de canción completa. Ajustar el puerto al del servidor.

## Entrenamiento con canciones de McGill Billboard

**Resultado en el editor web.** El nuevo modelo ayuda sobre todo a afinar las extensiones en guitarra limpia. La diferencia media de acierto exacto por tiempo es pequeña, del 55,35 % al 55,59 % (+0,24 puntos). Con composición y guitarrista reservados a la vez pasa del 54,15 % al 54,21 % (+0,06). No hay evidencia suficiente para prometer una mejora generalizada en canciones nuevas. Sigue siendo necesario revisar el borrador antes de exportar.

| Entrada        | Exacto antes → ahora | Operaciones antes → ahora | Guitarra fácil, sin cambios | Exacto reservando también al guitarrista |
| -------------- | -------------------: | ------------------------: | --------------------------: | ---------------------------------------: |
| Guitarra       |    58,56 % → 59,02 % |                 972 → 962 |                     75,39 % |                        57,37 % → 57,57 % |
| Guitarra y voz |    51,58 % → 51,55 % |             1.128 → 1.128 |                     69,11 % |                        50,56 % → 50,56 % |
| Spleeter       |    54,21 % → 54,48 % |             1.030 → 1.023 |                     71,14 % |                        52,90 % → 52,79 % |
| HTDemucs       |    57,03 % → 57,31 % |                 995 → 990 |                     73,86 % |                        55,79 % → 55,93 % |

La comparación repite la decodificación con las mismas predicciones y espectros guardados de 177 interpretaciones de GuitarSet en cuatro condiciones. Son 708 casos relacionados, con 233.195 instantes de referencia por condición. Las mezclas añaden canto independiente de Vocadito. No se repitieron la separación ni la transcripción. Se compara fundamental y conjunto de intervalos sin exigir el bajo de inversión. El modo fácil conserva cada etiqueta de la referencia híbrida anterior. En 40 casos mejora el acierto exacto, en 23 empeora y en 645 empata. Las operaciones de edición estimadas sobre secuencias pasan de 4.125 a 4.103 y en la prueba más estricta de 4.238 a 4.239.

Se probaron varias integraciones sobre este banco conocido, incluida una que modificaba la fundamental y perjudicaba la guitarra limpia. La selección de la estrategia también influye en la estimación. Al remuestrear juntas todas las versiones de cada una de las 15 progresiones, el intervalo descriptivo del 95 % para la diferencia va de −0,04 a +0,60 puntos y de −0,17 a +0,32 en la prueba estricta (10.000 remuestreos). El banco no sustituye una evaluación independiente de principio a fin con grabaciones completas de bandas.

**Cómo se entrenó.** El [proyecto McGill Billboard](https://ddmal.ca/research/The_McGill_Billboard_Project_%28Chord_Analysis_Dataset%29/) publica anotaciones de expertos y medidas de las doce notas extraídas de grabaciones reales bajo CC0. Referencia de John Ashley Burgoyne, Jonathan Wild e Ichiro Fujinaga, _An Expert Ground Truth Set for Audio Chord Recognition and Music Analysis_, ISMIR 2011, pp. 633–638. De 890 entradas quedaron 739 tras deduplicar por contenido o por título y artista normalizados. Se agruparon los títulos y créditos de artista coincidentes antes de dividir. Esto no identifica todos los posibles alias o colaboraciones. Hay 605 canciones para entrenar, 62 para desarrollo y 72 para evaluar (335, 36 y 46 créditos de artista distintos).

La red pequeña aprendió sobre 81.821 ventanas, probando las doce fundamentales en coordenadas relativas. Usa el perfil local de unos 700 ms y el de la grabación. Se evaluó aislada cada 232 ms sin darle los límites anotados. Se comparó con la tríada mayor o menor de mayor suma de energía sobre el mismo perfil. Se evaluaron 58.412 de 71.737 instantes, excluyendo 5.117 sin referencia tonal y 8.208 sin quinta justa o sin tercera inequívoca. Las extensiones se reducen a mayor o menor. El acierto de la fundamental subió del 63,82 % al 69,22 % y el de fundamental con tercera del 56,38 % al 63,65 %. La red superó a las plantillas en 59 de 72 temas. Esta comparación solo mide el componente entrenado con datos de McGill. No se dispone de los audios comerciales para ejecutar el editor completo sobre ellos.

El navegador reutiliza el espectro y los límites detectados. Añade 32 activaciones de la red para la fundamental propuesta y 24 puntuaciones relativas a las 92 entradas anteriores. Cinco regresiones ajustadas sobre GuitarSet revisan segunda, quinta, sexta y ambas séptimas. Se protegen la fundamental, las inversiones y la familia del acorde fácil. Los cambios se marcan para revisión. Los dos ficheros de pesos suman unos 19 kB antes de comprimir. No se añaden servicios, descargas de modelos ni dependencias de ejecución.

### Repetir el entrenamiento ampliado

Desde la raíz, preparar primero la caché y los pliegues del ensayo híbrido descrito más abajo. Se usaron Python 3.13, NumPy 2.5.5, SciPy 1.18.1, scikit-learn 1.10.0 y mir_eval 0.8.2. Guardar en `artifacts/bands` los tres ficheros de McGill indicados en `prepare-billboard.py` (índice CSV, LAB 2.0.1 y Chordino 2.0, ambos en tar.xz). El preparador comprueba sus SHA-256. A partir de ahí el proceso es local. La opción `--fit` regenera los pesos de la red en el código fuente. Sin ella se evalúan los pesos existentes.

```sh
B=artifacts/bands
D=artifacts/compare26
python experiments/audio/prepare-billboard.py "$B"
python experiments/audio/train-billboard.py "$B" --fit
python experiments/audio/train-billboard.py "$B" --test
node experiments/audio/hybrid-features.mjs "$D/cache" --bands
python experiments/audio/fit-notes.py "$D/cache" --bands
python experiments/audio/fit-notes.py "$D/cache" --bands --strict
for fold in "" "--strict"; do
  node experiments/audio/replay-quality.mjs "$D/cache" --hybrid --bands $fold
  python experiments/audio/compare-hybrid.py "$D/cache" --bands $fold > "$B/report$fold.json"
done
cp "$D/cache/bands-notes-0.json" src/browser-audio/band-types.json
node_modules/.bin/prettier --write src/browser-audio/billboard.json src/browser-audio/band-types.json
```

El ajuste final usa 1.888 eventos de las 177 guitarras limpias. Los ensayos emplean exclusivamente pesos por partición y vuelven a ejecutar también el detector anterior.

## Qué elegir

- Para priorizar la letra en un ordenador, probar **Whisper Small (Intermedio)**. Ha cometido menos errores que Base en los fragmentos estudiados, pero necesita más memoria y tiempo.
- **Whisper Base (Ligero)** es la opción inicial en móvil. Si se sabe el idioma, elegirlo evita una decisión difícil y ahorra trabajo. Al elegir Automático, el editor indica el idioma estimado y avisa si hay dudas.
- Revisar especialmente las repeticiones, los cambios de idioma, las terceras y las inversiones. Cuando el texto suena bien todavía puede quedar mal colocado respecto al acorde.

## Detector híbrido y Guitarra fácil

En el navegador, el modo completo usa automáticamente el nuevo detector. Al importar audio, se puede marcar **Guitarra fácil** antes del análisis. La opción también simplifica las etiquetas procedentes del analizador nativo, que conserva su detector propio. No se toca el archivo de entrada. En ambos casos se abre una hoja editable.

**Qué conserva el modo fácil.** Elimina extensiones y bajos alternativos, manteniendo fundamental, mayor o menor, quinta, suspendida, disminuida o aumentada. Por ejemplo, Cmaj7 pasa a C, G7/B a G y Am9 a Am. Dos acordes consecutivos que se vuelven iguales se unen antes de alinear la letra. Una pausa anotada los mantiene separados. Es una reducción de armonía, no una selección de digitaciones ni un cambio de tonalidad. Para conservar las inversiones y los matices de la canción, dejar la casilla desmarcada.

**Cómo funciona.** El motor toma los tiempos, fundamentales y bajos de LV-Chordia y aplica el clasificador de tipos de la revisión anterior. Un modelo propio con doce regresiones estima por separado la presencia de cada intervalo sobre la fundamental. Usa los picos del espectro, la energía media, la persistencia de las notas, las salidas de las cinco redes y el perfil de la grabación. La combinación de los intervalos permite construir sextas, séptimas, novenas, notas añadidas y quintas omitidas, y distinguir acordes suspendidos de quintas sin tercera. Protege bajos de inversión incompatibles con la omisión y marca los cambios para revisarlos. Reutiliza el espectro ya calculado. Los coeficientes pesan unos 16 kB y no requieren una segunda descarga de modelos ni servicios externos.

### Comparación con la versión anterior

Se repitió la decodificación con las mismas predicciones y espectros locales de 177 grabaciones en cuatro condiciones, 708 casos en total. No se repitió la separación de esos audios ni la transcripción del corpus de letra. Cada condición mide 233.195 instantes. Se utiliza la misma separación por composiciones que en la comparación anterior y se verifica la reproducción del punto de partida. Los pesos incluidos en la aplicación se ajustaron después con los 1.888 eventos de entrenamiento válidos de las 177 guitarras limpias. No se usaron canciones privadas ni fragmentos de canto para el ajuste.

| Entrada        | Exacto anterior | Exacto híbrido | Operaciones antes → después | Fácil anterior¹ | Fácil híbrido | Operaciones fáciles antes → después |
| -------------- | --------------: | -------------: | --------------------------: | --------------: | ------------: | ----------------------------------: |
| Guitarra       |         56,84 % |        58,56 % |                 1.008 → 972 |         74,27 % |       75,39 % |                           543 → 524 |
| Guitarra y voz |         50,89 % |        51,58 % |               1.151 → 1.128 |         68,79 % |       69,11 % |                           677 → 666 |
| Spleeter       |         52,22 % |        54,21 % |               1.075 → 1.030 |         69,92 % |       71,14 % |                           610 → 582 |
| HTDemucs       |         55,32 % |        57,03 % |                 1.034 → 995 |         72,70 % |       73,86 % |                           563 → 540 |

¹ Se aplica la nueva simplificación también a las predicciones anteriores. Para medir esta modalidad se reduce la referencia independientemente por sus intervalos, con prioridad para la tercera y después para la suspensión o quinta. Si falta la tercera y no hay suspensión se usa quinta como aproximación. No se compara el porcentaje fácil con el exacto. Las operaciones son distancias de edición de secuencias, sin medir clics ni desplazamientos de tiempo.

Con HTDemucs mejoran 34 pistas, empeoran 7 y empatan 136. Se aciertan 1.007 instantes que quedaban fuera del vocabulario previo. El 74,83 % descrito más abajo era el techo del vocabulario anterior. El híbrido tampoco representa toda combinación posible. No rectifica una fundamental equivocada. En los 105.808 instantes que ya eran mayores o menores simples, el acierto exacto con HTDemucs baja de 90,16 % a 89,94 %. Sin separar el canto baja de 88,00 % a 86,41 %. En la guitarra sola pasa de 90,63 % a 90,64 % y con Spleeter de 85,60 % a 85,80 %.

### Control adicional por intérprete

En 18 particiones se volvieron a ajustar los dos clasificadores propios excluyendo a la vez el grupo de composiciones y al guitarrista del ejemplo evaluado. No se reentrenaron las redes externas.

| Entrada        | Exacto anterior → híbrido | Fácil anterior → híbrido |
| -------------- | ------------------------: | -----------------------: |
| Guitarra       |         56,31 % → 57,37 % |        73,92 % → 74,74 % |
| Guitarra y voz |         50,23 % → 50,56 % |        68,52 % → 68,81 % |
| Spleeter       |         51,52 % → 52,90 % |        69,51 % → 70,47 % |
| HTDemucs       |         54,75 % → 55,79 % |        72,42 % → 73,05 % |

Se probaron distintos umbrales sobre la primera comparación. Las mediciones son exploratorias, con voz añadida artificialmente. Falta validar en producciones musicales con varios instrumentos, canto sincronizado y anotaciones independientes.

### Repetir el ensayo híbrido

Preparar la caché y los modelos de referencia según «Repetición de la comparación» más abajo. Desde la raíz, en el mismo entorno, ejecutar lo siguiente.

```sh
D=artifacts/compare26
node experiments/audio/hybrid-features.mjs "$D/cache"
python experiments/audio/fit-notes.py "$D/cache"
node experiments/audio/replay-quality.mjs "$D/cache" --hybrid
python experiments/audio/compare-hybrid.py "$D/cache" > "$D/hybrid.json"
python experiments/audio/fit-notes.py "$D/cache" --strict
node experiments/audio/replay-quality.mjs "$D/cache" --hybrid --strict
python experiments/audio/compare-hybrid.py "$D/cache" --strict > "$D/strict.json"
```

El ajuste completo genera `notes-0.json` en la caché. Los coeficientes incluidos en `src/browser-audio/notes.json` corresponden a ese ajuste. Las comparaciones utilizan exclusivamente las particiones reservadas.

## Comparación de separadores y detectores locales

Las cifras de esta sección corresponden a una misma colección de 177 grabaciones por escenario. La referencia es la segunda revisión musical, antes del clasificador adicional. «Con revisión» aplica exactamente las mismas reglas que la web, con los coeficientes aprendidos en las otras composiciones. No se realizan correcciones humanas.

| Entrada  | Detector                              | Acierto exacto | Solo mayores y menores simples | Operaciones sobre 2.124 acordes |
| -------- | ------------------------------------- | -------------: | -----------------------------: | ------------------------------: |
| Guitarra | Chordino                              |        48,30 % |                        85,51 % |                            1666 |
| Guitarra | Basic Pitch + plantillas              |        44,19 % |                        64,83 % |                            3272 |
| Guitarra | LV-Chordia anterior                   |        55,99 % |                        90,59 % |                            1032 |
| Guitarra | Regresión sin restricciones musicales |        58,00 % |                        90,23 % |                             987 |
| Guitarra | Regresión con Basic Pitch             |        60,11 % |                        91,24 % |                             942 |
| Guitarra | LV-Chordia con revisión               |        56,84 % |                        90,63 % |                            1008 |
| Con voz  | Chordino                              |        35,55 % |                        61,02 % |                            2426 |
| Con voz  | Basic Pitch + plantillas              |        27,75 % |                        41,60 % |                            6410 |
| Con voz  | LV-Chordia anterior                   |        50,09 % |                        88,07 % |                            1171 |
| Con voz  | Regresión sin restricciones musicales |        51,89 % |                        85,78 % |                            1130 |
| Con voz  | Regresión con Basic Pitch             |        51,00 % |                        85,94 % |                            1143 |
| Con voz  | LV-Chordia con revisión               |        50,89 % |                        88,00 % |                            1151 |
| Spleeter | LV-Chordia anterior                   |        51,31 % |                        85,78 % |                            1098 |
| Spleeter | Regresión sin restricciones musicales |        54,36 % |                        85,52 % |                            1038 |
| Spleeter | Regresión con Basic Pitch             |        52,68 % |                        85,38 % |                            1059 |
| Spleeter | LV-Chordia con revisión               |        52,22 % |                        85,60 % |                            1075 |
| HTDemucs | LV-Chordia anterior                   |        54,29 % |                        90,26 % |                            1058 |
| HTDemucs | Regresión sin restricciones musicales |        56,53 % |                        89,31 % |                            1009 |
| HTDemucs | Regresión con Basic Pitch             |        54,95 % |                        89,70 % |                            1037 |
| HTDemucs | LV-Chordia con revisión               |        55,32 % |                        90,16 % |                            1034 |

La regresión libre cambia el tipo de acorde cuando la clase más probable alcanza 0,5. Puede sustituir mayores, menores y extensiones sin comprobar si respeta lo oído. La versión integrada limita los cambios y los señala en la hoja. La comparación con Chordino y Basic Pitch se hizo en limpio y con voz. Las filas de separación comparan variantes de LV-Chordia.

**Límite del diccionario.** Las referencias contienen 469 combinaciones distintas de fundamental e intervalos. Hay 58.685 instantes fuera de las posibilidades del diccionario de LV-Chordia, aun incluyendo las quintas que añade el editor. Su techo teórico aquí es del 74,83 %. En los 174.510 instantes representables, el acierto exacto con revisión es 68,00 % en mezcla, 69,78 % con Spleeter, 73,92 % con HTDemucs. Mantener el denominador completo para comparar los motores.

| Separación | Voz, SI-SDR | Guitarra, SI-SDR |
| ---------- | ----------: | ---------------: |
| Spleeter   |    10,15 dB |         10,16 dB |
| HTDemucs   |    14,15 dB |         14,15 dB |

Manteniendo el decodificador anterior, HTDemucs mejora el acierto exacto frente a Spleeter en 103 grabaciones, empata en 33 y empeora en 41. En Chromium, separar un mismo fragmento de 14 segundos llevó 42,46 s con HTDemucs y 2,01 s con Spleeter en una prueba con otros procesos activos. Es una orientación, no una comparación de velocidad controlada.

**Elección para el editor.** En canciones con voz, HTDemucs y el clasificador limitado alcanzan 55,32 % en acordes exactos y 90,16 % en los mayores y menores simples. Se estiman 1.034 operaciones de edición frente a 1.171 de la mezcla original con el detector anterior, un 11,7 % menos. El resultado máximo en mezclas es 56,53 % con la regresión libre. Prefiero la variante limitada porque conserva mejor las tríadas habituales, mantiene las inversiones y permite revisar cada cambio. La mejora tiene un coste pequeño en las tríadas simples frente al detector anterior con la misma entrada, de 0,07 puntos en mezcla, 0,18 con Spleeter y 0,10 con HTDemucs. En guitarra limpia gana la fusión con Basic Pitch (60,11 %). La ventaja desaparece al añadir voz, por lo que queda como experimento.

**Letra y separación.** Se hicieron 36 importaciones directas de doce fragmentos Jam-ALT en Chromium sin conexión con Whisper Base, idioma automático y sin segunda escucha. Se pasó el control por el mismo remuestreo de ida y vuelta que las voces. En las 946 palabras totales, la mezcla dio 486 errores (51,37 % WER), la voz de Spleeter 574 (60,68 %) y la de HTDemucs 539 (56,98 %). En las 436 palabras reservadas para evaluación, las cifras respectivas fueron 223, 266 y 270. Se acertaron 12, 11 y 11 idiomas de 12. No se pueden comparar directamente estas cifras con el 49,9 % de la importación anterior con reintentos y otro remuestreo. Se conserva la mezcla como entrada principal y se ofrece la voz aislada para reintentos. La prueba masiva aplica los separadores en Python y transcribe los WAV resultantes en Chromium. También se verificó la ruta íntegra de navegador con ambos separadores sobre un fragmento real de 14 s. Falta medir canciones completas con banda y anotar el tiempo real de edición.

### Cómo interpretar el porcentaje

Se evalúan los 177 acompañamientos de micrófono con anotación de lo que se tocó en GuitarSet. Se excluyen los tres casos sin referencia válida del ensayo previo. La unidad es un instante de 512 muestras a 22.050 Hz. Se pondera por duración, sin contar silencios. Tanto las notas de referencia como las predicciones se convierten a fundamental e intervalos, con las extensiones reducidas a una octava. Para la medida exacta, un C en vez de C7 falla todo el tramo. Una inversión con el mismo conjunto de notas se acepta. El subconjunto simple solo incluye tríadas mayores o menores completas, 105.808 de los 233.195 instantes. No se simplifican las predicciones.

Una elección independiente con las mismas frecuencias de acordes que las anotaciones acertaría el 1,40 % en esperanza (suma de las frecuencias relativas al cuadrado). Siempre elegir el acorde más común daría el 4,27 %. Las operaciones son la distancia de Levenshtein entre secuencias de acordes, tras agrupar etiquetas contiguas iguales y omitir silencios. Cuentan altas, bajas y sustituciones, sin medir desplazamientos de tiempo ni pulsaciones en el editor. No son un porcentaje de eventos acertados.

Se añade canto de Vocadito a igual energía RMS, sin sincronizar melodía, tonalidad ni tempo con la guitarra. Son mezclas artificiales. Las variantes comparten las mismas mezclas y referencias. El separador de cuatro fuentes HTDemucs se usa en su exportación de dos salidas, con doble mono, ventanas de 7,8 s al 75 % de avance y reconstrucción del acompañamiento por diferencia. Ambas evaluaciones mantienen el ancho de banda de la entrada web a 22.050 Hz. Las puntuaciones de separación usan la mediana de SI-SDR. Son pruebas de fidelidad de señal sin evaluación de oyentes.

### Qué se ha probado y qué se distribuye

- El navegador conserva las cinco redes [LV-Chordia](https://github.com/openmirlab/lv-chordia). La segunda opinión es una regresión logística multinomial pequeña sobre las probabilidades medias de las redes y las energías de las notas relativas a la fundamental. Se limita a acordes sostenidos sin inversión, con comprobación espectral. Puede añadir o retirar una séptima, sugerir novenas o identificar una quinta. Los cambios se marcan para revisión. No cambia la fundamental ni el instante de entrada.
- Para entrenar se usan exclusivamente acordes con fundamental acertada y tipo representable en grabaciones limpias de [GuitarSet](https://doi.org/10.5281/zenodo.3371780). Las partituras, grabaciones y letras de usuarios no intervienen. Se agrupan las composiciones de los cinco estilos por su número 1, 2 o 3. Cada grupo se evalúa con un clasificador entrenado en los otros dos. Los resultados se han consultado para escoger umbrales, así que la evaluación es exploratoria. Los coeficientes distribuidos se reajustan después con los 177 acompañamientos. El comparador sin `--cache` usa estos coeficientes finales y no sirve como validación independiente sobre GuitarSet.
- [Basic Pitch](https://github.com/spotify/basic-pitch) de Spotify (Apache 2.0) transcribe notas. La conversión a acordes se ha hecho aquí con plantillas y Viterbi. La variante de fusión usa esas notas de la entrada original junto a los rasgos del detector, incluso cuando este usa acompañamiento separado. No se puede asumir que los modelos preentrenados desconocieran todas las pistas. [Chordino](https://github.com/c4dm/nnls-chroma) (GPL 2 o posterior) se ejecuta en un proceso local de evaluación con su diccionario interno. Se omite la carga de diccionarios externos para compilar sin Boost. Ninguno de estos dos motores se empaqueta con la web.
- La [conversión ONNX de HTDemucs](https://huggingface.co/VannethYann/htdemucs-onnx/tree/81b5a756ea443481d504e0aa7d17626578e53bd1) declara MIT e incluye su licencia. El navegador de escritorio permite elegirla en **Modelos de audio → Motor de separación**. Se descarga solo al pulsar el botón, comprobando tamaño y SHA-256. El audio permanece en el dispositivo. Spleeter sigue disponible como alternativa ligera y en móvil. La aplicación nativa conserva su motor previo.

### Repetición de la comparación

Ejecutar desde la raíz en un entorno Python 3.13 aislado con compiladores C y C++, Git, Node y las dependencias de desarrollo instaladas. Usar un directorio de evaluación nuevo. La preparación requiere red para los recursos públicos. Los archivos quedan fuera de Git. Mantener las licencias y las atribuciones del material original.

```sh
D=artifacts/compare26
mkdir -p "$D"
python -m pip install numpy==2.5.5 scipy==1.18.1 mir_eval==0.8.2 soundfile==0.14.0 onnxruntime==1.32.0 scikit-learn==1.10.0 huggingface_hub
python experiments/audio/prepare-research.py guitarset "$D"
curl -fL https://zenodo.org/records/5578807/files/vocadito.zip -o "$D/vocadito.zip"
python experiments/audio/download-browser-research.py --models separation demucs whisper
cp artifacts/browser-audio/models/demucs/htdemucs.onnx "$D/"
python -m pip download --no-deps basic-pitch==0.4.0 -d "$D"
git clone https://github.com/c4dm/nnls-chroma.git "$D/nnls-chroma"
git -C "$D/nnls-chroma" checkout 4c5f214a75cb354f8d8c933e161377c5b4d83713
git clone https://github.com/c4dm/vamp-plugin-sdk.git "$D/vamp-plugin-sdk"
git -C "$D/vamp-plugin-sdk" checkout 63e0c3b37b6fb9ce6f074ea8222b4903e4f5568a
python experiments/audio/build-chordino-eval.py "$D"
bench=experiments/audio/benchmark-web-guitarset.py
python "$bench" "$D" --vocals "$D/vocadito.zip" --cache "$D/cache"
python "$bench" "$D" --vocals "$D/vocadito.zip" --cache "$D/cache" --demucs "$D/htdemucs.onnx"
python "$bench" "$D" --vocals "$D/vocadito.zip" --cache "$D/cache" --pitch-only "$D"/basic_pitch-0.4.0-*.whl
python "$bench" "$D" --vocals "$D/vocadito.zip" --cache "$D/cache" --chordino-only "$D/chordino"
python experiments/audio/fit-quality.py "$D/cache"
node experiments/audio/replay-quality.mjs "$D/cache"
python experiments/audio/compare-harmony.py "$D/cache" > "$D/report.json"
```

Para probar la letra, preparar Jam-ALT en el mismo directorio y arrancar la compilación local siguiendo los pasos del final de este documento. Con Chromium de Playwright y FFmpeg disponibles, en otra terminal desde la raíz ejecutar lo siguiente.

```sh
D=artifacts/compare26
python experiments/audio/prepare-research.py jam "$D"
export CHORDLEAF_URL=http://127.0.0.1:5191/es/
for input in original spleeter demucs; do
  CHORDLEAF_SEPARATE=0 python experiments/audio/benchmark-web-lyrics.py "$D/jam-manifest.json" --stems "$input"
done
```

## Segunda revisión del detector musical

La referencia de esta sección es la beta con detección de idioma y separación selectiva ya incorporadas. El nuevo cálculo se ejecuta en el navegador, sin entrenar redes, añadir dependencias ni descargar pesos adicionales.

- Se estima la tonalidad comparando la distribución de alturas con los perfiles mayores y menores de Krumhansl y Kessler. La ambigüedad entre tonalidades reduce su influencia. Se tienen en cuenta la resolución de dominante y los movimientos por quintas.
- Se buscan progresiones repetidas con acordes vecinos y duraciones semejantes. La coincidencia sirve para desempatar predicciones cercanas, respetando las variaciones claras. No se asignan nombres de estrofa o estribillo.
- Se comprueban terceras, quintas y séptimas en el espectro. Se estiman el pulso y los acentos ternarios o cuaternarios si hay periodicidad suficiente. Los cambios cercanos al pulso pueden desplazarse unos pocos instantes si la evidencia lo permite. Se compensa un adelanto observado de aproximadamente 23 ms entre acordes sostenidos.
- En la vista de hoja, **Revisar acordes** recorre los acordes con subrayado punteado. La señal de confianza combina el apoyo de las redes a la tríada, el bajo y la séptima. No es una probabilidad calibrada. Los avisos desaparecen al cambiar la línea o recargar la sesión y nunca se insertan en la letra, el archivo de proyecto o el PDF.

### Comparación usando las mismas salidas de las cinco redes

177 acompañamientos por escenario, 233 195 instantes anotados en cada uno. Se reutilizaron las mismas predicciones para ambos decodificadores. Es una evaluación exploratoria. Se consultaron estos datos durante el desarrollo y se necesitan otras grabaciones para medir la generalización.

| Escenario                  | Acorde anterior | Acorde nuevo | Con bajo anterior | Con bajo nuevo | Cambios dentro de ±100 ms, antes y después |
| -------------------------- | --------------: | -----------: | ----------------: | -------------: | -----------------------------------------: |
| Guitarra                   |         55,05 % |      55,99 % |           44,72 % |        45,64 % |                                1194 → 1205 |
| Guitarra con canto añadido |         49,18 % |      50,09 % |           39,88 % |        40,67 % |                                1003 → 1000 |
| Acompañamiento separado    |         50,60 % |      51,31 % |           41,66 % |        42,45 % |                                1034 → 1041 |

Los cambios se emparejan una sola vez con 1947 fronteras entre acordes anotados, sin exigir que el nombre sea correcto. Hay una pequeña regresión temporal en la mezcla sin separar. El acierto de la fundamental apenas cambia. Las inversiones y extensiones siguen siendo difíciles y el vocabulario de la red no representa todas las combinaciones anotadas.

En la mezcla con canto se marcaron 41 659 instantes y 36 469 de ellos tenían un acorde incorrecto (87,5 %). Esto solo localiza un 31,3 % de todos los instantes incorrectos. Un acorde sin subrayar también puede necesitar corrección. La duración de cada acorde afecta a este cálculo.

### Qué calidad conserva la separación

Las 177 mezclas se construyen con pistas conocidas. La relación señal/distorsión independiente de escala (SI-SDR) mide la semejanza de la salida con la pista limpia admitiendo un cambio de volumen. Un valor mayor significa menos interferencia y distorsión juntas. La ganancia en dB se calcula aparte proyectando la salida sobre la referencia.

| Mediana  |  Antes | Tras separar | Ganancia de la señal de referencia |
| -------- | -----: | -----------: | ---------------------------------: |
| Voz      | ≈ 0 dB |     10,15 dB |                           −0,58 dB |
| Guitarra | ≈ 0 dB |     10,16 dB |                           −0,70 dB |

También se pasaron las 40 voces de Vocadito sin instrumentos por el separador. La mediana de SI-SDR fue 34,12 dB y el cambio mediano de energía entre 3 y 7,5 kHz fue −0,02 dB. En el décimo percentil de SI-SDR el resultado bajó a 17,19 dB. Un control de voz limpia no reproduce la interferencia de una banda. No se ha hecho una evaluación perceptiva con oyentes. Además, el comparador de letra utiliza audio mono a 16 kHz, por lo que no evalúa la fidelidad estéreo ni las frecuencias superiores a 8 kHz.

Se probaron exponentes de máscara de 1, 1,5, 2, 3 y 4 sobre 83 mezclas. En las 59 de exploración, 1,5 alcanzó 10,04 dB de SI-SDR vocal frente a 10,02 dB con 2 y atenuó algo más la voz. Se conserva 2. La diferencia es insuficiente para asegurar que la letra vaya a mejorar. En la nueva importación de los doce fragmentos, Whisper Base volvió a registrar 252 errores de desarrollo y 220 en evaluación. La comprobación de letra precedió al último ajuste de un salto en los tiempos de acorde, que no modifica las muestras que recibe Whisper.

Para repetir la prueba de voces solas tras preparar los recursos indicados más abajo, ejecutar `python experiments/audio/separation_eval.py artifacts/research/vocadito.zip`. La prueba de guitarra con `--vocals` informa también de la calidad de ambas fuentes, las marcas dudosas y los cambios dentro de 100 ms.

### Uso gratuito y distribución

Las [atribuciones públicas](../public/licenses/browser-audio.txt) identifican las licencias y las fuentes. El [repositorio LV-Chordia](https://github.com/openmirlab/lv-chordia) contiene los pesos bajo un proyecto MIT. Sus cinco conversiones ONNX se sirven con la aplicación. La web mantiene los avisos de nnAudio, fft.js, ONNX Runtime y Transformers.js.

Los autores de [Spleeter](https://joss.theoj.org/papers/10.21105/joss.02154.pdf) describen el código y los pesos originales como MIT. [OpenAI](https://github.com/openai/whisper#license) también publica código y pesos con MIT. Las fichas de [Base](https://huggingface.co/openai/whisper-base) y [Small](https://huggingface.co/openai/whisper-small) en Hugging Face indican Apache-2.0. Las conversiones de [Qwen ASR](https://huggingface.co/jiangzhuo9357/Qwen3-ASR-0.6B-ONNX) y [ForcedAligner](https://huggingface.co/valoomba/Qwen3-ForcedAligner-0.6B-ONNX) declaran Apache-2.0.

Las conversiones concretas de Spleeter y Whisper no declaran una licencia propia en sus fichas. Se descargan directamente desde sus orígenes cuando se solicitan. No se deben incluir en un instalador o espejo asumiendo que la licencia del código cubre automáticamente cada conversión. Los conjuntos de evaluación tampoco se distribuyen con la aplicación. La verificación de integridad no acredita permisos de redistribución.

## Cambios de la primera revisión

La web ya ejecutaba el reconocimiento en un trabajador local, permitía elegir idioma y conservaba los acordes si fallaba la voz. La descarga explícita de modelos y la comprobación de sus huellas se mantienen. La separación añade dos pesos opcionales sin incorporar servicios de inferencia ni dependencias de producción. La implementación nativa de escritorio y Qwen quedan fuera de esta comparación.

**Voz.** En Transformers.js 4.3.2, omitir el idioma hacía que Whisper eligiese inglés. Ahora se consulta la distribución de idiomas del primer paso del decodificador antes de transcribir. Se usa una ventana hacia el primer tercio para evitar introducciones. Si gana un idioma fuera de los diez del menú o la diferencia entre las dos mejores opciones es inferior a una unidad de puntuación, se intenta una segunda ventana. Se promedian las puntuaciones y se conserva el aviso. El umbral es heurístico. Se elige un único idioma por grabación.

Se reutiliza la representación del audio cuando la ventana coincide exactamente con un bloque de transcripción. Esta optimización aprovecha una función interna de Transformers.js y tiene una ruta alternativa de generación si no está disponible. Al actualizar la dependencia hay que repetir las pruebas reales. Se omiten bloques de silencio digital conservando los tiempos. Se mantienen los cortes cerca de pausas entre 23 y 25 segundos y se admite un último bloque de hasta 29 segundos. Así se puede resolver una grabación continua de 52 segundos en dos pasadas de transcripción.

**Armonía.** La combinación de cinco redes ya distinguía bien la fundamental, pero obligaba a comenzar sin acorde y no podía emitir una quinta sin tercera. Ahora se permite cualquier estado inicial. Se reutiliza el espectro de afinación para buscar una fundamental y una quinta sostenidas con poca energía en las terceras. Esta corrección solo se aplica a mayores y menores simples. Se mantiene la predicción original en `rawLabel`. Se precalculan la ventana espectral y los logaritmos compartidos entre candidatos.

## Mediciones

### Letra

Jam-ALT, seis temas en español y seis en inglés. Se usan las primeras líneas completas que caben en unos 45 segundos, con tres temas de cada idioma para desarrollo y tres para evaluación. Cada prueba procesa el audio sin conocer el texto ni el idioma de referencia. La tasa de error por palabra (WER) suma sustituciones, omisiones e inserciones y divide por las palabras de referencia. Menos es mejor. No mide la posición de las palabras.

En el motor de voz aislado con PCM mono a 16 kHz, la primera detección automática produjo estos resultados en los seis fragmentos de evaluación. Ninguno de ellos activó la segunda escucha en esta prueba.

| Motor |            Antes |          Después |
| ----- | ---------------: | ---------------: |
| Base  | 348/436 (79,8 %) | 227/436 (52,1 %) |
| Small | 242/436 (55,5 %) | 142/436 (32,6 %) |

Los tres fragmentos en inglés mantuvieron sus cifras con ambos modelos. La mejora se concentró en español. Ampliar todos los bloques a 29 segundos, intentar aislar la voz central o recortar automáticamente repeticiones no dio resultados consistentes y se descartó.

**Importación completa en Chromium con Base.** Se midieron las palabras con tiempos que recibe el editor, después de la conversión de frecuencia de Web Audio. El navegador anterior se probó a 1280 × 900 porque a 720 píxeles de alto desbordaba el diálogo. La versión actual pasó a 1280 × 720. La prueba se realizó con los mismos WAV en ambas versiones.

| Grupo                 |            Antes |          Después |
| --------------------- | ---------------: | ---------------: |
| Desarrollo            | 365/510 (71,6 %) | 282/510 (55,3 %) |
| Evaluación            | 355/436 (81,4 %) | 220/436 (50,5 %) |
| Evaluación en español |          257/217 |          122/217 |
| Evaluación en inglés  |           98/219 |           98/219 |

El idioma se identificó correctamente en los doce fragmentos. Uno de desarrollo requirió una segunda escucha y mantuvo la advertencia. La versión anterior utilizaba inglés por defecto. El WER puede superar el 100 % cuando se insertan palabras. Estos resultados no garantizan la misma mejora con otros idiomas o canciones completas.

Las doce importaciones acumularon 129,7 segundos de análisis antes y 142,9 después. Había otras pruebas en paralelo y la carga variaba, así que no se puede atribuir toda la diferencia al cambio. No se ha demostrado una aceleración global. También se verificó un fragmento de 93 segundos con Small y el idioma manual en WebKit con pantalla de iPhone simulada. No se han medido Turbo, Qwen ni un teléfono físico en esta revisión.

### Acordes

GuitarSet, micrófono, 177 acompañamientos y 233 195 instantes con acorde anotado. Se usan las anotaciones de la interpretación verificadas manualmente y las mismas tres exclusiones que en `train-guitarset.py`. Cada instante corresponde a un salto de 512 muestras a 22 050 Hz. Se comparan fundamental e intervalos mediante mir_eval, sin exigir el bajo salvo en la última fila. Las cifras no miden silencios ni alineación con sílabas.

| Conjunto                               |           Antes |         Después |
| -------------------------------------- | --------------: | --------------: |
| Desarrollo, 24 grabaciones             | 11 114 / 27 894 | 11 788 / 27 894 |
| Exploración, 59 grabaciones            |          58,8 % |          60,2 % |
| Comprobación adicional, 94 grabaciones |          52,3 % |          54,5 % |
| Total                                  |          53,1 % |          55,1 % |
| Solo fundamental                       |          84,5 % |          84,6 % |
| Incluyendo el bajo                     |          42,9 % |          44,7 % |

Se revisaron umbrales con las primeras 83 grabaciones. En las 94 adicionales, 3448 de los 5440 instantes etiquetados como quinta fueron correctos. Una tercera tenue todavía puede confundirse con su ausencia. El aumento global se explica principalmente por las quintas. La prueba es de guitarra sola y no permite inferir la precisión en una mezcla de banda.

En una ejecución local sobre los 177 audios, la afinación y la decisión final de acordes en JavaScript pasaron en conjunto de 12,20 a 5,39 segundos. Se usaron las mismas salidas de las redes en ambas mediciones. Quedan fuera la decodificación del fichero, las redes neuronales y la letra. La detección automática de idioma añade trabajo, especialmente ante una segunda escucha.

## Separación local de voz e instrumentos

En la web, abrir **Importar audio → Modelos y ajustes** y desplazarse hasta **Separar voz e instrumentos**. Descargar los dos archivos de [Spleeter de Deezer](https://github.com/deezer/spleeter) en su [versión ONNX fijada](https://huggingface.co/csukuangfj/sherpa-onnx-spleeter-2stems/tree/7001ba316a615cacddb3f9ef3ec416661a277e26). Son 78 636 679 bytes adicionales. La descarga activa la casilla para esa sesión. Se puede desmarcar o borrar la descarga independientemente de los modelos de letra y acordes. La opción empieza desactivada al recargar la aplicación.

El navegador verifica tamaño y SHA-256 antes de guardar cada archivo. El cálculo usa CPU y WebAssembly en un trabajador independiente que se cierra antes de cargar los modelos de reconocimiento. Se procesa la mezcla mono a 22 050 Hz en bloques de 512 tramas espectrales. La voz se reconstruye con una máscara que compara las potencias predichas para ambas fuentes. El acompañamiento es la diferencia entre el original y la voz. Ambos mantienen la duración y la posición temporal. Las pistas se utilizan internamente y no se guardan en la canción.

- LV-Chordia recibe el acompañamiento. También funciona al desactivar la letra.
- Whisper identifica el idioma, decide los cortes y transcribe primero el original. Si un bloque se interrumpe o entra en bucle, se reintenta solo ese bloque con voz aislada. Solo se sustituye si el segundo intento entrega palabras, sin bucle ni interrupción. Se avisa de la recuperación. Qwen conserva su entrada original.
- Es un ajuste experimental. Si falla el separador, el editor conserva el documento y permite volver a importar con la opción desmarcada. Se han probado Chromium y WebKit con un perfil de iPhone simulado. Falta medir el consumo de memoria en móviles físicos.

### Comparación de acordes con y sin canto

Se usaron los mismos 177 acompañamientos de [GuitarSet](https://zenodo.org/records/3371780). Para introducir voz sin cambiar la referencia de acordes se añadieron grabaciones de canto de [Vocadito](https://zenodo.org/records/5578807) en orden reproducible, a igual energía RMS. La voz se repite o recorta hasta cubrir el audio. Son mezclas artificiales sin sincronización ni tonalidad común. Esta prueba evalúa la resistencia a una voz superpuesta y no predice la precisión de una banda real.

| Medida en las 177 mezclas | Sin separar | Separando |
| ------------------------- | ----------: | --------: |
| Fundamental               |     81,66 % |   81,84 % |
| Fundamental e intervalos  |     49,18 % |   50,60 % |
| Exigiendo además el bajo  |     39,88 % |   41,66 % |

Se recuperaron 3322 instantes correctos netos de 233 195. En los 59 temas de exploración se pasó del 54,03 % al 56,80 %. En los 94 adicionales el acierto bajó del 49,13 % al 48,81 %. La mejora en el conjunto es modesta y desigual. El cálculo masivo emplea ONNX Runtime en Python con el mismo espectro y máscaras de la web y la decodificación de acordes de JavaScript.

Como control, también se separaron las 177 grabaciones originales sin añadir voces. Hubo 128 379 instantes correctos sin filtrar y 128 377 al filtrar (55,05 % en ambos casos). Para una guitarra sola no compensa el trabajo adicional. En otro control de 20 segundos, las reconstrucciones de Python y JavaScript alimentadas con las mismas predicciones tuvieron una diferencia RMS relativa de aproximadamente una diez millonésima. Esta comprobación cubre la reconstrucción, no la equivalencia de todos los motores ONNX.

### Comparación de letra en el editor

Referencia de esta fase con Whisper Base y detección automática de idioma ya corregida. Los doce WAV de Jam-ALT se importaron desde Chromium con la inferencia sin conexión. Se compararon las palabras que recibió el editor. La prueba que siempre usaba la voz aislada perdió palabras y confundió una canción española con portugués. Por eso se descartó.

| Errores de palabra       | Mezcla original | Solo voz (descartada) | Recuperación selectiva |
| ------------------------ | --------------: | --------------------: | ---------------------: |
| Desarrollo, 510 palabras |             282 |                   286 |                    252 |
| Evaluación, 436 palabras |             220 |                   290 |                    220 |
| Total, 946 palabras      |    502 (53,1 %) |          576 (60,9 %) |           472 (49,9 %) |

La versión final identificó correctamente el idioma de los doce fragmentos. Los 30 errores evitados proceden de una sola canción inglesa de desarrollo que se atascaba en un bucle. En otra canción de evaluación el reintento también falló y se conservó la letra inicial. Los seis fragmentos en español no cambiaron. No hay evidencia de una mejora general de la letra en los seis fragmentos de evaluación.

Las doce importaciones acumularon 129,1 segundos de análisis sin separación y 175,8 con recuperación selectiva. De estos últimos, 32,1 segundos se registraron en la etapa de separación. Las pruebas se ejecutaron con carga de CPU variable, de modo que estos tiempos son orientativos.

### Repetir la comparación

Tras preparar GuitarSet y Jam-ALT como se indica más abajo, descargar los archivos de evaluación y los pesos opcionales desde la raíz. El script comprueba la huella de Vocadito antes de crear mezclas temporales.

```sh
python experiments/audio/download-browser-research.py --models separation
curl --fail --location https://zenodo.org/records/5578807/files/vocadito.zip -o artifacts/research/vocadito.zip
python experiments/audio/benchmark-web-guitarset.py artifacts/research/guitarset --vocals artifacts/research/vocadito.zip
python experiments/audio/benchmark-web-guitarset.py artifacts/research/guitarset --instrumental
```

Con la compilación local servida y la variable `CHORDLEAF_URL` configurada, ejecutar las dos versiones. Los ficheros de resultados se distinguen por el sufijo `-separated`.

```sh
CHORDLEAF_SEPARATE=0 python experiments/audio/benchmark-web-lyrics.py artifacts/research/jam/jam-manifest.json
CHORDLEAF_SEPARATE=1 python experiments/audio/benchmark-web-lyrics.py artifacts/research/jam/jam-manifest.json
```

## Cómo repetir las pruebas

Desde la raíz, con las dependencias de desarrollo, Chromium de Playwright, FFmpeg y un entorno Python aislado. La preparación descarga material público para evaluación local. Conservar los metadatos de licencia en `artifacts` y mantener las grabaciones, letras y pesos fuera de Git.

```sh
node --test tests/audio-recognition.test.js
python -m pip install huggingface_hub numpy scipy onnxruntime soundfile mir_eval
python experiments/audio/prepare-research.py guitarset artifacts/research/guitarset
python experiments/audio/benchmark-web-guitarset.py artifacts/research/guitarset
python experiments/audio/prepare-research.py jam artifacts/research/jam
python experiments/audio/download-browser-research.py --models whisper whisper-small
pnpm build
HOST=127.0.0.1 PORT=5191 node server/start.js
```

En otra terminal, con el mismo entorno Python, ejecutar las dos pruebas de importación.

```sh
export CHORDLEAF_URL=http://127.0.0.1:5191/es/
python experiments/audio/benchmark-web-lyrics.py artifacts/research/jam/jam-manifest.json
CHORDLEAF_VOICE_MODEL=whisper-small python experiments/audio/benchmark-web-lyrics.py artifacts/research/jam/jam-manifest.json
```

La prueba de guitarra utiliza ONNX Runtime en Python y el código JavaScript de afinación y decodificación del editor. La prueba de letra utiliza la interfaz de Chromium, comprueba los pesos, trabaja sin conexión durante la inferencia y verifica tiempos, acordes y apertura del editor. Los resultados detallados en `artifacts/browser-audio` contienen la letra reconocida y se sobrescriben al repetir la misma configuración.

El siguiente paso para evaluar la fiabilidad es anotar cambios de acorde y entradas de voz en canciones completas con varios instrumentos, incluyendo introducciones largas y coros. Los PDF sin tiempos sirven para revisar el resultado final, pero no permiten medir el desfase entre sílaba y acorde.
