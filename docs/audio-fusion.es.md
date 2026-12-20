# Fusión de detectores y pasajes anotados

La fusión queda en `experiments/audio`. El editor mantiene su detector actual. La ganancia en el banco anterior se concentra en bases artificiales. No se demostró una mejora en las nuevas grabaciones de bandas y solistas.

## Referencias abiertas

El [manifiesto](../experiments/audio/open-passages.tsv) contiene 81 intervalos disjuntos, 124,93 segundos de 28 grabaciones y 22 créditos de artista. Cada fila identifica el archivo con SHA-256, los límites en segundos y la tríada propuesta. Las referencias son **provisionales**. Son interpretaciones de picos espectrales del bajo y registros superiores a intervalos de medio segundo y un segundo. Falta verificación de oído por músicos independientes. No se afirma la séptima, la inversión ni el instante de transición.

Se inspeccionaron 37 grabaciones del [banco de progresiones](audio-progressions.es.md). Se eligieron primero 66 pasajes estables. Tras la primera evaluación se añadieron otros 15 en zonas de revisión, seleccionadas por desacuerdo entre señales. Se excluyeron los tramos ambiguos. Esta selección favorece pasajes claros y la segunda selección depende del detector. No permite estimar el porcentaje de acierto para una canción completa ni comparar estilos de forma fiable.

Los audios provienen de [Song Describer](https://zenodo.org/records/10072001) de Ilaria Manco y colaboradores y de [Jam-ALT](https://huggingface.co/datasets/jamendolyrics/jam-alt). Se usaron grabaciones CC BY o CC BY-SA. Los manifiestos de preparación conservan los créditos por pista. El HTML generado incluye recortes de escucha y se mantiene privado bajo artifacts. No publicar el HTML ni los MP3 junto a los pesos.

## Entrenamiento

El modelo de acordes completos puntúa el acorde original y tríadas alternativas. Es una regresión logística sobre 27 variables de LV-Chordia, Wave, la [red temporal](audio-progressions.es.md), las notas, la confianza y las repeticiones. Solo permite proponer cambios en acordes dudosos. Conserva tiempos, inversiones, tramos recuperados y correcciones automáticas de la segunda escucha. Exige puntuación de al menos 0,50 y una ventaja superior a 0,20. Las puntuaciones sirven para ordenar candidatos.

Se usaron 5857 candidatos procedentes de las 132 condiciones de desarrollo de la [segunda escucha](audio-second-listen.es.md). Son 24 grabaciones de GuitarSet en cuatro condiciones y 18 bases AAM con y sin canto de Vocadito. La validación en cuatro partes agrupa las variantes por progresión o base. Las 28 grabaciones nuevas se excluyen completamente del ajuste de este modelo. Los conjuntos previos son conocidos y algunos modelos de base se desarrollaron con ellos. El ensayo evalúa esta capa adicional.

La segunda regresión aprende solo fundamental y modo. Incorpora las anotaciones nuevas y agrupa los artistas en cinco particiones. Cada grabación se puntúa con pesos que excluyen todos los fragmentos de su artista. Solo después se ajustan los pesos finales con el conjunto completo. Se protege cualquier acorde con extensión. La regla no autorizó ningún cambio en esta prueba, incluida la evaluación simplificada de las 724 condiciones (83,55 % en ambas variantes).

## Resultados reproducidos

Acierto exacto ponderado por tiempo con fundamental y conjunto de notas, sin exigir bajo de inversión y excluyendo silencio de referencia. Se volvió a decodificar el espectro y las salidas neuronales guardadas con el código actual, incluidos refinamiento, segunda escucha y recuperación de huecos. La referencia de guitarra cambia respecto a ensayos anteriores que reutilizaban etiquetas antiguas. No se repitieron separación de fuentes ni letra. La columna de 24 variables usa los mismos candidatos y omite los tres valores temporales del clasificador. La red temporal sigue participando en la generación de candidatos.

| Material                           | Casos |    Híbrido | 24 variables | Fusión completa |
| ---------------------------------- | ----: | ---------: | -----------: | --------------: |
| Guitarra                           |   153 |   61,674 % |     61,648 % |        61,648 % |
| Guitarra con canto añadido         |   153 |   54,544 % |     54,544 % |        54,616 % |
| Mismas mezclas con dos separadores |   306 | Sin cambio |   Sin cambio |      Sin cambio |
| Bases artificiales                 |    32 |   88,932 % |     90,035 % |        90,006 % |
| Bases artificiales con canto       |    32 |   84,749 % |     86,690 % |        86,746 % |
| Piano y voz                        |    48 |   58,454 % |     58,374 % |        58,485 % |
| Total                              |   724 |   65,798 % |     66,167 % |        66,204 % |

La fusión suma 6344 fotogramas correctos de 1.564.663, unos 147 segundos netos. De 158 sustituciones, 107 favorecen la referencia, 19 la perjudican y 32 empatan. Mejoran 44 pruebas y empeoran 11. En piano y voz hay 18 sustituciones perjudiciales y solo 14 útiles. El cálculo de las variables tardó de media 18,5 ms por condición en Node. Se excluyen lectura y detección previa. Las 724 condiciones reutilizan interpretaciones.

En los 81 pasajes provisionales, la métrica separada de **fundamental y modo** da 4813 de 5378 fotogramas correctos (89,49 %) con ambas variantes. Tres cambios de la fusión completa empatan con esta reducción. En los 66 pasajes iniciales era 87,19 % con ambas. El resultado no demuestra que las extensiones se hayan corregido.

## Repetir y verificar

Desde la raíz, usar el entorno del ensayo de progresiones y las cachés indicadas en ambos informes enlazados. Tras la preparación inicial de los archivos públicos, el proceso es local. Se necesitan las 856 entradas de la segunda escucha y las 37 carpetas de audio abierto para repetir estas cifras.

```sh
F=artifacts/fusion
P=artifacts/progressions
D=artifacts/second
mkdir -p "$F"
node experiments/audio/prepare-fusion.mjs "$F/features.json" "$D/run/sources.json" "$P/clips"
python experiments/audio/train-fusion.py "$F"
node experiments/audio/replay-fusion.mjs "$F"
python experiments/audio/score-fusion.py "$F"
python experiments/audio/train-triad-fusion.py "$F"
node --test tests/fusion.test.js
python experiments/audio/review-passages.py "$P" "$P/audio/tracks.json" "$D/jam/manifest.json"
```

La última orden crea `artifacts/progressions/review.html`. La página reproduce en bucle recortes normalizados y barajados sin incluir etiquetas ni predicciones. Guardar la revisión TSV permite comparar una escucha independiente. Para repetir con esa referencia, añadir la ruta del TSV como segundo argumento a score-fusion.py y train-triad-fusion.py. Se excluyen las respuestas vacías y «Sin determinar». El entrenamiento por artista requiere al menos cinco artistas revisados. Los resultados revisados se guardan por separado y no sustituyen los pesos incluidos en el repositorio.
