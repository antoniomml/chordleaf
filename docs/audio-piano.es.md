# Inversiones y suspendidos en piano y acompañamiento

Continuación del [estudio temporal](audio-temporal.es.md). **Se mantiene el híbrido del editor** con segunda escucha, recuperación de huecos, revisión manual y deshacer. Ningún modelo nuevo entra en la aplicación. La red mixta mejora el reconocimiento en controles de piano, pero sigue añadiendo inversiones a tríadas correctas de piano y voz. La alternativa más conservadora tampoco preserva todas las referencias.

## Pregunta y datos

¿Puede distinguirse un bajo de acompañamiento de una inversión, y una segunda o cuarta pasajera de un suspendido estable? Se combinaron notas reales en secuencias cuya partitura se conoce antes de sintetizar la mezcla. Esto permite variar una sola voz. Los montajes no constituyen grabaciones nuevas de interpretaciones completas.

- Se verificaron 61 WAV por tamaño e identificador de objeto de Git en [Versilian Community Sample Library, Versilian Studios, CC0](https://github.com/sgossner/VCSL). Se corrigió la diferencia de octava en los nombres del Steinway. Se excluyó una muestra grave de Yamaha con serie armónica próxima a 29,5 Hz para una nota esperada de 32,7 Hz. En las 60 restantes se comprobó la fundamental o dos parciales consecutivos. Se ajustó la altura de la muestra más cercana para cubrir MIDI 24 a 89 y se normalizó el nivel.
- Entrenamiento con Kawai. Desarrollo con seis secuencias de Knight, solas y mezcladas. Prueba con 16 secuencias distintas, cada una en Steinway B y Yamaha, con y sin acompañamiento. Las 64 condiciones de prueba suman 25,28 minutos y 1.024 apariciones de acordes. Son 16 grupos independientes para el remuestreo. Seis tríadas, seis séptimas y cuatro suspendidos por secuencia, con ocho inversiones. Esta frecuencia artificialmente alta favorece a los modelos que proponen inversiones a menudo.
- Los montajes incluyen acordes en bloque, arpegios, duplicaciones y colas de pedal simuladas. El acompañamiento añade percusión y bajo sintetizados, con un pulso alternativo de cuatro. Se incorpora como interferencia una voz sin ajustar a la armonía de [Vocadito, Bittner y colaboradores](https://zenodo.org/records/5578807). Los recortes vocales de desarrollo y prueba son disjuntos en este experimento. Ya se usó la colección en otros ensayos. La voz no proporciona la referencia armónica.
- Se conserva el banco histórico de 724 condiciones de 69 obras, incluidas 48 grabaciones de piano y voz de Winterreise, 153 guitarras limpias, sus 459 variantes y 64 acompañamientos AAM. Las guitarras representan solo 13 composiciones y AAM solo tiene tríadas en posición fundamental anotadas aquí. Se mantienen los controles previos de viento, guitarra y progresiones sintéticas. Estos bancos históricos son conocidos. Se excluyen los 81 pasajes provisionales pendientes de revisión humana.

## Métodos fijados antes de la prueba

Se comparan la red temporal anterior, su regla de persistencia y tres redes nuevas por clase de altura, con capas ocultas de 12 y 8 unidades y dos salidas para la nota y el bajo. Entrenamiento local en CPU con 24 épocas. Se comprueba que las 48 entradas anteriores y los objetivos de los 16.384 ejemplos procedurales coinciden con el ensayo temporal. Se añaden 16.384 ejemplos Kawai con bajos alternos, adornos, ruido y reverberación. La red mixta usa las mismas 48 entradas de la temporal. Las diferencias frente a la temporal incluyen también más actualizaciones de entrenamiento.

La red armónica utiliza los mismos ejemplos y orden de lotes que la mixta, con ocho medidas más por clase de altura y una inicialización distinta por el ancho. Estima posibles fundamentales débiles mediante la coincidencia del segundo y tercer parciales y el apoyo del cuarto o quinto. La especialista usa las 56 entradas y solo Kawai. Las transiciones proceden de las progresiones de entrenamiento previas. Ninguna red ve las etiquetas o los límites de prueba al inferir.

Se ensayaron también una regla de selección por registro y frecuencia de acordes complejos, una versión estricta y una elección por pista según los armónicos, el registro y las etiquetas del híbrido. Se examinaron en desarrollo antes de evaluar. No se usa el nombre del archivo ni del instrumento. En el banco histórico la selección llega al 57,923 % pero baja las séptimas al 44,790 %. La elección por pista queda en el 44,975 % del nuevo banco de piano. La estricta llega al 57,546 % histórico y solo al 17,611 % en inversiones del nuevo banco. No se reajustaron con la prueba.

## Acierto con bajo por duración

Porcentajes de tiempo con fundamental, conjunto de notas y bajo exactos. Se aplica cada cambio automáticamente para medir su riesgo. Las familias se solapan. Las columnas experimentales parten de los mismos eventos del híbrido, incluida la segmentación. Se agrupan las variantes por composición para 10.000 remuestreos pareados. Los intervalos son descriptivos, sin corrección por comparaciones múltiples.

| Prueba                           | Híbrido | Temporal |  Mixta | Armónica | Especialista |
| -------------------------------- | ------: | -------: | -----: | -------: | -----------: |
| Piano solo montado               |  44,139 |   47,047 | 50,704 |   50,634 |       50,707 |
| Piano con acompañamiento montado |  40,310 |   46,349 | 47,671 |   47,723 |       49,464 |
| Ambos montajes                   |  42,225 |   46,698 | 49,187 |   49,178 |       50,086 |
| Ambos, inversiones               |  17,199 |   23,815 | 24,973 |   23,412 |       24,606 |
| Ambos, suspendidos               |   7,226 |   20,962 | 23,054 |   25,722 |       26,823 |
| Ambos, tríadas                   |  67,068 |   70,000 | 72,239 |   71,505 |       71,362 |
| Ambos, séptimas                  |  40,708 |   40,541 | 43,547 |   42,477 |       44,306 |
| Piano y voz reales               |  49,329 |   47,264 | 48,766 |   47,590 |       49,059 |
| Piano y voz, inversiones         |  12,480 |   20,136 | 19,133 |   18,395 |       14,461 |
| Piano y voz, tríadas             |  64,499 |   61,029 | 63,129 |   61,509 |       63,863 |
| Piano y voz, séptimas            |  30,827 |   32,275 | 32,729 |   32,289 |       31,671 |
| Guitarra limpia                  |  49,454 |   50,831 | 51,699 |   50,635 |       49,919 |
| Guitarra limpia, inversiones     |   1,335 |   13,000 | 11,499 |    8,370 |        3,472 |
| Guitarra limpia, suspendidos     |   3,330 |    3,330 |  5,419 |    5,419 |        5,419 |
| Variantes de guitarra, séptimas  |  50,862 |   49,891 | 49,685 |   49,686 |       50,790 |
| AAM                              |  85,978 |   81,537 | 82,292 |   82,524 |       84,020 |
| Histórico completo               |  57,552 |   56,649 | 57,359 |   56,771 |       57,186 |
| Histórico, suspendidos           |   2,477 |    2,897 |  5,145 |    5,140 |        5,736 |
| Histórico, tríadas               |  74,647 |   73,337 | 74,151 |   73,344 |       74,015 |
| Histórico, séptimas              |  45,004 |   44,989 | 45,032 |   44,779 |       45,189 |

La mixta mejora el total de montajes frente a la temporal en 2,49 puntos, con intervalo del 95 % de +1,56 a +3,42. Por separado los intervalos incluyen cero en inversiones (−0,14 a +2,79) y suspendidos (−0,10 a +5,22). En acompañamiento, las inversiones pasan del 14,515 al 24,200 % con la mixta y los suspendidos del 6,290 al 20,203 %. En los dos montajes juntos se acierta el 29,72 % de sus2 y el 16,41 % de sus4. En piano y voz reales solo hay 167 fotogramas de suspendidos de una obra, unos 3,88 segundos. Ningún método acierta esos fotogramas.

### Qué falla

En las mezclas, del tiempo anotado como inversión, la mixta falla la fundamental en el 57,96 %, el tipo con fundamental correcta en el 13,64 % y solo el bajo en el 4,20 %. Acierta el 24,20 %. Esta familia de correcciones mantiene siempre la fundamental de partida. En suspendidos, 533 de los 3.829 fotogramas con fundamental distinta sí reproducen las mismas notas y bajo. Se mantiene la puntuación estricta.

En Winterreise, las tríadas invertidas mejoran del 22,63 al 30,85 % con la mixta, pero las de posición fundamental bajan del 77,39 al 73,32 % (intervalo del cambio de −5,42 a −2,81 puntos). De 7.250 fotogramas perdidos en estas últimas, 6.979 son cambios de bajo y 271 cambios de tipo. En las mezclas de piano, las tríadas en posición fundamental bajan del 88,06 al 85,97 %. Para avanzar hacen falta tanto una alternativa de fundamental apoyada por la progresión como evidencia más selectiva para añadir un bajo.

Sin exigir bajo, el híbrido y la mixta obtienen 47,239 y 51,076 % en los montajes, 58,456 y 58,224 % en piano y voz, 65,955 y 65,826 % en el histórico. De las 33 pérdidas originales del adaptador, la mixta mejora una, empata 28 y pierde cuatro respecto al híbrido sin bajo. En las otras 691 condiciones mejora nueve y pierde 36. Con bajo, en las 33 mejora siete y empeora once. La aplicación no incorpora esos cambios.

## Controles posteriores con las redes congeladas

Doce secuencias nuevas de ocho acordes con los mismos dos pianos de prueba. En cada pareja se conservan tempo, nivel y las demás voces. Se exige acertar más de la mitad del acorde en **cada una** de las dos versiones. Un bajo que dura un pulso se considera de paso. Si dura cuatro pulsos define una inversión. En las cinco tríadas de cada secuencia también se compara una segunda o cuarta que resuelve en la tercera tras un pulso con la misma nota mantenida. Son convenciones de los controles.

| Método       | Bajo breve /96 | Mantenido /96 | Ambos /96 | Resuelve /60 | Suspendido /60 | Ambos /60 |
| ------------ | -------------: | ------------: | --------: | -----------: | -------------: | --------: |
| Híbrido      |             90 |            31 |        30 |           51 |              4 |         4 |
| Temporal     |             70 |            51 |        39 |           38 |             18 |        18 |
| Persistencia |             86 |            48 |        45 |           49 |             17 |        16 |
| Mixta        |             90 |            52 |        51 |           51 |             23 |        18 |
| Armónica     |             90 |            53 |        52 |           51 |             20 |        15 |
| Especialista |             90 |            47 |        46 |           51 |             18 |        16 |

La mixta atribuye cero veces al pasaje breve la inversión concreta ensayada frente a cinco de la temporal. Quedan seis errores en la variante breve. Los intervalos del cambio en parejas completas frente al híbrido son +15,63 a +27,08 puntos para bajo y +11,67 a +35,00 para suspendidos. En el control de guitarra anterior conserva 103 de 144 parejas, igual que persistencia, frente a 102 temporales y 90 del híbrido. Se mantienen los 137 aciertos de 144 tomas aisladas sin bajo. En los montajes de viento la mixta acierta 13 de 77 suspendidos y 24 de 51 séptimas frente a 5 y 26 del híbrido.

## Corrección, coste y decisión

En el histórico, la mixta ofrece 777 opciones adicionales distintas aplicables a apariciones completas. Frente al texto inicial con bajo, 229 mejoran, 262 empeoran y 286 empatan. Solo 227 amplían las opciones ya disponibles. La cobertura con selección perfecta pasa del 65,963 al 67,494 %, por debajo del 67,665 % temporal. En suspendidos históricos pasa del 11,047 al 13,715 %. En los montajes de piano la cobertura total pasa del 51,965 al 57,391 %. Se comprobaron la corrección por aparición y la restauración al deshacer. Esta cobertura es un techo teórico. Se conserva el menú actual.

Se reutilizaron los acumulados de frecuencias inferiores para las doce clases de altura y la memoria intermedia de las capas. En Node coinciden propuestas y confianza de la mixta con y sin optimización en las 724 entradas históricas y los 64 montajes. En Chromium y WebKit sin conexión coinciden las etiquetas con Node en 14.814 y 974 eventos respectivamente por modelo. Medianas de ocho medias en ms por entrada tras calentamiento, alternando el orden, con características ya disponibles.

| Motor y banco      | Temporal anterior | Mixta normal | Mixta optimizada |
| ------------------ | ----------------: | -----------: | ---------------: |
| Chromium histórico |             0,473 |        0,497 |            0,247 |
| Chromium montajes  |             0,369 |        0,389 |            0,197 |
| WebKit histórico   |             0,510 |        0,504 |            0,192 |
| WebKit montajes    |             0,406 |        0,406 |            0,156 |

La columna temporal corresponde a la comparación con la optimizada. La mixta normal se midió en otra ronda. La extracción de parciales en Node sobre 886 entradas midió 43,50 ms de media sin extensión y 43,62 con todas las medidas armónicas. La mixta solo necesita las temporales. No se ha demostrado una aceleración de la importación completa en móvil. El editor no ejecuta estos cálculos adicionales.

En los 124 archivos de piano se repitió el motor del editor sin instrumentación. Coincidieron con la referencia los 1.535 eventos completos, incluidas las alternativas y las marcas de revisión. La repetición de la evaluación de desarrollo y prueba también conservó decisiones y puntuaciones. Pasaron 313 pruebas del proyecto, seis pruebas de referencias en Python, la compilación y la verificación de metadatos.

## Reproducción local

Partir de los bancos privados de los estudios anteriores, incluido el temporal en su ruta original, Vocadito y la referencia Git `870bd17`. Usar otra carpeta de salida. La descarga de VCSL se puede sustituir por una copia local del catálogo y los WAV verificados, omitiendo `--fetch`. Las redes funcionan sin conexión.

```sh
source artifacts/audit/entorno.sh
Q=artifacts/piano-repeat
E=experiments/audio
mkdir -p "$Q/eval"
curl -fsSL 'https://api.github.com/repos/sgossner/VCSL/git/trees/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e?recursive=1' -o "$Q/catalog.json"
python "$E/piano-samples.py" "$Q" --fetch
python "$E/piano-bank.py" "$Q"
for split in dev test; do
  node "$E/listen-chorales.mjs" "$Q/$split"
done
node "$E/cache-register.mjs" "$Q" --piano
for split in train dev test; do
  node "$E/render-voicing.mjs" "$Q" "$split" --piano
done
node "$E/render-piano.mjs" "$Q"
python "$E/fit-piano.py" "$Q"
for split in dev test; do
  node "$E/replay-piano.mjs" "$Q" "$split" "$Q/eval"
  python "$E/score-piano.py" "$Q" "$split" "$Q/eval"
done
python "$E/piano-intervals.py" "$Q"
python "$E/piano-errors.py" "$Q"
python "$E/piano-pairs.py" "$Q"
node "$E/listen-chorales.mjs" "$Q/pairs"
node "$E/replay-piano.mjs" "$Q" pairs
python "$E/piano-pairs.py" "$Q" --score
node "$E/verify-real-audio.mjs" "$Q" --piano
node "$E/verify-piano.mjs" "$Q" --browser
node "$E/verify-piano.mjs" "$Q" --browser --pooled
python "$E/test_piano.py"
python "$E/test_register.py"
pnpm check
```
