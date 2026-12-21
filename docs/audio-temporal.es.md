# Cuándo escribir una inversión

Continuación del [análisis del registro grave](audio-register.es.md). Se ha acelerado la preparación de las ventanas espectrales del editor, conservando las mediciones. Las redes y las sugerencias siguientes son experimentales. **El editor sigue escribiendo los mismos acordes** y mantiene la segunda escucha, la recuperación de huecos y las correcciones manuales con deshacer.

El [estudio de piano y acompañamiento](audio-piano.es.md) amplía estos controles y separa el acierto en tríadas invertidas y en posición fundamental.

## Separar nota de paso e inversión

La nota más grave de un instante puede formar parte de un acompañamiento móvil. La referencia de [GuitarSet, Xi et al., ISMIR 2018](https://ismir2018.ismir.net/doc/pdfs/188_Paper.pdf) calcula la inversión a partir de las notas seleccionadas por cuerda. Para medir el efecto de la duración preparamos además un control con una regla musical explícita. Si la tercera o quinta sustituye al bajo fundamental solo durante uno de cuatro pulsos, mantenemos el acorde en posición fundamental. Si se repite en los cuatro, pedimos la inversión. Es una convención para la prueba. En una canción real podría interesar escribir un bajo de paso.

Se usaron las 144 tomas de prueba de [severyn-k, Isolated Guitar Chords](https://huggingface.co/datasets/severyn-k/isolated-guitar-chords) y un bajo generado localmente. Se recortaron dos segundos por toma a partir del ataque. Se ordenaron en doce secuencias de doce acordes. Cada secuencia conserva el mismo orden y las mismas tomas en cuatro mezclas. Se varían tercera o quinta, pulso y nivel del bajo. La mezcla de control usa la fundamental, otra introduce la sustitución durante un pulso, otra los cuatro y la última añade una segunda o cuarta breve por encima de la guitarra sin alterar el bajo. Son montajes sobre una única guitarra y un único intérprete. La mezcla de cada secuencia se normaliza al final.

Las versiones se procesan de principio a fin con las cinco redes web locales en WASM, sin límites ni etiquetas de referencia. Se exige que fundamental, notas y bajo sean correctos durante más de la mitad del acorde. La **pareja correcta** exige acertar tanto la versión de un pulso como la de cuatro. Se cuenta también la atribución errónea de la inversión concreta ensayada en el pulso breve.

| Método                         | Inversión sostenida correcta, de 144 | Falsas inversiones objetivo en un pulso | Parejas correctas, de 144 |
| ------------------------------ | -----------------------------------: | --------------------------------------: | ------------------------: |
| Híbrido del editor             |                                   91 |                                       0 |                        90 |
| V1                             |                                   96 |                                       3 |                        90 |
| V2                             |                                  102 |                                      11 |                        96 |
| V2 estricta                    |                                  105 |                                       5 |                       102 |
| Nueva red con promedios        |                                  104 |                                       0 |                       103 |
| Nueva red temporal             |                                  103 |                                       0 |                       102 |
| Temporal con persistencia      |                                  104 |                                       0 |                       103 |
| Temporal con notas inequívocas |                                   96 |                                       0 |                        95 |
| Temporal estricta              |                                   92 |                                       0 |                        91 |

El cero en la tercera columna no descarta otras equivocaciones. Con persistencia, 139 de los 144 acordes con un pulso distinto fueron correctos, con un bajo alternativo de otro tipo en un caso. En las mezclas con bajo fundamental y en las de adorno superior se mantuvieron los 139 aciertos del híbrido en cada condición. Comparar literalmente con el bajo que suena en cada pulso da 71,26 % por tiempo con el híbrido y con persistencia, frente al 94,00 % de ambos si se compara con el bajo estructural de la versión breve.

La persistencia gana 13 parejas frente al híbrido, mejora nueve secuencias y empata tres. El intervalo descriptivo del 95 % del cambio es [+5,56, +12,50] puntos con 10.000 remuestreos agrupados por secuencia y semilla 42. Frente a V2 estricta solo suma **una pareja**. La red de promedios entrenada con las mismas notas de paso también alcanza 103 parejas. Esto impide atribuir todo el avance al análisis temporal.

## Suspensiones y controles

Se montaron también 188 acordes con notas individuales de [ChoraleBricks 1.1.0, Balke, Berndt y Müller](https://doi.org/10.5281/zenodo.20849469). Se usaron notas de la misma obra de al menos 940 ms con desviación de hasta 25 cents y clase de altura acorde con la partitura. Se recortaron 820 ms, normalizando el nivel por nota y suavizando los bordes. Se mantuvo la altura original. La nota más baja fija la fundamental en estos controles. En cambio, en las interpretaciones de corales de la sección siguiente se comparan las clases de altura y el bajo, sin inventar una fundamental para conjuntos ambiguos. Ambas fuentes de audio son [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Son controles nuevos sobre grabaciones de evaluación utilizadas anteriormente, sin intérpretes nuevos.

| Aciertos durante más de medio acorde, incluido bajo | Suspendidos de 77 | Tríadas de 60 | Séptimas de 51 |
| --------------------------------------------------- | ----------------: | ------------: | -------------: |
| Híbrido                                             |                 5 |            36 |             26 |
| V1                                                  |                15 |            32 |             21 |
| V2                                                  |                14 |            33 |             22 |
| Promedios                                           |                12 |            31 |             22 |
| Temporal                                            |                13 |            33 |             22 |
| Persistencia                                        |                14 |            33 |             24 |
| Notas inequívocas                                   |                12 |            36 |             26 |
| Estricta                                            |                 8 |            36 |             26 |

La regla de notas inequívocas conserva el número de aciertos de tríadas y séptimas en este control. No garantiza que sean exactamente los mismos tramos. En las 144 tomas de guitarra sin modificar, todos los métodos de la tabla alcanzan 137 aciertos de fundamental y modo. No se puntúa el bajo de esas tomas aisladas.

## Cómo se entrenó y evaluó

Se entrenaron en CPU dos redes de dos capas ocultas de 12 y 8 unidades durante 24 épocas sobre los mismos 16.384 acordes procedurales. Se mantiene la partición de entrenamiento de McGill del [experimento anterior](audio-voicing.es.md). Se introdujeron cambios breves del bajo, adornos superiores, distintos timbres, afinaciones, registros y niveles, sin convertir esos adornos en etiquetas armónicas. La red de promedios utiliza 40 medidas por clase de altura. La temporal, de 7.411 bytes, añade ocho. Para cada ventana de la FFT existente se registra el primer pico entre Mi1 y Mi4 que supera cada uno de tres umbrales de amplitud relativa. Para el umbral intermedio se guardan además la distribución por tercios del evento, la amplitud acumulada y la frecuencia de apariciones por debajo de Mi2. Las primeras 40 entradas son idénticas. La comparación entre ambas redes incluye también diferencias en la inicialización de los pesos debidas a su ancho de entrada.

- **Promedios y temporal** usan la regla de propuestas con contexto de V1 y V2, con sus respectivas redes nuevas.
- **Persistencia** requiere una puntuación de bajo de 0,85, apoyo de al menos la mitad de las ventanas al nivel intermedio y al menos el 6 % del total en cada tercio. Se requiere respaldo adicional entre los umbrales bajo y alto. Para un suspendido se exige evidencia de la fundamental, la quinta y la segunda o cuarta, con ambas terceras débiles. Se protege el tipo de las séptimas.
- **Estricta** eleva los tres cortes del bajo a 0,98, 75 % y 15 %. En tríadas y séptimas comunes solo añade inversión si la aparición está marcada para revisar. Para suspender una tríada requiere coincidencia con una alternativa acústica previa. También admite partir de una quinta abierta.
- **Notas inequívocas** exige que todas las notas del acorde y ninguna otra tengan apoyo, con distancia al umbral de al menos 0,75 en las doce salidas, puntuación de bajo de 0,95 y persistencia. Las puntuaciones no son probabilidades calibradas.

Se usaron las 132 condiciones web y 62 secuencias sintéticas de desarrollo para examinar las reglas. Las variantes se fijaron antes de ejecutar la comparación de evaluación. Se separan composiciones y se conservan todas sus variantes juntas. El banco histórico ya era conocido y algunos componentes previos del híbrido lo habían utilizado. Los montajes nuevos y los controles originales no entrenaron las redes. Las 81 referencias provisionales siguen excluidas.

### Sustitución automática simulada

Porcentaje de tiempo con bajo correcto y notas exactas. En web y síntesis se exige también la fundamental. Las inversiones se solapan con otros subconjuntos.

| Banco                           | Híbrido |     V2 | Promedios | Temporal | Persistencia | Notas inequívocas | Estricta |
| ------------------------------- | ------: | -----: | --------: | -------: | -----------: | ----------------: | -------: |
| Web, 724 condiciones            |  57,552 | 55,132 |    56,663 |   56,649 |       57,227 |            57,366 |   57,525 |
| Web, inversiones                |   4,405 | 12,255 |    10,084 |   13,895 |        9,836 |             5,218 |    4,780 |
| Web, suspendidos                |   2,477 |  5,404 |     2,741 |    2,897 |        3,151 |             2,477 |    2,477 |
| Web, tríadas                    |  74,647 | 71,722 |    73,139 |   73,337 |       74,179 |            74,324 |   74,649 |
| Web, séptimas                   |  45,004 | 43,856 |    45,117 |   44,989 |       45,398 |            45,134 |   45,275 |
| Vientos, 30 mezclas de 10 obras |  78,995 | 78,074 |    78,548 |   78,021 |       79,075 |            79,458 |   79,687 |
| Vientos, tríadas                |  82,270 | 80,620 |    80,906 |   80,296 |       80,721 |            81,710 |   81,630 |
| Vientos, inversiones            |  30,784 | 32,479 |    33,110 |   34,608 |       31,652 |            31,652 |   30,784 |
| Vientos, compatibles con sus    |   4,361 | 20,892 |    25,963 |   27,383 |       43,712 |            29,513 |   37,221 |
| Síntesis, 72 secuencias         |  70,700 | 72,007 |    71,792 |   71,771 |       71,688 |            71,536 |   71,247 |

Sin bajo, el total web del híbrido es 65,955 %, frente a 65,600 % de la temporal, 65,594 % con persistencia y 65,863 % de la estricta. En las 33 regresiones originales, las reglas estricta y de notas inequívocas empatan con el híbrido sin bajo en las 33, pero introducen 13 y 9 regresiones en otras condiciones. El veto del estudio anterior mantenía ocho pérdidas totales. No son arreglos de las 33 en producción.

La temporal mejora las inversiones en 32 de 36 composiciones web con inversiones y empata en cuatro. El intervalo por composición del cambio es [+6,57, +12,78] puntos. En suspendidos con persistencia el avance se concentra en una de once composiciones web y tres de nueve obras de viento, con intervalos [0,00, +2,66] y [0,00, +54,05]. La pérdida en tríadas de viento con persistencia tiene intervalo [−2,67, −0,54]. Se aplicaron 10.000 remuestreos pareados por composición dentro de cada familia, sin corregir por comparaciones múltiples.

El desglose diagnóstico de la temporal explica parte del problema. En 153 guitarras limpias el acierto completo pasa de 49,454 % a 50,831 % y en sus 459 versiones de 46,364 % a 47,646 %. Juntas solo representan 13 composiciones. En las 48 grabaciones de piano y voz baja de 49,329 % a 47,264 % y en los 64 acompañamientos AAM con sus variantes, de 85,978 % a 81,537 %. AAM no tiene inversiones anotadas en este banco. La fuente nunca se proporciona al detector. No hay evidencia suficiente para seleccionar automáticamente una red por instrumento.

### Revisión reversible

En el banco web, la cobertura ideal con bajo del menú actual es 65,963 %. Una propuesta adicional de V2 la lleva a 67,384 % y una de la temporal a 67,665 %. En inversiones pasa del 7,504 % al 15,982 % con la temporal, frente al 15,131 % de V1. La temporal no amplía la cobertura de suspendidos web con bajo, que queda en el 11,047 %. En viento pasa del 67,951 % al 71,095 %.

Se exige que la aparición coincida íntegramente con el editor, se eliminan duplicados, se permite una sola elección por aparición y se verifica la corrección y su reversión. De 985 propuestas extra de la temporal, 254 mejoran frente al texto inicial, 350 empeoran y 381 empatan. Solo 252 mejoran sobre todas las opciones ya disponibles. La cobertura supone una selección humana perfecta. Se mantiene el menú actual.

## Velocidad y comprobación del editor

Se separó la ventana interior de las que requieren completar el audio con ceros en los bordes. Las variantes que usaban límites variables en todas las ventanas penalizaban WebKit. Se descartaron. La versión conservada dio los mismos 18.132 conjuntos de mediciones espectrales en 856 entradas. En Node la media por entrada pasó de 51,30 a 42,52 ms, un 17,1 % menos. El colector experimental sobre este último bucle midió 42,95 ms, más 0,25 ms para las propuestas temporales en otra medición. La aplicación no ejecuta ninguno de estos dos añadidos.

En 36 fragmentos de comprobación de hasta doce segundos distintos de los 36 iniciales, se hicieron ocho repeticiones alternando el orden después del calentamiento. En Chromium se pasó de 10,70 a 9,28 ms (−13,3 %). En WebKit, de 7,73 a 7,67 ms, diferencia pequeña compatible con ruido. Coincidieron los 183 resultados con características de cada navegador respecto a su versión anterior. Son tiempos de análisis de parciales. No se suman porcentajes al ahorro del decodificador y no se extrapolan a una importación completa en móvil.

Pasaron 308 pruebas del editor, las pruebas locales de navegador de audio en Chromium y WebKit, la corrección y deshacer, y las cuatro pruebas de referencias. Las propuestas recalculadas sobre los 58 montajes y las 144 tomas aisladas coinciden tras la optimización. Se mantienen los resultados privados bajo `artifacts/temporal`.

## Reproducción

Se requieren los archivos anteriores de `artifacts/voicing` y `artifacts/real-chords`, las dependencias de audio y la referencia Git `870bd17`. El análisis se ejecuta sin conexión. Se usa una carpeta distinta para no sobrescribir resultados.

```sh
source artifacts/audit/entorno.sh
E=experiments/audio
P=artifacts/temporal-repeat
mkdir -p "$P/eval" "$P/verify"
python "$E/contrast-audio.py" "$P"
node "$E/listen-chorales.mjs" "$P"
node "$E/cache-register.mjs" "$P" --temporal
node "$E/render-voicing.mjs" "$P" train --temporal
python "$E/train-voicing.py" "$P" --temporal
python "$E/train-voicing.py" "$P" --temporal --aggregate
for part in dev test; do
  node "$E/render-voicing.mjs" "$P" "$part" --temporal
  node "$E/replay-register.mjs" "$P" "$part" --temporal "$P/eval"
  python "$E/score-register.py" "$P/eval" "$part" --temporal
done
python "$E/score-contrast.py" "$P"
python "$E/temporal-sources.py" "$P/eval"
python "$E/register-intervals.py" "$P/eval" --temporal
node "$E/check-partials.mjs" "$P/verify" node "$P"
node "$E/check-partials.mjs" "$P/verify" browser "$P" 12
python "$E/test_register.py"
pnpm check
```
