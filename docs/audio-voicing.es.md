# Acordes complejos, inversiones y regresiones

[Continuación con registro grave, grabaciones reales y velocidad](audio-register.es.md)

El editor sigue usando el híbrido, la segunda escucha y la recuperación de huecos. La nueva red y las reglas de selección se ejecutan únicamente en los experimentos. Ningún cambio en las descargas, el editor o el PDF.

**Resultado principal.** En el banco histórico se pueden reducir de 33 a 8 las condiciones que empeoran frente al híbrido. Se conserva aproximadamente la mitad de la ganancia neta del [adaptador anterior](audio-complex.es.md). La prueba independiente con audio generado también favorece al nuevo filtro en promedio, pero el intervalo de incertidumbre incluye pérdidas y las séptimas empeoran. Se mantiene la revisión manual.

## Cómo se comparó

Se mide la fracción de tiempo con fundamental y conjunto exacto de notas correctos. La segunda cifra exige también el bajo. Se excluyen silencios de referencia. Los fotogramas web duran 512/22050 s. Se mantienen los tiempos, la fundamental y el denominador, incluidas armonías que el modelo no puede representar. Una regresión es una condición que pierde tiempo correcto frente al híbrido, aunque otras variantes de la misma composición mejoren.

- **Banco web histórico.** Se reconstruyeron las 724 condiciones de 69 composiciones y 1.564.663 fotogramas. Se usaron señales y decisiones guardadas, con las mezclas e interpretaciones agrupadas. Los pesos históricos del adaptador excluyen la composición evaluada en cada una de cinco particiones. La evaluación previa ya era conocida y algunos componentes del híbrido conocían este material. La regla conservadora y el veto se fijaron antes de medir sus resultados en las 724 condiciones. No se reajustaron con ellas.
- **Nueva prueba sintética.** Se respetó la partición de McGill por artista y título normalizados. De 604 pistas de entrenamiento, dos solo tenían notas aisladas. Con las otras 602 se generaron ejemplos y estadísticas de transición. Se reservaron 62 pistas para desarrollo y 72 para evaluación. De cada pista se tomó una secuencia aleatoria de hasta 16 acordes después de filtrar notas aisladas y bajos ajenos. Fueron 1.133 acordes de evaluación y 71.656 fotogramas. Los sonidos son propios. Se cambiaron duraciones, armónicos, retardos de ataque y ecos respecto al entrenamiento. Se ejecutó el motor web completo de acordes en Node con WASM y las cinco redes locales, sin pasarle los tiempos anotados. Para el adaptador se usaron sus pesos finales. Se comprobó que capturar las salidas intermedias solo en el proceso de prueba conserva todos los eventos de las 134 secuencias.
- **Grabaciones reales de McGill.** Se utilizaron los perfiles musicales publicados, sin reconstruir el audio comercial. Aquí se evalúa únicamente la red de acordes complejos con un decodificador temporal. Son las mismas 72 pistas reservadas que originaron la prueba sintética y ya se habían usado en estudios anteriores. Las dos medidas no son réplicas independientes entre sí.

Las 132 condiciones web de desarrollo pertenecen a otras 20 composiciones. Solo contienen 376 fotogramas de suspendidos. En desarrollo web, el acierto sin bajo fue 70,457 % para el híbrido, 72,299 % para el adaptador y 72,447 % con la regla conservadora. Con bajo fue 68,895 %, 70,943 % y 70,800 %. Estos resultados con pesos históricos por partición son descriptivos. Los pesos nuevos se entrenaron exclusivamente con material de entrenamiento de McGill.

## Decisiones automáticas simuladas

| Variante                                              | Web sin bajo | Web con bajo | Web mejor / igual / peor sin bajo | Web mejor / igual / peor con bajo | Síntesis sin bajo | Síntesis con bajo |
| ----------------------------------------------------- | -----------: | -----------: | --------------------------------: | --------------------------------: | ----------------: | ----------------: |
| Híbrido                                               |     65,955 % |     57,552 % |                                 — |                                 — |          74,301 % |          70,700 % |
| Adaptador histórico                                   |     67,879 % |     59,493 % |                    146 / 545 / 33 |                    145 / 542 / 37 |          73,927 % |          70,459 % |
| Conservador                                           |     67,363 % |     58,948 % |                     92 / 619 / 13 |                     98 / 614 / 12 |          73,962 % |          70,449 % |
| Conservador con veto                                  |     66,948 % |     58,532 % |                      76 / 640 / 8 |                     84 / 629 / 11 |          74,595 % |          71,091 % |
| Red acústica sola                                     |     65,502 % |     54,714 % |                     13 / 652 / 59 |                   100 / 397 / 227 |          74,830 % |          71,792 % |
| Red con contexto                                      |     65,600 % |     54,838 % |                     13 / 660 / 51 |                   102 / 398 / 224 |          74,830 % |          71,792 % |
| Red con contexto y cambios corroborados del adaptador |     66,222 % |     55,383 % |                     74 / 592 / 58 |                   127 / 374 / 223 |          75,007 % |          71,969 % |

La variante conservadora eleva el umbral del tipo de 0,60 a 0,80, conserva 0,70 para el bajo, protege inversiones existentes, suspendidos y cambios de segunda escucha y solo admite un bajo nuevo del propio acorde. El veto limita aún más los cambios. Recupera el original si la evidencia media de las notas añadidas o retiradas es inferior a −2, o si la red discrepa del nuevo bajo con puntuación de al menos 0,90. Las puntuaciones no están calibradas como probabilidades de acierto en canciones reales.

El veto suma 15.544 fotogramas netos sin bajo y 15.329 con bajo frente al híbrido web. Los intervalos descriptivos del 95 % del cambio en puntos porcentuales son [+0,61, +1,47] y [+0,63, +1,41]. En síntesis son [−0,29, +0,88] y [−0,22, +1,01]. Se hicieron 10.000 remuestreos pareados por composición web o pista sintética, con semilla 42. Las voces y algunos intérpretes se reutilizan. No se puede afirmar una mejora general de la importación.

### Qué pasó con las 33 regresiones

| Variante             | Mejoran / empatan / siguen peor en las 33 | Regresiones nuevas | Saldo en las 33 | Pérdidas brutas en las 724 |
| -------------------- | ----------------------------------------: | -----------------: | --------------: | -------------------------: |
| Adaptador histórico  |                                0 / 0 / 33 |                  — |          −2.927 |                      6.737 |
| Conservador          |                                3 / 22 / 8 |                  5 |            −404 |                      1.324 |
| Conservador con veto |                                2 / 27 / 4 |                  4 |            −246 |                        890 |

Todo en fotogramas sin exigir bajo. El veto deja 8 regresiones en 6 composiciones. Las cuatro nuevas pierden 242 fotogramas netos. En las 33 originales, las pérdidas brutas al quitar la séptima a un menor séptima bajan de 877 a 204 y las de convertir una tríada mayor en dominante bajan de 751 a 129. El coste de abstenerse se ve también en las 724 condiciones. El adaptador original gana 30.097 fotogramas netos frente a los 15.544 con veto.

| Referencia web            |  Híbrido | Adaptador | Conservador | Con veto | Red con contexto |
| ------------------------- | -------: | --------: | ----------: | -------: | ---------------: |
| Tríadas mayores y menores | 85,075 % |  86,998 % |    86,669 % | 86,058 % |         84,490 % |
| Séptimas 7, maj7, min7    | 54,356 % |  57,197 % |    55,838 % | 55,617 % |         54,155 % |
| Suspendidos               | 10,935 % |  10,935 % |    10,935 % | 10,935 % |         19,334 % |
| Suspendidos con bajo      |  2,477 % |   2,477 % |     2,477 % |  2,477 % |          4,974 % |
| Inversiones con bajo      |  4,405 % |   5,429 % |     4,903 % |  4,862 % |         13,048 % |

Las dos últimas filas exigen bajo y se solapan con otros subconjuntos. Los 8.980 fotogramas con bajo ajeno al acorde quedan aparte, sin aciertos completos. El veto gana menos en guitarra con sus variantes (+0,288 puntos sin bajo) que en piano y voz (+1,614) y bases artificiales (+1,909). En la prueba sintética las séptimas pasan de 77,624 % a 76,194 % con veto.

## Alternativas reversibles

La red usa las 24 medidas espectrales por nota que ya calcula el editor, más nueve medidas de presencia de notas inferiores. Comparte dos capas de 24 y 12 unidades entre las doce notas. Estima presencia y bajo con dos salidas y se entrenó en CPU durante 24 épocas con 16.384 acordes de 600 ms, reforzando los bajos invertidos y los acordes sin tercera con segunda o cuarta. Los pesos ocupan 11.874 bytes. El contexto estima qué movimientos de fundamental suelen preceder y seguir a cada tipo y atenúa las estimaciones con pocos ejemplos.

Se simuló ofrecer una opción adicional sin desplazar las cinco habituales. Se conservó la misma fundamental y se omitieron los tramos recuperados y los cambios de segunda escucha. Se exigió coincidencia de inicio y final con la aparición completa del editor. Se probaron en memoria 1.572 cambios individuales y su restauración con las funciones de revisión, comprobando texto, posiciones, etiquetas y tiempos en modo completo sin letra. Se omitieron tres propuestas parciales y se identificaron 208 duplicados. No se añadió ningún control a la interfaz.

- Entre las 1.364 propuestas nuevas, 252 ganarían tiempo correcto con bajo, 569 lo perderían y 543 empatarían si se aceptaran. Entre las primeras cinco propuestas nuevas en orden temporal de cada condición, fueron 207, 421 y 484. La opción de limitarse a dudas ya marcadas daría 54, 105 y 258.
- Con una elección ideal por aparición completa, la cobertura web con bajo pasa del 65,963 % al 67,525 %. En inversiones pasa del 7,504 % al 15,131 % y en suspendidos sin exigir bajo del 28,583 % al 36,249 %. En síntesis la cobertura global con bajo pasa del 80,246 % al 80,652 %. Para cada métrica se elige una etiqueta que maximice el tiempo correcto de todo el tramo, manteniendo la primera en caso de empate.
- La cobertura mide si hay una opción útil entre las disponibles. Aceptarlas automáticamente perjudica a las tríadas y las séptimas. Siguen pendientes la escucha independiente de los 81 pasajes provisionales, la validación con nuevas bandas reales y la medición del tiempo de corrección hasta el PDF.

## Progresiones sobre perfiles reales

Se entrenó una tabla de transiciones de fundamental y tipo con los intervalos contiguos de entrenamiento. Se aplicó Viterbi a los ocho candidatos más fuertes de la red compleja en cada instante, comparando continuidad sola y continuidad con transiciones aprendidas. Se mantuvo la predicción de bajo de la red para la fundamental elegida. No se usaron límites anotados para decodificar.

En desarrollo se pasó de 30.568 a 30.892 aciertos completos sobre 56.029. En evaluación, de 30.063 a 30.357 con continuidad y a 30.445 con transiciones sobre 66.620 (45,126 %, 45,567 % y 45,699 %). Mejoraron 41 pistas y empeoraron 28. El coste adicional del camino con transiciones fue de unos 5,1 ms por pista en Python, excluida la red. Con bajo, las inversiones pasaron de 9,164 % a 9,565 %, las séptimas de 31,804 % a 29,752 % y los suspendidos de 3,398 % a 2,751 %. No se activa este suavizado.

## Coste y reproducción

La ordenación numérica reutiliza un vector de 32 bits para las doce notas. El adaptador optimizado mantuvo las 20.038 decisiones de la referencia y de la recalibración local, cada una comparada con sus propios pesos. También se corrigió la lectura de 7sus4, ausente de la tabla de nombres observados y presente en el vocabulario de la red.

En las 724 condiciones, la mediana de tres medias alternando el orden en Node fue 2,95 ms por entrada para el adaptador original, 2,02 ms para el conservador y 2,03 ms con veto. En las 884 entradas del verificador, manteniendo las reglas originales, se pasó de 3,36 a 2,32 ms. Las sugerencias solas coincidieron en 14.814 posiciones con Node y tardaron 0,60 ms por entrada en Chromium y 0,51 ms en WebKit sin conexión. Se excluyen lectura, preparación del espectro, redes anteriores, interacción y exportación. No se ha medido el tiempo total de importación en móvil.

Desde la raíz, con Node 24, Python 3.13, las dependencias de [acordes complejos](audio-complex.es.md) y el banco local completo, usar una carpeta nueva bajo artifacts. Los scripts de investigación escriben resultados privados y rechazan sobrescribir archivos de salida. No requieren red ni dependencias de producción adicionales.

```sh
E=experiments/audio
D=artifacts/voicing-repeat
python "$E/train-voicing.py" "$D" --prepare
node "$E/render-voicing.mjs" "$D" train
python "$E/train-voicing.py" "$D"
node "$E/cache-voicing.mjs" "$D"
for part in dev test; do
  node "$E/render-voicing.mjs" "$D" "$part"
  node "$E/replay-voicing.mjs" "$D" "$part"
  python "$E/score-voicing.py" "$D" "$part"
  python "$E/progression-path.py" "$D" "$part"
done
node "$E/browser-voicing.mjs" "$D"
node "$E/verify-adapter.mjs" artifacts/complex artifacts/fusion/features.json
git show 870bd17:experiments/audio/complex-adapter.mjs > "$D/previous.mjs"
node "$E/time-voicing.mjs" "$D" "$D/previous.mjs"
node --test tests/complex.test.js tests/voicing.test.js
```

La última comparación necesita que la carpeta esté directamente bajo artifacts para resolver la importación relativa del adaptador anterior. Los informes report-dev.json y report-test.json distinguen el banco web de la síntesis. Los informes path-dev.json y path-test.json contienen las pruebas de secuencia. No se distribuyen audios, etiquetas por pista ni pesos nuevos.

Se reutilizaron los datos y licencias del [banco de acordes complejos](audio-complex.es.md). Las progresiones y perfiles proceden del [McGill Billboard Project](https://ddmal.ca/research/The_McGill_Billboard_Project_%28Chord_Analysis_Dataset%29/), CC0, John Ashley Burgoyne, Jonathan Wild e Ichiro Fujinaga, ISMIR 2011. Como antecedentes se revisaron la [separación de componentes del acorde](https://ieeexplore.ieee.org/abstract/document/11313568/) y el [reconocimiento por segmentos](https://arxiv.org/abs/2604.24386). La implementación de estos ensayos es propia.
